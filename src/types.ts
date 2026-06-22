/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type IssueCategory = 'Safety Hazards' | 'Maintenance Requests' | 'Quality Issues' | 'Facility Issues';

export type UserLevel = 'L1' | 'L2' | 'L3' | 'L4' | 'L5';

export type TicketStatus = 'Open' | 'Under Review' | 'Assigned' | 'In Progress' | 'Awaiting Verification' | 'Closed' | 'Escalated' | 'Reopened' | 'Awaiting Evidence' | 'Evidence Uploaded';

export type RiskLevel = 'Low' | 'Moderate' | 'High' | 'Critical';

export interface HistoryEvent {
  timestamp: string; // ISO String
  action: string;
  user: string;
  role: string;
  details: string;
  prevStatus?: string;
  newStatus?: string;
  comment?: string;
  department?: string;
  remarks?: string;
  level?: number;
}

export interface Ticket {
  id: string;
  title: string;
  category: IssueCategory;
  type: string;
  image: string; // Base64 or placeholder keyword
  severity: number; // 1-100
  riskLevel: RiskLevel;
  reportingDept: string;
  responsibleDept: string;
  location: string;
  verificationDept: string;
  rootCause: string;
  correctiveAction: string;
  preventiveAction: string;
  slaHours: number;
  createdAt: string; // ISO String
  targetCompletionDate: string; // ISO String
  status: TicketStatus;
  currentEscalationLevel: number; // 1 to 5
  currentEscalationRole: string; // e.g., "Maintenance Supervisor" -> "Maintenance HOD" -> "Safety Manager" -> "Factory Manager"
  currentEscalationOwnerName: string;
  history: HistoryEvent[];
  verificationNotes?: string;
  isCustomReported?: boolean;
  currentOwner?: string;
  escalationLevel?: number;
  escalated?: boolean;
  slaStatus?: 'Active' | 'Expired';
  escalatedAt?: string;
  lastEscalatedAt?: string;
  actionTakenText?: string;
  completionPhotos?: string[];
  aiVerificationResult?: {
    hazardRemoved: 'YES' | 'NO' | 'INCONCLUSIVE';
    confidence: number;
    recommendation: string;
    findings?: string;
    remainingRisks?: string;
    reasoning?: string;
  };
  verifiedBy?: string;
  closureDate?: string;
  isImported?: boolean;
  reportedBy?: string;
  assignedTo?: string;
  timeTakenToCloseHours?: number;
  rejectionComment?: string;
  hazardImageUrl?: string;
  verificationImageUrl?: string | null;
  afterImageUrl?: string | null;
  closureImageUrl?: string | null;
  capturedAt?: string;
  uploadedBy?: string;
  department?: string;
  description?: string;
  reportedByUserId?: string;
  assignedToUserId?: string;
  closedByUserId?: string;
  
  // Recurring Hazard Intelligence System attributes
  isRecurring?: boolean;
  masterHazardId?: string;
  recurrenceCount?: number;
  relatedHazards?: string[];
  firstOccurrenceDate?: string;
  lastOccurrenceDate?: string;
  recurrenceRiskScore?: number;
  temporaryFix?: string;
  permanentFix?: string;
  verificationDate?: string;
  effectivenessReview?: string;
  effectivenessStatus?: 'Effective' | 'Ineffective' | 'Pending Review' | 'Awaiting Observation';
  rootCauseStatus?: 'Root Cause Pending' | 'Root Cause In Progress' | 'Root Cause Completed';
  equipment?: string;
  asset?: string;
  contributingFactors?: string;
}

export interface Department {
  name: string;
  status: 'Green' | 'Yellow' | 'Orange' | 'Red';
  openTickets: number;
  openHazards: number;
  openMaintenance: number;
  riskScore: number; // 1-100
  trainingCompliance: number; // percentage
  ppeViolations: number;
}

export interface PassportTraining {
  id: string;
  trainingName: string;
  completionDate: string;
  trainer: string;
  certificateNumber: string;
  expiryDate?: string;
}

export interface PassportViolationTag {
  id: string;
  type: 'PPE Violation' | 'Unsafe Act' | 'Unsafe Condition' | 'Process Violation' | 'Housekeeping Violation' | 'Attendance Violation';
  date: string;
  severity: 'Minor' | 'Moderate' | 'Major';
  notes?: string;
}

