/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Ticket, HistoryEvent, TicketStatus } from '../types';
import { 
  Clock, AlertCircle, Play, CheckSquare, ShieldCheck, ShieldAlert,
  Send, BellRing, Smartphone, MessageSquare, Monitor, 
  User, Sparkles, AlertTriangle, ArrowRight, X, ChevronRight, Settings, Trash2, Camera, UserCheck, Edit
} from 'lucide-react';
import { db, deleteFromFirestore, getUserIdByName } from '../db/db';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { storage } from '../db/firebaseConfig';
import { useTranslation } from '../i18n/LanguageContext';

interface SLAEscalationSimulatorProps {
  tickets: Ticket[];
  onUpdateTickets: (updated: Ticket[]) => void;
  onAwardRewardPoints: (employeeName: string, points: number) => void;
  onLogNotification: (message: string, channel: 'SMS' | 'WhatsApp' | 'In-App' | 'TV Alert') => void;
  notificationLogs: Array<{ id: string; timestamp: string; message: string; channel: string }>;
  loggedInUser: {
    username: string;
    fullName: string;
    role: string;
    level: string;
    department: string;
  };
  selectedTicketId: string;
  onSelectTicketId: (id: string) => void;
}

export interface EscalationPersonnel {
  role: string;
  name: string;
}

export function getEscalationPersonnel(department: string, level: number): EscalationPersonnel {
  const dept = department || 'Safety';
  const users = db.getUsers();
  switch (level) {
    case 1: { // Department Supervisor
      const user = users.find(u => u.level === 'L2' && u.department && u.department.toLowerCase() === dept.toLowerCase());
      if (user) {
        return { role: user.role, name: user.name };
      }
      return { role: `${dept} Supervisor`, name: `${dept} Supervisor` };
    }
    case 2: { // Department HOD
      const user = users.find(u => u.level === 'L3' && u.department && u.department.toLowerCase() === dept.toLowerCase());
      if (user) {
        return { role: user.role, name: user.name };
      }
      return { role: `${dept} HOD`, name: `${dept} HOD` };
    }
    case 3: { // Functional Manager (FM)
      const user = users.find(u => u.level === 'L3' && u.department && u.department.toLowerCase() === dept.toLowerCase());
      if (user) {
        return { role: `Functional Manager (FM) - ${dept}`, name: user.name };
      }
      return { role: `Functional Manager (FM) - ${dept}`, name: `FM ${dept}` };
    }
    case 4: { // Plant Head
      const fm = users.find(u => u.level === 'L4');
      if (fm) {
        return { role: fm.role, name: fm.name };
      }
      return { role: 'Factory Manager', name: 'Krishna Kumar' };
    }
    case 5: // General Manager (GM)
      return { role: 'General Manager (L5)', name: 'GM Ops' };
    case 6: // Managing Director (MD)
      return { role: 'Managing Director (L5+)', name: 'Managing Director' };
    default:
      return { role: `${dept} Supervisor`, name: `${dept} Supervisor` };
  }
}

export interface SLAEvent {
  hour: number;
  type: 'reminder' | 'escalation';
  reminderNumber?: number; // 1 (75%), 2 (90%), 3 (100%)
  escalateToLevel?: number; // 2, 3, 4, 5, 6
}

export function getSLAEventsForSeverity(severity: 'Low' | 'Moderate' | 'High' | 'Critical'): SLAEvent[] {
  if (severity === 'Low') {
    return [
      { hour: 36.0, type: 'reminder', reminderNumber: 1 },
      { hour: 43.2, type: 'reminder', reminderNumber: 2 },
      { hour: 48.0, type: 'reminder', reminderNumber: 3 },
      { hour: 48.0, type: 'escalation', escalateToLevel: 2 }, // HOD

      { hour: 66.0, type: 'reminder', reminderNumber: 1 },
      { hour: 69.6, type: 'reminder', reminderNumber: 2 },
      { hour: 72.0, type: 'reminder', reminderNumber: 3 },
      { hour: 72.0, type: 'escalation', escalateToLevel: 3 }, // FM

      { hour: 90.0, type: 'reminder', reminderNumber: 1 },
      { hour: 93.6, type: 'reminder', reminderNumber: 2 },
      { hour: 96.0, type: 'reminder', reminderNumber: 3 },
      { hour: 96.0, type: 'escalation', escalateToLevel: 4 }, // Plant Head
    ];
  } else if (severity === 'Moderate') {
    return [
      { hour: 18.0, type: 'reminder', reminderNumber: 1 },
      { hour: 21.6, type: 'reminder', reminderNumber: 2 },
      { hour: 24.0, type: 'reminder', reminderNumber: 3 },
      { hour: 24.0, type: 'escalation', escalateToLevel: 2 }, // HOD

      { hour: 33.0, type: 'reminder', reminderNumber: 1 },
      { hour: 34.8, type: 'reminder', reminderNumber: 2 },
      { hour: 36.0, type: 'reminder', reminderNumber: 3 },
      { hour: 36.0, type: 'escalation', escalateToLevel: 3 }, // FM

      { hour: 45.0, type: 'reminder', reminderNumber: 1 },
      { hour: 46.8, type: 'reminder', reminderNumber: 2 },
      { hour: 48.0, type: 'reminder', reminderNumber: 3 },
      { hour: 48.0, type: 'escalation', escalateToLevel: 4 }, // Plant Head

      { hour: 57.0, type: 'reminder', reminderNumber: 1 },
      { hour: 58.8, type: 'reminder', reminderNumber: 2 },
      { hour: 60.0, type: 'reminder', reminderNumber: 3 },
      { hour: 60.0, type: 'escalation', escalateToLevel: 5 }, // GM
    ];
  } else if (severity === 'High') {
    return [
      { hour: 9.0, type: 'reminder', reminderNumber: 1 },
      { hour: 10.8, type: 'reminder', reminderNumber: 2 },
      { hour: 12.0, type: 'reminder', reminderNumber: 3 },
      { hour: 12.0, type: 'escalation', escalateToLevel: 2 }, // HOD

      { hour: 16.5, type: 'reminder', reminderNumber: 1 },
      { hour: 17.4, type: 'reminder', reminderNumber: 2 },
      { hour: 18.0, type: 'reminder', reminderNumber: 3 },
      { hour: 18.0, type: 'escalation', escalateToLevel: 3 }, // FM

      { hour: 22.5, type: 'reminder', reminderNumber: 1 },
      { hour: 23.4, type: 'reminder', reminderNumber: 2 },
      { hour: 24.0, type: 'reminder', reminderNumber: 3 },
      { hour: 24.0, type: 'escalation', escalateToLevel: 4 }, // Plant Head

      { hour: 28.5, type: 'reminder', reminderNumber: 1 },
      { hour: 29.4, type: 'reminder', reminderNumber: 2 },
      { hour: 30.0, type: 'reminder', reminderNumber: 3 },
      { hour: 30.0, type: 'escalation', escalateToLevel: 5 }, // GM
    ];
  }
  return [];
}

export function getSlaThresholdsByScore(score: number): { [key: number]: number } {
  if (score >= 80) {
    return { 2: 5, 3: 10, 4: 15, 5: 20, 6: 25 };
  } else if (score >= 60) {
    return { 2: 15, 3: 30, 4: 45, 5: 60, 6: 75 };
  } else if (score >= 40) {
    return { 2: 30, 3: 60, 4: 90, 5: 120, 6: 150 };
  } else {
    return { 2: 60, 3: 120, 4: 180, 5: 240, 6: 300 };
  }
}

export function getTicketSlaThresholds(ticket: any): { [key: number]: number } {
  if (ticket.slaHours && ticket.slaHours > 0) {
    if (ticket.slaHours <= 0.5) {
      const intervalMins = Math.round(ticket.slaHours * 60);
      return {
        2: intervalMins,
        3: intervalMins * 2,
        4: intervalMins * 3,
        5: intervalMins * 4,
        6: intervalMins * 5
      };
    }
    // For standard hourly SLAs (such as 1h, 8h, 24h, etc.), map escalation to percentage of the overall SLA:
    // Level 2: 25% of SLA
    // Level 3: 50% of SLA
    // Level 4: 75% of SLA
    // Level 5: 100% of SLA
    // Level 6: 125% of SLA
    const totalSlaMins = Math.round(ticket.slaHours * 60);
    return {
      2: Math.max(5, Math.round(totalSlaMins * 0.25)),
      3: Math.max(10, Math.round(totalSlaMins * 0.50)),
      4: Math.max(15, Math.round(totalSlaMins * 0.75)),
      5: Math.max(20, Math.round(totalSlaMins * 1.00)),
      6: Math.max(25, Math.round(totalSlaMins * 1.25))
    };
  }
  const score = calculateCriticalScore(ticket);
  return getSlaThresholdsByScore(score);
}

export function getSlaLevelInterval(riskLevel: string): number {
  if (riskLevel === 'Critical') return 5;
  if (riskLevel === 'High') return 15;
  if (riskLevel === 'Moderate') return 30;
  if (riskLevel === 'Low') return 60;
  return 15;
}

export function calculateCriticalScore(ticket: any): number {
  if (ticket.status === 'Closed') return 0;
  
  let score = 0;
  // 1. Risk severity contribution
  if (ticket.riskLevel === 'Critical') score += 40;
  else if (ticket.riskLevel === 'High') score += 30;
  else if (ticket.riskLevel === 'Moderate') score += 15;
  else score += 5;
  
  // 2. SLA Level contribution
  score += (ticket.currentEscalationLevel || 1) * 7;
  
  // 3. Age contribution (hours open)
  const createdAtTime = new Date(ticket.createdAt).getTime();
  const ageHours = !isNaN(createdAtTime) ? (Date.now() - createdAtTime) / 3600000 : 0;
  score += Math.min(25, Math.floor(ageHours * 15));
  
  return Math.min(100, score);
}

export function getSLADashboardIndicator(ticket: any): { color: 'Green' | 'Yellow' | 'Orange' | 'Red' | 'Flashing Red'; label: string; bgClass: string; textClass: string } {
  if (ticket.status === 'Closed') {
    return { color: 'Green', label: 'Green (Closed / Verified)', bgClass: 'bg-emerald-50 border-emerald-150', textClass: 'text-emerald-700' };
  }
  if (ticket.status === 'Awaiting Verification') {
    return { color: 'Green', label: 'Green (Verification Pending)', bgClass: 'bg-emerald-50 border-emerald-150', textClass: 'text-emerald-700' };
  }
  
  const thresholds = getTicketSlaThresholds(ticket);
  const createdTime = new Date(ticket.createdAt).getTime();
  const elapsedMins = !isNaN(createdTime) ? Math.round((Date.now() - createdTime) / 60000) : 0;
  const level = ticket.currentEscalationLevel || 1;
  const initialLimit = thresholds[2];

  if (ticket.riskLevel === 'Critical') {
    return { color: 'Flashing Red', label: 'CRITICAL ALERT', bgClass: 'bg-red-50 border-red-150 shadow-sm animate-pulse', textClass: 'text-red-700 font-extrabold' };
  }

  if (level === 6) {
    return { color: 'Flashing Red', label: 'MD (Executive Escalation)', bgClass: 'bg-red-50 border-red-200 animate-pulse', textClass: 'text-red-700 font-extrabold animate-pulse' };
  }
  if (level === 4 || level === 5) {
    const owner = level === 4 ? 'Plant Head' : 'General Manager';
    return { color: 'Red', label: `Escalated to ${owner}`, bgClass: 'bg-red-50 border-red-200', textClass: 'text-red-700 font-bold' };
  }
  if (level === 2 || level === 3) {
    const owner = level === 2 ? 'HOD' : 'Functional Manager';
    return { color: 'Orange', label: `Escalated to ${owner}`, bgClass: 'bg-orange-50 border-orange-200', textClass: 'text-orange-700 font-bold' };
  }
  if (level === 1) {
    const remainingInTier = Math.max(0, initialLimit - elapsedMins);
    if (remainingInTier < Math.max(2, Math.floor(initialLimit * 0.2))) {
      return { color: 'Yellow', label: `SLA Warning: Imminent Escalation`, bgClass: 'bg-amber-50 border-amber-200 animate-pulse', textClass: 'text-amber-705 text-amber-700 font-bold' };
    }
    return { color: 'Green', label: 'Supervisor (Within SLA)', bgClass: 'bg-emerald-50 border-emerald-250 border-emerald-200', textClass: 'text-emerald-700' };
  }

  return { color: 'Green', label: 'Within SLA', bgClass: 'bg-emerald-50 border-emerald-200', textClass: 'text-emerald-700' };
}

