import { Ticket } from '../types';
import { db } from '../db/db';
import { dispatchRealTimeNotification } from '../utils/notificationEngine';
import { saveToFirestore } from '../db/db';

export interface SimilarityResult {
  isRecurring: boolean;
  score: number;
  times180: number;
  matchedMasterId?: string;
  matchedHazards: Ticket[];
}

/**
 * Calculates a simple Jaccard similarity between two description texts using keywords.
 */
export function calculateKeywordSimilarity(desc1: string, desc2: string): number {
  if (!desc1 || !desc2) return 0;
  const clean = (text: string) => text.toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .split(/\s+/)
    .filter(w => w.length > 3);
  
  const words1 = new Set(clean(desc1));
  const words2 = new Set(clean(desc2));
  if (words1.size === 0 || words2.size === 0) return 0;
  
  const intersection = new Set([...words1].filter(w => words2.has(w)));
  const union = new Set([...words1, ...words2]);
  return intersection.size / union.size;
}

/**
 * Compares a partially defined ticket against historically reported hazards using weighted scoring.
 */
export function detectRecurringHazard(newTicket: Partial<Ticket>, existingTickets: Ticket[]): SimilarityResult {
  const candidates = existingTickets.filter(t => t.category === 'Safety Hazards' && t.id !== newTicket.id);
  
  let bestScore = 0;
  let bestMatch: Ticket | null = null;
  const matchedHazards: Ticket[] = [];
  
  // Normalize checking parameters
  const dept1 = (newTicket.responsibleDept || newTicket.department || "").trim().toLowerCase();
  const loc1 = (newTicket.location || "").trim().toLowerCase();
  const cat1 = (newTicket.type || "").trim().toLowerCase();
  const eq1 = (newTicket.equipment || "").trim().toLowerCase();
  const desc1 = newTicket.description || newTicket.title || "";
  
  for (const hist of candidates) {
    const dept2 = (hist.responsibleDept || hist.department || "").trim().toLowerCase();
    const loc2 = (hist.location || "").trim().toLowerCase();
    const cat2 = (hist.type || "").trim().toLowerCase();
    const eq2 = (hist.equipment || "").trim().toLowerCase();
    const desc2 = hist.description || hist.title || "";
    
    // 1. Department Match = 10%
    const deptScore = (dept1 && dept2 && dept1 === dept2) ? 10 : 0;
    
    // 2. Location Match = 25%
    const locScore = (loc1 && loc2 && loc1 === loc2) ? 25 : 0;
    
    // 3. Category/Type Match = 25%
    const catScore = (cat1 && cat2 && cat1 === cat2) ? 25 : 0;
    
    // 4. Equipment Match = 20%
    let equipScore = 0;
    if (eq1 && eq2 && eq1 === eq2) {
      equipScore = 20;
    } else {
      const equipmentKeywords = ["compressor", "boiler", "conveyor", "sewing", "cutting", "lift", "forklift", "crane", "electrical panel", "line 1", "line 2", "generator", "turbine"];
      const eq1Found = equipmentKeywords.find(k => desc1.toLowerCase().includes(k));
      const eq2Found = equipmentKeywords.find(k => desc2.toLowerCase().includes(k));
      if (eq1Found && eq2Found && eq1Found === eq2Found) {
        equipScore = 20;
      }
    }
    
    // 5. Keyword Similarity = 20%
    const keywordSim = calculateKeywordSimilarity(desc1, desc2);
    const keywordScore = Math.round(keywordSim * 20);
    
    const totalScore = deptScore + locScore + catScore + equipScore + keywordScore;
    
    if (totalScore >= 70) {
      matchedHazards.push(hist);
      if (totalScore > bestScore) {
        bestScore = totalScore;
        bestMatch = hist;
      }
    }
  }
  
  const isRecurring = matchedHazards.length > 0;
  let masterHazardId: string | undefined = undefined;
  
  if (isRecurring && bestMatch) {
    masterHazardId = bestMatch.masterHazardId || bestMatch.id;
  }
  
  const limitDate = Date.now() - 180 * 24 * 3600 * 1000;
  const matched180 = matchedHazards.filter(h => {
    const d = h.createdAt ? new Date(h.createdAt).getTime() : 0;
    return d >= limitDate;
  });
  const times180 = matched180.length + 1; // including the new one
  
  return {
    isRecurring,
    score: bestScore,
    times180,
    matchedMasterId: masterHazardId,
    matchedHazards
  };
}

/**
 * Calculates Recurring Risk Score & AI Predictions
 */