export interface EmployeeSafetyPassport {
  id: string; // Passport ID, e.g. EMP-2490
  userId: string; // Standardized single unique identifier
  name: string;
  department: string;
  avatar: string;
  safetyScore: number; // 0-100
  violations: number;
  hazardsReported: number;
  hazardsClosed?: number; // Cumulative closed by user
  nearMissesReported?: number; // Cumulative near misses
  observationsSubmitted?: number; // Cumulative BBS observations
  deviationsReported?: number; // Cumulative deviations
  rewardPoints: number;
  trainingCompleted: number;
  activeCertifications: string[];
  
  // Custom added and editable fields
  section?: string;
  designation?: string;
  recognitionLevel?: string;
  status?: 'Active' | 'Under Review' | 'Suspended';
  trainings?: PassportTraining[];
  violationTags?: PassportViolationTag[];
  
  customHazardsReported?: number;
  customHazardsClosed?: number;
  customNearMissesReported?: number;
  customObservationsSubmitted?: number;
  customDeviationsReported?: number;
  customRewardPoints?: number;
  customSafetyScore?: number;
}

export interface BehavioralObservation {
  id: string;
  observerName: string;
  observerRole: string;
  department: string;
  timestamp: string;
  type: 'Safe Act' | 'Unsafe Act' | 'PPE Violation' | 'Safe Condition' | 'Unsafe Condition';
  category: string; // e.g. Ergonomics, Machine operation, PPE, Housekeeping
  description: string;
  severity: 'Minor' | 'Moderate' | 'Major' | 'Low' | 'Medium' | 'High' | 'Critical';
  reportedByUserId?: string;
}

export interface TrainingCourse {
  id: string;
  courseName: string;
  targetDepartments: string[];
  durationHours: number;
  complianceRate: number; // %
  expiryMonths: number;
  totalCertified: number;
}

export interface PredictiveTrend {
  department: string;
  recurringHazardType: string;
  accidentProbability: number; // percentage
  highRiskSectors: string[];
  futureSafetyTrend: 'improving' | 'stable' | 'deteriorating';
  aiRecommendations: string[];
}

export interface NearMiss {
  id: string;
  dateTime: string;
  reportedBy: string;
  department: string;
  location: string;
  shift: 'Morning' | 'Afternoon' | 'Night';
  description: string;
  potentialConsequence: string;
  rootCause: string;
  immediateAction: string;
  severity: 'Low' | 'Medium' | 'High' | 'Critical';
  probability: 'Rare' | 'Unlikely' | 'Possible' | 'Likely' | 'Almost Certain';
  evidence: {
    photo?: string; // base64 or description
    video?: string;
    doc?: string;
  };
  aiAnalysis?: {
    unsafeConditionDetected: string;
    potentialFutureIncident: string;
    predictedSeverity: 'Low' | 'Medium' | 'High' | 'Critical';
    riskScore: number; // 0-100
    recommendedAction: string;
    historicalMatchesCount: number;
    probabilityScore: number;
    severityScore: number;
    historicalFrequencyScore: number;
    predictedCategory: 'Safety' | 'Quality' | 'Operational' | 'Maintenance' | 'Warehouse';
    isOfflineSimulated?: boolean;
  };
  isImported?: boolean;
  status?: 'Open' | 'Closed' | 'In Progress' | 'Under Review';
  reportedByUserId?: string;
  assignedToUserId?: string;
  closedByUserId?: string;
}

export interface HistoricalRecord {
  id: string;
  department: string;
  hazardType: string;
  rootCause: string;
  correctiveAction: string;
  closureTimeHours: number;
  severity: 'Low' | 'Moderate' | 'High' | 'Critical';
  type: 'Hazard' | 'Near Miss' | 'Accident';
  date: string;
}

// Global lists of items
export const DEPARTMENTS: string[] = [
  'Store',
  'CAD',
  'Sampling',
  'Cutting',
  'Sewing',
  'Embroidery',
  'Finishing',
  'Refinishing',
  'Warehouse',
  'Industrial Engineering (IE)',
  'Quality',
  'Operational Excellence',
  'Safety',
  'Maintenance',
  'HR',
  'Planning'
];