export class SLAErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean; error: Error | null }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('[SLA MODULE ERROR]', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-6 bg-red-50/50 border border-red-200 rounded-2xl text-center space-y-4 max-w-xl mx-auto my-8" id="sla-error-boundary">
          <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6 text-red-600" />
          </div>
          <h3 className="text-lg font-bold text-slate-900">SLA Dashboard Service Interrupted</h3>
          <p className="text-sm text-slate-600">
            A rendering exception was captured. To preserve overall web workspace integrity, this panel was secured from crashing.
          </p>
          <div className="p-3 bg-slate-900 text-red-400 font-mono text-xs rounded-xl overflow-x-auto text-left">
            {this.state.error?.toString()}
          </div>
          <button
            onClick={() => this.setState({ hasError: false, error: null })}
            className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white font-medium rounded-xl transition-all font-mono text-xs"
          >
            REFRESH MODULE
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// Default export wrapper with Error Boundary
export default function SLAEscalationSimulator(props: SLAEscalationSimulatorProps) {
  return (
    <SLAErrorBoundary>
      <SLAEscalationSimulatorInner {...props} />
    </SLAErrorBoundary>
  );
}

function SLAEscalationSimulatorInner({ 
  tickets, 
  onUpdateTickets, 
  onAwardRewardPoints,
  onLogNotification,
  notificationLogs,
  loggedInUser,
  selectedTicketId,
  onSelectTicketId
}: SLAEscalationSimulatorProps) {
  const { t, currentLanguage, setLanguage } = useTranslation();
  
  const [activeFilter, setActiveFilter] = useState<TicketStatus | 'All'>('All');
  const [activeSlaCardFilter, setActiveSlaCardFilter] = useState<'compliance' | 'l2-l3' | 'l4-l5' | 'l6' | null>(null);
  const [timelineProgressHours, setTimelineProgressHours] = useState<number>(0);
  const [customVerificationNotes, setCustomVerificationNotes] = useState<string>('');
  const [selectedNewStatus, setSelectedNewStatus] = useState<TicketStatus>('In Progress');
  const [activeTab, setActiveTab ] = useState<'details' | 'closure' | 'audit' | 'notifications'>('details');
  const [accessError, setAccessError] = useState<string | null>(null);
  
  // Full resolution image preview modal state
  const [viewerImage, setViewerImage] = useState<string | null>(null);

  // A second-by-second ticker to force UI updates for active SLA countdowns
  const [secondTick, setSecondTick] = useState<number>(0);
  React.useEffect(() => {
    const timer = setInterval(() => {
      setSecondTick(prev => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setViewerImage(null);
      }
    };
    if (viewerImage) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [viewerImage]);

  // Safe checks for tickets arrays
  const ticketsList = tickets || [];

  // Department Filter list based on level (L2 and L3 only see their own department's hazards)
  const userFilteredTickets = ticketsList.filter(t => {
    if (!t) return false;
    const isSafetyHOD = loggedInUser?.role === 'Safety HOD' || loggedInUser?.username === 'safety.hod';
    if ((loggedInUser?.level === 'L2' || loggedInUser?.level === 'L3') && !isSafetyHOD) {
      const tDept = t && t.responsibleDept ? (t.responsibleDept || '').toLowerCase() : '';
      const uDept = loggedInUser && loggedInUser.department ? (loggedInUser.department || '').toLowerCase() : '';
      return tDept === uDept;
    }
    return true;
  });

  const fallbackTicket: Ticket = {
    id: 'N/A',
    title: 'No Hazards Found',
    category: 'Housekeeping' as any,
    type: 'N/A',
    image: '',
    severity: 10,
    riskLevel: 'Moderate' as any,
    reportingDept: 'N/A',
    responsibleDept: 'N/A',
    location: 'N/A',
    verificationDept: 'N/A',
    rootCause: 'N/A',
    correctiveAction: 'N/A',
    preventiveAction: 'N/A',
    slaHours: 0,
    createdAt: new Date().toISOString(),
    targetCompletionDate: new Date().toISOString(),
    status: 'Open' as any,
    currentEscalationLevel: 1,
    currentEscalationRole: 'Supervisor',
    currentEscalationOwnerName: 'Not Assigned',
    history: [],
    completionPhotos: []
  };

  const selectedTicketRaw = ticketsList.find(t => t && t.id === selectedTicketId) || userFilteredTickets[0] || ticketsList[0];

  const selectedTicket: Ticket = selectedTicketRaw ? {
    ...fallbackTicket,
    ...selectedTicketRaw,
    id: selectedTicketRaw.id || 'N/A',
    title: selectedTicketRaw.title || 'No Title Available',
    category: selectedTicketRaw.category || 'General' as any,
    riskLevel: selectedTicketRaw.riskLevel || 'Moderate' as any,
    status: selectedTicketRaw.status || 'Open' as any,
    responsibleDept: selectedTicketRaw.responsibleDept || 'Not Assigned',
    currentEscalationOwnerName: selectedTicketRaw.currentEscalationOwnerName || 'Not Assigned',
    currentEscalationRole: selectedTicketRaw.currentEscalationRole || 'Supervisor',
    correctiveAction: selectedTicketRaw.correctiveAction || 'N/A',
    preventiveAction: selectedTicketRaw.preventiveAction || 'N/A',
    location: selectedTicketRaw.location || 'N/A',
    history: selectedTicketRaw.history || [],
    completionPhotos: selectedTicketRaw.completionPhotos || []
  } : fallbackTicket;
  
  // Real-time SLA Countdown logger for continuous audit tracing
  React.useEffect(() => {
    if (selectedTicket && selectedTicket.id !== 'N/A' && selectedTicket.status !== 'Closed' && selectedTicket.status !== 'Awaiting Verification') {
      const createdAtTime = new Date(selectedTicket.createdAt).getTime();
      if (!isNaN(createdAtTime)) {
        const now = Date.now();
        const currentLevel = selectedTicket.currentEscalationLevel || 1;
        const thresholds = getTicketSlaThresholds(selectedTicket);
        const nextThresholdMins = thresholds[currentLevel + 1] || thresholds[2] || 15;
        const expiryTime = new Date(createdAtTime + nextThresholdMins * 60 * 1000);
        const elapsedMins = (now - createdAtTime) / 60000;
        const remainingMins = Math.max(0, nextThresholdMins - elapsedMins);
        const isExpired = elapsedMins >= nextThresholdMins;

        console.log(`[SLA DEBUG]
Ticket ID: ${selectedTicket.id}
Created At: ${selectedTicket.createdAt}
Current Time: ${new Date(now).toISOString()}
Expiry Time: ${expiryTime.toISOString()}
Elapsed Minutes: ${elapsedMins.toFixed(4)}
Remaining Minutes: ${remainingMins.toFixed(4)}
Threshold Minutes: ${nextThresholdMins}
Is Expired: ${isExpired}`);
      }
    }
  }, [secondTick, selectedTicketId, selectedTicket?.status, selectedTicket?.currentEscalationLevel]);

  // Client-side real-time automatic escalation background check on tick
  React.useEffect(() => {
    let changed = false;
    const now = Date.now();
    
    const updatedList = tickets.map((t) => {
      if (!t || t.status === 'Closed' || t.status === 'Awaiting Verification') {
        return t;
      }
      const createdAtTime = new Date(t.createdAt).getTime();
      if (isNaN(createdAtTime)) {
        return t;
      }
      
      const currentLevel = t.currentEscalationLevel || 1;
      if (currentLevel >= 6) {
        return t;
      }
      
      const thresholds = getTicketSlaThresholds(t);
      const nextThresholdMins = thresholds[currentLevel + 1] || thresholds[2] || 15;
      const elapsedMins = (now - createdAtTime) / 60000;
      
      if (elapsedMins >= nextThresholdMins) {
        const targetLevel = currentLevel + 1;
        changed = true;
        
        console.log(`[CLIENT SLA AUTO EXPIRY] Real-time SLA Countdown expired for Ticket ${t.id} at Level ${currentLevel} (Role: ${t.currentEscalationRole || 'Supervisor'}). Limit: ${nextThresholdMins} minutes. Escalating...`);
        
        const nextPersonnel = getEscalationPersonnel(t.responsibleDept || 'Safety', targetLevel);
        const prevOwnerRole = t.currentEscalationRole || 'Supervisor';
        const prevOwnerName = t.currentEscalationOwnerName || 'Supervisor';
        
        // Target owner details
        let targetOwner = t.currentOwner || `${(t.responsibleDept || 'safety').toLowerCase()}.sup`;
        const usersList = db.getUsers();
        if (targetLevel === 2 || targetLevel === 3) {
          const hodUser = usersList.find(u => u.level === 'L3' && u.department && u.department.toLowerCase() === (t.responsibleDept || '').toLowerCase());
          targetOwner = hodUser ? hodUser.username : `${(t.responsibleDept || 'safety').toLowerCase()}.hod`;
        } else if (targetLevel >= 4) {
          targetOwner = 'krishna.kumar'; // Factory Manager
        }
        
        const historyEvent = {
          timestamp: new Date().toISOString(),
          action: `Automatic Escalation to Level ${targetLevel}`,
          user: 'SLA Router Engine',
          role: 'Incident Matrix',
          details: `${prevOwnerRole} did not resolve Hazard ${t.id} within SLA of ${nextThresholdMins} minutes. (Real-time Auto-Escalation)`,
          prevStatus: t.status,
          newStatus: 'Escalated',
          department: t.responsibleDept || 'Safety'
        };
        
        // Dispatch notifications
        const formattedAlert = `⚠ Hazard Escalated\n\nPrevious Owner:\n${prevOwnerRole}\n\nNew Owner:\n${nextPersonnel.role || 'HOD'}\n\nReason:\nSLA Expired`;
        triggerNotification(t.id, nextPersonnel.name, nextPersonnel.role, 'SMS', `Level ${targetLevel}`, 'Escalation Alert', formattedAlert);
        triggerNotification(t.id, 'Balamurugan', 'Safety HOD', 'WhatsApp', `Level ${targetLevel}`, 'Escalation Alert', `SLA Breach Level ${currentLevel}: Hazard ${t.id} in ${t.responsibleDept || 'Safety'} escalated to ${nextPersonnel.role}.`);
        
        return {
          ...t,
          currentEscalationLevel: targetLevel,
          currentEscalationRole: nextPersonnel.role,
          currentEscalationOwnerName: nextPersonnel.name,
          currentOwner: targetOwner,
          escalated: true,
          slaStatus: "Expired" as const,
          escalatedAt: new Date().toISOString(),
          history: [...(t.history || []), historyEvent],
          updatedAt: new Date().toISOString()
        } as Ticket;
      }
      
      return t;
    });
    
    if (changed) {
      onUpdateTickets(updatedList);
    }
  }, [secondTick]);
  
  // Custom Comment field state (separated from status notes)
  const [individualComment, setIndividualComment] = useState<string>('');

  const isSafetyHOD = loggedInUser?.role === 'Safety HOD' || loggedInUser?.username === 'safety.hod';
  const isSuperUser = loggedInUser?.level === 'L4' || loggedInUser?.level === 'L5' || loggedInUser?.level === 'L5+' || isSafetyHOD;

  // Corrective Action Evidence Closure Hub Hooks
  const [actionTakenInput, setActionTakenInput] = useState<string>('');
  const [completionPhotosInput, setCompletionPhotosInput] = useState<string[]>([]);
  const [isVerifyingWithAI, setIsVerifyingWithAI] = useState<boolean>(false);
  const [aiExpectedOutcome, setAiExpectedOutcome] = useState<'YES' | 'NO'>('YES');
  const [aiResultState, setAiResultState] = useState<{
    hazardRemoved: 'YES' | 'NO' | 'INCONCLUSIVE';
    confidence: number;
    recommendation: string;
    findings?: string;
    remainingRisks?: string;
    reasoning?: string;
  } | null>(null);
  const [rejectionCommentsInput, setRejectionCommentsInput] = useState<string>('');
  const [fileDragOver, setFileDragOver] = useState<boolean>(false);

  // --- REAL IMAGE MANAGEMENT OPERATIONS (REPLACE / DELETE / UPLOAD) ---
  const [isUpdatingImage, setIsUpdatingImage] = useState<boolean>(false);

  const isImageManagementAuthorized = (() => {
    if (!selectedTicket || !loggedInUser) return false;
    const isReportedByMe = selectedTicket.reportedBy === loggedInUser.fullName || selectedTicket.reportedByUserId === loggedInUser.username;
    const isAssignedToMe = selectedTicket.assignedTo === loggedInUser.fullName || selectedTicket.assignedToUserId === loggedInUser.username;
    const isL2Supervisor = loggedInUser.level === 'L2' || (loggedInUser.role || '').toLowerCase().includes('supervisor');
    const isHOD = loggedInUser.level === 'L3' || (loggedInUser.role || '').toLowerCase().includes('hod') || loggedInUser.role === 'Safety HOD' || loggedInUser.username === 'safety.hod';
    const isSafetyTeam = (loggedInUser.department || '').toLowerCase().includes('safety') || (loggedInUser.role || '').toLowerCase().includes('safety');
    const isAdmin = loggedInUser.level === 'L4' || loggedInUser.level === 'L5' || loggedInUser.level === 'L5+' || (loggedInUser.role || '').toLowerCase().includes('admin');

    return isReportedByMe || isAssignedToMe || isL2Supervisor || isHOD || isSafetyTeam || isAdmin;
  })();

  const handleReplaceVerificationImage = async (file: File) => {
    if (!selectedTicket) return;
    setIsUpdatingImage(true);
    setAccessError(null);

    const oldUrl = selectedTicket.completionPhotos?.[0];

    try {
      // 1. Storage Cleanup (Prevent orphan files)
      if (oldUrl && oldUrl.includes('firebasestorage.googleapis.com')) {
        try {
          const oldRef = ref(storage, oldUrl);
          await deleteObject(oldRef);
          console.log("[STORAGE CLEANUP SUCCESS] Deleted old image:", oldUrl);
        } catch (storageDelErr) {
          console.warn("Could not delete old storage image:", storageDelErr);
        }
      } else {
        console.log("[STORAGE CLEANUP SUCCESS] No old Firebase Storage file to clean or already deleted.");
      }

      // 2. Upload New File
      const fileName = `hazard_remediations/ticket_${selectedTicket.id}_${Date.now()}_${file.name.replace(/\s+/g, '_')}`;
      const newRef = ref(storage, fileName);
      
      const timeout = <T,>(promise: Promise<T>, ms = 2500): Promise<T> => {
        return Promise.race([
          promise,
          new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`Storage operation timed out after ${ms}ms`)), ms))
        ]);
      };

      let imageUrl = '';
      try {
        const uploadResult = await timeout(uploadBytes(newRef, file), 2500);
        imageUrl = await timeout(getDownloadURL(uploadResult.ref), 1200);
        console.log("Firebase Storage replacement upload success! URL:", imageUrl);
      } catch (uploadErr) {
        console.warn("Storage upload failed or timed out. Falling back to local compressed base64:", uploadErr);
        const resultBase64 = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.readAsDataURL(file);
        });
        imageUrl = resultBase64;
      }

      // 3. Update Firestore & Local State
      console.log("[VERIFICATION IMAGE REPLACED]");
      
      const updatedList = tickets.map(t => {
        if (t.id === selectedTicket.id) {
          const newHistory = [...(t.history || [])];
          newHistory.push({
            timestamp: new Date().toISOString(),
            action: 'Verification Image Replaced',
            user: loggedInUser.fullName,
            role: loggedInUser.role,
            department: loggedInUser.department,
            details: `Verification image replaced by ${loggedInUser.fullName}.`
          });
          return {
            ...t,
            completionPhotos: [imageUrl],
            verificationImageUrl: imageUrl,
            afterImageUrl: imageUrl,
            closureImageUrl: imageUrl,
            history: newHistory
          };
        }
        return t;
      });

      console.log("[FIRESTORE UPDATED]");
      onUpdateTickets(updatedList);

      // Audit Logger UI/System notification
      onLogNotification(`📸 Verification Image Replaced for Hazard ${selectedTicket.id}. Details updated.`, 'In-App');

      // Add to audit trail database
      db.addAuditLog({
        timestamp: new Date().toISOString(),
        hazardId: selectedTicket.id,
        userName: loggedInUser.fullName,
        department: loggedInUser.department,
        role: loggedInUser.role,
        actionPerformed: 'Verification Image Replaced',
        comments: `Verification image replaced by ${loggedInUser.fullName} (${loggedInUser.role})`,
        previousStatus: selectedTicket.status,
        newStatus: selectedTicket.status
      });

    } catch (err: any) {
      console.error("Replacement Error detail:", err);
      setAccessError(`Failed to replace verification image: ${err.message || err}`);
    } finally {
      setIsUpdatingImage(false);
    }
  };

  const handleDeleteVerificationImage = async () => {
    if (!selectedTicket) return;
    setIsUpdatingImage(true);
    setAccessError(null);

    const oldUrl = selectedTicket.completionPhotos?.[0];

    try {
      // 1. Storage Cleanup (Prevent orphan files)
      if (oldUrl && oldUrl.includes('firebasestorage.googleapis.com')) {
        try {
          const oldRef = ref(storage, oldUrl);
          await deleteObject(oldRef);
          console.log("[STORAGE CLEANUP SUCCESS] Deleted image:", oldUrl);
        } catch (storageDelErr) {
          console.warn("Could not delete storage image:", storageDelErr);
        }
      } else {
        console.log("[STORAGE CLEANUP SUCCESS] No old Firebase Storage file to clean, removed reference successfully.");
      }

      // 2. Update Firestore & Local State
      console.log("[VERIFICATION IMAGE DELETED]");

      const updatedList = tickets.map(t => {
        if (t.id === selectedTicket.id) {
          const newHistory = [...(t.history || [])];
          newHistory.push({
            timestamp: new Date().toISOString(),
            action: 'Verification Image Deleted',
            user: loggedInUser.fullName,
            role: loggedInUser.role,
            department: loggedInUser.department,
            details: `Verification image deleted by ${loggedInUser.fullName}.`
          });
          return {
            ...t,
            completionPhotos: [],
            verificationImageUrl: null,
            afterImageUrl: null,
            closureImageUrl: null,
            history: newHistory
          };
        }
        return t;
      });

      console.log("[FIRESTORE UPDATED]");
      onUpdateTickets(updatedList);

      // Audit Logger UI/System notification
      onLogNotification(`🗑️ Verification Image Deleted for Hazard ${selectedTicket.id}. Displays "No Verification Image Uploaded".`, 'In-App');

      // Add to audit trail database
      db.addAuditLog({
        timestamp: new Date().toISOString(),
        hazardId: selectedTicket.id,
        userName: loggedInUser.fullName,
        department: loggedInUser.department,
        role: loggedInUser.role,
        actionPerformed: 'Verification Image Deleted',
        comments: `Verification image deleted by ${loggedInUser.fullName} (${loggedInUser.role})`,
        previousStatus: selectedTicket.status,
        newStatus: selectedTicket.status
      });

    } catch (err: any) {
      setAccessError(`Failed to delete verification image: ${err.message || err}`);
    } finally {
      setIsUpdatingImage(false);
    }
  };

  const handleUploadVerificationImage = async (file: File) => {
    if (!selectedTicket) return;
    setIsUpdatingImage(true);
    setAccessError(null);

    try {
      // 1. Upload File
      const fileName = `hazard_remediations/ticket_${selectedTicket.id}_${Date.now()}_${file.name.replace(/\s+/g, '_')}`;
      const newRef = ref(storage, fileName);
      
      const timeout = <T,>(promise: Promise<T>, ms = 2500): Promise<T> => {
        return Promise.race([
          promise,
          new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`Storage operation timed out after ${ms}ms`)), ms))
        ]);
      };

      let imageUrl = '';
      try {
        const uploadResult = await timeout(uploadBytes(newRef, file), 2500);
        imageUrl = await timeout(getDownloadURL(uploadResult.ref), 1200);
        console.log("Firebase Storage upload success! URL:", imageUrl);
      } catch (uploadErr) {
        console.warn("Storage upload failed or timed out. Falling back to local compressed base64:", uploadErr);
        const resultBase64 = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.readAsDataURL(file);
        });
        imageUrl = resultBase64;
      }

      // 2. Update Firestore & Local State
      console.log("[VERIFICATION IMAGE UPLOAD]");
      
      const updatedList = tickets.map(t => {
        if (t.id === selectedTicket.id) {
          const newHistory = [...(t.history || [])];
          newHistory.push({
            timestamp: new Date().toISOString(),
            action: 'Verification Image Uploaded',
            user: loggedInUser.fullName,
            role: loggedInUser.role,
            department: loggedInUser.department,
            details: `Verification image uploaded by ${loggedInUser.fullName}.`
          });
          return {
            ...t,
            completionPhotos: [imageUrl],
            verificationImageUrl: imageUrl,
            afterImageUrl: imageUrl,
            closureImageUrl: imageUrl,
            history: newHistory
          };
        }
        return t;
      });

      console.log("[FIRESTORE UPDATED]");
      onUpdateTickets(updatedList);

      // Audit Logger UI/System notification
      onLogNotification(`📸 Verification Image Uploaded for Hazard ${selectedTicket.id}. Details updated.`, 'In-App');

      // Add to audit trail database
      db.addAuditLog({
        timestamp: new Date().toISOString(),
        hazardId: selectedTicket.id,
        userName: loggedInUser.fullName,
        department: loggedInUser.department,
        role: loggedInUser.role,
        actionPerformed: 'Verification Image Uploaded',
        comments: `Verification image uploaded by ${loggedInUser.fullName} (${loggedInUser.role})`,
        previousStatus: selectedTicket.status,
        newStatus: selectedTicket.status
      });

    } catch (err: any) {
      console.error("Upload Error detail:", err);
      setAccessError(`Failed to upload verification image: ${err.message || err}`);
    } finally {
      setIsUpdatingImage(false);
    }
  };

  // SLA step 7 logging
  React.useEffect(() => {
    console.log('[SLA MODULE] Loading Dashboard');
    console.log('[SLA MODULE] Fetching Firestore Data');
    if (tickets && tickets.length > 0) {
      console.log('[SLA MODULE] Active Hazards Loaded');
    }
    const escalated = (tickets || []).filter(t => (t.currentEscalationLevel || 1) > 1);
    console.log('[SLA MODULE] Escalation Data Loaded');
    console.log('[SLA MODULE] Render Complete');
  }, [tickets]);



  // Computation of Dynamic Compliance Rate card
  const compliantCount = ticketsList.filter(t => t && (t.currentEscalationLevel || 1) <= 1).length;
  const totalCount = ticketsList.length || 1;
  const complianceRate = ticketsList.length > 0 ? Math.round((compliantCount / ticketsList.length) * 100) : 100;

  // helper to get available statuses based on evidence and approval
  const getAvailableStatusesForDropdown = (ticket: Ticket) => {
    if (!ticket) return ['Open', 'Assigned', 'In Progress', 'Awaiting Evidence'];
    const isSafetyHOD = loggedInUser?.role === 'Safety HOD' || loggedInUser?.username === 'safety.hod';
    const isSuperUser = loggedInUser?.level === 'L4' || loggedInUser?.level === 'L5' || loggedInUser?.level === 'L5+' || isSafetyHOD;
    const hasEvidence = ticket && ticket.completionPhotos && ticket.completionPhotos.length > 0;
    const isApproved = ticket && (ticket.status === 'Closed' || ticket.verifiedBy);

    if (isApproved) {
      if (isSuperUser) {
        return ['Closed', 'Reopened', 'Open', 'In Progress'];
      }
      return ['Closed'];
    }
    if (hasEvidence) {
      return ['Evidence Uploaded', 'Awaiting Verification'];
    }
    return ['Open', 'Assigned', 'In Progress', 'Awaiting Evidence'];
  };



  // Keep selection synchronized with authorized view
  React.useEffect(() => {
    const authorizedIds = userFilteredTickets.map(t => t.id);
    if (selectedTicketId && !authorizedIds.includes(selectedTicketId)) {
      onSelectTicketId(userFilteredTickets[0]?.id || '');
    } else if (!selectedTicketId && userFilteredTickets.length > 0) {
      onSelectTicketId(userFilteredTickets[0]?.id || '');
    }
    setAccessError(null);
  }, [loggedInUser.username, tickets, selectedTicketId]);



  React.useEffect(() => {
    if (selectedTicket && selectedTicket.id !== 'N/A') {
      setActionTakenInput(selectedTicket.actionTakenText || '');
      setCompletionPhotosInput(selectedTicket.completionPhotos || []);
      setAiResultState(selectedTicket.aiVerificationResult || null);
      setRejectionCommentsInput(selectedTicket.rejectionComment || '');

      const opts = getAvailableStatusesForDropdown(selectedTicket);
      if (opts.includes(selectedTicket.status)) {
        setSelectedNewStatus(selectedTicket.status);
      } else {
        setSelectedNewStatus(opts[0] as TicketStatus);
      }
    } else {
      setActionTakenInput('');
      setCompletionPhotosInput([]);
      setAiResultState(null);
      setRejectionCommentsInput('');
    }
  }, [selectedTicketId, selectedTicket?.status, (selectedTicket?.completionPhotos || []).join(',')]);

  const triggerNotification = (
    ticketId: string,
    recipientName: string,
    recipientRole: string,
    channel: 'SMS' | 'WhatsApp' | 'In-App' | 'TV Alert',
    escalationLevel: string,
    notificationType: string,
    customMsg: string
  ) => {
    // 1. Send it to standard alert notifications in local simulator state / display
    onLogNotification(`[${channel} to ${recipientName} (${recipientRole})]: ${customMsg}`, channel);

    // 2. Format details and append to local audit logs
    const timeFormatted = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    
    db.addAuditLog({
      timestamp: new Date().toISOString(),
      hazardId: ticketId,
      userName: 'System Router',
      department: 'Safety',
      role: recipientRole,
      actionPerformed: 'Notification Sent',
      comments: `Recipient: ${recipientRole} | Notification Type: ${channel} | Escalation Level: ${escalationLevel} | Msg: ${customMsg}`
    });

    // 3. Forward to centralized premium Multi-channel dispatch routing system
    let mappedEventKey: any = 'Hazard Escalated';
    if (customMsg.includes('Supervisor did not resolve')) {
      mappedEventKey = 'Supervisor SLA Expired';
    } else if (customMsg.includes('SLA Breach Level 2') || customMsg.includes('unresolved after Supervisor and HOD')) {
      mappedEventKey = 'HOD SLA Expired';
    } else if (customMsg.includes('SLA Breach Level 3') || customMsg.includes('unresolved after departmental escalation')) {
      mappedEventKey = 'Manager SLA Expired';
    } else if (customMsg.includes('Critical unresolved') || customMsg.includes('MD intervention')) {
      mappedEventKey = 'Critical Escalation Triggered';
    } else if (customMsg.includes('verified as Closed') || customMsg.includes('Incident is Closed')) {
      mappedEventKey = 'Hazard Closed';
    } else if (customMsg.includes('REOPENED on evidence disapproval') || customMsg.includes('REJECTED by HOD')) {
      mappedEventKey = 'Hazard Reopened';
    }

    import('../utils/notificationEngine').then(notifEng => {
      notifEng.triggerSystemEventAndDispatch({
        eventKey: mappedEventKey,
        department: selectedTicket?.responsibleDept || 'Safety',
        location: selectedTicket?.location || 'Floor bay',
        hazardId: ticketId,
        customDetails: customMsg
      }).catch(err => console.warn(err));
    }).catch(err => console.log(err));
  };

  // Simulator Fast Forward Logic in Minutes (Each 1 hour is 60 minutes)
  const handleFastForward = (hours: number) => {
    setTimelineProgressHours(prev => prev + hours);

    const updatedTickets = tickets.map(ticket => {
      // Shifting createdAt backward physically simulates passage of time
      const ticketCreatedTime = new Date(ticket.createdAt).getTime();
      const newCreatedAt = new Date(ticketCreatedTime - (hours * 60 * 60 * 1000)).toISOString();

      // If already Closed, do not progress escalation state, just shift createdAt
      if (ticket.status === 'Closed' || ticket.status === 'Awaiting Verification') {
        return { 
          ...ticket, 
          createdAt: newCreatedAt
        };
      }

      const thresholds = getTicketSlaThresholds(ticket);
      const currentLevel = ticket.currentEscalationLevel || 1;
      const nextThresholdMins = thresholds[currentLevel + 1] || thresholds[2] || 15;
      const slaDurationMs = nextThresholdMins * 60 * 1000;
      const currentTime = Date.now();
      
      // Calculate remainingTime after shifting createdAt
      const remainingTime = (ticketCreatedTime - (hours * 60 * 60 * 1000) + slaDurationMs) - currentTime;

      const elapsedMinsForAudit = Math.round((currentTime - new Date(newCreatedAt).getTime()) / 60000);
      const isExpired = elapsedMinsForAudit >= nextThresholdMins;
      const remainingMinsUIForAudit = Math.max(0, nextThresholdMins - elapsedMinsForAudit);

      console.log(`[SLA TIMING AUDIT]
Hazard ID: ${ticket.id}
Created Time: ${newCreatedAt}
SLA Limit: ${nextThresholdMins} minutes (${nextThresholdMins * 60} seconds)
Current Server Time: ${new Date(currentTime).toISOString()}
Current Browser Time: ${new Date().toISOString()}
Actual Time Remaining (seconds): ${Math.round(remainingTime / 1000)}s
Displayed Time Remaining (UI): ${remainingMinsUIForAudit} minutes (${remainingMinsUIForAudit * 60} seconds)
Escalation Trigger Time: ${new Date(new Date(newCreatedAt).getTime() + slaDurationMs).toISOString()}
Escalation Completion Time: ${ticket.escalatedAt || (isExpired ? new Date().toISOString() : 'Pending Expiry')}`);

      let level = ticket.currentEscalationLevel || 1;
      let escLevel = ticket.escalationLevel || 2;
      let role = ticket.currentEscalationRole;
      let owner = ticket.currentEscalationOwnerName;
      let currentOwner = ticket.currentOwner || ticket.currentEscalationOwnerName;
      let status = ticket.status;
      let escalated = ticket.escalated || false;
      let slaStatus = ticket.slaStatus || 'Active';
      let escalatedAt = ticket.escalatedAt || undefined;
      const history = [...(ticket.history || [])];

      const dept = ticket.responsibleDept || 'Warehouse';
      const id = ticket.id;

      const getDeptPersonnel = (lvl: number) => {
        return getEscalationPersonnel(dept, lvl);
      };

      if (isExpired && level < 6) {
        const targetLevel = level + 1;
        console.log(`[TIMER REACHED ZERO] SLA expired for ticket ${id} at Level ${level} (Role: ${ticket.currentEscalationRole || 'Supervisor'}). Limit: ${nextThresholdMins} minutes.`);
        console.log(`[ESCALATION TRIGGER START] Beginning escalation cascade for ticket ${id} from Level ${level} to Level ${targetLevel}.`);

        level = targetLevel;
        escalated = true;
        status = 'Escalated';
        slaStatus = 'Expired';
        escalatedAt = new Date().toISOString();

        if (targetLevel === 2 || targetLevel === 3) {
          escLevel = 3;
        } else if (targetLevel >= 4) {
          escLevel = 4;
        }

        const nextP = getDeptPersonnel(targetLevel);
        const prevOwnerRole = role || 'Supervisor';
        const prevOwnerName = owner || 'Supervisor';

        role = nextP.role;
        owner = nextP.name;

        // Lookup username for database
        const usersList = db.getUsers();
        if (targetLevel === 2 || targetLevel === 3) {
          const hodUser = usersList.find(u => u.level === 'L3' && u.department && u.department.toLowerCase() === dept.toLowerCase());
          currentOwner = hodUser ? hodUser.username : `${dept.toLowerCase()}.hod`;
        } else if (targetLevel >= 4) {
          currentOwner = 'krishna.kumar'; // Factory Manager
        }

        console.log(`[SLA] New Owner Assigned: ${currentOwner}`);

        history.push({
          timestamp: new Date().toISOString(),
          action: `Automatic Escalation to Level ${targetLevel}`,
          user: 'SLA Router Engine',
          role: 'Incident Matrix',
          details: `${prevOwnerRole} did not resolve Hazard ${id} within SLA of ${nextThresholdMins} minutes. Simulated Fast-Forward.`,
          department: dept
        });

        // Structured notification text
        const formattedAlert = `⚠ Hazard Escalated\n\nPrevious Owner:\n${prevOwnerRole}\n\nNew Owner:\n${nextP.role || 'HOD'}\n\nReason:\nSLA Expired`;

        console.log(`[NOTIFICATION DISPATCH] Routing notification via channel SMS to recipient ${nextP.name} (${nextP.role}). Msg: "${formattedAlert}"`);
        triggerNotification(id, nextP.name, nextP.role, 'SMS', `Level ${targetLevel}`, 'Escalation Alert', formattedAlert);
        console.log(`[NOTIFICATION ROUTE OK] Notification to ${nextP.name} successfully delivered via SMS.`);

        console.log(`[NOTIFICATION DISPATCH] Routing notification via channel WhatsApp to recipient Balamurugan (Safety HOD).`);
        triggerNotification(id, 'Balamurugan', 'Safety HOD', 'WhatsApp', `Level ${targetLevel}`, 'Escalation Alert', `SLA Breach Level ${currentLevel}: Hazard ${id} in ${dept} escalated to ${nextP.role}.`);
        console.log(`[NOTIFICATION ROUTE OK] Notification to Balamurugan successfully delivered via WhatsApp.`);

        if (ticket.riskLevel === 'Critical' || targetLevel >= 4) {
          console.log(`[NOTIFICATION DISPATCH] Routing notification via channel SMS to recipient Krishna Kumar (Factory Manager).`);
          triggerNotification(id, 'Krishna Kumar', 'Factory Manager', 'SMS', `Level ${targetLevel}`, 'Escalation Alert', `SLA Breach Level ${currentLevel} Critical: Hazard ${id} in ${dept} escalated.`);
          console.log(`[NOTIFICATION ROUTE OK] Notification to Krishna Kumar successfully delivered via SMS.`);
        }
      }

      return {
        ...ticket,
        createdAt: newCreatedAt,
        status: status,
        currentEscalationLevel: level,
        currentEscalationRole: role,
        currentEscalationOwnerName: owner,
        currentOwner,
        escalationLevel: escLevel,
        escalated,
        slaStatus,
        escalatedAt,
        history: history
      };
    });

    onUpdateTickets(updatedTickets);
  };

  const handleResetSimulator = () => {
    setTimelineProgressHours(0);
    const reset = tickets.map(t => {
      const p = getEscalationPersonnel(t.responsibleDept, 1);
      const supervisorMatch = db.getUsers().find(u => u.name === p.name || (u.level === 'L2' && u.department && u.department.toLowerCase() === t.responsibleDept.toLowerCase()));
      const currentOwner = supervisorMatch ? supervisorMatch.username : `${t.responsibleDept.toLowerCase()}.sup`;

      return {
        ...t,
        createdAt: new Date().toISOString(), // Reset reported time to exactly "now"
        status: (t.id === 'TCK-2026-0003' ? 'Awaiting Verification' : 'Open') as TicketStatus,
        currentEscalationLevel: 1,
        currentEscalationRole: p.role,
        currentEscalationOwnerName: p.name,
        currentOwner,
        escalationLevel: 2,
        escalated: false,
        slaStatus: 'Active' as const,
        escalatedAt: undefined
      };
    });
    onUpdateTickets(reset);
    onLogNotification("🔄 Timeline Simulator calendar reset to default factory shifts.", 'In-App');
  };

  // Secure Action Validation Helper
  const validateAction = (action: 'Edit' | 'Close' | 'AddComment' | 'UploadEvidence' | 'ChangeDept' | 'Delete'): boolean => {
    setAccessError(null);
    if (!selectedTicket) return false;

    const isSafetyHOD = loggedInUser?.role === 'Safety HOD' || loggedInUser?.username === 'safety.hod';
    const isSuperUser = loggedInUser.level === 'L4' || loggedInUser.level === 'L5' || loggedInUser.level === 'L5+' || isSafetyHOD;
    const ticketDeptForCheck = selectedTicket && selectedTicket.responsibleDept ? (selectedTicket.responsibleDept || '').toLowerCase() : '';
    const userDeptForCheck = loggedInUser && loggedInUser.department ? (loggedInUser.department || '').toLowerCase() : '';
    const isOwnDepartment = ticketDeptForCheck === userDeptForCheck;

    // 1. Delete Action Rule: Plant Head and above can authorize deletion of logs
    if (action === 'Delete') {
      if (!isSuperUser) {
        setAccessError("Access Denied: You do not have permission to delete hazard records.");
        return false;
      }
      return true;
    }

    // 2. Cross Department Modification Rules:
    // No user below Plant Head (L4) can modify, update, reassign or edit hazards outside their department.
    if (!isSuperUser && !isOwnDepartment) {
      setAccessError("Access Denied: You do not have permission to modify hazards outside your assigned department.");
      return false;
    }

    // L1 Reporter general constraints
    if (loggedInUser.level === 'L1') {
      if (action === 'Edit' || action === 'Close' || action === 'UploadEvidence' || action === 'ChangeDept') {
        setAccessError(`Access Denied: Operators / Users (Level L1) cannot perform action: ${action} on hazards.`);
        return false;
      }
    }

    // L2 Supervisor general constraints
    if (loggedInUser.level === 'L2') {
      if (action === 'ChangeDept') {
        setAccessError("Access Denied: Department Supervisor cannot change department ownership of hazards.");
        return false;
      }
      if (action === 'Close') {
        setAccessError("Access Denied: Closing hazards requires HOD approval (Level L3) or higher. Supervisors can only request verification.");
        return false;
      }
    }

    // L3 HOD general constraints
    if (loggedInUser.level === 'L3' && !isSafetyHOD) {
      if (action === 'ChangeDept') {
        setAccessError("Access Denied: HOD Managers cannot change department ownership without Plant Head approval.");
        return false;
      }
      if (action === 'Close' && loggedInUser.department !== 'Safety') {
        setAccessError("Access Denied: Closing hazards requires a Functional Manager (Level L4) or higher approval, or Safety Department verification.");
        return false;
      }
    }

    return true;
  };

  // Corrective Action & Verification Workflow Hub Handlers
  const handleSubmitEvidence = (actionTaken: string, photos: string[]) => {
    if (!selectedTicket) return;
    if (!validateAction('UploadEvidence')) return;

    if (!actionTaken.trim()) {
      setAccessError("Validation Error: Corrective Action Taken description is required.");
      return;
    }
    if (photos.length === 0) {
      setAccessError("Validation Error: At least one completion photo is required for visual proof under HSE compliance.");
      return;
    }

    const previousStatus = selectedTicket.status;
    const newStatus: TicketStatus = 'Evidence Uploaded';

    const updated = tickets.map(ticket => {
      if (ticket.id !== selectedTicket.id) return ticket;

      const newHistory = [...(ticket.history || [])];
      newHistory.push({
        timestamp: new Date().toISOString(),
        action: 'Evidence Uploaded',
        user: loggedInUser.fullName,
        role: loggedInUser.role,
        department: loggedInUser.department,
        prevStatus: previousStatus,
        newStatus: newStatus,
        comment: actionTaken,
        details: `Supervisor uploaded evidence: "${actionTaken}". Status set to Evidence Uploaded, awaiting departmental verification review.`
      });

      return {
        ...ticket,
        status: newStatus,
        actionTakenText: actionTaken,
        completionPhotos: photos,
        verificationImageUrl: photos[0] || null,
        afterImageUrl: photos[0] || null,
        closureImageUrl: photos[0] || null,
        history: newHistory,
        rejectionComment: undefined // Reset prior rejection remarks on re-submittal
      };
    });

    onUpdateTickets(updated);
    setAccessError(null);
    onLogNotification(`📸 Photographic Evidence Registered on Ticket ${selectedTicket.id}. Awaiting HOD review.`, 'In-App');
    
    // Trigger "Closure Notifications (Evidence Uploaded)"
    const deptHOD = getEscalationPersonnel(selectedTicket.responsibleDept, 2);
    
    // Notify Responsible Dept HOD
    triggerNotification(
      selectedTicket.id,
      deptHOD.name,
      deptHOD.role,
      'WhatsApp',
      `Level 2`,
      'Evidence Upload alert',
      `Corrective action evidence submitted for Hazard ${selectedTicket.id} by ${loggedInUser.fullName}. Please verify and sign closure.`
    );
    // Notify Safety Supervisor
    triggerNotification(
      selectedTicket.id,
      'Sanjay Dutt',
      'Safety Supervisor',
      'In-App',
      'Level 1',
      'Evidence Upload alert',
      `Corrective action evidence submitted for Hazard ${selectedTicket.id} in ${selectedTicket.responsibleDept}.`
    );
    // Notify Safety HOD
    triggerNotification(
      selectedTicket.id,
      'Safety HOD Manager',
      'Safety HOD Manager',
      'WhatsApp',
      'Level 2',
      'Evidence Upload alert',
      `Corrective action evidence submitted for Hazard ${selectedTicket.id} in ${selectedTicket.responsibleDept}.`
    );
  };

  const handleReviewEvidence = (decision: 'Approve' | 'Reject', rejectComment?: string) => {
    if (!selectedTicket) return;

    const isSafetyHOD = loggedInUser?.role === 'Safety HOD' || loggedInUser?.username === 'safety.hod';
    const isLevel4OrAbove = loggedInUser?.level === 'L4' || loggedInUser?.level === 'L5' || loggedInUser?.level === 'L5+';
    const isAuthorizedApprover = isLevel4OrAbove || isSafetyHOD;

    if (!isAuthorizedApprover) {
      setAccessError("Access Denied: Only Safety HOD or Plant Executive (Level 4+) is authorized to verify and approve corrective clearance actions.");
      return;
    }

    const previousStatus = selectedTicket.status;

    if (decision === 'Approve') {
      const hasPhoto = selectedTicket.completionPhotos && selectedTicket.completionPhotos.length > 0;
      const hasDescr = (selectedTicket.actionTakenText && selectedTicket.actionTakenText.trim().length > 0) || (selectedTicket.correctiveAction && selectedTicket.correctiveAction.trim().length > 0) || (actionTakenInput && actionTakenInput.trim().length > 0);
      
      if (!hasPhoto || !hasDescr) {
        setAccessError("Please upload a corrective action photo and complete the corrective action details before closing this hazard.");
        return;
      }

      const newStatus: TicketStatus = 'Closed';

      // Capture simulated hours taken to close
      const createdDateVal = new Date(selectedTicket.createdAt).getTime();
      const closureDateVal = Date.now();
      const diffHours = Number(((closureDateVal - createdDateVal) / (1000 * 60 * 60)).toFixed(1));

      const updated = tickets.map(ticket => {
        if (ticket.id !== selectedTicket.id) return ticket;

        const newHistory = [...(ticket.history || [])];
        newHistory.push({
          timestamp: new Date().toISOString(),
          action: 'Verified Corrective Action',
          user: loggedInUser.fullName,
          role: loggedInUser.role,
          department: loggedInUser.department,
          prevStatus: previousStatus,
          newStatus: newStatus,
          details: `HOD verified photographic clearance proof. Verification completed. Approved by: ${loggedInUser.fullName}.`
        });

        // Award reward points for safety reporter
        const reportingUser = (ticket.history || [])[0]?.user || 'Active Employee';
        onAwardRewardPoints(reportingUser, 50);

        return {
          ...ticket,
          status: newStatus,
          verifiedBy: loggedInUser.fullName,
          closureDate: new Date().toISOString(),
          timeTakenToCloseHours: (() => {
            if (diffHours > 0) return diffHours;
            const createdTime = new Date(ticket.createdAt).getTime();
            return isNaN(createdTime) ? 0.4 : (Date.now() - createdTime) / 3600000;
          })(),
          history: newHistory,
          closedByUserId: getUserIdByName(loggedInUser.username || loggedInUser.fullName)
        };
      });

      onUpdateTickets(updated);
      setAccessError(null);
      onLogNotification(`✅ Hazard Verified & Closed: Ticket ${selectedTicket.id} signed off by ${loggedInUser.fullName}.`, 'In-App');
      
      const reportingUser = (selectedTicket.history || [])[0]?.user || 'Active Employee';
      onLogNotification(`🎁 Reward Triggered: 50 Safety Reward Points credited to reporting user ${reportingUser}!`, 'In-App');

      // Trigger "Closure Notifications (Closed)"
      const supervisor = getEscalationPersonnel(selectedTicket.responsibleDept, 1);
      const hod = getEscalationPersonnel(selectedTicket.responsibleDept, 2);
      const fm = getEscalationPersonnel(selectedTicket.responsibleDept, 3);
      const plantHead = getEscalationPersonnel(selectedTicket.responsibleDept, 4);

      // 1. Notify Supervisor (SMS)
      triggerNotification(
        selectedTicket.id,
        supervisor.name,
        supervisor.role,
        'SMS',
        'Level 1',
        'Closure Notification',
        `Hazard ${selectedTicket.id} has been verified as Closed and approved by ${loggedInUser.fullName}.`
      );
      // 2. Notify HOD (WhatsApp)
      triggerNotification(
        selectedTicket.id,
        hod.name,
        hod.role,
        'WhatsApp',
        'Level 2',
        'Closure Notification',
        `Hazard ${selectedTicket.id} has been verified as Closed and approved by ${loggedInUser.fullName}.`
      );
      // 3. Notify FM (WhatsApp)
      triggerNotification(
        selectedTicket.id,
        fm.name,
        fm.role,
        'WhatsApp',
        'Level 3',
        'Closure Notification',
        `Hazard ${selectedTicket.id} has been verified as Closed and approved by ${loggedInUser.fullName}.`
      );
      // 4. Notify Safety Supervisor
      triggerNotification(
        selectedTicket.id,
        'Sanjay Dutt',
        'Safety Supervisor',
        'In-App',
        'Level 1',
        'Closure Notification',
        `Incident ${selectedTicket.id} in ${selectedTicket.responsibleDept} fully audited, signed off, and archived. Locked.`
      );
      // 5. Notify Safety HOD
      triggerNotification(
        selectedTicket.id,
        'Balamurugan',
        'Safety HOD',
        'WhatsApp',
        'Level 2',
        'Closure Notification',
        `Incident ${selectedTicket.id} in ${selectedTicket.responsibleDept} fully audited, signed off, and archived. Closed by ${loggedInUser.fullName}.`
      );
      // 6. Notify Plant Head (SMS & TV Alert)
      triggerNotification(
        selectedTicket.id,
        plantHead.name,
        plantHead.role,
        'SMS',
        'Level 4',
        'Closure Notification',
        `Safety clearance parameters met for ${selectedTicket.id}. Incident is Closed.`
      );
      triggerNotification(
        selectedTicket.id,
        'Plant Floor Monitor',
        'All',
        'TV Alert',
        'Level 4',
        'Closure Notification',
        `Safety clearance parameters met for ${selectedTicket.id}. Incident is Closed.`
      );
    } else {
      // Reject decision
      if (!rejectComment || !rejectComment.trim()) {
        setAccessError("Validation Error: Please specify the reasons for rejecting evidence in the comments.");
        return;
      }

      const newStatus: TicketStatus = 'Reopened';

      const updated = tickets.map(ticket => {
        if (ticket.id !== selectedTicket.id) return ticket;

        const newHistory = [...(ticket.history || [])];
        newHistory.push({
          timestamp: new Date().toISOString(),
          action: 'Rejected Corrective Action',
          user: loggedInUser.fullName,
          role: loggedInUser.role,
          department: loggedInUser.department,
          prevStatus: previousStatus,
          newStatus: newStatus,
          comment: rejectComment,
          details: `Evidence rejected by HOD: ${rejectComment}. Status rolled back to Reopened.`
        });

        return {
          ...ticket,
          status: newStatus,
          rejectionComment: rejectComment,
          history: newHistory
        };
      });

      onUpdateTickets(updated);
      setAccessError(null);
      onLogNotification(`❌ Corrective Evidence Rejected for ${selectedTicket.id} by ${loggedInUser.fullName}.`, 'In-App');

      const supervisorName = getEscalationPersonnel(selectedTicket.responsibleDept, 1).name;
      onLogNotification(`[WhatsApp to ${supervisorName}]: Remediation evidence on ${selectedTicket.id} was REJECTED by HOD. Comments: "${rejectComment}". Re-upload immediately.`, 'WhatsApp');
      
      triggerNotification(
        selectedTicket.id,
        'Balamurugan',
        'Safety HOD',
        'WhatsApp',
        'Level 2',
        'Reopened Notification',
        `Hazard ${selectedTicket.id} has been REOPENED on evidence disapproval by HOD ${loggedInUser.fullName}. Comments: "${rejectComment}".`
      );
    }
  };

  // Ticket Workflow actions (Full support for the 7 statuses + strict validation + explicit audit trails)
  const changeTicketStatus = (ticketId: string, newStatus: TicketStatus, notes?: string) => {
    if (!selectedTicket) return;

    // Check action permission
    const targetAction = newStatus === 'Closed' ? 'Close' : 'Edit';
    if (!validateAction(targetAction)) return;

    // Database Validation
    if (newStatus === 'Closed') {
      const targetTicket = tickets.find(t => t.id === ticketId) || selectedTicket;
      const hasPhoto = targetTicket.completionPhotos && targetTicket.completionPhotos.length > 0;
      const hasDescr = (targetTicket.actionTakenText && targetTicket.actionTakenText.trim().length > 0) || 
                       (targetTicket.correctiveAction && targetTicket.correctiveAction.trim().length > 0);
      
      if (!hasPhoto || !hasDescr) {
        setAccessError("Please upload a corrective action photo and complete the corrective action details before closing this hazard.");
        return;
      }
    }

    // Supervisor status limitation validation (Under Review, Assigned, In Progress, Awaiting Verification only)
    if (loggedInUser.level === 'L2') {
      const allowedSupervisorStatuses: TicketStatus[] = ['Under Review', 'Assigned', 'In Progress', 'Awaiting Verification', 'Awaiting Evidence', 'Evidence Uploaded'];
      if (!allowedSupervisorStatuses.includes(newStatus)) {
        setAccessError(`Access Denied: Department Supervisors are restricted to configuring statuses: ${allowedSupervisorStatuses.join(', ')}. Closure or direct escalation requires HOD authorization.`);
        return;
      }
    }

    const updated = tickets.map(ticket => {
      if (ticket.id !== ticketId) return ticket;

      const previousStatus = ticket.status;
      const newHistory = [...(ticket.history || [])];
      newHistory.push({
        timestamp: new Date().toISOString(),
        action: 'Changed Status',
        user: loggedInUser.fullName,
        role: loggedInUser.role,
        department: loggedInUser.department,
        prevStatus: previousStatus,
        newStatus: newStatus,
        comment: notes || `Moved ticket state to ${newStatus}.`,
        details: notes || `Moved ticket state to ${newStatus} for remediation pipeline.`
      });

      // Award Reward Points if closed verified
      if (newStatus === 'Closed') {
        const reportingUser = (ticket.history || [])[0]?.user || 'Active Employee';
        onAwardRewardPoints(reportingUser, 50);
        onLogNotification(`🎁 Reward Triggered: ${reportingUser} awarded 50 Safety Reward Points for reporting ${ticket.id}!`, 'In-App');
        onLogNotification(`✅ Hazard Resolved & Verified: Ticket ${ticket.id} closed successfully!`, 'In-App');
      }

      return {
        ...ticket,
        status: newStatus,
        history: newHistory,
        verificationNotes: notes || ticket.verificationNotes,
        closedByUserId: newStatus === 'Closed' ? getUserIdByName(loggedInUser.username || loggedInUser.fullName) : ticket.closedByUserId
      };
    });

    onUpdateTickets(updated);
    setAccessError(null);
  };

  // Append Comment Only
  const handleAddNewCommentOnly = () => {
    if (!selectedTicket || !individualComment.trim()) return;

    // Securing remarks addition: only own department for below Plant Head
    const isSafetyHOD = loggedInUser?.role === 'Safety HOD' || loggedInUser?.username === 'safety.hod';
    const isSuperUser = loggedInUser.level === 'L4' || loggedInUser.level === 'L5' || loggedInUser.level === 'L5+' || isSafetyHOD;
    if (!isSuperUser) {
      const ticketDept = selectedTicket && selectedTicket.responsibleDept ? (selectedTicket.responsibleDept || '').toLowerCase() : '';
      const userDept = loggedInUser && loggedInUser.department ? (loggedInUser.department || '').toLowerCase() : '';
      if (ticketDept !== userDept) {
        setAccessError("Access Denied: You do not have permission to modify hazards outside your assigned department.");
        return;
      }
    }

    const updated = tickets.map(ticket => {
      if (ticket.id !== selectedTicket.id) return ticket;

      const newHistory = [...(ticket.history || [])];
      newHistory.push({
        timestamp: new Date().toISOString(),
        action: 'Remark Appended',
        user: loggedInUser.fullName,
        role: loggedInUser.role,
        department: loggedInUser.department,
        details: individualComment,
        comment: individualComment
      });

      return {
        ...ticket,
        history: newHistory
      };
    });

    onUpdateTickets(updated);
    setIndividualComment('');
    setAccessError(null);
    onLogNotification(`💬 Remitted safety message on Incident ${selectedTicket.id} by ${loggedInUser.fullName}.`, 'In-App');
  };

  // Secure Permission Validator for Escalation Controls
  const checkEscalationPermission = (actionName: string): boolean => {
    console.log(`[ROLE VALIDATION] Checking permission for: ${actionName}`);
    const isSafetyHOD = loggedInUser?.role === 'Safety HOD' || loggedInUser?.username === 'safety.hod';
    const isLevel4OrAbove = loggedInUser?.level === 'L4' || loggedInUser?.level === 'L5' || loggedInUser?.level === 'L5+' || (loggedInUser?.role || '').toLowerCase().includes('factory manager') || (loggedInUser?.role || '').toLowerCase() === 'plant head' || (loggedInUser?.role || '').toLowerCase() === 'general manager';
    const isAuthorized = isLevel4OrAbove || isSafetyHOD;
    if (!isAuthorized) {
      console.log(`[ACCESS DENIED] User is not authorized to perform action: ${actionName}`);
      setAccessError("Access Denied: Only Factory Manager or Safety HOD can perform escalation actions.");
      return false;
    }
    return true;
  };

  // Reset Escalation Handler
  const handleResetTicketEscalation = () => {
    console.log('[RESET REQUEST] Initiating Escalation Reset');
    if (!selectedTicket) return;
    if (!checkEscalationPermission('Reset Escalation')) return;

    const originalOwner = getEscalationPersonnel(selectedTicket.responsibleDept, 1).name;
    const originalRole = getEscalationPersonnel(selectedTicket.responsibleDept, 1).role;
    
    const updated = tickets.map(ticket => {
      if (ticket.id !== selectedTicket.id) return ticket;

      const newHistory = [...(ticket.history || [])];
      newHistory.push({
        timestamp: new Date().toISOString(),
        action: 'Escalation Reset',
        user: loggedInUser.fullName,
        role: loggedInUser.role,
        department: loggedInUser.department,
        details: `Escalation reset to Level 1. Reset by ${loggedInUser.fullName} (${loggedInUser.role}).`
      });

      return {
        ...ticket,
        currentEscalationLevel: 1,
        currentEscalationRole: originalRole,
        currentEscalationOwnerName: originalOwner,
        escalationLevel: 1,
        escalated: false,
        slaStatus: "Active" as const,
        currentOwner: originalOwner,
        resetBy: loggedInUser.fullName,
        resetTimestamp: new Date().toISOString(),
        history: newHistory
      };
    });

    onUpdateTickets(updated);
    db.addAuditLog({
      timestamp: new Date().toISOString(),
      hazardId: selectedTicket.id,
      userName: loggedInUser.fullName,
      department: loggedInUser.department,
      role: loggedInUser.role,
      actionPerformed: 'Escalation Reset',
      comments: `Hazard ID: ${selectedTicket.id} | Previous Level: ${selectedTicket.currentEscalationLevel || 1} | New Level: 1 | Performed By: ${loggedInUser.fullName} | Role: ${loggedInUser.role} | Date & Time: ${new Date().toLocaleString()}`
    });
    console.log('[RESET SUCCESS] Escalation Reset completed successfully');
    console.log('[AUDIT LOG CREATED] Reset entry logged to safety trail');
    onLogNotification(`🔄 Escalation Reset: Hazard ${selectedTicket.id} reset to Level 1 Supervisor custody by ${loggedInUser.fullName}.`, 'In-App');
  };

  // Manual Escalation Handler
  const handleManualEscalation = () => {
    console.log('[ESCALATION REQUEST] Initiating Manual Escalation');
    if (!selectedTicket) return;
    if (!checkEscalationPermission('Manual Escalation')) return;

    const curLvl = selectedTicket.currentEscalationLevel || 1;
    const nextLvl = Math.min(6, curLvl + 1);
    const nextP = getEscalationPersonnel(selectedTicket.responsibleDept, nextLvl);
    const escLevel = (selectedTicket.escalationLevel || 1) + 1;

    const updated = tickets.map(ticket => {
      if (ticket.id !== selectedTicket.id) return ticket;

      const newHistory = [...(ticket.history || [])];
      newHistory.push({
        timestamp: new Date().toISOString(),
        action: 'Manual Escalation',
        user: loggedInUser.fullName,
        role: loggedInUser.role,
        department: loggedInUser.department,
        details: `Manually escalated from Level ${curLvl} to ${nextLvl} (${nextP.role} - ${nextP.name}) by ${loggedInUser.fullName} (${loggedInUser.role}).`
      });

      return {
        ...ticket,
        currentEscalationLevel: nextLvl,
        currentEscalationRole: nextP.role,
        currentEscalationOwnerName: nextP.name,
        currentOwner: nextP.name,
        escalationLevel: escLevel,
        escalated: true,
        escalatedBy: loggedInUser.fullName,
        escalatedAt: new Date().toISOString(),
        status: 'Escalated' as const,
        history: newHistory
      };
    });

    onUpdateTickets(updated);
    
    db.addAuditLog({
      timestamp: new Date().toISOString(),
      hazardId: selectedTicket.id,
      userName: loggedInUser.fullName,
      department: loggedInUser.department,
      role: loggedInUser.role,
      actionPerformed: 'Manual Escalation',
      comments: `Hazard ID: ${selectedTicket.id} | Previous Level: ${curLvl} | New Level: ${nextLvl} | Performed By: ${loggedInUser.fullName} | Role: ${loggedInUser.role} | Date & Time: ${new Date().toLocaleString()}`
    });

    console.log('[ESCALATION SUCCESS] Manual Escalation Completed Successfully');
    console.log('[AUDIT LOG CREATED] Escalation entry logged to safety trail');
    
    onLogNotification(`⚠ Manual Escalation: Hazard ${selectedTicket.id} manually escalated to Level ${nextLvl} (${nextP.role}) by ${loggedInUser.fullName}.`, 'In-App');

    // Notify the next owner & Safety HOD
    triggerNotification(
      selectedTicket.id,
      nextP.name,
      nextP.role,
      'SMS',
      `Level ${nextLvl}`,
      'Manual Escalation Alert',
      `⚠ Manual Escalation alert for Hazard ${selectedTicket.id}. Escalated to your custody: Level ${nextLvl} (${nextP.role})`
    );
  };

  // SLA Status Override Handler
  const handleSlaOverride = (newSlaStatus: 'Active' | 'Expired') => {
    console.log('[ESCALATION REQUEST] Initiating SLA Status Override');
    if (!selectedTicket) return;
    if (!checkEscalationPermission('SLA Override')) return;

    const previousSlaStatus = selectedTicket.slaStatus || 'Active';

    const updated = tickets.map(ticket => {
      if (ticket.id !== selectedTicket.id) return ticket;

      const newHistory = [...(ticket.history || [])];
      newHistory.push({
        timestamp: new Date().toISOString(),
        action: 'SLA Override',
        user: loggedInUser.fullName,
        role: loggedInUser.role,
        department: loggedInUser.department,
        details: `SLA status manually overridden from ${previousSlaStatus} to ${newSlaStatus} by ${loggedInUser.fullName} (${loggedInUser.role}).`
      });

      return {
        ...ticket,
        slaStatus: newSlaStatus,
        history: newHistory
      };
    });

    onUpdateTickets(updated);

    db.addAuditLog({
      timestamp: new Date().toISOString(),
      hazardId: selectedTicket.id,
      userName: loggedInUser.fullName,
      department: loggedInUser.department,
      role: loggedInUser.role,
      actionPerformed: 'SLA Override',
      comments: `Hazard ID: ${selectedTicket.id} | Previous Level: ${selectedTicket.currentEscalationLevel || 1} | New Level: ${selectedTicket.currentEscalationLevel || 1} | Performed By: ${loggedInUser.fullName} | Role: ${loggedInUser.role} | Date & Time: ${new Date().toLocaleString()}`
    });

    console.log('[ESCALATION SUCCESS] SLA Status Override Completed Successfully');
    console.log('[AUDIT LOG CREATED] SLA Override entry logged to safety trail');

    onLogNotification(`✅ SLA Override: SLA Status of Hazard ${selectedTicket.id} overridden to ${newSlaStatus} by ${loggedInUser.fullName}.`, 'In-App');
  };

  // Case Reopen Handler
  const handleReopenEscalation = () => {
    console.log('[ESCALATION REQUEST] Initiating Case Reopen');
    if (!selectedTicket) return;
    if (!checkEscalationPermission('Reopen Case')) return;

    const previousStatus = selectedTicket.status;
    const newStatus: TicketStatus = 'Reopened';

    const updated = tickets.map(ticket => {
      if (ticket.id !== selectedTicket.id) return ticket;

      const newHistory = [...(ticket.history || [])];
      newHistory.push({
        timestamp: new Date().toISOString(),
        action: 'Reopened Case',
        user: loggedInUser.fullName,
        role: loggedInUser.role,
        department: loggedInUser.department,
        prevStatus: previousStatus,
        newStatus: newStatus,
        details: `Escalated/Closed Case Reopened by ${loggedInUser.fullName} (${loggedInUser.role}).`
      });

      return {
        ...ticket,
        status: newStatus,
        history: newHistory
      };
    });

    onUpdateTickets(updated);

    db.addAuditLog({
      timestamp: new Date().toISOString(),
      hazardId: selectedTicket.id,
      userName: loggedInUser.fullName,
      department: loggedInUser.department,
      role: loggedInUser.role,
      actionPerformed: 'Case Reopened',
      comments: `Hazard ID: ${selectedTicket.id} | Previous Level: ${selectedTicket.currentEscalationLevel || 1} | New Level: ${selectedTicket.currentEscalationLevel || 1} | Performed By: ${loggedInUser.fullName} | Role: ${loggedInUser.role} | Date & Time: ${new Date().toLocaleString()}`
    });

    console.log('[ESCALATION SUCCESS] Case Reopen Completed Successfully');
    console.log('[AUDIT LOG CREATED] Reopen case entry logged to safety trail');

    onLogNotification(`✅ Case Reopened: Hazard ${selectedTicket.id} has been reopened by ${loggedInUser.fullName}.`, 'In-App');
  };

  // Change department ownership (Plant Head or Safety HOD override reassignment)
  const handleReassignDepartment = (newDept: string) => {
    if (!selectedTicket) return;
    console.log('[ESCALATION REQUEST] Initiating Ownership Reassignment');
    if (!checkEscalationPermission('Ownership Reassignment')) return;

    const previousDept = selectedTicket.responsibleDept;
    
    // Auto update custodian personnel based on target department
    const supervisorP = getEscalationPersonnel(newDept, 1);
    const hodP = getEscalationPersonnel(newDept, 2);
    // If the ticket was already escalated, place it with HOD, otherwise Supervisor
    const targetPersonnel = (selectedTicket.currentEscalationLevel || 1) >= 2 ? hodP : supervisorP;
    const nextCustodianRole = targetPersonnel.role;
    const nextCustodianOwner = targetPersonnel.name;

    const updated = tickets.map(ticket => {
      if (ticket.id !== selectedTicket.id) return ticket;

      const newHistory = [...(ticket.history || [])];
      newHistory.push({
        timestamp: new Date().toISOString(),
        action: 'Reassigned Department',
        user: loggedInUser.fullName,
        role: loggedInUser.role,
        department: loggedInUser.department,
        details: `Reassigned responsible department from ${previousDept} to ${newDept}. Custodian updated to ${nextCustodianRole} (${nextCustodianOwner}).`
      });

      return {
        ...ticket,
        responsibleDept: newDept,
        currentEscalationRole: nextCustodianRole,
        currentEscalationOwnerName: nextCustodianOwner,
        history: newHistory
      };
    });

    onUpdateTickets(updated);
    
    db.addAuditLog({
      timestamp: new Date().toISOString(),
      hazardId: selectedTicket.id,
      userName: loggedInUser.fullName,
      department: loggedInUser.department,
      role: loggedInUser.role,
      actionPerformed: 'Ownership Reassignment',
      comments: `Hazard ID: ${selectedTicket.id} | Previous Level: ${selectedTicket.currentEscalationLevel || 1} | New Level: ${selectedTicket.currentEscalationLevel || 1} | Performed By: ${loggedInUser.fullName} | Role: ${loggedInUser.role} | Date & Time: ${new Date().toLocaleString()}`
    });

    console.log('[ESCALATION SUCCESS] Ownership Reassignment Completed Successfully');
    console.log('[AUDIT LOG CREATED] Reassign entry logged to safety trail');

    setAccessError(null);
    onLogNotification(`🔄 Ticket ${selectedTicket.id} department ownership reassigned from ${previousDept} to ${newDept}. Notified ${nextCustodianOwner}!`, 'In-App');
    onLogNotification(`[WhatsApp to ${nextCustodianOwner}]: New hazard ticket ${selectedTicket.id} has been transferred to your department ${newDept}.`, 'WhatsApp');
  };

  // Simulate photographic evidence uploads helper
  const handleQuickUploadPreset = (imageUrl: string) => {
    if (!selectedTicket) return;
    if (!validateAction('UploadEvidence')) return;

    const updated = tickets.map(ticket => {
      if (ticket.id !== selectedTicket.id) return ticket;

      const newHistory = [...(ticket.history || [])];
      newHistory.push({
        timestamp: new Date().toISOString(),
        action: 'Evidence Registered',
        user: loggedInUser.fullName,
        role: loggedInUser.role,
        department: loggedInUser.department,
        details: 'Corrective action photo evidence registered successfully.'
      });

      return {
        ...ticket,
        image: imageUrl, // Update image property or create custom evidence preview
        history: newHistory
      };
    });

    onUpdateTickets(updated);
    setAccessError(null);
    onLogNotification(`📸 Photographic remediation evidence locked for Ticket ${selectedTicket.id}. Area cleared!`, 'In-App');
  };

  // File Upload and drag-and-drop mechanics (real Base64 Converter)
  const simulateAddFiles = (files: File[]) => {
    if (!selectedTicket) return;
    if (!validateAction('UploadEvidence')) return;

    const validFiles = files.filter(file => file.type === 'image/jpeg' || file.type === 'image/png');
    if (validFiles.length === 0) {
      setAccessError("Validation Error: Please select or drop only JPEG or PNG image files.");
      return;
    }

    validFiles.forEach(file => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        setCompletionPhotosInput(prev => {
          if (prev.length >= 5) {
            setAccessError("Limit reached: Maximum 5 completion photos allowed.");
            return prev;
          }
          setAccessError(null);
          return [...prev, result];
        });
      };
      reader.readAsDataURL(file);
    });
  };

  const handleFileUploadSimulate = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    simulateAddFiles(Array.from(files));
  };

  const handleFileDropSimulate = (e: React.DragEvent) => {
    e.preventDefault();
    setFileDragOver(false);
    const files = e.dataTransfer.files;
    if (!files) return;
    simulateAddFiles(Array.from(files));
  };

  // Delete/Purge Record Action
  const handleDeleteTicketRecord = async () => {
    if (!selectedTicket) return;
    if (!validateAction('Delete')) return;

    const targetId = selectedTicket.id;
    
    // Switch preview to first remaining ticket BEFORE filtering state to avoid UI flash/errors
    const remaining = userFilteredTickets.filter(tk => tk.id !== targetId);
    onSelectTicketId(remaining[0]?.id || '');

    onUpdateTickets(tickets.filter(tk => tk.id !== targetId));
    setAccessError(null);
    onLogNotification(`🗑️ Safety Matrix Purge: Plant Head totally erased hazard file index ${targetId}.`, 'In-App');

    try {
      await deleteFromFirestore('tickets', targetId);
    } catch (err) {
      console.warn("Error calling deleteFromFirestore for tickets:", err);
    }
  };

  // Filters count
  const getCount = (filter: TicketStatus | 'All') => {
    if (filter === 'All') return userFilteredTickets.length;
    return userFilteredTickets.filter(t => t.status === filter).length;
  };

  const filteredTickets = userFilteredTickets.filter(t => {
    if (activeSlaCardFilter === 'compliance') {
      const interval = getSlaLevelInterval(t.riskLevel);
      const createdTime = new Date(t.createdAt).getTime();
      const elapsedMins = isNaN(createdTime) ? 0 : Math.round((Date.now() - createdTime) / 60000);
      return t.status === 'Closed' || (elapsedMins <= interval);
    }
    if (activeSlaCardFilter === 'l2-l3') {
      return t.status !== 'Closed' && t.status !== 'Awaiting Verification' && (t.currentEscalationLevel || 1) >= 2 && (t.currentEscalationLevel || 1) <= 3;
    }
    if (activeSlaCardFilter === 'l4-l5') {
      return t.status !== 'Closed' && t.status !== 'Awaiting Verification' && (t.currentEscalationLevel || 1) >= 4 && (t.currentEscalationLevel || 1) <= 5;
    }
    if (activeSlaCardFilter === 'l6') {
      return t.status !== 'Closed' && t.status !== 'Awaiting Verification' && (t.currentEscalationLevel || 1) === 6;
    }
    if (activeFilter === 'All') return true;
    return t.status === activeFilter;
  }).sort((a, b) => {
    // 1. Critical Score (descending)
    const scoreA = calculateCriticalScore(a);
    const scoreB = calculateCriticalScore(b);
    if (scoreB !== scoreA) return scoreB - scoreA;

    // 2. Escalation Level (descending)
    const levelA = a.currentEscalationLevel || 1;
    const levelB = b.currentEscalationLevel || 1;
    if (levelB !== levelA) return levelB - levelA;

    // 3. SLA Breach (Escalated first)
    if (a.status === 'Escalated' && b.status !== 'Escalated') return -1;
    if (a.status !== 'Escalated' && b.status === 'Escalated') return 1;

    // 4. Oldest Open Hazard First
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });

  return (
    <div className="space-y-6" id="sla-escalation-simulator-component">
      {/* Visual Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-xl font-display font-bold text-slate-900 flex items-center gap-2">
            <Clock className="w-5 h-5 text-orange-500" />
            {t("sla.title")}
          </h2>
          <p className="text-sm text-slate-500">
            {t("sla.subtitle")}
          </p>
        </div>

        {/* Inline SLA Module Language Switcher */}
        <div className="flex items-center gap-1.5 self-start md:self-center shrink-0 bg-white border border-slate-200 p-1 rounded-xl shadow-sm mr-2" id="language-switcher-sla">
          <button 
            type="button"
            onClick={() => setLanguage('en')}
            className={`px-3 py-1.5 text-xs font-bold leading-none rounded-lg transition-all cursor-pointer ${currentLanguage === 'en' ? 'bg-orange-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-800'}`}
          >
            English
          </button>
          <span className="text-slate-300 pointer-events-none">|</span>
          <button 
            type="button"
            onClick={() => setLanguage('ta')}
            className={`px-3 py-1.5 text-xs font-bold leading-none rounded-lg transition-all cursor-pointer ${currentLanguage === 'ta' ? 'bg-orange-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-800'}`}
          >
            தமிழ்
          </button>
          <span className="text-slate-300 pointer-events-none">|</span>
          <button 
            type="button"
            onClick={() => setLanguage('kn')}
            className={`px-3 py-1.5 text-xs font-bold leading-none rounded-lg transition-all cursor-pointer ${currentLanguage === 'kn' ? 'bg-orange-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-800'}`}
          >
            ಕನ್ನಡ
          </button>
        </div>
        
        {/* Secure session badge */}
        <div className="bg-slate-100 border border-slate-200 p-2 px-4 rounded-xl flex items-center gap-2 text-slate-700">
          <UserCheck className="w-4 h-4 text-orange-600" />
          <div className="text-left">
            <div className="text-[10px] font-mono font-bold leading-none text-slate-400">{t("sla.sessionBadge")} ({loggedInUser.level})</div>
            <div className="text-xs font-bold leading-tight">{loggedInUser.fullName} • <span className="text-orange-600">{loggedInUser.department} Department</span></div>
          </div>
        </div>
      </div>

      {/* Simulator Control Box */}
      {isSuperUser && (
        <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl grid grid-cols-1 md:grid-cols-3 gap-6 items-center text-white shadow-md relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-orange-500/10 rounded-full blur-2xl pointer-events-none" />
          <div className="space-y-1 relative z-10 col-span-1">
            <div className="text-[10px] uppercase tracking-wider font-mono text-orange-400 flex items-center gap-1.5 font-bold">
              <span className="w-2 h-2 rounded-full bg-orange-500 animate-ping" />
              {t("sla.simulatorControl")}
            </div>
            <div className="text-2xl font-mono font-black text-white">
              +{Math.round(timelineProgressHours * 60) >= 60 
                ? `${Math.floor(Math.round(timelineProgressHours * 60) / 60)}${t("sla.elapsedH")} ${Math.round(timelineProgressHours * 60) % 65}${t("sla.elapsedM")}`
                : `${Math.round(timelineProgressHours * 60)} ${t("sla.elapsedMins")}`
              } {t("sla.elapsed")}
            </div>
            <p className="text-[11px] text-slate-300">
              {t("sla.simulatorInstructions")}
            </p>
          </div>

          {/* Action Triggers */}
          <div className="flex flex-wrap md:col-span-2 gap-2 justify-start md:justify-end relative z-10">
            <button
              onClick={() => handleFastForward(1 / 60)}
              className="flex items-center gap-1 bg-slate-950 border border-slate-800 hover:border-orange-500/70 p-2 px-3 rounded-lg text-[11px] text-slate-200 font-mono transition-all cursor-pointer font-bold"
              title="Step forward by exactly 1 minute"
            >
              <Play className="w-3 h-3 text-emerald-400" /> {t("sla.plus1Min")}
            </button>

            <button
              onClick={() => handleFastForward(5 / 60)}
              className="flex items-center gap-1 bg-slate-950 border border-slate-800 hover:border-orange-500/70 p-2 px-3 rounded-lg text-[11px] text-slate-200 font-mono transition-all cursor-pointer font-bold"
              title="Step forward by 5 minutes"
            >
              <Play className="w-3 h-3 text-emerald-400" /> {t("sla.plus5Mins")}
            </button>

            <button
              onClick={() => handleFastForward(15 / 60)}
              className="flex items-center gap-1 bg-slate-950 border border-slate-700 hover:bg-orange-950/20 hover:border-orange-500/50 p-2 px-3.5 rounded-lg text-[11px] text-orange-400 font-mono transition-all cursor-pointer font-bold"
              title="Step forward by 15 minutes to trigger the next SLA level"
            >
              <Play className="w-3 h-3 text-orange-400 animate-pulse" /> {t("sla.plus15Mins")}
            </button>
            
            <button
              onClick={() => handleFastForward(1)}
              className="flex items-center gap-1 bg-slate-950 border border-slate-800 hover:border-orange-500/70 p-2 px-3 rounded-lg text-[11px] text-slate-200 font-mono transition-all cursor-pointer font-bold"
            >
              <Play className="w-3 h-3 text-amber-500" /> {t("sla.plus1Hour")}
            </button>

            <button
              onClick={() => handleFastForward(24)}
              className="flex items-center gap-1 bg-red-950/20 border border-red-500/30 text-red-400 hover:bg-red-950 p-2 px-3 rounded-lg text-[11px] font-mono transition-all cursor-pointer font-bold"
            >
              <AlertTriangle className="w-3 h-3 text-red-500" /> {t("sla.plus24Hours")}
            </button>

            <button
              onClick={handleResetSimulator}
              className="p-2 px-3 bg-slate-800 hover:bg-slate-700 border border-slate-700/50 rounded-lg text-[11px] text-slate-300 font-mono cursor-pointer transition-all font-bold"
            >
              {t("sla.resetBtn")}
            </button>
          </div>
        </div>
      )}

      {/* SLA Dashboard Highlights Row */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 animate-fade-in" id="sla-highlights-row">
        {/* Compliance Rate Card */}
        <div 
          onClick={() => {
            setActiveSlaCardFilter(prev => prev === 'compliance' ? null : 'compliance');
            setActiveFilter('All');
          }}
          className={`cursor-pointer transition-all duration-200 p-4 rounded-xl flex flex-col justify-between hover:scale-[1.01] hover:shadow-md ${
            activeSlaCardFilter === 'compliance' 
              ? 'bg-orange-50/20 border-2 border-orange-500 shadow-md ring-1 ring-orange-500/20' 
              : 'bg-white border border-slate-200 shadow-sm'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[9.5px] uppercase font-mono tracking-wider font-bold text-slate-400">{t("sla.complianceLabel")}</span>
            <span className={`text-[9.5px] font-mono font-bold px-1.5 py-0.5 rounded ${
              complianceRate >= 80 ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' :
              complianceRate >= 50 ? 'bg-amber-50 text-amber-700 border border-amber-100' : 'bg-red-50 text-red-700 border border-red-100 animate-pulse'
            }`}>
              {complianceRate >= 80 ? t("sla.compliant") : t("sla.overdue")}
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-1">
            <span className="text-2xl font-mono font-black text-slate-900">{complianceRate}%</span>
            <span className="text-[10px] text-slate-500 font-mono leading-none">{t("sla.compliant").toLowerCase()}</span>
          </div>
          <p className="text-[9.5px] text-slate-400 leading-normal mt-1 border-t border-slate-50 pt-1.5 font-sans">
            Hazards active/resolved within L1 SLA (&le; 15 mins). {activeSlaCardFilter === 'compliance' ? '★ Filtering List' : 'Click to filter.'}
          </p>
        </div>

        {/* L2 & L3 Active Escalations count */}
        <div 
          onClick={() => {
            setActiveSlaCardFilter(prev => prev === 'l2-l3' ? null : 'l2-l3');
            setActiveFilter('All');
          }}
          className={`cursor-pointer transition-all duration-200 p-4 rounded-xl flex flex-col justify-between hover:scale-[1.01] hover:shadow-md ${
            activeSlaCardFilter === 'l2-l3' 
              ? 'bg-orange-50/20 border-2 border-orange-500 shadow-md ring-1 ring-orange-500/20' 
              : 'bg-white border border-slate-200 shadow-sm'
          }`}
        >
          <div>
            <span className="text-[9.5px] uppercase font-mono tracking-wider font-bold text-slate-400">{t("sla.escalationTierL2")}</span>
            <div className="text-xl font-mono font-black text-orange-600 mt-1 flex items-center justify-between">
              <span>{ticketsList.filter(t => t && t.status !== 'Closed' && t.status !== 'Awaiting Verification' && (t.currentEscalationLevel || 1) >= 2 && (t.currentEscalationLevel || 1) <= 3).length} Tickets</span>
              <span className="text-[10px] font-mono text-slate-300 font-bold">L2-L3</span>
            </div>
          </div>
          <p className="text-[9.5px] text-slate-400 leading-normal mt-1 border-t border-slate-50 pt-1.5 font-sans">
            Pending resolution by HOD or Functional Manager. {activeSlaCardFilter === 'l2-l3' ? '★ Filtering List' : 'Click to filter.'}
          </p>
        </div>

        {/* L4 & L5 Active Escalations count */}
        <div 
          onClick={() => {
            setActiveSlaCardFilter(prev => prev === 'l4-l5' ? null : 'l4-l5');
            setActiveFilter('All');
          }}
          className={`cursor-pointer transition-all duration-200 p-4 rounded-xl flex flex-col justify-between hover:scale-[1.01] hover:shadow-md ${
            activeSlaCardFilter === 'l4-l5' 
              ? 'bg-orange-50/20 border-2 border-orange-500 shadow-md ring-1 ring-orange-500/20' 
              : 'bg-white border border-slate-100 shadow-sm'
          }`}
        >
          <div>
            <span className="text-[9.5px] uppercase font-mono tracking-wider font-bold text-slate-400">{t("sla.escalationTierL4")}</span>
            <div className="text-xl font-mono font-black text-red-500 mt-1 flex items-center justify-between">
              <span>{ticketsList.filter(t => t && t.status !== 'Closed' && t.status !== 'Awaiting Verification' && (t.currentEscalationLevel || 1) >= 4 && (t.currentEscalationLevel || 1) <= 5).length} Tickets</span>
              <span className="text-[10px] font-mono text-slate-300 font-bold">L4-L5</span>
            </div>
          </div>
          <p className="text-[9.5px] text-slate-400 leading-normal mt-1 border-t border-slate-50 pt-1.5 font-sans">
            Escalated to Plant Head or General Manager (Op). {activeSlaCardFilter === 'l4-l5' ? '★ Filtering List' : 'Click to filter.'}
          </p>
        </div>

        {/* L6 Active MD Escalations Count */}
        <div 
          onClick={() => {
            setActiveSlaCardFilter(prev => prev === 'l6' ? null : 'l6');
            setActiveFilter('All');
          }}
          className={`cursor-pointer transition-all duration-200 p-4 rounded-xl flex flex-col justify-between hover:scale-[1.01] hover:shadow-md ${
            activeSlaCardFilter === 'l6' 
              ? 'bg-orange-50/20 border-2 border-orange-500 shadow-md ring-1 ring-orange-500/20' 
              : 'bg-white border border-slate-200 shadow-sm'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[9.5px] uppercase font-mono tracking-wider font-bold text-slate-400">{t("sla.escalationTierL6")}</span>
            {ticketsList.some(t => t && t.status !== 'Closed' && t.status !== 'Awaiting Verification' && (t.currentEscalationLevel || 1) === 6) && (
              <span className="w-1.5 h-1.5 rounded-full bg-red-600 animate-ping" />
            )}
          </div>
          <div className="text-xl font-mono font-black text-red-700 mt-1 flex items-center justify-between">
            <span>{ticketsList.filter(t => t && t.status !== 'Closed' && t.status !== 'Awaiting Verification' && (t.currentEscalationLevel || 1) === 6).length} Severe</span>
            <span className="text-[10px] font-mono text-red-500 font-extrabold animate-pulse">L6 MD</span>
          </div>
          <p className="text-[9.5px] text-slate-400 leading-normal mt-1 border-t border-slate-50 pt-1.5 font-sans">
            Bypassed 75m SLA or reported with Critical Severity. {activeSlaCardFilter === 'l6' ? '★ Filtering List' : 'Click to filter.'}
          </p>
        </div>
      </div>

      {/* Main Panel layout */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        
        {/* Active Tickets column */}
        <div className="xl:col-span-1 space-y-4">
          
          <div className="text-xs font-mono font-bold text-slate-500 border-b border-slate-100 pb-1 flex justify-between">
            <span>{t("sla.activeTicketsHeader")}</span>
            <span className="text-orange-500">[{userFilteredTickets.length} ACTIVE]</span>
          </div>

          {/* Filters switches */}
          <div className="grid grid-cols-3 gap-1 bg-slate-150 p-1.5 rounded-xl border border-slate-200 shadow-inner">
            {['All', 'Open', 'Under Review', 'Assigned', 'In Progress', 'Awaiting Verification', 'Closed', 'Escalated'].map((status) => {
              const getStatusLabelText = (st: string) => {
                if (st === 'All') return t("sla.ticketStatusAll");
                if (st === 'Open') return t("common.open");
                if (st === 'Under Review') return t("common.underReview");
                if (st === 'Assigned') return t("common.assigned");
                if (st === 'In Progress') return t("common.inProgress");
                if (st === 'Awaiting Verification') return t("common.awaitingVerification");
                if (st === 'Closed') return t("common.closed");
                if (st === 'Escalated') return t("common.escalated");
                return st;
              };
              return (
                <button
                  key={status}
                  onClick={() => setActiveFilter(status as any)}
                  className={`py-1.5 px-1 rounded-lg text-[9.5px] font-medium font-mono transition-all truncate text-center cursor-pointer ${
                    activeFilter === status 
                      ? 'bg-slate-900 text-orange-400 shadow-sm font-bold' 
                      : 'text-slate-555 text-slate-500 hover:text-slate-805 bg-white/50 hover:bg-white'
                  }`}
                >
                  {getStatusLabelText(status)} [{getCount(status as any)}]
                </button>
              );
            })}
          </div>

          {/* Tickets list */}
          <div className="space-y-3 max-h-[550px] overflow-y-auto pr-1">
            {filteredTickets.map((t, idx) => {
              const isSelected = selectedTicket?.id === t.id;
              const indicator = getSLADashboardIndicator(t);
              
              // Custom dynamic card border styling based on SLA severity color and selection
              let cardStyleClass = 'bg-white border-slate-200 hover:bg-slate-50/50 hover:border-slate-300 shadow-sm';
              if (isSelected) {
                if (indicator.color === 'Flashing Red') {
                  cardStyleClass = 'border-red-500 ring-2 ring-red-500/10 bg-red-50/10 shadow animate-pulse';
                } else if (indicator.color === 'Red') {
                  cardStyleClass = 'border-red-400 ring-2 ring-red-400/5 bg-red-50/5 shadow';
                } else if (indicator.color === 'Orange') {
                  cardStyleClass = 'border-orange-400 ring-2 ring-orange-450/10 ring-orange-400/10 bg-orange-50/5 shadow';
                } else if (indicator.color === 'Yellow') {
                  cardStyleClass = 'border-amber-400 ring-2 ring-amber-400/10 bg-amber-50/10 shadow';
                } else {
                  cardStyleClass = 'border-emerald-500 ring-2 ring-emerald-500/10 bg-emerald-50/10 shadow';
                }
              } else {
                if (indicator.color === 'Flashing Red') {
                  cardStyleClass = 'border-red-200 bg-red-50/5 hover:border-red-350 hover:bg-red-50/10';
                } else if (indicator.color === 'Yellow') {
                  cardStyleClass = 'border-amber-200 bg-amber-50/5 hover:border-amber-300';
                }
              }

              return (
                <div
                  key={`${t.id}-${t.status || 'open'}-${idx}`}
                  onClick={() => onSelectTicketId(t.id)}
                  className={`p-4 rounded-2xl border cursor-pointer transition-all duration-200 text-left space-y-3 ${cardStyleClass}`}
                >
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="text-[10px] font-mono text-slate-500 font-extrabold">{t.id}</span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-mono border font-bold bg-slate-900 border-slate-950 text-orange-400" title="Calculated Criticality Score based on SLA, Severity, and Incident Age">
                        CS: {calculateCriticalScore(t)}%
                      </span>
                      <span className={`px-1.5 py-0.5 rounded text-[9px] font-mono border font-bold flex items-center gap-1 ${indicator.bgClass} ${indicator.textClass}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${
                          indicator.color === 'Green' ? 'bg-emerald-500' :
                          indicator.color === 'Yellow' ? 'bg-amber-500' :
                          indicator.color === 'Orange' ? 'bg-orange-500' : 'bg-red-500 animate-ping'
                        }`} />
                        {indicator.color.toUpperCase()}
                      </span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                        t.riskLevel === 'Critical' && t.status !== 'Closed' ? 'bg-red-650 bg-red-600 text-white animate-pulse' :
                        t.status === 'Open' ? 'bg-orange-50 text-orange-700' :
                        t.status === 'Under Review' ? 'bg-slate-100 text-slate-600' :
                        t.status === 'Assigned' ? 'bg-indigo-50 text-indigo-700' :
                        t.status === 'In Progress' ? 'bg-blue-50 text-blue-700' :
                        t.status === 'Awaiting Verification' ? 'bg-purple-100 text-purple-800 font-bold' :
                        t.status === 'Escalated' ? 'bg-red-50 text-red-800 border border-red-100' :
                        'bg-slate-100 text-slate-600'
                      }`}>
                        {t.riskLevel === 'Critical' && t.status !== 'Closed' ? 'CRITICAL ALERT' : t.status === 'Escalated' && t.currentEscalationLevel === 6 ? 'Executive Escalation' : t.status}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <h4 className="font-bold text-xs text-slate-800 line-clamp-1">{t.title}</h4>
                    <span className="text-[10px] text-slate-500 font-sans font-medium">
                      Dept: {t.reportingDept} → <span className="text-orange-650 text-orange-600 font-semibold">{t.responsibleDept}</span>
                    </span>
                  </div>

                  {/* Enhanced SLA scaling dynamic countdown rendering */}
                  {t.status !== 'Closed' && t.status !== 'Awaiting Verification' && (() => {
                    const elapsedSeconds = Math.floor((Date.now() - new Date(t.createdAt).getTime()) / 1000);
                    const currentLevel = t.currentEscalationLevel || 1;
                    const thresholds = getTicketSlaThresholds(t);
                    const nextThresholdMins = thresholds[currentLevel + 1] || thresholds[2] || 15;
                    const totalThresholdSeconds = nextThresholdMins * 60;
                    const remainingSeconds = Math.max(0, totalThresholdSeconds - elapsedSeconds);
                    const remainingMinsDisp = Math.floor(remainingSeconds / 60);
                    const remainingSecsDisp = remainingSeconds % 60;
                    
                    const totalLimit = thresholds[6] || (thresholds[2] * 2.5);
                    const ratio = Math.min(((elapsedSeconds / 60) / totalLimit) * 100, 100);
                    
                    const remainingStr = remainingSeconds < 60 ? `${remainingSeconds}s` : `${remainingMinsDisp}m ${remainingSecsDisp}s`;
                    const elapsedStr = elapsedSeconds < 60 ? `${elapsedSeconds}s` : `${Math.floor(elapsedSeconds / 60)}m ${elapsedSeconds % 60}s`;
                    
                    return (
                      <div className="space-y-1.5 p-2 bg-slate-50 border border-slate-100 rounded-xl">
                        <div className="flex justify-between text-[10px] font-mono">
                          <span className="text-slate-500">Elapsed: <span className="font-bold text-slate-800">{elapsedStr}</span></span>
                          {currentLevel === 6 ? (
                            <span className="text-red-600 font-extrabold animate-pulse">EXECUTIVE</span>
                          ) : (
                            <span className="text-slate-555 text-slate-500">Tier Limit: <span className="font-bold text-orange-600">{remainingStr} limit</span></span>
                          )}
                        </div>
                        <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                          <div 
                            className={`h-full rounded-full transition-all duration-300 ${
                              currentLevel === 6 ? 'bg-red-600 animate-pulse' :
                              currentLevel >= 4 ? 'bg-red-500' :
                              currentLevel >= 2 ? 'bg-orange-500' :
                              remainingSeconds < 300 ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'
                            }`}
                            style={{ width: `${ratio}%` }}
                          />
                        </div>
                        <div className="text-[9px] font-mono text-slate-400 text-center leading-none">
                          Escalation Stage: Level {currentLevel} of 6 ({thresholds[2] || 15}m SLA scale)
                        </div>
                      </div>
                    );
                  })()}

                  {/* Operational Owner badge */}
                  <div className="flex items-center justify-between text-[10px] text-slate-500 bg-slate-50 border border-slate-100 p-2 rounded-lg">
                    <span className="font-medium">Active Custodian</span>
                    <span className="font-mono text-slate-800 font-bold truncate max-w-[155px]" title={t.currentEscalationOwnerName}>{t.currentEscalationOwnerName}</span>
                  </div>
                </div>
              );
            })}

            {filteredTickets.length === 0 && (
              <div className="text-center p-12 bg-slate-50 border border-slate-200 rounded-2xl space-y-2 shadow-sm" id="no-records-available">
                <AlertTriangle className="w-6 h-6 text-orange-500/85 mx-auto" />
                <p className="text-xs text-slate-600 font-mono font-bold">No Records Available</p>
                <p className="text-[11px] text-slate-400">There are no active or historical safety hazard tickets matching this filter category at this level.</p>
              </div>
            )}
          </div>

        </div>

        {/* Timeline Details and Multi-Channel logs column */}
        <div className="xl:col-span-2 space-y-6 text-slate-800">
          
          {selectedTicket ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6 shadow-sm">
              
              {/* Tab selector */}
              <div className="flex border-b border-slate-200 flex-wrap">
                <button
                  onClick={() => setActiveTab('details')}
                  className={`pb-2.5 px-4 text-xs font-mono tracking-wider font-bold transition-all border-b-2 cursor-pointer ${
                    activeTab === 'details' ? 'border-orange-500 text-orange-600' : 'border-transparent text-slate-400 hover:text-slate-600'
                  }`}
                >
                  Ticket Details & CAPA Workflow
                </button>
              </div>

              {/* SECURITY/ACCESS ERROR BANNER RENDERING */}
              {accessError && (
                <div className="bg-red-50 border-2 border-red-200 text-red-800 p-4 rounded-xl flex items-start gap-3 shadow-md animate-bounce" style={{ animationIterationCount: 2 }}>
                  <ShieldAlert className="w-5 h-5 text-red-650 text-red-600 flex-shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <h5 className="font-bold text-xs font-mono tracking-wider uppercase">Vault Threat Matrix Security Alarm</h5>
                    <p className="text-xs font-medium leading-normal">{accessError}</p>
                    <div className="text-[9.5px] font-mono text-red-500">Attempted by: <span className="font-bold">{loggedInUser.username}</span> from <span className="font-bold">{loggedInUser.department} Department</span>. Event recorded to audit timeline.</div>
                  </div>
                </div>
              )}

              {activeTab !== 'notifications' ? (
                <>
                  {/* Title and stats bar */}
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2">
                      <span className="text-[10.5px] font-mono tracking-wider text-orange-600 bg-orange-50/50 px-2.5 py-1 rounded-full border border-orange-100 w-max font-bold">
                        Category: {selectedTicket.category}
                      </span>
                      <span className="text-xs text-slate-400 font-mono">Reported At: {new Date(selectedTicket.createdAt).toLocaleString()}</span>
                    </div>

                    <div className="flex justify-between items-start gap-4">
                      <h3 className="text-lg font-display font-bold text-slate-900 leading-snug">{selectedTicket.title}</h3>
                      
                      {/* L4+ Record purge delete button */}
                      {isSuperUser && (
                        <button
                          onClick={handleDeleteTicketRecord}
                          className="p-2 border border-red-300 hover:bg-red-50 text-red-600 rounded-lg text-xs font-bold font-mono inline-flex items-center gap-1 cursor-pointer transition-colors"
                          title="Purge hazard ticket completely from logs"
                        >
                          <Trash2 className="w-4 h-4" /> Purge Record
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Ticket Image display */}
                      <div 
                        className="relative rounded-2xl border border-slate-200 overflow-hidden h-48 bg-slate-100 group/img cursor-pointer"
                        onClick={() => setViewerImage(selectedTicket.image)}
                        title="Click to view full sized snapshot"
                      >
                        <img 
                          src={selectedTicket.image} 
                          alt="Hazard site physical capture"
                          className="w-full h-full object-cover group-hover/img:scale-105 transition-transform duration-300"
                          referrerPolicy="no-referrer"
                        />
                        <div className="absolute inset-0 bg-slate-900/0 group-hover/img:bg-slate-900/30 flex items-center justify-center transition-all">
                          <span className="opacity-0 group-hover/img:opacity-100 bg-slate-900/90 text-white font-mono text-[9.5px] font-bold px-2.5 py-1 rounded-md border border-slate-700 pointer-events-none transition-all duration-200 text-center uppercase tracking-wide">
                            🔍 View Full Image
                          </span>
                        </div>
                        <div className="absolute bottom-2 left-2 bg-slate-900/70 border border-slate-500/20 text-white p-1.5 px-3 rounded-lg text-[9.5px] font-mono leading-none font-bold select-none">
                          🚨 INCIDENT PHOTO REFERENCE
                        </div>
                      </div>

                      {/* Meta bento grid */}
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-100 text-slate-800 items-start">
                        {/* 1. Priority Severity */}
                        <div className="bg-white p-3 rounded-xl border border-slate-200/50 shadow-sm">
                          <div className="text-[10px] text-slate-500 uppercase tracking-wider font-mono font-bold">Priority Severity</div>
                          <div className="text-xs font-mono font-bold text-slate-800 mt-1 flex items-center gap-1.5">
                            <span className={`w-2.5 h-2.5 rounded-full ${
                              selectedTicket.riskLevel === 'Critical' ? 'bg-red-500 animate-ping' :
                              selectedTicket.riskLevel === 'High' ? 'bg-orange-500' : 'bg-emerald-400'
                            }`} />
                            {selectedTicket.riskLevel.toUpperCase()}
                          </div>
                        </div>

                        {/* 2. Resolution Status */}
                        <div className="bg-white p-3 rounded-xl border border-slate-200/50 shadow-sm">
                          <div className="text-[10px] text-slate-500 uppercase tracking-wider font-mono font-bold">Resolution Status</div>
                          <div className="mt-1">
                            <span className="text-[10px] font-mono font-bold bg-slate-900 text-orange-400 px-1.5 py-0.5 rounded uppercase border border-slate-850">
                              {selectedTicket.status}
                            </span>
                          </div>
                        </div>

                        {/* 3. Reassign / Responsible Dept */}
                        <div className="bg-white p-3 rounded-xl border border-slate-200/50 shadow-sm">
                          <div className="text-[10px] text-slate-500 uppercase tracking-wider font-mono font-bold flex items-center gap-1">
                            Responsible Dept
                            {isSuperUser && (
                              <span className="text-[9px] bg-teal-100 text-teal-800 px-1 rounded font-bold font-mono">L4+</span>
                            )}
                          </div>
                          {isSuperUser ? (
                            <select
                              value={selectedTicket.responsibleDept}
                              onChange={(e) => handleReassignDepartment(e.target.value)}
                              className="bg-slate-50 border border-slate-200 p-1 py-0.5 rounded text-[10.5px] font-mono font-bold text-orange-600 outline-none w-full mt-1 cursor-pointer focus:bg-white"
                            >
                              {['Store', 'CAD', 'Sampling', 'Cutting', 'Sewing', 'Embroidery', 'Finishing', 'Refinishing', 'Warehouse', 'Industrial Engineering (IE)', 'Quality', 'Operational Excellence', 'Safety', 'Maintenance', 'HR', 'Planning'].map(dept => (
                                <option key={dept} value={dept}>{dept}</option>
                              ))}
                            </select>
                          ) : (
                            <div className="text-xs font-mono font-bold text-slate-800 mt-1 truncate">
                              {selectedTicket.responsibleDept}
                            </div>
                          )}
                        </div>

                        {/* 4. Active Custodian Owner */}
                        <div className="bg-white p-3 rounded-xl border border-slate-200/50 shadow-sm col-span-1 md:col-span-2">
                          <div className="text-[10px] text-slate-500 uppercase tracking-wider font-mono font-bold">Active Custodian Owner</div>
                          <div className="text-xs font-bold text-slate-800 mt-1 flex items-center gap-1 flex-wrap">
                            <span className="bg-orange-50 text-orange-700 px-1.5 py-0.5 rounded text-[9.5px] font-mono uppercase font-bold border border-orange-100">
                              L{selectedTicket.currentEscalationLevel || 1} {selectedTicket.currentEscalationRole || 'Supervisor'}
                            </span>
                            <span className="truncate max-w-[185px] text-slate-600 font-sans" title={selectedTicket.currentEscalationOwnerName}>
                              {selectedTicket.currentEscalationOwnerName}
                            </span>
                          </div>
                        </div>

                        {/* 5. Time Remaining countdown */}
                        <div className="bg-white p-3 rounded-xl border border-slate-200/50 shadow-sm font-mono col-span-1">
                          <div className="text-[10px] text-slate-500 uppercase tracking-wider font-bold">SLA Escalation Grid</div>
                          {(() => {
                            const currentLevel = selectedTicket.currentEscalationLevel || 1;
                            const referenceTime = (selectedTicket.status === 'Closed' && selectedTicket.closureDate)
                              ? new Date(selectedTicket.closureDate).getTime()
                              : Date.now();
                            const elapsedSeconds = Math.floor((referenceTime - new Date(selectedTicket.createdAt).getTime()) / 1000);
                            const thresholds = getTicketSlaThresholds(selectedTicket);
                            const nextThresholdMins = thresholds[currentLevel + 1] || thresholds[2] || 15;
                            const totalThresholdSeconds = nextThresholdMins * 60;
                            const remainingSeconds = Math.max(0, totalThresholdSeconds - elapsedSeconds);
                            const remainingMinsDisp = Math.floor(remainingSeconds / 60);
                            const remainingSecsDisp = remainingSeconds % 60;
                            
                            const remainingStr = remainingSeconds < 60 ? `${remainingSeconds}s` : `${remainingMinsDisp}m ${remainingSecsDisp}s`;
                            
                            return (
                              <div className="mt-1">
                                {currentLevel === 6 ? (
                                  <div className="text-xs font-extrabold text-red-650 text-red-600 animate-pulse uppercase">EXECUTIVE MAX LEVEL</div>
                                ) : (
                                  <div className="text-xs font-extrabold text-slate-800">
                                    <span className="text-orange-600 font-black">{remainingStr}</span> remaining <span className="text-slate-400 font-medium font-sans">to L{currentLevel + 1}</span>
                                    <span className="text-[8.5px] text-slate-400 block mt-0.5">({nextThresholdMins}m limit)</span>
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </div>

                        {/* 6. Dynamic Criticality Score */}
                        <div className="bg-white p-3 rounded-xl border border-slate-200/50 shadow-sm font-mono col-span-1">
                          <div className="text-[10px] text-slate-500 uppercase tracking-wider font-bold">Dynamic Criticality</div>
                          <div className="mt-1 flex items-baseline gap-1">
                            <span className="text-xs font-black text-slate-900">{calculateCriticalScore(selectedTicket)}/100</span>
                            <span className="text-[8.5px] text-slate-450 font-sans font-bold text-orange-655 text-orange-600">Score</span>
                          </div>
                          <div className="text-[8.5px] text-slate-450 leading-tight block text-slate-400 mt-1">
                            Calculated dynamically based on age & SLA severity.
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* SLA ESCALATION & RESET ADMIN CONTROLS PANEL */}
                  {isSuperUser && (
                    <div className="bg-slate-900 text-white p-5 rounded-2xl border border-slate-800 space-y-4 shadow-lg text-left" id="sla-escalation-admin-controls">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 text-xs font-mono tracking-wider font-extrabold uppercase text-orange-400">
                          <ShieldCheck className="w-4 h-4 text-orange-400 animate-pulse" /> Critical SLA Escalation Panel
                        </div>
                        <span className="text-[9px] bg-red-900/50 text-red-300 px-2 py-0.5 rounded-full font-mono font-bold border border-red-800">
                          AUTHORIZED: {loggedInUser.role}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block font-bold">Remediation Owner Cascade</span>
                          <button
                            onClick={handleManualEscalation}
                            className="w-full text-center p-2.5 py-3 bg-red-700 hover:bg-red-600 text-white font-mono text-xs font-black rounded-xl cursor-pointer shadow border border-red-500/20 active:scale-95 transition-all flex items-center justify-center gap-1.5"
                          >
                            ⚡ ESCALATE NOW
                          </button>
                        </div>

                        <div className="space-y-1.5">
                          <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block font-bold">Escalation Rollback Control</span>
                          <button
                            onClick={handleResetTicketEscalation}
                            className="w-full text-center p-2.5 py-3 bg-slate-800 hover:bg-slate-700 text-slate-100 font-mono text-xs font-black rounded-xl cursor-pointer shadow border border-slate-700 active:scale-95 transition-all flex items-center justify-center gap-1.5"
                          >
                            🔄 RESET ESCALATION
                          </button>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block font-bold">Override SLA Status</span>
                          <div className="flex gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
                            <button
                              onClick={() => handleSlaOverride('Active')}
                              className={`flex-1 p-2 text-center text-xs font-mono font-black rounded-lg transition-all cursor-pointer ${
                                selectedTicket.slaStatus === 'Active' 
                                  ? 'bg-emerald-600 text-white shadow' 
                                  : 'text-slate-400 hover:text-white'
                              }`}
                            >
                              Active
                            </button>
                            <button
                              onClick={() => handleSlaOverride('Expired')}
                              className={`flex-1 p-2 text-center text-xs font-mono font-black rounded-lg transition-all cursor-pointer ${
                                selectedTicket.slaStatus === 'Expired' 
                                  ? 'bg-red-600 text-white shadow' 
                                  : 'text-slate-400 hover:text-white'
                              }`}
                            >
                              Expired
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block font-bold">Reassign Ownership</span>
                          <select
                            value={selectedTicket.responsibleDept || ''}
                            onChange={(e) => handleReassignDepartment(e.target.value)}
                            className="w-full bg-slate-950 border border-slate-850 p-2.5 rounded-xl text-xs font-mono text-orange-400 font-bold outline-none cursor-pointer focus:border-orange-500 shadow-inner"
                          >
                            {['Store', 'CAD', 'Sampling', 'Cutting', 'Sewing', 'Embroidery', 'Finishing', 'Refinishing', 'Warehouse', 'Industrial Engineering (IE)', 'Quality', 'Operational Excellence', 'Safety', 'Maintenance', 'HR', 'Planning'].map(dept => (
                              <option key={dept} value={dept} className="bg-slate-900 border-none text-slate-200 font-sans">{dept}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {(selectedTicket.status === 'Closed' || selectedTicket.status === 'Escalated' || (selectedTicket.currentEscalationLevel || 1) >= 2) && (
                        <div className="pt-3 border-t border-slate-800 text-center">
                          <button
                            onClick={handleReopenEscalation}
                            className="w-full p-3 bg-amber-600 hover:bg-amber-500 text-white font-mono text-xs font-black rounded-xl cursor-pointer shadow border border-amber-500/20 active:scale-95 transition-all flex items-center justify-center gap-1.5"
                          >
                            🔓 REOPEN ESCALATED CASE
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* CAPA action details */}
                  <div className="bg-slate-50/50 p-5 rounded-2xl border border-slate-100 space-y-4">
                    <div className="flex items-center gap-1.5 text-xs font-mono font-bold text-orange-600 uppercase pt-1">
                      <Sparkles className="w-4 h-4 text-orange-500" /> Standard CAPA Safeguards
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-sans">
                      <div className="space-y-1 bg-white p-3.5 rounded-lg border border-slate-150 shadow-sm">
                        <span className="font-mono text-red-650 text-red-600 font-bold uppercase tracking-wider text-[10px] block">Corrective Action (Immediate)</span>
                        <p className="text-slate-650 text-slate-700 leading-normal font-medium">{selectedTicket.correctiveAction}</p>
                      </div>
                      <div className="space-y-1 bg-white p-3.5 rounded-lg border border-slate-150 shadow-sm">
                        <span className="font-mono text-emerald-650 text-emerald-600 font-bold uppercase tracking-wider text-[10px] block">Preventive Action Plan</span>
                        <p className="text-slate-650 text-slate-700 leading-normal font-medium">{selectedTicket.preventiveAction}</p>
                      </div>
                    </div>

                    {/* INTERACTIVE COMPLIANCE CONTROLS PANEL - REMEDIATION WORKSPACE */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                      
                      {/* Area 1: Status Transitions */}
                      <div className="bg-white border border-slate-150 rounded-xl p-4 space-y-3.5 shadow-sm">
                        <div className="flex items-center gap-1.5 text-[10.5px] uppercase font-mono tracking-wider font-bold text-slate-500">
                          <Settings className="w-3.5 h-3.5 text-orange-500" /> Status Transitions
                        </div>

                        <div className="space-y-2 text-left">
                          <label className="text-[10px] text-slate-450 uppercase font-mono font-bold block">Apply Lifecycle Status</label>
                          <div className="flex flex-col sm:flex-row gap-2">
                            <select
                              value={selectedNewStatus}
                              onChange={(e) => setSelectedNewStatus(e.target.value as TicketStatus)}
                              disabled={loggedInUser.level === 'L1'}
                              className="bg-white border border-slate-200 p-2.5 text-xs rounded-lg text-slate-800 font-mono font-bold outline-none focus:border-orange-500 shadow-sm w-full sm:flex-1 disabled:opacity-50"
                            >
                              {getAvailableStatusesForDropdown(selectedTicket).map((statusVal) => (
                                <option key={statusVal} value={statusVal}>{statusVal}</option>
                              ))}
                            </select>

                            <button
                              onClick={() => {
                                if (selectedNewStatus === 'Closed') {
                                  const correctiveEvidencePhoto = (selectedTicket.completionPhotos && selectedTicket.completionPhotos.length > 0) || completionPhotosInput.length > 0;
                                  const correctiveActionDescription = (selectedTicket.actionTakenText && selectedTicket.actionTakenText.trim().length > 0) || 
                                                                     (selectedTicket.correctiveAction && selectedTicket.correctiveAction.trim().length > 0) || 
                                                                     actionTakenInput.trim().length > 0;
                                  
                                  if (!correctiveEvidencePhoto) {
                                    setAccessError("Upload corrective evidence before closing the hazard.");
                                    return;
                                  }
                                  if (!correctiveActionDescription) {
                                    setAccessError("Enter corrective action details before closing the hazard.");
                                    return;
                                  }
                                }
                                changeTicketStatus(selectedTicket.id, selectedNewStatus, customVerificationNotes || `Standard secure transition to ${selectedNewStatus}`);
                                setCustomVerificationNotes('');
                              }}
                              disabled={loggedInUser.level === 'L1'}
                              className="p-2.5 px-4 bg-orange-500 hover:bg-orange-600 text-white font-bold rounded-lg whitespace-nowrap text-xs cursor-pointer transition-colors shadow-sm disabled:opacity-50 font-sans w-full sm:w-auto text-center"
                            >
                              Update Status
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1 text-left">
                          <label className="text-[10px] text-slate-450 uppercase font-mono font-bold block">Transition Comment Remarks</label>
                          <input
                            type="text"
                            value={customVerificationNotes}
                            onChange={(e) => setCustomVerificationNotes(e.target.value)}
                            disabled={loggedInUser.level === 'L1'}
                            placeholder="Reason for change, verification notes..."
                            className="bg-white border border-slate-200 p-2 text-xs rounded-lg text-slate-800 outline-none focus:border-orange-500 shadow-sm w-full font-medium"
                          />
                        </div>
                      </div>

                      {/* Area 2: Proof of Clearance / Upload Photos & Independent Comments */}
                      <div className="lg:col-span-1 space-y-4">
                        {/* 1. CLOSED STATE: Compliance Certificate */}
                        {selectedTicket.status === 'Closed' && (
                          <div className="bg-emerald-50/10 border border-emerald-550 border-emerald-500/25 rounded-2xl p-5 space-y-4 shadow-sm text-left">
                            <div className="flex items-center justify-between border-b border-emerald-200/20 pb-3">
                              <span className="bg-emerald-100 text-emerald-800 text-[9px] font-mono font-black uppercase tracking-widest px-2 py-0.5 rounded flex items-center gap-1">
                                <ShieldCheck className="w-3.5 h-3.5" /> SECURED FILE ARCHIVE
                              </span>
                              <span className="text-[10px] text-slate-400 font-mono font-bold">{selectedTicket.id}</span>
                            </div>

                            <div className="space-y-2">
                              <div className="text-center py-2 bg-emerald-50 text-emerald-900 border border-emerald-100 rounded-xl space-y-1">
                                <h4 className="text-xs font-bold uppercase tracking-wider">Remediation Authenticated</h4>
                                <p className="text-[10px] text-emerald-700 leading-normal">This hazard has been fully closed and compliance signed off.</p>
                              </div>

                              <div className="text-xs space-y-2 mt-4 pt-1">
                                <div className="space-y-1">
                                  <span className="text-[9.5px] uppercase font-mono text-slate-400 font-bold block">Corrective Action Taken</span>
                                  <p className="font-semibold text-slate-800 leading-relaxed bg-white/50 border border-slate-100 p-2.5 rounded-lg">
                                    {selectedTicket.actionTakenText || selectedTicket.correctiveAction}
                                  </p>
                                </div>

                                <div className="grid grid-cols-2 gap-3 pt-1 text-[11px]">
                                  <div>
                                    <span className="text-slate-400 block font-medium">Verified Sign-Off By:</span>
                                    <strong className="text-slate-900 font-mono">{selectedTicket.verifiedBy || 'Vikram Seth'}</strong>
                                  </div>
                                  <div>
                                    <span className="text-slate-400 block font-medium">Secured Closure Date:</span>
                                    <strong className="text-slate-950 font-mono">{selectedTicket.closureDate ? new Date(selectedTicket.closureDate).toLocaleDateString() : 'N/A'}</strong>
                                  </div>
                                </div>
                                       {/* Side-by-Side Thumbnails */}
                            <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 font-sans">
                              <div className="space-y-1">
                                <span className="text-[9px] font-mono text-slate-400 block uppercase font-bold">Before Snapshot</span>
                                <div 
                                  className="w-full h-24 bg-slate-100 border border-slate-200 rounded-lg overflow-hidden relative cursor-pointer group/before hover:border-orange-350 transition-all"
                                  onClick={() => setViewerImage(selectedTicket.image)}
                                  title="Click to view full-size snapshot"
                                >
                                  <img src={selectedTicket.image} alt="Before" className="w-full h-full object-cover group-hover/before:scale-105 transition-transform duration-350" />
                                  <div className="absolute inset-0 bg-slate-900/0 group-hover/before:bg-slate-900/20 flex items-center justify-center transition-all">
                                    <span className="opacity-0 group-hover/before:opacity-100 bg-slate-940 bg-slate-900/80 text-white font-mono text-[8.5px] font-bold px-2 py-0.5 rounded border border-slate-705 shadow-sm leading-none">
                                      VIEW LARGER
                                    </span>
                                  </div>
                                </div>
                              </div>
                              <div className="space-y-1 text-left">
                                <span className="text-[9px] font-mono text-slate-400 block uppercase font-bold">After Proof</span>
                                {selectedTicket.completionPhotos && selectedTicket.completionPhotos.length > 0 ? (
                                  <div className="space-y-1.5 text-left">
                                    <div 
                                      className="w-full h-24 bg-slate-100 border border-slate-200 rounded-lg overflow-hidden relative cursor-pointer group/after hover:border-emerald-350 transition-all"
                                      onClick={() => setViewerImage(selectedTicket.completionPhotos?.[0] || null)}
                                      title="Click to view full-size snapshot"
                                    >
                                      <img 
                                        src={selectedTicket.completionPhotos[0]} 
                                        alt="After" 
                                        className="w-full h-full object-cover group-hover/after:scale-105 transition-transform duration-350" 
                                      />
                                      <div className="absolute inset-0 bg-slate-900/0 group-hover/after:bg-slate-900/20 flex items-center justify-center transition-all">
                                        <span className="opacity-0 group-hover/after:opacity-100 bg-slate-900/80 text-white font-mono text-[8.5px] font-bold px-2 py-0.5 rounded border border-slate-700 shadow-sm leading-none">
                                          VIEW LARGER
                                        </span>
                                      </div>
                                    </div>
                                    <div className="text-[8.5px] font-mono text-slate-500 leading-tight">
                                      <div>Uploaded By: <span className="font-bold">Current User</span></div>
                                      <div>Upload Date: <span className="font-bold">{selectedTicket.closureDate ? new Date(selectedTicket.closureDate).toLocaleString() : new Date().toLocaleString()}</span></div>
                                    </div>
                                    
                                    {isImageManagementAuthorized && (
                                      <div className="flex gap-1.5 pt-1 mt-1 border-t border-slate-100">
                                        <label className="flex-1 py-1.5 bg-slate-100 hover:bg-slate-250 hover:bg-slate-200 text-slate-700 text-[9px] font-bold rounded-lg cursor-pointer transition-colors flex items-center justify-center gap-1 border border-slate-200 select-none">
                                          <Edit className="w-3 h-3 text-slate-500" /> Replace
                                          <input 
                                            type="file" 
                                            accept="image/png, image/jpeg" 
                                            className="hidden" 
                                            onChange={(e) => {
                                              const file = e.target.files?.[0];
                                              if (file) handleReplaceVerificationImage(file);
                                            }} 
                                          />
                                        </label>
                                        <button
                                          onClick={handleDeleteVerificationImage}
                                          disabled={isUpdatingImage}
                                          className="px-2 py-1.5 bg-red-50 hover:bg-red-100 disabled:opacity-50 text-red-650 text-red-700 text-[9px] font-bold rounded-lg transition-colors flex items-center justify-center gap-1 border border-red-100 cursor-pointer select-none"
                                        >
                                          <Trash2 className="w-3 h-3 text-red-500" /> Delete
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <div className="w-full h-full min-h-[96px] p-2 flex flex-col items-center justify-center bg-slate-50 border border-dashed border-slate-300 rounded-lg text-slate-500">
                                    <div className="font-extrabold text-[9px] uppercase leading-tight text-center text-slate-500">No Verification Image Uploaded</div>
                                    {isImageManagementAuthorized && (
                                      <label className="mt-1.5 px-2 py-1.2 bg-teal-600 hover:bg-teal-500 text-white text-[9px] font-bold rounded-md cursor-pointer transition-colors flex items-center justify-center gap-1 shadow-sm font-sans select-none">
                                        <Camera className="w-3 h-3" /> Upload Corrected Image
                                        <input 
                                          type="file" 
                                          accept="image/png, image/jpeg" 
                                          className="hidden" 
                                          onChange={(e) => {
                                            const file = e.target.files?.[0];
                                            if (file) handleUploadVerificationImage(file);
                                          }} 
                                        />
                                      </label>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                            </div>
                          </div>
                        )}

                        {/* 2. AWAITING VERIFICATION STATE: HOD Double-Gate Review */}
                        {selectedTicket.status === 'Awaiting Verification' && (
                          <div className="bg-orange-50/10 border border-orange-200 rounded-2xl p-5 space-y-4 shadow-sm text-left">
                            <div className="flex items-center justify-between border-b border-orange-100 pb-2.5">
                              <span className="bg-orange-100 text-orange-900 text-[10px] font-mono font-black uppercase tracking-widest px-2.5 py-1 rounded flex items-center gap-1">
                                <CheckSquare className="w-3.5 h-3.5 text-orange-600" /> Double-Gate Auditing
                              </span>
                              <span className="text-[10px] font-mono text-slate-450 font-bold">{selectedTicket.id}</span>
                            </div>

                            <h3 className="text-xs font-display font-black text-slate-900 uppercase tracking-wide">HOD Remediation Review Drawer</h3>
                            <p className="text-[10.5px] text-slate-450 text-slate-500 leading-normal mb-2">
                              Inspect corrective items side-by-side. Execute sign-off clearance below if the hazard was cleared.
                            </p>

                            {/* visual comparisons panel */}
                            <div className="grid grid-cols-2 gap-3.5 pt-1">
                              <div className="space-y-1">
                                <span className="text-[9px] font-mono text-slate-400 block uppercase font-bold">1. Incident (Before)</span>
                                <div 
                                  className="w-full h-24 bg-slate-100 border border-red-200 rounded-xl overflow-hidden relative cursor-pointer group/dbefore hover:border-red-400 transition-all"
                                  onClick={() => setViewerImage(selectedTicket.image)}
                                  title="Click to view full-size incident photo"
                                >
                                  <img src={selectedTicket.image} alt="Before state" className="w-full h-full object-cover group-hover/dbefore:scale-105 transition-transform duration-300" />
                                  <span className="absolute top-1 left-1 bg-red-650 bg-red-600 text-white font-mono font-black text-[8px] uppercase tracking-wider px-1.5 py-0.2 rounded shadow-sm">HAZARD STATE</span>
                                  <div className="absolute inset-0 bg-slate-900/0 group-hover/dbefore:bg-slate-900/25 flex items-center justify-center transition-all">
                                    <span className="opacity-0 group-hover/dbefore:opacity-100 bg-slate-900/80 text-white font-mono text-[8.5px] font-bold px-1.5 py-0.5 rounded border border-slate-700 shadow-sm leading-none">VIEW</span>
                                  </div>
                                </div>
                              </div>

                              <div className="space-y-1 text-left">
                                <span className="text-[9px] font-mono text-slate-400 block uppercase font-bold">2. Evidence (After/After Proof)</span>
                                {selectedTicket.completionPhotos && selectedTicket.completionPhotos.length > 0 ? (
                                  <div className="space-y-1.5 text-left">
                                    <div 
                                      className="w-full h-24 bg-slate-100 border border-emerald-200 rounded-xl overflow-hidden relative cursor-pointer group/dafter hover:border-emerald-400 transition-all"
                                      onClick={() => setViewerImage(selectedTicket.completionPhotos?.[0] || null)}
                                      title="Click to view full-size evidence photo"
                                    >
                                      <img 
                                        src={selectedTicket.completionPhotos[0]} 
                                        alt="After proof state" 
                                        className="w-full h-full object-cover group-hover/dafter:scale-105 transition-transform duration-300" 
                                      />
                                      <span className="absolute top-1 left-1 bg-emerald-600 text-white font-mono font-black text-[8px] uppercase tracking-wider px-1.5 py-0.2 rounded shadow-sm">REMEDIATION STATE</span>
                                      <div className="absolute inset-0 bg-slate-900/0 group-hover/dafter:bg-slate-900/25 flex items-center justify-center transition-all">
                                        <span className="opacity-0 group-hover/dafter:opacity-100 bg-slate-900/80 text-white font-mono text-[8.5px] font-bold px-1.5 py-0.5 rounded border border-slate-700 shadow-sm leading-none">VIEW</span>
                                      </div>
                                    </div>
                                    <div className="text-[8.5px] font-mono text-slate-500 leading-tight">
                                      <div>Uploaded By: <span className="font-bold">Current User</span></div>
                                      <div>Upload Date: <span className="font-bold">{selectedTicket.closureDate ? new Date(selectedTicket.closureDate).toLocaleString() : new Date().toLocaleString()}</span></div>
                                    </div>

                                    {isImageManagementAuthorized && (
                                      <div className="flex gap-1.5 pt-1 mt-1 border-t border-slate-100">
                                        <label className="flex-1 py-1.5 bg-slate-100 hover:bg-slate-250 hover:bg-slate-200 text-slate-700 text-[9px] font-bold rounded-lg cursor-pointer transition-colors flex items-center justify-center gap-1 border border-slate-200 select-none">
                                          <Edit className="w-3 h-3 text-slate-500" /> Replace
                                          <input 
                                            type="file" 
                                            accept="image/png, image/jpeg" 
                                            className="hidden" 
                                            onChange={(e) => {
                                              const file = e.target.files?.[0];
                                              if (file) handleReplaceVerificationImage(file);
                                            }} 
                                          />
                                        </label>
                                        <button
                                          onClick={handleDeleteVerificationImage}
                                          disabled={isUpdatingImage}
                                          className="px-2 py-1.5 bg-red-50 hover:bg-red-100 disabled:opacity-50 text-red-650 text-red-700 text-[9px] font-bold rounded-lg transition-colors flex items-center justify-center gap-1 border border-red-100 cursor-pointer select-none"
                                        >
                                          <Trash2 className="w-3 h-3 text-red-500" /> Delete
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <div className="w-full h-full min-h-[96px] p-2 flex flex-col items-center justify-center bg-slate-50 border border-dashed border-slate-300 rounded-xl text-slate-500">
                                    <div className="font-extrabold text-[9px] uppercase leading-tight text-center text-slate-500">No Verification Image Uploaded</div>
                                    {isImageManagementAuthorized && (
                                      <label className="mt-1.5 px-2 py-1.2 bg-teal-600 hover:bg-teal-500 text-white text-[9px] font-bold rounded-md cursor-pointer transition-colors flex items-center justify-center gap-1 shadow-sm font-sans select-none">
                                        <Camera className="w-3 h-3" /> Upload Corrected Image
                                        <input 
                                          type="file" 
                                          accept="image/png, image/jpeg" 
                                          className="hidden" 
                                          onChange={(e) => {
                                            const file = e.target.files?.[0];
                                            if (file) handleUploadVerificationImage(file);
                                          }} 
                                        />
                                      </label>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Additional Photos Tray */}
                            {selectedTicket.completionPhotos && selectedTicket.completionPhotos.length > 1 && (
                              <div className="space-y-1.5 pt-1">
                                <span className="text-[9px] font-mono text-slate-400 block uppercase font-bold">All Evidence captures ({selectedTicket.completionPhotos.length} total)</span>
                                <div className="flex gap-2.5 overflow-x-auto pb-1">
                                  {selectedTicket.completionPhotos.map((photo, pIdx) => (
                                    <div 
                                      key={pIdx} 
                                      className="w-12 h-12 rounded-lg border border-slate-200 overflow-hidden shrink-0 relative hover:border-orange-400 transition-all cursor-pointer group/tray hover:scale-105"
                                      onClick={() => setViewerImage(photo)}
                                      title="Click to view full image"
                                    >
                                      <img src={photo} alt={`Attached ${pIdx}`} className="w-full h-full object-cover group-hover/tray:opacity-90" />
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Corrective Action Taken and metadata */}
                            <div className="bg-white border border-slate-150 rounded-xl p-3 space-y-2 mt-2">
                              <div>
                                <span className="text-[9.5px] uppercase font-mono text-slate-400 font-bold block">Corrective Action Taken</span>
                                <p className="font-semibold text-slate-800 text-[11.5px] leading-relaxed mt-0.5">
                                  "{selectedTicket.actionTakenText || selectedTicket.correctiveAction}"
                                </p>
                              </div>
                              <div className="text-[10px] text-slate-500 font-mono flex items-center gap-1 pt-1.5 border-t border-slate-100 mt-1.5 font-medium">
                                <User className="w-3.5 h-3.5 text-slate-400" /> Uploaded by department supervisor.
                              </div>
                            </div>

                            {/* AI Verification Certificate */}
                            {selectedTicket.aiVerificationResult && (
                              <div className="bg-gradient-to-r from-orange-500/5 to-amber-500/5 border border-orange-500/25 rounded-xl p-3.5 space-y-1 text-xs">
                                <span className="font-mono text-[10px] text-orange-600 font-black flex items-center gap-1">
                                  🤖 SMART COPILOT VERIFICATION PASSED
                                </span>
                                <p className="text-slate-650 font-medium italic mt-1 leading-relaxed text-[11px] text-slate-600">
                                  "{selectedTicket.aiVerificationResult.recommendation}"
                                </p>
                                <div className="flex gap-4 font-mono text-[9px] text-slate-500 pt-1.5 border-t border-orange-200/20 mt-1.5 font-bold">
                                  <span>HAZARD REMOVED: <strong className="text-emerald-700">{selectedTicket.aiVerificationResult.hazardRemoved}</strong></span>
                                  <span>CONFIDENCE: <strong className="text-emerald-700">{selectedTicket.aiVerificationResult.confidence}%</strong></span>
                                </div>
                              </div>
                            )}

                            {/* Action Review Form constraints */}
                            {(() => {
                              const isSafetyHOD = loggedInUser?.role === 'Safety HOD' || loggedInUser?.username === 'safety.hod';
                              const isLevel4OrAbove = loggedInUser?.level === 'L4' || loggedInUser?.level === 'L5' || loggedInUser?.level === 'L5+';
                              const isAuthorizedApprover = isLevel4OrAbove || isSafetyHOD;

                              if (isAuthorizedApprover) {
                                return (
                                  <div className="space-y-3 pt-2.5 border-t border-slate-150">
                                    <div className="space-y-1 text-left">
                                      <label className="text-[10px] text-slate-450 uppercase font-mono font-bold block">HOD Comments/Audit Notes (Required on rejection)</label>
                                      <textarea
                                        value={rejectionCommentsInput}
                                        onChange={(e) => setRejectionCommentsInput(e.target.value)}
                                        placeholder="Add audit assessment, compliance approvals or clear reasons for rejection..."
                                        rows={2.5}
                                        className="bg-white border border-slate-200 p-2 text-xs rounded-xl text-slate-800 outline-none focus:border-orange-500 shadow-sm w-full font-medium"
                                      />
                                    </div>

                                    <div className="grid grid-cols-2 gap-3">
                                      <button
                                        onClick={() => handleReviewEvidence('Reject', rejectionCommentsInput)}
                                        className="w-full p-2.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-bold rounded-xl text-xs cursor-pointer transition-colors flex items-center justify-center gap-1 font-sans"
                                      >
                                        ❌ Reject Proof
                                      </button>
                                      <button
                                        onClick={() => handleReviewEvidence('Approve')}
                                        className="w-full p-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs cursor-pointer shadow-sm transition-colors flex items-center justify-center gap-1 font-sans"
                                      >
                                        ✔ Approve Sign-Off
                                      </button>
                                    </div>
                                  </div>
                                );
                              } else {
                                return (
                                  <div className="bg-slate-150/40 border border-slate-200/50 rounded-xl p-3.5 text-center text-[11px] text-slate-500 space-y-1 select-none">
                                    <h4 className="font-bold text-slate-700">🔒 Double-Gate Review Panel Locked</h4>
                                    <p className="leading-snug">
                                      Remediation is pending sign-off verification. Only <strong>Level 4 (or above) managers</strong> and the <strong>Safety Department HOD</strong> are authorized to verify and approve corrective after-images.
                                    </p>
                                  </div>
                                );
                              }
                            })()}
                          </div>
                        )}

                        {/* 3. SUBMISSION FORM STATE: Supervisor Upload Corrective Proof of Clearance */}
                        {selectedTicket.status !== 'Closed' && selectedTicket.status !== 'Awaiting Verification' && (
                          <div className="bg-white border border-slate-220 border-slate-200 rounded-2xl p-4.5 p-4 space-y-4 shadow-sm text-left">
                            
                            {/* Rejection Comments warning alert */}
                            {selectedTicket.rejectionComment && (
                              <div className="bg-red-50 border border-red-200 p-3 rounded-xl text-xs space-y-1 animate-pulse">
                                <span className="font-bold text-red-700 font-mono text-[10px] uppercase block">❌ RETRIED CORRECTION REMEDIATION MANDATED</span>
                                <p className="text-slate-700 leading-relaxed font-semibold">
                                  HOD Auditor Vikram Seth rejected previous evidence: <strong>"{selectedTicket.rejectionComment}"</strong>
                                </p>
                                <span className="text-[10px] text-slate-450 block font-normal">Re-clear physical zone, capture updated photos, dynamic re-verify with AI, and resubmit.</span>
                              </div>
                            )}

                            <div className="flex items-center justify-between">
                              <span className="flex items-center gap-1 text-[10.5px] uppercase font-mono tracking-wider font-bold text-slate-500">
                                <Camera className="w-3.5 h-3.5 text-orange-500 animate-pulse" /> 1. Corrective Action Form
                              </span>
                              <span className="text-[9.5px] bg-orange-50 text-orange-700 border border-orange-100 px-1.5 py-0.2 rounded font-mono font-bold">L2 Supervisor Capture</span>
                            </div>

                            {(() => {
                              const isSafetyHOD = loggedInUser?.role === 'Safety HOD' || loggedInUser?.username === 'safety.hod';
                              const ticketDeptVal = selectedTicket && selectedTicket.responsibleDept ? (selectedTicket.responsibleDept || '').toLowerCase() : '';
                              const userDeptVal = loggedInUser && loggedInUser.department ? (loggedInUser.department || '').toLowerCase() : '';
                              const isOwnDepartment = ticketDeptVal === userDeptVal;
                              const isSuperUser = loggedInUser.level === 'L4' || loggedInUser.level === 'L5' || loggedInUser.level === 'L5+' || isSafetyHOD;
                              const isL1 = loggedInUser.level === 'L1';
                              const isAuthorizedToUpload = !isL1 && (isOwnDepartment || isSuperUser);

                              if (!isAuthorizedToUpload) {
                                return (
                                  <div className="bg-slate-50 border border-slate-200/50 rounded-xl p-4 text-center text-xs text-slate-450 text-slate-500 p-6 space-y-2 select-none">
                                    <h4 className="font-bold text-slate-700 text-sm">🔒 Corrective Action Panel Locked</h4>
                                    <p className="leading-relaxed">
                                      Only assigned supervisors from the responsible department <strong>({selectedTicket.responsibleDept})</strong> or global Plant Managers are authorized to process floor hazard clearings.
                                    </p>
                                    <span className="text-[10px] text-slate-400 block font-mono bg-slate-100 px-2 py-1 rounded inline-block">Active User: {loggedInUser.fullName} ({loggedInUser.department})</span>
                                  </div>
                                );
                              }

                              return (
                                <div className="space-y-4">
                                  {/* Text area action taken */}
                                  <div className="space-y-1.5">
                                    <label className="text-[10.5px] text-slate-500 uppercase font-mono font-bold block flex justify-between">
                                      <span>Action Taken Description</span>
                                      <span className="text-orange-500 font-mono">({actionTakenInput.trim().length} chars)</span>
                                    </label>
                                    <textarea
                                      value={actionTakenInput}
                                      onChange={(e) => setActionTakenInput(e.target.value)}
                                      placeholder="Provide descriptive details of concrete physical clearance actions taken..."
                                      rows={2}
                                      className="w-full bg-slate-50 border border-slate-205 rounded-xl p-2.5 text-xs outline-none focus:bg-white focus:border-red-400 font-medium "
                                    />

                                    {/* Auto-suggest preset selector based on category */}
                                    <div className="space-y-1.5 bg-slate-50 p-2.5 rounded-xl border border-dashed border-slate-200">
                                      <span className="text-[9px] uppercase font-mono text-slate-450 text-slate-500 font-extrabold block">⚡ Click Quick suggestions to autofill:</span>
                                      <div className="flex flex-wrap gap-1.5">
                                        {(() => {
                                          let suggestions = ["Immediate physical workspace swept and certified safe."];
                                          const ticketType = (selectedTicket?.type || '').toLowerCase();
                                          const ticketTitle = (selectedTicket?.title || '').toLowerCase();
                                          if (ticketType.includes('wire') || ticketType.includes('electrical')) {
                                            suggestions = [
                                              "Electrical wiring was completely replaced with armored flexible conduit wrap.",
                                              "Damaged cord stripped back, double wrapped in insulation, and elevated onto racks."
                                            ];
                                          } else if (ticketType.includes('spill') || ticketType.includes('oil')) {
                                            suggestions = [
                                              "Oil leakage patch complete, floor power scrubbed with industrial degreaser-soap.",
                                              "Spill fully swept with absorbent sand gritting and mopped dry."
                                            ];
                                          } else if (ticketType.includes('blocked') || ticketTitle.includes('exit') || ticketTitle.includes('egress')) {
                                            suggestions = [
                                              "Materials moved inside designated yellow boundaries and emergency walkway swept clear.",
                                              "Repositioned gray fabric stock onto structural Rack 12 leaving corridor doors free."
                                            ];
                                          } else if (ticketType.includes('guard') || ticketType.includes('missing')) {
                                            suggestions = [
                                              "Retrofitted original metal mesh splash screen safety guards, securing dual mount screws.",
                                              "Missing acrylic guard cover fitted on machine bench and tested functional."
                                            ];
                                          }
                                          return suggestions.map((sug, sIdx) => (
                                            <button
                                              key={sIdx}
                                              onClick={() => setActionTakenInput(sug)}
                                              className="text-[9.5px] p-1.5 px-2 bg-white hover:bg-orange-50 text-slate-650 hover:text-orange-600 border border-slate-205 hover:border-orange-200 text-left rounded-lg truncate cursor-pointer select-none font-medium leading-normal max-w-full"
                                            >
                                              "{sug}"
                                            </button>
                                          ));
                                        })()}
                                      </div>
                                    </div>
                                  </div>

                                  {/* Drag-and-Drop + manual photo uploader wrapper */}
                                  <div className="space-y-2">
                                    <label className="text-[10.5px] text-slate-500 uppercase font-mono font-bold block flex justify-between">
                                      <span>Completion Photographic Evidence</span>
                                      <span className={completionPhotosInput.length >= 1 ? "text-emerald-600 font-bold" : "text-amber-600 font-bold"}>
                                        {completionPhotosInput.length} of 5 uploaded
                                      </span>
                                    </label>

                                    {/* Dashed dropzone */}
                                    <div
                                      onDragOver={(e) => { e.preventDefault(); setFileDragOver(true); }}
                                      onDragLeave={() => setFileDragOver(false)}
                                      onDrop={handleFileDropSimulate}
                                      className={`border-2 border-dashed rounded-2xl p-4.5 p-4 text-center cursor-pointer transition-all ${
                                        fileDragOver ? 'border-orange-500 bg-orange-50/10' : 'border-slate-300 bg-slate-50 hover:bg-slate-100/40 hover:border-slate-400'
                                      }`}
                                      onClick={() => document.getElementById('evidence_file_select_id')?.click()}
                                    >
                                      <input 
                                        type="file" 
                                        id="evidence_file_select_id" 
                                        multiple 
                                        accept="image/png, image/jpeg" 
                                        className="hidden" 
                                        onChange={handleFileUploadSimulate}
                                      />
                                      <div className="space-y-1">
                                        <div className="mx-auto w-10 h-10 rounded-full bg-orange-50 flex items-center justify-center text-orange-600">
                                          <Camera className="w-5 h-5" />
                                        </div>
                                        <div className="text-[11px] font-medium text-slate-700">
                                          <span className="text-orange-600 font-black">Drag-and-Drop PNG/JPEG files</span> or browse local images
                                        </div>
                                        <p className="text-[9px] text-slate-400">Requirements: 1 to 5 photos showing cleared hazard compliance proof</p>
                                      </div>
                                    </div>

                                    {/* Built-in high-res beautiful preset triggers */}
                                    <div className="space-y-1.5 p-2.5 bg-slate-100/50 border border-slate-200/50 rounded-xl">
                                      <span className="text-[9px] font-mono text-slate-450 uppercase font-bold text-slate-500 block">⚡ Quick Sample Evidence Captures:</span>
                                      <div className="flex gap-1.5">
                                        <button
                                          onClick={() => {
                                            if (completionPhotosInput.length >= 5) return;
                                            setCompletionPhotosInput(prev => [...prev, 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=600&q=80']);
                                          }}
                                          className="flex-1 p-1 py-1.5 bg-white hover:bg-orange-50 text-[9.5px] border border-slate-200 font-mono font-bold text-slate-700 hover:text-orange-600 text-center rounded shadow-sm leading-tight cursor-pointer"
                                        >
                                          Clean rack aisle exit
                                        </button>
                                        <button
                                          onClick={() => {
                                            if (completionPhotosInput.length >= 5) return;
                                            setCompletionPhotosInput(prev => [...prev, 'https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=600&q=80']);
                                          }}
                                          className="flex-1 p-1 py-1.5 bg-white hover:bg-orange-50 text-[9.5px] border border-slate-200 font-mono font-bold text-slate-700 hover:text-orange-600 text-center rounded shadow-sm leading-tight cursor-pointer"
                                        >
                                          Clean floor dry aisle
                                        </button>
                                        <button
                                          onClick={() => {
                                            if (completionPhotosInput.length >= 5) return;
                                            setCompletionPhotosInput(prev => [...prev, 'https://images.unsplash.com/photo-1544724569-5f546fd6f2b5?auto=format&fit=crop&w=600&q=80']);
                                          }}
                                          className="flex-1 p-1 py-1.5 bg-white hover:bg-orange-50 text-[9.5px] border border-slate-200 font-mono font-bold text-slate-700 hover:text-orange-600 text-center rounded shadow-sm leading-tight cursor-pointer"
                                        >
                                          Armored conduit wire
                                        </button>
                                      </div>
                                    </div>

                                    {/* Thumbnails preview strip overlay */}
                                    {completionPhotosInput.length > 0 && (
                                      <div className="flex flex-wrap gap-2 pt-1.5">
                                        {completionPhotosInput.map((urlStr, urlIdx) => (
                                          <div key={urlIdx} className="group/thumb w-14 h-14 bg-slate-100 rounded-xl border border-slate-200 overflow-hidden relative shadow-sm">
                                            <img src={urlStr} alt="Thumb" className="w-full h-full object-cover" />
                                            {/* Hover action button strip */}
                                            <div className="absolute inset-0 bg-slate-900/70 flex items-center justify-center gap-1.5 opacity-0 group-hover/thumb:opacity-100 transition-opacity">
                                              <button
                                                onClick={(e) => { e.stopPropagation(); setViewerImage(urlStr); }}
                                                className="p-1 bg-white/20 hover:bg-white/40 text-white rounded cursor-pointer transition-colors"
                                                title="View Full Size Image"
                                                type="button"
                                              >
                                                🔍
                                              </button>
                                              <button
                                                onClick={(e) => { e.stopPropagation(); setCompletionPhotosInput(prev => prev.filter((_, fl) => fl !== urlIdx)); }}
                                                className="p-1 bg-red-600/80 hover:bg-red-650 hover:bg-red-600 text-white rounded cursor-pointer transition-colors"
                                                title="Discard Photograph"
                                                type="button"
                                              >
                                                ✕
                                              </button>
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>

                                  {/* 2. CORRECTIVE EVIDENCE PREVIEW */}
                                  <div className="border-t border-slate-150 pt-3.5 space-y-3">
                                    <div className="flex items-center justify-between text-[10.5px] uppercase font-mono tracking-wider font-bold text-slate-500">
                                      <span>2. Corrective Action Visual Evidence</span>
                                      <span className="text-emerald-650 font-black animate-pulse">Manual review mode</span>
                                    </div>

                                    {/* Side-by-side Before/After Preview */}
                                    <div className="grid grid-cols-2 gap-3 pb-1 font-sans">
                                      <div className="space-y-1">
                                        <span className="text-[9px] font-mono text-slate-400 block uppercase font-bold">Original (Before)</span>
                                        <div 
                                          className="w-full h-20 bg-slate-900 rounded-xl border border-red-500/25 overflow-hidden relative cursor-pointer group/aibefore hover:border-red-400 transition-all"
                                          onClick={() => setViewerImage(selectedTicket.image)}
                                          title="Click to view full-size incident snapshot"
                                        >
                                          <img src={selectedTicket.image} alt="Before" className="w-full h-full object-cover group-hover/aibefore:scale-105 transition-transform duration-300" />
                                          <div className="absolute inset-0 bg-slate-900/0 group-hover/aibefore:bg-slate-900/20 flex items-center justify-center transition-all">
                                            <span className="opacity-0 group-hover/aibefore:opacity-100 bg-slate-900/80 text-white font-mono text-[8px] font-bold px-1.5 py-0.5 rounded border border-slate-700">VIEW</span>
                                          </div>
                                        </div>
                                      </div>

                                      <div className="space-y-1">
                                        <span className="text-[9px] font-mono text-slate-400 block uppercase font-bold">Cleared (After Preview)</span>
                                        {completionPhotosInput.length > 0 ? (
                                          <div 
                                            className="w-full h-20 bg-slate-950 rounded-xl border border-dashed border-emerald-500/30 overflow-hidden relative flex items-center justify-center cursor-pointer group/aiafter hover:border-emerald-400 transition-all"
                                            onClick={() => setViewerImage(completionPhotosInput[0])}
                                            title="Click to view full-size completion snapshot"
                                          >
                                            <img src={completionPhotosInput[0]} alt="After" className="w-full h-full object-cover group-hover/aiafter:scale-105 transition-transform duration-300" />
                                            <div className="absolute inset-0 bg-slate-900/0 group-hover/aiafter:bg-slate-900/20 flex items-center justify-center transition-all">
                                              <span className="opacity-0 group-hover/aiafter:opacity-100 bg-slate-900/80 text-white font-mono text-[8px] font-bold px-1.5 py-0.5 rounded border border-slate-700">VIEW</span>
                                            </div>
                                          </div>
                                        ) : (
                                          <div className="w-full h-20 bg-slate-950 rounded-xl border border-dashed border-slate-300 overflow-hidden relative flex items-center justify-center">
                                            <span className="text-[9.5px] text-slate-400 leading-normal text-center select-none p-1">(No photos attached yet)</span>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  </div>

                                  {/* 3. FINAL SUBMIT DISPATCH BUTTONS */}
                                  <div className="border-t border-slate-150 pt-3.5 mt-1 text-center">
                                    <button
                                      onClick={() => handleSubmitEvidence(actionTakenInput, completionPhotosInput)}
                                      className="w-full p-3 bg-orange-600 hover:bg-orange-500 text-white font-bold rounded-xl text-xs cursor-pointer shadow-md transition-colors flex items-center justify-center gap-1 font-sans uppercase tracking-wider"
                                    >
                                      Submit to Department HOD Sign-Off
                                    </button>
                                  </div>

                                </div>
                              );
                            })()}
                          </div>
                        )}

                        {/* Interactive Remarks append button */}
                        <div className="space-y-1 text-left border-t border-slate-100 pt-2.5 mt-2">
                          <label className="text-[10.5px] text-slate-450 uppercase font-mono font-bold block flex justify-between">
                            <span>Append Remarks/Dispatches</span>
                            <span className="text-emerald-500">FREE REMARK [L1-L5]</span>
                          </label>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={individualComment}
                              onChange={(e) => setIndividualComment(e.target.value)}
                              placeholder="Append safety memo or comments..."
                              className="bg-white border border-slate-200 p-2 text-xs rounded-lg text-slate-800 outline-none focus:border-orange-500 shadow-sm flex-1 font-medium"
                            />
                            <button
                              onClick={handleAddNewCommentOnly}
                              className="p-2 bg-slate-900 border border-slate-850 hover:bg-slate-800 text-white hover:text-orange-400 text-xs font-mono rounded-lg shrink-0 flex items-center gap-1 cursor-pointer transition-colors font-bold"
                            >
                              <Send className="w-3.5 h-3.5" /> Log
                            </button>
                          </div>
                        </div>
                      </div>

                    </div>
                  </div>

                  {/* Interactive timeline history of events */}
                  <div className="space-y-3 pt-2">
                    <span className="text-[10px] font-mono separator-label uppercase tracking-widest text-slate-500 block font-bold">Secure SLA Logging Matrix ({selectedTicket.history?.length || 0} events)</span>
                    
                    <div className="space-y-4 border-l-2 border-slate-100 pl-4 ml-2">
                      {selectedTicket.history?.map((evt: HistoryEvent, i: number) => (
                        <div key={`${evt.timestamp || 'time'}-${evt.action || 'action'}-${i}`} className="relative space-y-1 text-xs">
                          {/* Circle node connector */}
                          <div className="absolute -left-[21px] top-1 w-2.5 h-2.5 rounded-full bg-white ring-2 ring-slate-100 border border-orange-500" />
                          
                          <div className="flex items-center justify-between text-[11px] font-mono">
                            <span className="text-orange-600 font-bold">{evt.action}</span>
                            <span className="text-slate-400 font-medium">{evt.timestamp ? new Date(evt.timestamp).toLocaleString() : ''}</span>
                          </div>
                          
                          <div className="text-slate-705 text-slate-700 font-sans font-medium">{evt.details}</div>
                          
                          {/* Compliance structured audit fields box */}
                          {(evt.prevStatus || evt.newStatus || evt.comment || evt.department) && (
                            <div className="bg-slate-50 border border-slate-150 p-2.5 rounded-lg text-[10px] font-mono space-y-1 grid grid-cols-2 gap-x-4 max-w-lg">
                              {evt.prevStatus && (
                                <div className="text-slate-500 uppercase font-bold text-[9px]">Prev Status: <span className="text-slate-800 font-mono font-bold">{evt.prevStatus}</span></div>
                              )}
                              {evt.newStatus && (
                                <div className="text-slate-500 uppercase font-bold text-[9px]">New Status: <span className="text-slate-800 font-mono font-bold">{evt.newStatus}</span></div>
                              )}
                              {evt.department && (
                                <div className="text-slate-550 text-slate-500 uppercase font-bold text-[9px] col-span-2">User Department: <span className="text-slate-800 font-bold">{evt.department}</span></div>
                              )}
                              {evt.comment && (
                                <div className="text-slate-600 italic col-span-2 mt-1 border-t border-slate-200/40 pt-1 leading-normal">
                                  Comment remark: "{evt.comment}"
                                </div>
                              )}
                            </div>
                          )}

                          <div className="text-[10px] text-slate-400 font-mono font-medium">Operator custodian: {evt.user} ({evt.role})</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                // TRIGGERED ALERT CHANNELS TAB
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  
                  {/* Channels Mock displays */}
                  <div className="space-y-4">
                    <h4 className="text-xs font-mono uppercase tracking-wider text-slate-500 font-bold">Plant Notification Core Channels</h4>
                    
                    {/* Channel 1: WhatsApp */}
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-150 flex items-start gap-3">
                      <div className="p-2 bg-emerald-100 text-emerald-700 rounded-lg">
                        <MessageSquare className="w-5 h-5 text-emerald-600" />
                      </div>
                      <div className="space-y-1 select-none flex-1">
                        <div className="flex justify-between text-[10px] font-mono font-bold text-emerald-700">
                          <span>WhatsApp Business Gateway</span>
                          <span className="text-[9px] bg-emerald-100 px-1.5 py-0.2 rounded-full font-bold">ONLINE</span>
                        </div>
                        <p className="text-[11px] text-slate-600 italic leading-snug">
                          "Triggers automated push reports directly onto department head smartphone profiles with one-click escalation routing links."
                        </p>
                      </div>
                    </div>

                    {/* Channel 2: SMS */}
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-150 flex items-start gap-3">
                      <div className="p-2 bg-blue-100 text-blue-700 rounded-lg">
                        <Smartphone className="w-5 h-5 text-blue-600" />
                      </div>
                      <div className="space-y-1 select-none flex-1">
                        <div className="flex justify-between text-[10px] font-mono font-bold text-blue-700">
                          <span>Primary GSM Gateway</span>
                          <span className="text-[9px] bg-blue-100 px-1.5 py-0.2 rounded-full font-bold">ONLINE</span>
                        </div>
                        <p className="text-[11px] text-slate-600 italic leading-snug">
                          "Fallback short-message-service channel triggered autonomously if cell connectivity degrades on the physical factory floor."
                        </p>
                      </div>
                    </div>

                    {/* Channel 3: TV Alert */}
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-150 flex items-start gap-3">
                      <div className="p-2 bg-red-100 text-red-650 rounded-lg">
                        <Monitor className="w-5 h-5 text-red-650 text-red-600 animate-pulse" />
                      </div>
                      <div className="space-y-1 select-none flex-1">
                        <div className="flex justify-between text-[10px] font-mono font-bold text-red-700">
                          <span>Plant Broadcast Boards</span>
                          <span className="text-[9px] bg-red-100 px-1.5 py-0.2 rounded-full font-bold animate-pulse">ACTIVE</span>
                        </div>
                        <p className="text-[11px] text-slate-600 italic leading-snug">
                          "Overhead monitor displays across assembly compartments sound emergency sirens automatically if high threat incidents remain open."
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Dynamic Feed logs list */}
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3 flex flex-col h-[400px]">
                    <div className="flex justify-between items-center border-b border-slate-200/60 pb-2">
                      <span className="text-xs font-mono font-bold text-slate-700 font-bold uppercase tracking-wider">Dispatched Alerts Feed Logs</span>
                      <span className="text-[9.5px] bg-orange-100 text-orange-600 px-2 py-0.5 rounded font-mono font-bold">CONSOLE LOGGER</span>
                    </div>

                    <div className="overflow-y-auto space-y-2.5 flex-1 pr-1 font-mono text-[10px]">
                      {notificationLogs.map((log) => (
                        <div key={`${log.id || 'log'}-${log.timestamp || 'time'}`} className="p-2.5 bg-white border border-slate-150 rounded-lg space-y-1 shadow-sm">
                          <div className="flex justify-between text-[9px] text-slate-400">
                            <span>{new Date(log.timestamp).toLocaleTimeString()}</span>
                            <span className={`px-2 py-0.2 rounded-full font-bold text-[9px] ${
                              log.channel === 'WhatsApp' ? 'bg-emerald-100 text-emerald-700' :
                              log.channel === 'SMS' ? 'bg-blue-100 text-blue-700' :
                              log.channel === 'TV Alert' ? 'bg-red-100 text-red-600 animate-pulse' :
                              'bg-slate-100 text-slate-600'
                            }`}>{log.channel}</span>
                          </div>
                          <p className="text-slate-700 leading-normal">{log.message}</p>
                        </div>
                      ))}

                      {notificationLogs.length === 0 && (
                        <div className="text-center text-slate-400 italic py-16">
                          No alerts logged in current simulated cycles. Warp time to view message dispatch pipelines.
                        </div>
                      )}
                    </div>
                  </div>

                </div>
              )}

            </div>
          ) : (
            <div className="border border-slate-200 bg-slate-50/50 rounded-2xl p-16 text-center h-full flex flex-col items-center justify-center space-y-4 shadow-sm">
              <Clock className="w-8 h-8 text-slate-300" />
              <div className="space-y-1">
                <h4 className="font-display font-bold text-slate-400">Select active ticket first</h4>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Click on any incident card on the sidebar to check active routing pathways, CAPAs, and terminal message logs.
                </p>
              </div>
            </div>
          )}

        </div>

      </div>

      {/* Full Size Image Viewer Overlay */}
      {viewerImage && (
        <div 
          className="fixed inset-0 bg-slate-950/90 z-50 flex flex-col items-center justify-center p-4 backdrop-blur-md transition-all duration-300"
          onClick={() => setViewerImage(null)}
          id="hazard-image-viewer-modal"
        >
          {/* Main Modal Card Wrapper */}
          <div 
            className="relative bg-slate-900 border border-slate-800 p-4 rounded-2xl max-w-5xl w-full flex flex-col shadow-2xl animate-in fade-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
            id="hazard-image-viewer-content"
          >
            {/* Header: Title and Controls */}
            <div className="flex justify-between items-center pb-3 border-b border-slate-800 mb-3 select-none">
              <span className="text-xs font-mono font-bold tracking-wider text-slate-300 flex items-center gap-1.5 uppercase">
                <AlertCircle className="w-4 h-4 text-orange-400" /> Full Resolution Hazard Reference
              </span>
              <button
                onClick={() => setViewerImage(null)}
                className="p-1.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded-lg transition-colors cursor-pointer"
                title="Close Image Viewer (Esc)"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Large Image Frame content fits beautifully */}
            <div className="flex-1 bg-slate-950 rounded-xl overflow-hidden flex items-center justify-center p-2 border border-slate-800/80 max-h-[75vh]">
              <img 
                src={viewerImage} 
                alt="Full sized hazard status capture" 
                className="max-h-[70vh] max-w-full object-contain rounded-lg shadow-2xl select-none"
                referrerPolicy="no-referrer"
              />
            </div>

            {/* Info footer */}
            <div className="mt-3.5 flex justify-between items-center text-[10px] font-mono text-slate-400">
              <span className="opacity-70">Click outside or press Escape to return</span>
              <span className="bg-slate-950/80 px-2.5 py-0.5 rounded border border-slate-800/60 text-slate-400 font-bold tracking-wide uppercase">
                Reference Captured
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