export function calculateRecurringRisk(
  occurrenceCount: number,
  hazardSeverity: number,
  riskLevel: 'Low' | 'Moderate' | 'High' | 'Critical',
  firstDateStr?: string,
  lastDateStr?: string,
  anyPreviousIneffective: boolean = false
): { score: number; prediction: string; explanation: string } {
  // 1. Occurrence Count factor: max 40%
  const countFactor = Math.min(40, occurrenceCount * 5);

  // 2. Interval frequency factor: max 20%
  let intervalFactor = 10;
  let avgIntervalDays = 30;
  if (firstDateStr && lastDateStr && occurrenceCount > 1) {
    const diffMs = Math.abs(new Date(lastDateStr).getTime() - new Date(firstDateStr).getTime());
    const diffDays = Math.max(1, Math.round(diffMs / (1000 * 60 * 60 * 24)));
    avgIntervalDays = Math.round(diffDays / (occurrenceCount - 1));
    if (avgIntervalDays <= 7) {
      intervalFactor = 20;
    } else if (avgIntervalDays <= 15) {
      intervalFactor = 16;
    } else if (avgIntervalDays <= 30) {
      intervalFactor = 12;
    } else if (avgIntervalDays <= 90) {
      intervalFactor = 8;
    } else {
      intervalFactor = 4;
    }
  }

  // 3. Severity factor: max 20%
  let severityFactor = 10;
  if (riskLevel === 'Critical') severityFactor = 20;
  else if (riskLevel === 'High') severityFactor = 15;
  else if (riskLevel === 'Moderate') severityFactor = 10;
  else severityFactor = 5;

  // 4. Closure effectiveness: max 20%
  let effectivenessFactor = anyPreviousIneffective ? 20 : 0;

  const score = Math.min(100, countFactor + intervalFactor + severityFactor + effectivenessFactor);

  // AI-Based Prediction text
  let prediction = "No immediate warning triggered.";
  if (score >= 80) {
    prediction = `Critical Alarm: Highly likely to reoccur within 7-10 days.`;
  } else if (score >= 60) {
    prediction = `High Risk: Likely to reoccur within 14-20 days.`;
  } else if (score >= 40) {
    prediction = `Moderate Risk: Potential recurrence expected within 30-45 days.`;
  } else {
    prediction = `Low Risk: Unlikely to reoccur in the current quarter.`;
  }

  // AI explanation text
  const intervalExplanation = occurrenceCount > 1 
    ? `The average recurrence interval is ${avgIntervalDays} days.` 
    : `This is a newly flagged recurrent cluster.`;
  const ineffectiveExplanation = anyPreviousIneffective 
    ? `Previous corrective actions failed to successfully resolve the hazard root causes.` 
    : `Prior corrective actions have not fully robustified the area equipment.`;

  const explanation = `This hazard has occurred ${occurrenceCount} times historically. ${intervalExplanation} ${ineffectiveExplanation} Closure controls are evaluated at ${100 - effectivenessFactor}% resilience.`;

  return {
    score,
    prediction,
    explanation
  };
}

/**
 * Executes escalation workflow and routing rules on hazard tickets
 */
export function getEscalationRoute(recurrenceCount: number, dept: string) {
  const users = db.getUsers();
  
  let targetLevel: 'L2' | 'L3' | 'L4' | 'L5' | 'L6' = 'L2';
  let roleTitle = 'Supervisor';

  if (recurrenceCount >= 10) {
    targetLevel = 'L6';
    roleTitle = 'System Administrator / Management Review Board';
  } else if (recurrenceCount >= 7) {
    targetLevel = 'L5';
    roleTitle = 'Safety Head';
  } else if (recurrenceCount >= 5) {
    targetLevel = 'L4';
    roleTitle = 'HOD';
  } else if (recurrenceCount >= 3) {
    targetLevel = 'L3';
    roleTitle = 'Manager';
  }

  // Lookup person inside database
  const contact = users.find(u => u.level === targetLevel && u.department?.toLowerCase() === dept.toLowerCase());
  const backup = users.find(u => u.level === targetLevel);
  const sysAdmin = users.find(u => u.username === 'admin');

  if (contact) {
    return { level: parseInt(targetLevel[1]), role: contact.role || roleTitle, name: contact.name || contact.fullName, username: contact.username };
  } else if (backup) {
    return { level: parseInt(targetLevel[1]), role: backup.role || roleTitle, name: backup.name || backup.fullName, username: backup.username };
  } else if (sysAdmin) {
    return { level: 6, role: 'System Administrator', name: 'System Administrator', username: 'admin' };
  }
  return { level: 2, role: 'Safety Supervisor', name: 'Safety Supervisor', username: 'safety.sup' };
}