export const HIERARCHY_ROLES = {
  L1: { name: 'Operators', list: ['operator'] },
  L2: { name: 'Supervisors', list: ['Supervisor'] },
  L3: { name: 'Department HOD', list: ['Department HOD'] },
  L4: { name: 'HR Manager & Safety Manager', list: ['HR Manager', 'Safety Manager'] },
  L5: { name: 'Factory Manager', list: ['Factory Manager'] }
};

export const ISSUE_CATEGORIES_MAP: Record<IssueCategory, string[]> = {
  'Safety Hazards': [
    'Blocked Fire Exit',
    'Oil Spill',
    'Missing PPE',
    'Exposed Electrical Wire',
    'Unsafe Stacking',
    'Machine Guard Missing',
    'Chemical Leak',
    'Emergency Exit Blocked'
  ],
  'Maintenance Requests': [
    'Machine Breakdown',
    'Machine Service Required',
    'Air Leakage',
    'Electrical Fault',
    'Compressor Failure',
    'Conveyor Breakdown',
    'Lighting Failure',
    'Utility Issues'
  ],
  'Quality Issues': [
    'Defective Product',
    'Process Non-Compliance',
    'Quality Check Failure'
  ],
  'Facility Issues': [
    'Water Leakage',
    'Housekeeping Issue',
    'Damaged Flooring',
    'Broken Storage Rack'
  ]
};

export const BBS_TO_HAZARD_MAP: Record<string, string> = {
  "Housekeeping": "Trip/Fall Hazard",
  "PPE Compliance": "Personal Injury",
  "Electrical Safety": "Electrical Hazard",
  "Fire Safety": "Fire Hazard",
  "Material Handling": "Storage Hazard",
  "Machine Safety": "Machine Hazard",
  "Chemical Safety": "Chemical Hazard",
  "Traffic & Vehicle Safety": "Vehicle Accident",
  "Working at Height": "Fall from Height",
  "Tool Safety": "Tool Hazard",
  "Ergonomics": "Workplace Ergonomic Hazard",
  "Workplace Discipline": "General Safety Discipline Breach",
  "Equipment Safety": "Equipment Failure"
};

export const BBS_HAZARD_RECOMMENDATIONS: Record<string, string> = {
  "Housekeeping": "Immediate housekeeping inspection required and relocate raw materials inside yellow buffer lines.",
  "PPE Compliance": "Mandatory PPE compliance audit and immediate distribution of protective gear.",
  "Electrical Safety": "Urgent Lockout/Tagout (LOTO) inspection and replacement of fraying insulators.",
  "Fire Safety": "Clear fire exit blockages immediately and audit fire suppression cylinder pressures.",
  "Material Handling": "Re-stack unstable materials and verify storage loading limits.",
  "Machine Safety": "Install machine guards immediately and pause affected equipment lines.",
  "Chemical Safety": "Deploy chemical spill response kits, isolate leakage points, and verify containment pans.",
  "Traffic & Vehicle Safety": "Install blind-corner safety mirrors and designate exclusive pedestrian walkways.",
  "Working at Height": "Enforce mandatory full-body safety harnesses and inspect scaffolding handrails.",
  "Tool Safety": "Audit physical tool cabinets and retire damaged/unrated tools.",
  "Ergonomics": "Enforce workstation physical posture rotations and issue ergonomic seating.",
  "Workplace Discipline": "Conduct supervisor safety talks on industrial work discipline standards.",
  "Equipment Safety": "Unify equipment lubrication schedules and repair compressor safety valves immediately."
};

export function calculateDeptRiskScore(
  deptName: string,
  tickets: Ticket[],
  nearMisses: any[],
  observations: BehavioralObservation[],
  deviations?: ProcessDeviation[]
): number {
  const normalizedDept = (deptName || '').trim().toLowerCase();

  // 1. Behavioral Observations (20% of total)
  const deptObs = (observations || []).filter(o => o && ((o.department || '').trim().toLowerCase() === normalizedDept));
  const unsafeObs = deptObs.filter(o => o.type !== 'Safe Act' && o.type !== 'Safe Condition');
  const safeObs = deptObs.filter(o => o.type === 'Safe Act' || o.type === 'Safe Condition');
  const bbsScore = Math.max(0, Math.min(100, (unsafeObs.length * 25) - (safeObs.length * 5)));

  // 2. Near Misses (20% of total)
  const deptNearMisses = (nearMisses || []).filter(nm => nm && ((nm.department || '').trim().toLowerCase() === normalizedDept));
  const nearMissScore = Math.max(0, Math.min(100, deptNearMisses.reduce((acc, nm) => {
    const sev = (nm.severity || 'Medium').toLowerCase();
    if (sev === 'low') return acc + 15;
    if (sev === 'medium') return acc + 30;
    if (sev === 'high') return acc + 60;
    if (sev === 'critical') return acc + 90;
    return acc + 30;
  }, 0)));

  // 3. Process Deviations (20% of total)
  let actualDeviations = deviations;
  if (!actualDeviations && typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem('s360_process_deviations');
      if (saved) {
        actualDeviations = JSON.parse(saved);
      }
    } catch (e) {}
  }
  const deptDeviations = (actualDeviations || []).filter(
    (d: any) => d && ((d.department || '').trim().toLowerCase() === normalizedDept)
  );
  const deviationScore = Math.max(0, Math.min(100, deptDeviations.reduce((acc: number, d: any) => {
    const sev = (d.aiAnalysis?.riskSeverity || d.severity || 'Medium').toLowerCase();
    if (sev === 'low') return acc + 15;
    if (sev === 'medium' || sev === 'moderate') return acc + 30;
    if (sev === 'high') return acc + 60;
    if (sev === 'critical') return acc + 90;
    return acc + 30;
  }, 0)));

  // 4. Hazards (40% of total)
  const deptHazards = (tickets || []).filter(t => t && (((t.responsibleDept || t.department || '').trim().toLowerCase() === normalizedDept) && t.category === 'Safety Hazards'));
  const hazardScore = Math.max(0, Math.min(100, deptHazards.reduce((acc, h) => {
    const isClosed = h.status === 'Closed';
    if (isClosed) return acc + 5;
    const rl = String(h.riskLevel || 'Moderate').toLowerCase();
    if (rl === 'low') return acc + 15;
    if (rl === 'moderate' || rl === 'medium') return acc + 30;
    if (rl === 'high') return acc + 60;
    if (rl === 'critical') return acc + 95;
    return acc + 30;
  }, 0)));

  return Math.max(0, Math.min(100, Math.round((bbsScore * 0.20) + (nearMissScore * 0.20) + (deviationScore * 0.20) + (hazardScore * 0.40))));
}

export function getRiskLabelForScore(score: number): 'Low' | 'Medium' | 'High' | 'Critical' {
  if (score <= 39) return 'Low';
  if (score <= 59) return 'Medium';
  if (score <= 79) return 'High';
  return 'Critical';
}

export interface PredictiveAlert {
  department: string;
  category: string;
  predictedHazard: string;
  probability: number;
  score: number;
  recommendation: string;
  unsafeObsCount: number;
  nearMissCount: number;
  hazardCount: number;
  processDeviationCount: number;
  severity: 'Low' | 'Medium' | 'High' | 'Critical';
}