/**
 * Process a newly submitted hazard to automatically detect recurrences, link hazard family, 
 * calculate metrics, trigger automatic escalations, flag ineffective old caps, and output notification signals.
 */
export async function processNewHazardRecurrence(
  newTicket: Ticket,
  allTickets: Ticket[],
  currentUser: any
): Promise<{
    updatedNewTicket: Ticket;
    siblingTicketsToUpdate: Ticket[];
  }> {
  const detectResult = detectRecurringHazard(newTicket, allTickets);
  
  if (!detectResult.isRecurring) {
    // If NOT recurring, return immediately with default fields initialized
    return {
      updatedNewTicket: {
        ...newTicket,
        isRecurring: false,
        recurrenceCount: 1,
        relatedHazards: [newTicket.id],
        firstOccurrenceDate: newTicket.createdAt,
        lastOccurrenceDate: newTicket.createdAt,
        recurrenceRiskScore: 0,
        temporaryFix: '',
        permanentFix: '',
        verificationDate: '',
        effectivenessReview: '',
        effectivenessStatus: 'Awaiting Observation',
        rootCauseStatus: 'Root Cause Pending'
      },
      siblingTicketsToUpdate: []
    };
  }

  // RECURRING HAZARD DETECTED!
  const siblingTickets = detectResult.matchedHazards;
  const masterId = detectResult.matchedMasterId || siblingTickets[0].id;
  const count = siblingTickets.length + 1;

  // Resolve dates
  const dates = siblingTickets.map(t => t.createdAt || new Date().toISOString());
  dates.push(newTicket.createdAt);
  dates.sort();
  const firstOccurrence = dates[0];
  const lastOccurrence = dates[dates.length - 1];

  // Check if any previous closed occurrence had an effectivenessStatus. If it is now happening again,
  // we automatically set effectivenessStatus of ALL older occurrences to Ineffective and trigger audit logs!
  let previousIneffectiveFound = true; // since it reoccurred, previous actions are definitely ineffective!

  // Update sibling properties
  const relatedList = [...siblingTickets.map(t => t.id), newTicket.id].sort();

  // Root cause automation status
  let rootCauseAutomationStatus: 'Root Cause Pending' | 'Root Cause In Progress' | 'Root Cause Completed' = 'Root Cause Pending';
  if (count >= 5) {
    rootCauseAutomationStatus = 'Root Cause In Progress';
  } else if (count >= 3) {
    rootCauseAutomationStatus = 'Root Cause Pending';
  }

  // Calculate recurrence risk score
  const riskMetrics = calculateRecurringRisk(
    count,
    newTicket.severity || 50,
    newTicket.riskLevel || 'Moderate',
    firstOccurrence,
    lastOccurrence,
    previousIneffectiveFound
  );

  // Automatic Escalation Matrix routing
  const route = getEscalationRoute(count, newTicket.responsibleDept || newTicket.reportingDept || 'Safety');

  // Map updated new ticket
  const updatedNewTicket: Ticket = {
    ...newTicket,
    isRecurring: true,
    masterHazardId: masterId,
    recurrenceCount: count,
    relatedHazards: relatedList,
    firstOccurrenceDate: firstOccurrence,
    lastOccurrenceDate: lastOccurrence,
    recurrenceRiskScore: riskMetrics.score,
    rootCauseStatus: rootCauseAutomationStatus,
    effectivenessStatus: 'Pending Review',
    // Apply escalated routing if count triggers manager (>=3), hod (>=5), safety head (>=7), admin (>=10)
    currentEscalationLevel: route.level,
    currentEscalationRole: route.role,
    currentEscalationOwnerName: route.name,
    currentOwner: route.username,
    assignedTo: route.name,
    assignedToUserId: route.username,
    escalationLevel: route.level,
    escalated: count >= 3,
    history: [
      {
        timestamp: new Date().toISOString(),
        action: '⚠️ Recurring Hazard Detected',
        user: 'AI Recurrence Engine',
        role: 'Intelligence Agent',
        details: `Auto-linked to Master Hazard ${masterId}. Severity calculated at Recurrence Risk: ${riskMetrics.score}%. Forecast Warning: ${riskMetrics.prediction}`
      },
      ...((count >= 3) ? [{
        timestamp: new Date().toISOString(),
        action: 'Escalation Triggered via Recurrence',
        user: 'Safety Escalation Core',
        role: 'Auditor',
        details: `Hazard escalated to Level ${route.level} [${route.role}: ${route.name}] automatically due to recurrence limit rules (${count} reports).`
      }] : []),
      ...(newTicket.history || [])
    ]
  };

  // Log audit logs
  db.addAuditLog({
    timestamp: new Date().toISOString(),
    hazardId: newTicket.id,
    userName: 'AI Intelligence Bot',
    department: 'Smart HSE Office',
    role: 'Safety Analytics Engine',
    actionPerformed: 'Recurring Hazard Detected',
    comments: `Recurring hazard detected! Linked to master ${masterId}. Re-calculated occurrence multiplier: ${count}. risk: ${riskMetrics.score}%.`
  });

  if (count >= 3) {
    db.addAuditLog({
      timestamp: new Date().toISOString(),
      hazardId: newTicket.id,
      userName: 'AI Routing Rules',
      department: 'Smart HSE Office',
      role: 'Escalation Engine',
      actionPerformed: 'Escalation Triggered',
      comments: `Hazard escalated to L${route.level} [${route.name}] due to ${count} multiple recurrences.`
    });
  }

  // Update older sibling hazards
  const siblingTicketsToUpdate = siblingTickets.map(sib => {
    const isMaster = sib.id === masterId;
    const oldStatus = sib.effectivenessStatus;
    const isNowIneffective = sib.status === 'Closed' && oldStatus !== 'Ineffective';

    if (isNowIneffective) {
      db.addAuditLog({
        timestamp: new Date().toISOString(),
        hazardId: sib.id,
        userName: 'System Watchdog',
        department: 'Governance Division',
        role: 'Continuous Improvement Auditor',
        actionPerformed: 'Corrective Action Marked Ineffective',
        comments: `Corrective actions on ${sib.id} marked Ineffective due to fresh recurrence event reported in ${newTicket.id}.`
      });
    }

    const updatedHistory = [
      {
        timestamp: new Date().toISOString(),
        action: 'Sibling Occurrence Linked',
        user: 'AI Recurrence Engine',
        role: 'Intelligence Core',
        details: `Linked occurrence ${newTicket.id} registered. Total cluster index inflated to ${count}.`
      },
      ...(isNowIneffective ? [{
        timestamp: new Date().toISOString(),
        action: 'Corrective Action Ineffective',
        user: 'System Watchdog',
        role: 'Auditor',
        details: `Flagged Ineffective automatically. Recurrence detected under ticket ID ${newTicket.id}.`
      }] : []),
      ...(sib.history || [])
    ];

    return {
      ...sib,
      isRecurring: true,
      masterHazardId: masterId,
      recurrenceCount: count,
      relatedHazards: relatedList,
      lastOccurrenceDate: lastOccurrence,
      recurrenceRiskScore: riskMetrics.score,
      effectivenessStatus: sib.status === 'Closed' ? 'Ineffective' as const : sib.effectivenessStatus || 'Pending Review',
      history: updatedHistory
    };
  });

  // Spawn Recurring Hazard Escalated notification using dispatchRealTimeNotification safely
  try {
    const users = db.getUsers();
    // Dispatch to escalation owner, safety department, and L6 admin
    const targets = users.filter(u => 
      u.username === route.username || 
      u.level === 'L6' || 
      u.department === 'Safety'
    ).map(u => ({
      username: u.username,
      fullName: u.name || u.fullName,
      role: u.role || 'Staff',
      department: u.department || 'Safety'
    }));

    if (targets.length > 0) {
      await dispatchRealTimeNotification({
        eventKey: 'Recurring Hazard Escalated',
        title: `⚠️ RECURRING HAZARD ESCALATION: ${newTicket.title || 'Oil Leakage'}`,
        message: `Hazard has recurred ${count} times in ${newTicket.location || 'Site Area'}. Escalated automatically to Level ${route.level} (${route.name}). Recurrence Risk Index is ${riskMetrics.score}%.`,
        riskLevel: riskMetrics.score >= 70 ? 'Critical' : 'High',
        department: newTicket.responsibleDept || 'Safety',
        location: newTicket.location,
        hazardId: newTicket.id,
        recipients: targets
      });
    }
  } catch (notifErr) {
    console.warn("Could not dispatch recurrence notifications:", notifErr);
  }

  return {
    updatedNewTicket,
    siblingTicketsToUpdate
  };
}