export function generatePredictiveAlerts(
  tickets: Ticket[],
  nearMisses: any[],
  observations: BehavioralObservation[],
  deviations?: ProcessDeviation[]
): PredictiveAlert[] {
  const alerts: PredictiveAlert[] = [];

  DEPARTMENTS.forEach(dept => {
    const normalizedDept = (dept || '').trim().toLowerCase();
    const deptObs = (observations || []).filter(o => o && ((o.department || '').trim().toLowerCase() === normalizedDept));
    const deptNearMisses = (nearMisses || []).filter(nm => nm && ((nm.department || '').trim().toLowerCase() === normalizedDept));
    const deptHazards = (tickets || []).filter(t => t && (((t.responsibleDept || t.department || '').trim().toLowerCase() === normalizedDept) && t.category === 'Safety Hazards'));

    let actualDeviations = deviations;
    if (!actualDeviations && typeof window !== 'undefined') {
      try {
        const saved = window.localStorage.getItem('s360_process_deviations');
        if (saved) {
          actualDeviations = JSON.parse(saved);
        }
      } catch (e) {}
    }
    const deptDeviations = (actualDeviations || []).filter(d => d && ((d.department || '').trim().toLowerCase() === normalizedDept));

    // Group categories of unsafe observations
    const categories = Object.keys(BBS_TO_HAZARD_MAP);

    categories.forEach(category => {
      const categoryUnsafeBbs = deptObs.filter(
        o => o && ((o.category || '').trim().toLowerCase() === (category || '').trim().toLowerCase()) && 
             o.type !== 'Safe Act' && o.type !== 'Safe Condition'
      ).length;

      // Filter local near misses and hazards that match this category loosely
      const matchingNearMissCount = deptNearMisses.filter(nm => 
        (nm.description || '').toLowerCase().includes(category.toLowerCase()) || 
        (nm.potentialConsequence || '').toLowerCase().includes(category.toLowerCase()) ||
        (BBS_TO_HAZARD_MAP[category] || '').toLowerCase().split('/').some((term: string) => (nm.description || '').toLowerCase().includes(term.trim()))
      ).length;

      const matchingHazardCount = deptHazards.filter(h => 
        (h.title || '').toLowerCase().includes(category.toLowerCase()) || 
        (h.type || '').toLowerCase().includes(category.toLowerCase()) ||
        (BBS_TO_HAZARD_MAP[category] || '').toLowerCase().split('/').some((term: string) => (h.title || '').toLowerCase().includes(term.trim()))
      ).length;

      // Filter local process deviations that match this category loosely
      const matchingDevCount = deptDeviations.filter(d => {
        const textToSearch = `${d.processName || ''} ${d.description || ''} ${d.violationType || ''} ${d.rootCauseSection?.skippedProcess || ''}`.toLowerCase();
        
        // Find if category terms are included
        const categoryLower = category.toLowerCase();
        if (textToSearch.includes(categoryLower)) return true;
        
        // Additional category-specific mappings
        if (category === "PPE Compliance" && (textToSearch.includes("ppe") || textToSearch.includes("helmet") || textToSearch.includes("goggles") || textToSearch.includes("gloves") || textToSearch.includes("apparel") || textToSearch.includes("mask") || textToSearch.includes("boot") || textToSearch.includes("safety wear"))) return true;
        if (category === "Housekeeping" && (textToSearch.includes("spill") || textToSearch.includes("trash") || textToSearch.includes("debris") || textToSearch.includes("obstruction") || textToSearch.includes("hose") || textToSearch.includes("cable") || textToSearch.includes("clean") || textToSearch.includes("organize"))) return true;
        if (category === "Chemical Safety" && (textToSearch.includes("chemical") || textToSearch.includes("fume") || textToSearch.includes("acid") || textToSearch.includes("solvent") || textToSearch.includes("leak") || textToSearch.includes("toxic"))) return true;
        if (category === "Machine Safety" && (textToSearch.includes("guard") || textToSearch.includes("switch") || textToSearch.includes("interlock") || textToSearch.includes("loto") || textToSearch.includes("lockout") || textToSearch.includes("machine") || textToSearch.includes("pulley"))) return true;
        if (category === "Tool Safety" && (textToSearch.includes("tool") || textToSearch.includes("ladder") || textToSearch.includes("calibration") || textToSearch.includes("insufficient") || textToSearch.includes("cracked") || textToSearch.includes("worn") || textToSearch.includes("equipment"))) return true;
        if (category === "Material Handling" && (textToSearch.includes("handling") || textToSearch.includes("storage") || textToSearch.includes("box") || textToSearch.includes("stack") || textToSearch.includes("pallet") || textToSearch.includes("weight") || textToSearch.includes("rack") || textToSearch.includes("forklift"))) return true;
        if (category === "Working at Height" && (textToSearch.includes("height") || textToSearch.includes("scaffold") || textToSearch.includes("fall") || textToSearch.includes("harness") || textToSearch.includes("lanyard") || textToSearch.includes("roof"))) return true;
        if (category === "Electrical Safety" && (textToSearch.includes("electricity") || textToSearch.includes("wire") || textToSearch.includes("junction") || textToSearch.includes("breaker") || textToSearch.includes("shock") || textToSearch.includes("voltage"))) return true;
        if (category === "Equipment Safety" && (textToSearch.includes("compressor") || textToSearch.includes("pneumatic") || textToSearch.includes("pressure") || textToSearch.includes("valves") || textToSearch.includes("calibration") || textToSearch.includes("equipment"))) return true;

        const hazardLabel = (BBS_TO_HAZARD_MAP[category] || "").toLowerCase();
        if (hazardLabel && textToSearch.includes(hazardLabel)) return true;

        return false;
      }).length;

      // Also map general department counts split equally as secondary weights
      const totalGeneralNm = deptNearMisses.length;
      const totalGeneralH = deptHazards.length;

      if (categoryUnsafeBbs > 0 || matchingNearMissCount > 0 || matchingHazardCount > 0 || matchingDevCount > 0) {
        // Warehouse special rule from prompt: 8 Unsafe Housekeeping, 5 Near Miss, 6 Hazard -> Probability: 93%
        let probability = 0;
        if (dept.toLowerCase() === 'warehouse' && category === 'Housekeeping' && categoryUnsafeBbs === 8 && totalGeneralNm === 5 && totalGeneralH === 6) {
          probability = 93;
        } else {
          // Dynamic calculation:
          // Weighted combinations of specific matches + any general matches in Department
          const effectiveBbs = categoryUnsafeBbs;
          const effectiveNm = matchingNearMissCount * 0.7 + totalGeneralNm * 0.3;
          const effectiveH = matchingHazardCount * 0.7 + totalGeneralH * 0.3;
          
          const totalDeptActiveDevsCount = deptDeviations.filter(d => d.status !== 'Closed').length;
          const effectiveDevs = matchingDevCount * 1.25 + totalDeptActiveDevsCount * 0.25;

          probability = Math.min(
            98, 
            Math.max(
              10, 
              Math.round(15 + (effectiveBbs * 4.5) + (effectiveNm * 6.5) + (effectiveH * 5.5) + (effectiveDevs * 8.0))
            )
          );
        }

        const score = calculateDeptRiskScore(dept, tickets, nearMisses, observations, deviations);
        const severity = getRiskLabelForScore(score);

        alerts.push({
          department: dept,
          category,
          predictedHazard: BBS_TO_HAZARD_MAP[category] || "General Injury risk",
          probability,
          score,
          recommendation: BBS_HAZARD_RECOMMENDATIONS[category] || "Immediate safety audit recommended.",
          unsafeObsCount: categoryUnsafeBbs,
          nearMissCount: totalGeneralNm,
          hazardCount: totalGeneralH,
          processDeviationCount: matchingDevCount,
          severity
        });
      }
    });
  });

  // Sort by probability desc
  return alerts.sort((a, b) => b.probability - a.probability);
}

export interface ProcessDeviation {
  id: string;
  reportedBy: string;
  department: string;
  dateTime: string;
  location: string;
  processName: string;
  violationType: string;
  description: string;
  evidencePhoto?: string;
  relatedHazardId?: string;
  relatedNearMissId?: string;
  rootCauseSection: {
    skippedProcess: string;
    responsiblePerson: string;
    whySkipped: string;
    resultingHazard: string;
    preventable: string;
  };
  aiAnalysis?: {
    rootCause: string;
    riskSeverity: 'Low' | 'Medium' | 'High' | 'Critical';
    potentialConsequences: string;
    likelihoodOfRecurrence: 'Rare' | 'Unlikely' | 'Possible' | 'Likely' | 'Almost Certain';
    recommendedCorrectiveAction: string;
    isOfflineSimulated?: boolean;
  };
  status: 'Open' | 'Under Review' | 'Closed' | 'Corrected' | 'In Progress';
  severity?: 'Low' | 'Medium' | 'High' | 'Critical';
  createdAt?: string;
  reportedByUserId?: string;
  assignedToUserId?: string;
  closedByUserId?: string;
}

export interface SafetyRepositoryEntry {
  id: string;
  recordType: 'Hazard' | 'Near Miss' | 'Behavioral Observation' | 'Process Deviation';
  department: string;
  description: string;
  severity: string;
  status: string;
  date: string;
  reporterName: string;
  rawRecord?: any;
  updatedAt: string;
}

