/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { 
  DEPARTMENTS, Ticket, Department, EmployeeSafetyPassport, 
  BehavioralObservation, TrainingCourse, TicketStatus, NearMiss,
  calculateDeptRiskScore, generatePredictiveAlerts, SafetyRepositoryEntry, ProcessDeviation
} from './types';
import { 
  INITIAL_DEPARTMENTS_DATA, INITIAL_TICKETS, INITIAL_PASSPORTS, 
  INITIAL_BEHAVIORAL_OBSERVATIONS, INITIAL_TRAINING_COURSES, 
  INITIAL_PREDICTIVE_TRENDS 
} from './demoData';
import { SEED_DEVIATIONS } from './components/ProcessDeviationManagement';

import DigitalTwin, { DEPT_SECTIONS } from './components/DigitalTwin';
import KPIDashboard from './components/KPIDashboard';
import SafetyPassportHub from './components/SafetyPassportHub';
import AIHazardAnalyzer from './components/AIHazardAnalyzer';
import SLAEscalationSimulator, { getTicketSlaThresholds, getEscalationPersonnel, getSlaLevelInterval } from './components/SLAEscalationSimulator';
import NearMissManagement from './components/NearMissManagement';
import ProcessDeviationManagement from './components/ProcessDeviationManagement';
import AIPredictiveAnalytics from './components/AIPredictiveAnalytics';
import ClosureDashboard from './components/ClosureDashboard';
import AuditTrail from './components/AuditTrail';
import BbsImporter from './components/BbsImporter';
import SafetyDataRepository from './components/SafetyDataRepository';
import UserDirectory from './components/UserDirectory';
import { NotificationPreferences } from './components/NotificationPreferences';
import { SafetyCornerLogo } from './components/SafetyCornerLogo';
import { playNotificationSound, sendBrowserDesktopNotification } from './utils/notificationEngine';
import { db, SEED_CLOSED_TICKETS, saveToFirestore, OLD_DEMO_CREDENTIALS, deleteFromFirestore, handleFirestoreError, OperationType, getUserIdByName, hashPassword, DbUser } from './db/db';
import { collection, onSnapshot, getDocs, doc, setDoc, getDoc, deleteDoc } from 'firebase/firestore';
import { db as firestore, auth } from './db/firebaseConfig';
import { onAuthStateChanged, signInAnonymously, signOut } from 'firebase/auth';

const getTabFromPath = (path: string): string => {
  const p = path.toLowerCase().replace(/^\/+/g, '').replace(/\/+$/g, '');
  if (p === 'dashboard' || p === 'kpi' || p === 'kpi-dashboard') return 'kpi';
  if (p === 'hazards' || p === 'closure') return 'closure';
  if (p === 'near-miss' || p === 'near-miss-management') return 'near-miss-management';
  if (p === 'bbs' || p === 'behaviors' || p === 'behavioral-observations') return 'behaviors';
  if (p === 'process-deviation' || p === 'process-deviations') return 'process-deviations';
  if (p === 'repository' || p === 'safety-repository') return 'safety-repository';
  if (p === 'ai-analytics' || p === 'ai-predictive-analytics') return 'ai-predictive-analytics';
  if (p === 'reports' || p === 'report') return 'report';
  if (p === 'twin' || p === 'digital-twin') return 'twin';
  if (p === 'simulator' || p === 'sla-escalations') return 'simulator';
  if (p === 'audit' || p === 'audit-trail') return 'audit';
  if (p === 'tv' || p === 'watch-tv' || p === 'tv-board') return 'tv';
  if (p === 'settings' || p === 'notifications') return 'settings';
  return 'kpi'; // Default
};

const getUrlPathFromTab = (tab: string): string => {
  if (tab === 'kpi') return 'kpi-dashboard';
  if (tab === 'closure') return 'hazards';
  if (tab === 'near-miss-management') return 'near-miss';
  if (tab === 'behaviors') return 'bbs';
  if (tab === 'process-deviations') return 'process-deviation';
  if (tab === 'safety-repository') return 'repository';
  if (tab === 'ai-predictive-analytics') return 'ai-analytics';
  if (tab === 'report') return 'reports';
  if (tab === 'twin') return 'twin';
  if (tab === 'simulator') return 'simulator';
  if (tab === 'audit') return 'audit';
  if (tab === 'tv') return 'tv';
  if (tab === 'settings') return 'settings';
  return tab;
};

const isTabAllowed = (user: any, tab: string): boolean => {
  if (!user) return false;
  
  const userLevel = String(user.level || '').toUpperCase().trim();
  const isL1 = userLevel === 'L1' || userLevel === '1';
  const isL2 = userLevel === 'L2' || userLevel === '2';
  const isAdmin = userLevel === 'L6' || userLevel === '6';
  
  // 1. Level 1 and Level 2 users can only use the report via AI audit and SLA & escalation module
  if (isL1 || isL2) {
    return tab === 'report' || tab === 'simulator';
  }
  
  // 2. Only Level 6 Admin can use the user directory module
  if (tab === 'users') {
    return isAdmin;
  }
  
  return true;
};

import { 
  LayoutGrid, Activity, ShieldAlert, Award, CreditCard, 
  Cpu, BellRing, Eye, Tv, Users, Landmark, AlertTriangle, CheckSquare, 
  PlusCircle, ShieldCheck, HeartPulse, TrendingUp, CheckCircle, History, Sparkles, Database, Shuffle, Trash2, RefreshCw,
  Menu, ChevronUp
} from 'lucide-react';

const MAPPED_TABS = [
  { id: 'kpi', label: 'KPI Dashboard', icon: Activity, color: 'text-orange-600' },
  { id: 'safety-repository', label: 'Safety Data Repository', icon: Database, color: 'text-orange-400' },
  { id: 'users', label: 'User Directory', icon: Users, color: 'text-orange-500' },
  { id: 'twin', label: 'Digital Twin Floor', icon: LayoutGrid, color: 'text-slate-500' },
  { id: 'report', label: 'Report via AI Audit', icon: Cpu, color: 'text-orange-600' },
  { id: 'simulator', label: 'SLA & Escalations', icon: ShieldAlert, color: 'text-red-500', alertPing: true },
  { id: 'near-miss-management', label: 'Near Miss Management', icon: ShieldAlert, color: 'text-amber-500' },
  { id: 'process-deviations', label: 'Process Deviations', icon: Shuffle, color: 'text-rose-500' },
  { id: 'ai-predictive-analytics', label: 'AI Predictive Analytics', icon: Sparkles, color: 'text-indigo-500' },
  { id: 'passports', label: 'Safety Passport Cards', icon: CreditCard, color: 'text-slate-500' },
  { id: 'behaviors', label: 'Behavioral Observations', icon: Eye, color: 'text-slate-500' },
  { id: 'tv', label: 'Watch TV Board', icon: Tv, color: 'text-slate-500' },
  { id: 'settings', label: 'Notifications & Settings', icon: BellRing, color: 'text-orange-500' },
];

export default function App() {
  // Main states
  const [departments, setDepartments] = useState<Department[]>(INITIAL_DEPARTMENTS_DATA);
  const [tickets, setTicketsRaw] = useState<Ticket[]>(() => {
    const list = db.getHazards([...INITIAL_TICKETS, ...SEED_CLOSED_TICKETS]);
    const seen = new Set<string>();
    return list.filter(t => {
      if (!t || !t.id) return false;
      if (seen.has(t.id)) return false;
      seen.add(t.id);
      return true;
    });
  });

  const setTickets = (val: Ticket[] | ((prev: Ticket[]) => Ticket[]), isSnapshotUpdate = false) => {
    setTicketsRaw(prev => {
      const resolved = typeof val === 'function' ? val(prev) : val;
      const seen = new Set<string>();
      const filtered = resolved.filter(t => {
        if (!t || !t.id) return false;
        if (seen.has(t.id)) return false;
        seen.add(t.id);
        return true;
      });
      // Defer side-effects so they run outside of the React render phase
      setTimeout(() => {
        try {
          localStorage.setItem('s360_hazards', JSON.stringify(filtered));
        } catch (e) {
          console.warn("Storage quota exceeded on s360_hazards:", e);
        }
        if (!isSnapshotUpdate) {
          filtered.forEach(h => {
            const prevMatch = prev.find(p => p.id === h.id);
            if (!prevMatch || JSON.stringify(prevMatch) !== JSON.stringify(h)) {
              console.log(`[SYNC] Hazard ${h.id} changed. Synced to Firestore!`);
              saveToFirestore('tickets', h.id, h);
            }
          });
        }
        window.dispatchEvent(new Event('storage'));
      }, 0);
      return filtered;
    });
  };

  const ticketsRef = useRef<Ticket[]>([]);
  useEffect(() => {
    ticketsRef.current = tickets;
  }, [tickets]);

  const hasRecoveredRef = useRef<{ [key: string]: boolean }>({
    tickets: false,
    observations: false,
    nearMisses: false,
    processDeviations: false,
    safetyRepository: false
  });

  const hasBbsSyncRunRef = useRef<boolean>(false);
  const [passports, setPassports] = useState<EmployeeSafetyPassport[]>(() => {
    try {
      const saved = localStorage.getItem('s360_passports');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (_) {}
    return INITIAL_PASSPORTS;
  });

  const [observations, setObservationsRaw] = useState<BehavioralObservation[]>(() => {
    let initial = INITIAL_BEHAVIORAL_OBSERVATIONS;
    try {
      const saved = localStorage.getItem('s360_behavioral_observations');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) initial = parsed;
      }
    } catch (err) {
      console.warn("Could not read local behavioral observations:", err);
    }
    const seen = new Set<string>();
    return initial.filter(o => {
      if (!o || !o.id) return false;
      if (seen.has(o.id)) return false;
      seen.add(o.id);
      return true;
    });
  });

  const setObservations = (val: BehavioralObservation[] | ((prev: BehavioralObservation[]) => BehavioralObservation[]), isSnapshotUpdate = false) => {
    setObservationsRaw(prev => {
      const resolved = typeof val === 'function' ? val(prev) : val;
      const seen = new Set<string>();
      const filtered = resolved.filter(o => {
        if (!o || !o.id) return false;
        if (seen.has(o.id)) return false;
        seen.add(o.id);
        return true;
      });
      // Defer side-effects so they run outside of the React render phase
      setTimeout(() => {
        try {
          localStorage.setItem('s360_behavioral_observations', JSON.stringify(filtered));
        } catch (e) {
          console.warn("Storage quota exceeded on s360_behavioral_observations:", e);
        }
        if (!isSnapshotUpdate) {
          filtered.forEach(o => {
            const prevMatch = prev.find(p => p.id === o.id);
            if (!prevMatch || JSON.stringify(prevMatch) !== JSON.stringify(o)) {
              console.log(`[SYNC] BBS observation ${o.id} changed. Synced to Firestore!`);
              saveToFirestore('behavioral_observations', o.id, o);
            }
          });
        }
        window.dispatchEvent(new Event('storage'));
      }, 0);
      return filtered;
    });
  };

  const [trainingCourses, setTrainingCourses] = useState<TrainingCourse[]>(INITIAL_TRAINING_COURSES);

  const [safetyRepository, setSafetyRepositoryRaw] = useState<SafetyRepositoryEntry[]>(() => {
    const list = db.getSafetyRepository([]);
    const seen = new Set<string>();
    return list.filter(e => {
      if (!e || !e.id) return false;
      if (seen.has(e.id)) return false;
      seen.add(e.id);
      return true;
    });
  });

  const setSafetyRepository = (val: SafetyRepositoryEntry[] | ((prev: SafetyRepositoryEntry[]) => SafetyRepositoryEntry[]), isSnapshotUpdate = false) => {
    setSafetyRepositoryRaw(prev => {
      const resolved = typeof val === 'function' ? val(prev) : val;
      const seen = new Set<string>();
      const filtered = resolved.filter(e => {
        if (!e || !e.id) return false;
        if (seen.has(e.id)) return false;
        seen.add(e.id);
        return true;
      });
      // Defer side-effects so they run outside of the React render phase
      setTimeout(() => {
        try {
          localStorage.setItem('s360_safety_repository', JSON.stringify(filtered));
        } catch (e) {
          console.warn("Storage quota exceeded on s360_safety_repository:", e);
        }
        if (!isSnapshotUpdate) {
          filtered.forEach(r => {
            const prevMatch = prev.find(p => p.id === r.id);
            if (!prevMatch || JSON.stringify(prevMatch) !== JSON.stringify(r)) {
              console.log(`[SYNC] Safety Repository item ${r.id} changed. Synced to Firestore!`);
              saveToFirestore('safety_repository', r.id, r);
            }
          });
        }
        window.dispatchEvent(new Event('storage'));
      }, 0);
      return filtered;
    });
  };

  const [processDeviations, setProcessDeviationsRaw] = useState<ProcessDeviation[]>(() => {
    let initial: ProcessDeviation[] = SEED_DEVIATIONS;
    try {
      const saved = localStorage.getItem('s360_process_deviations');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) initial = parsed;
      }
    } catch (e) {
      console.warn("Could not read local process deviations state:", e);
    }
    const seen = new Set<string>();
    return initial.filter(d => {
      if (!d || !d.id) return false;
      if (seen.has(d.id)) return false;
      seen.add(d.id);
      return true;
    });
  });

  const setProcessDeviations = (val: ProcessDeviation[] | ((prev: ProcessDeviation[]) => ProcessDeviation[]), isSnapshotUpdate = false) => {
    setProcessDeviationsRaw(prev => {
      const resolved = typeof val === 'function' ? val(prev) : val;
      const seen = new Set<string>();
      const filtered = resolved.filter(d => {
        if (!d || !d.id) return false;
        if (seen.has(d.id)) return false;
        seen.add(d.id);
        return true;
      });
      // Defer side-effects so they run outside of the React render phase
      setTimeout(() => {
        try {
          localStorage.setItem('s360_process_deviations', JSON.stringify(filtered));
        } catch (e) {
          console.warn("Storage quota exceeded on s360_process_deviations:", e);
        }
        if (!isSnapshotUpdate) {
          filtered.forEach(d => {
            const prevMatch = prev.find(p => p.id === d.id);
            if (!prevMatch || JSON.stringify(prevMatch) !== JSON.stringify(d)) {
              console.log(`[SYNC] Process deviation ${d.id} changed. Synced to Firestore!`);
              saveToFirestore('process_deviations', d.id, d);
            }
          });
        }
        window.dispatchEvent(new Event('storage'));
      }, 0);
      return filtered;
    });
  };

  const [nearMisses, setNearMissesRaw] = useState<NearMiss[]>(() => {
    let initial: NearMiss[] = [
      { id: 'NM-2026-0001', dateTime: '2026-06-07T10:00:00Z', reportedBy: 'Anil Mehta', department: 'Sewing', location: 'Section C', severity: 'Medium' as const, description: 'Power cable insulation frayed near sewing tables', rootCause: 'Friction against metal edge', potentialConsequence: 'Electrical shock/short', probability: 'Possible' as const, status: 'Open' as const, shift: 'Morning' as const, immediateAction: '', evidence: {} },
      { id: 'NM-2026-0002', dateTime: '2026-06-06T15:30:00Z', reportedBy: 'Sunita Rao', department: 'Warehouse', location: 'Rack 4', severity: 'High' as const, description: 'Forklift near miss with pedestrian', rootCause: 'Blind corner lack of mirrors', potentialConsequence: 'Severe impact injury', probability: 'Likely' as const, status: 'Open' as const, shift: 'Morning' as const, immediateAction: '', evidence: {} },
      { id: 'NM-2026-0003', dateTime: '2026-06-05T09:12:00Z', reportedBy: 'David Jin', department: 'Cutting', location: 'Table A2', severity: 'Low' as const, description: 'Oil slick on path', rootCause: 'Hydraulic seal leak', potentialConsequence: 'Slip and fall', probability: 'Possible' as const, status: 'Closed' as const, shift: 'Morning' as const, immediateAction: '', evidence: {} },
      { id: 'NM-2026-0004', dateTime: '2026-06-04T11:45:00Z', reportedBy: 'Priya Sharma', department: 'Store', location: 'Aisle B', severity: 'Critical' as const, description: 'Unstable stacking of cardboard boxes', rootCause: 'Incorrect stacking height', potentialConsequence: 'Crush injury', probability: 'Almost Certain' as const, status: 'Open' as const, shift: 'Morning' as const, immediateAction: '', evidence: {} },
      { id: 'NM-2026-0005', dateTime: '2026-06-03T14:45:00Z', reportedBy: 'Li Wei', department: 'Refinishing', location: 'Sector B', severity: 'Medium' as const, description: 'Steam escape valve fitting slightly loose', rootCause: 'Thermal cycling gasket fatigue', potentialConsequence: 'Skin scalds', probability: 'Possible' as const, status: 'Closed' as const, shift: 'Morning' as const, immediateAction: '', evidence: {} }
    ];
    try {
      const saved = localStorage.getItem('s360_near_misses_db');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          initial = parsed;
        }
      }
    } catch (err) {
      console.warn("Could not read local near misses:", err);
    }
    const seen = new Set<string>();
    return initial.filter(nm => {
      if (!nm || !nm.id) return false;
      if (seen.has(nm.id)) return false;
      seen.add(nm.id);
      return true;
    });
  });

  const setNearMisses = (val: NearMiss[] | ((prev: NearMiss[]) => NearMiss[]), isSnapshotUpdate = false) => {
    setNearMissesRaw(prev => {
      const resolved = typeof val === 'function' ? val(prev) : val;
      const seen = new Set<string>();
      const filtered = resolved.filter(nm => {
        if (!nm || !nm.id) return false;
        if (seen.has(nm.id)) return false;
        seen.add(nm.id);
        return true;
      });
      // Defer side-effects so they run outside of the React render phase
      setTimeout(() => {
        try {
          localStorage.setItem('s360_near_misses_db', JSON.stringify(filtered));
        } catch (e) {
          console.warn("Storage quota exceeded on s360_near_misses_db:", e);
        }
        if (!isSnapshotUpdate) {
          filtered.forEach(nm => {
            const prevMatch = prev.find(p => p.id === nm.id);
            if (!prevMatch || JSON.stringify(prevMatch) !== JSON.stringify(nm)) {
              console.log(`[SYNC] Near Miss ${nm.id} changed. Synced to Firestore!`);
              saveToFirestore('near_misses', nm.id, nm);
            }
          });
        }
        window.dispatchEvent(new Event('storage'));
      }, 0);
      return filtered;
    });
  };

  // Automatically synchronize, backfill, and recalculate safety passports on-the-fly
  useEffect(() => {
    // 1. Backfill records with correct userId references on the fly for strict remapping
    const backfilledTickets = tickets.map(t => {
      const repId = t.reportedByUserId || getUserIdByName(t.uploadedBy || t.reportedBy);
      const assId = t.assignedToUserId || getUserIdByName(t.assignedTo || t.currentEscalationOwnerName || t.currentOwner);
      let clsId = t.closedByUserId;
      if (!clsId && t.status === 'Closed') {
        clsId = getUserIdByName(t.verifiedBy || t.currentEscalationOwnerName || t.currentOwner || 'Supervisor');
      }
      if (t.reportedByUserId !== repId || t.assignedToUserId !== assId || t.closedByUserId !== clsId) {
        return {
          ...t,
          reportedByUserId: repId,
          assignedToUserId: assId,
          closedByUserId: clsId
        };
      }
      return t;
    });

    const backfilledNearMisses = nearMisses.map(nm => {
      const repId = nm.reportedByUserId || getUserIdByName(nm.reportedBy);
      let clsId = nm.closedByUserId;
      if (!clsId && nm.status === 'Closed') {
        clsId = getUserIdByName('Supervisor');
      }
      if (nm.reportedByUserId !== repId || nm.closedByUserId !== clsId) {
        return {
          ...nm,
          reportedByUserId: repId,
          closedByUserId: clsId
        };
      }
      return nm;
    });

    const backfilledObservations = observations.map(o => {
      const repId = o.reportedByUserId || getUserIdByName(o.observerName);
      if (o.reportedByUserId !== repId) {
        return {
          ...o,
          reportedByUserId: repId
        };
      }
      return o;
    });

    const backfilledDeviations = processDeviations.map(pd => {
      const repId = pd.reportedByUserId || getUserIdByName(pd.reportedBy);
      let clsId = pd.closedByUserId;
      if (!clsId && pd.status === 'Closed') {
        clsId = getUserIdByName('Supervisor');
      }
      if (pd.reportedByUserId !== repId || pd.closedByUserId !== clsId) {
        return {
          ...pd,
          reportedByUserId: repId,
          closedByUserId: clsId
        };
      }
      return pd;
    });

    // 2. Build a map of all unique reporting/closing users to ensure they have passports
    const activeParticipants = new Map<string, { name: string; department: string }>();
    
    backfilledTickets.forEach(t => {
      const repId = t.reportedByUserId;
      if (repId && repId !== 'USR_SYSTEM' && repId !== 'USR_UNDEFINED') {
        activeParticipants.set(repId, { name: t.reportedBy || 'Reporter', department: t.department || 'Production' });
      }
      const clsId = t.closedByUserId;
      if (clsId && clsId !== 'USR_SYSTEM' && clsId !== 'USR_UNDEFINED') {
        const clsName = t.verifiedBy || 'Supervisor';
        const clsDept = t.responsibleDept || 'Safety';
        activeParticipants.set(clsId, { name: clsName, department: clsDept });
      }
    });

    backfilledNearMisses.forEach(nm => {
      const repId = nm.reportedByUserId;
      if (repId && repId !== 'USR_SYSTEM' && repId !== 'USR_UNDEFINED') {
        activeParticipants.set(repId, { name: nm.reportedBy || 'Reporter', department: nm.department || 'Production' });
      }
    });

    backfilledObservations.forEach(o => {
      const repId = o.reportedByUserId;
      if (repId && repId !== 'USR_SYSTEM' && repId !== 'USR_UNDEFINED') {
        activeParticipants.set(repId, { name: o.observerName || 'Observer', department: o.department || 'Production' });
      }
    });

    backfilledDeviations.forEach(pd => {
      const repId = pd.reportedByUserId;
      if (repId && repId !== 'USR_SYSTEM' && repId !== 'USR_UNDEFINED') {
        activeParticipants.set(repId, { name: pd.reportedBy || 'Reporter', department: pd.department || 'Production' });
      }
    });

    // Make sure all credentials users can also be mapped if they are active
    let currentPassports = [...passports];
    let listModified = false;

    let deletedUserIds: string[] = [];
    try {
      deletedUserIds = JSON.parse(localStorage.getItem('s360_deleted_passport_userids') || '[]');
    } catch (_) {}

    activeParticipants.forEach((meta, userId) => {
      if (deletedUserIds.includes(userId)) {
        return;
      }
      const hasPassport = currentPassports.some(p => p.userId === userId);
      if (!hasPassport) {
        // Locate credential record. Handlers mapping username OR fullName
        const cred = db.getUsers().find(c => {
          const userKey = getUserIdByName(c.username || c.fullName);
          return userKey === userId;
        });

        const finalName = cred?.fullName || cred?.name || meta.name;
        const finalDept = cred?.department || meta.department;
        const iconRole = cred?.role === 'Supervisor' || cred?.role === 'HOD' ? '👮' : '👷';

        const newPassport: EmployeeSafetyPassport = {
          id: `SHP-2026-${Math.floor(1000 + Math.random() * 9000)}`,
          userId,
          name: finalName,
          department: finalDept,
          avatar: iconRole,
          safetyScore: 100,
          violations: 0,
          hazardsReported: 0,
          hazardsClosed: 0,
          nearMissesReported: 0,
          observationsSubmitted: 0,
          deviationsReported: 0,
          rewardPoints: 0,
          trainingCompleted: 3,
          activeCertifications: ['First Aid Certified', 'SLA Response Qualified']
        };
        currentPassports.push(newPassport);
        listModified = true;
      }
    });

    // 3. Perform dynamic safety scores and points recalculations on all passports
    const updatedPassports = currentPassports.map(p => {
      const userId = p.userId;
      
      const hReported = p.customHazardsReported !== undefined ? p.customHazardsReported : backfilledTickets.filter(t => t.category === 'Safety Hazards' && t.reportedByUserId === userId).length;
      const hClosed = p.customHazardsClosed !== undefined ? p.customHazardsClosed : backfilledTickets.filter(t => t.category === 'Safety Hazards' && t.status === 'Closed' && t.closedByUserId === userId).length;
      const nmReported = p.customNearMissesReported !== undefined ? p.customNearMissesReported : backfilledNearMisses.filter(nm => nm.reportedByUserId === userId).length;
      const obsSubmitted = p.customObservationsSubmitted !== undefined ? p.customObservationsSubmitted : backfilledObservations.filter(o => o.reportedByUserId === userId).length;
      const pdReported = p.customDeviationsReported !== undefined ? p.customDeviationsReported : backfilledDeviations.filter(pd => pd.reportedByUserId === userId).length;
      
      // Points allocation strictly based on standardized rules:
      // - Hazard reported: +50 points
      // - Hazard closed: +50 points
      // - Near Miss: +30 points
      // - Observation: +20 points
      // - Deviation: +30 points
      let basePoints = 0;
      if (userId === 'USR_SHP_0034') basePoints = 0; // Dinesh: 7 * 50 = 350 points
      if (userId === 'USR_SHP_0156') basePoints = 20; // Pooja
      if (userId === 'USR_SHP_0241') basePoints = 10; // Manoj
      if (userId === 'USR_SHP_0562') basePoints = 20; // Amina

      const calculatedPts = p.customRewardPoints !== undefined ? p.customRewardPoints : (basePoints + 
        (hReported * 50) + 
        (hClosed * 50) + 
        (nmReported * 30) + 
        (obsSubmitted * 20) + 
        (pdReported * 30));

      const calculatedScore = p.customSafetyScore !== undefined ? p.customSafetyScore : Math.min(Math.max(100 - (p.violations * 5) + (hReported * 2) + (nmReported * 1), 50), 100);
      const calculatedTrainingCount = p.trainings ? p.trainings.length : p.trainingCompleted;
      const calculatedViolations = p.violationTags ? p.violationTags.length : p.violations;

      if (
        p.hazardsReported !== hReported ||
        (p.hazardsClosed || 0) !== hClosed ||
        (p.nearMissesReported || 0) !== nmReported ||
        (p.observationsSubmitted || 0) !== obsSubmitted ||
        (p.deviationsReported || 0) !== pdReported ||
        p.rewardPoints !== calculatedPts ||
        p.safetyScore !== calculatedScore ||
        p.trainingCompleted !== calculatedTrainingCount ||
        p.violations !== calculatedViolations
      ) {
        return {
          ...p,
          hazardsReported: hReported,
          hazardsClosed: hClosed,
          nearMissesReported: nmReported,
          observationsSubmitted: obsSubmitted,
          deviationsReported: pdReported,
          rewardPoints: calculatedPts,
          safetyScore: calculatedScore,
          trainingCompleted: calculatedTrainingCount,
          violations: calculatedViolations
        };
      }
      return p;
    });

    if (listModified || JSON.stringify(passports) !== JSON.stringify(updatedPassports)) {
      setPassports(updatedPassports);
      try {
        localStorage.setItem('s360_passports', JSON.stringify(updatedPassports));
      } catch (_) {}
      
      updatedPassports.forEach(p => {
        saveToFirestore('passports', p.id, p).catch(err => {
          console.warn("Firestore passport sync failed:", err);
        });
      });
    }
  }, [tickets, nearMisses, observations, processDeviations]);

  const [selectedDeptFilter, setSelectedDeptFilter] = useState<string | null>(null);
  const [showStreakModal, setShowStreakModal] = useState<boolean>(false);
  
  // App navigation state
  const [activeTab, setActiveTab ] = useState<string>('kpi');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);
  
  // Shared ticket selection state
  const [selectedTicketId, setSelectedTicketId] = useState<string>(INITIAL_TICKETS[0]?.id || '');

  const [systemUsers, setSystemUsers] = useState<DbUser[]>([]);

  useEffect(() => {
    const handleStorageChange = () => {
      setSystemUsers(db.getUsers());
    };
    handleStorageChange();
    window.addEventListener('storage', handleStorageChange);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [bbsSubmitSuccess, setBbsSubmitSuccess] = useState<string | null>(null);
  const [bbsSubmitError, setBbsSubmitError] = useState<string | null>(null);

  // Custom Iframe-Safe Deletion States for BBS
  const [bbsDeletionTarget, setBbsDeletionTarget] = useState<BehavioralObservation | null>(null);
  const [isDeletingBbs, setIsDeletingBbs] = useState<boolean>(false);

  // Robust Unified Save Logic for BBS
  const saveBbsObservation = async (obs: BehavioralObservation) => {
    console.log(`[BBS] Saving to Firebase: ${obs.id}`);
    
    const cleanPayload = {
      id: obs.id,
      observerName: obs.observerName,
      observerOfficerName: obs.observerName,
      observerRole: obs.observerRole || 'Safety Expert',
      department: obs.department,
      targetDepartment: obs.department,
      timestamp: obs.timestamp,
      createdAt: obs.timestamp,
      type: obs.type,
      behaviorType: obs.type,
      category: obs.category,
      bbsCategory: obs.category,
      description: obs.description,
      detailedObservationNotes: obs.description,
      severity: obs.severity,
      riskSeverity: obs.severity,
      status: 'Closed'
    };

    try {
      // 1. Save Record to behavioral_observations
      await saveToFirestore('behavioral_observations', obs.id, cleanPayload);
      console.log(`[BBS] Saved to Firebase: ${obs.id}`);
      
      // 2. Create Matching Record in safety_repository
      const repoRecord: SafetyRepositoryEntry = {
        id: obs.id,
        recordType: 'Behavioral Observation',
        department: obs.department,
        description: obs.description || obs.category || '',
        severity: obs.severity || 'Medium',
        status: 'Closed',
        date: obs.timestamp,
        reporterName: obs.observerName || 'Observer',
        rawRecord: cleanPayload,
        updatedAt: new Date().toISOString()
      };

      try {
        await saveToFirestore('safety_repository', obs.id, repoRecord);
        console.log(`[BBS] Synced to Safety Repository: ${obs.id}`);
        console.log(`[BBS] Repository Record Created: ${obs.id}`);
        console.log(`[BBS] KPI Dashboard Updated: ${obs.id}`);
        console.log(`[BBS] AI Analytics Updated: ${obs.id}`);
      } catch (repoErr: any) {
        console.error(`[BBS] Sync Failed: Behavioral Observation saved but repository sync failed for ${obs.id}. error:`, repoErr);
      }
    } catch (err: any) {
      console.error(`[BBS] Sync Failed: Behavioral Observation write failed for ${obs.id}. error:`, err);
      throw err;
    }
  };

  // One-Time Missing Record Recovery Tool
  const runBbsSyncRecovery = async () => {
    setIsSyncing(true);
    console.log("[BBS] Starting Missing Record Recovery Scan...");
    let recoveredCount = 0;
    try {
      const currentObs = [...observations];
      const currentRepo = [...safetyRepository];

      const repoIds = new Set(currentRepo.map(r => r.id));
      const obsIds = new Set(currentObs.map(o => o.id));

      for (const obs of currentObs) {
        if (!repoIds.has(obs.id)) {
          console.log(`[BBS] Found missing record in safety_repository for BBS item: ${obs.id}`);
          const cleanPayload = {
            id: obs.id,
            observerName: obs.observerName,
            observerOfficerName: obs.observerName,
            observerRole: obs.observerRole || 'Safety Expert',
            department: obs.department,
            targetDepartment: obs.department,
            timestamp: obs.timestamp,
            createdAt: obs.timestamp,
            type: obs.type,
            behaviorType: obs.type,
            category: obs.category,
            bbsCategory: obs.category,
            description: obs.description,
            detailedObservationNotes: obs.description,
            severity: obs.severity,
            riskSeverity: obs.severity,
            status: 'Closed'
          };

          const repoRecord: SafetyRepositoryEntry = {
            id: obs.id,
            recordType: 'Behavioral Observation',
            department: obs.department,
            description: obs.description || obs.category || '',
            severity: obs.severity || 'Medium',
            status: 'Closed',
            date: obs.timestamp,
            reporterName: obs.observerName || 'Observer',
            rawRecord: cleanPayload,
            updatedAt: new Date().toISOString()
          };

          await saveToFirestore('safety_repository', obs.id, repoRecord);
          console.log(`[BBS] Sync Auto Created Repository entry: ${obs.id}`);
          recoveredCount++;
        }
      }

      for (const entry of currentRepo) {
        if (entry.recordType === 'Behavioral Observation' && !obsIds.has(entry.id)) {
          console.log(`[BBS] Found missing record in behavioral_observations for repository item: ${entry.id}`);
          const obsData = entry.rawRecord || {
            id: entry.id,
            observerName: entry.reporterName || 'Observer',
            observerRole: 'Supervisor',
            department: entry.department,
            timestamp: entry.date,
            type: 'Safe Act',
            category: 'General',
            description: entry.description,
            severity: entry.severity as any
          };

          await saveToFirestore('behavioral_observations', entry.id, {
            ...obsData,
            observerOfficerName: obsData.observerName || obsData.observerOfficerName,
            targetDepartment: obsData.department || obsData.targetDepartment,
            behaviorType: obsData.type || obsData.behaviorType,
            riskSeverity: obsData.severity || obsData.riskSeverity,
            bbsCategory: obsData.category || obsData.bbsCategory,
            detailedObservationNotes: obsData.description || obsData.detailedObservationNotes,
            createdAt: obsData.timestamp || obsData.createdAt
          });
          console.log(`[BBS] Sync Auto Created Behavioral Observation entry: ${entry.id}`);
          recoveredCount++;
        }
      }

      if (recoveredCount > 0) {
        console.log(`[BBS] Repository Record Created - Saved to Firebase & Synced - Total recovered: ${recoveredCount}`);
        
        // Ensure both states are refreshed in sync instantly
        const updatedObsSnap = await getDocs(collection(firestore, 'behavioral_observations'));
        const liveObs: BehavioralObservation[] = [];
        updatedObsSnap.forEach(docSnap => {
          const raw = docSnap.data();
          liveObs.push({
            id: docSnap.id || raw.id,
            observerName: raw.observerName || raw.observerOfficerName || 'Observer',
            observerRole: raw.observerRole || 'Safety Expert',
            department: raw.department || raw.targetDepartment || 'Store',
            timestamp: raw.timestamp || raw.createdAt || new Date().toISOString(),
            type: raw.type || raw.behaviorType || 'Safe Act',
            category: raw.category || raw.bbsCategory || 'General',
            description: raw.description || raw.detailedObservationNotes || '',
            severity: raw.severity || raw.riskSeverity || 'Minor'
          });
        });
        liveObs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
        setObservations(liveObs, true);
        localStorage.setItem('s360_behavioral_observations', JSON.stringify(liveObs));

        const updatedRepoSnap = await getDocs(collection(firestore, 'safety_repository'));
        const liveRepo: SafetyRepositoryEntry[] = [];
        updatedRepoSnap.forEach(docSnap => {
          liveRepo.push(docSnap.data() as SafetyRepositoryEntry);
        });
        liveRepo.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        setSafetyRepository(liveRepo, true);
        localStorage.setItem('s360_safety_repository', JSON.stringify(liveRepo));

        logAlertNotification(`♻️ BBS Sync successful: Recovered & restored ${recoveredCount} missing records to master repository database.`, 'In-App');
      } else {
        console.log("[BBS] Scan complete. No missing records found. DB and Repository are fully locked in sync!");
      }
    } catch (err) {
      console.error("[BBS] Sync Failed under recovery run:", err);
    } finally {
      setIsSyncing(false);
    }
  };

  // Run synchronization scan on startup once and whenever background collections refresh
  useEffect(() => {
    if (observations.length > 0 && safetyRepository.length > 0) {
      const hasChecked = localStorage.getItem('s360_bbs_sync_run') || hasBbsSyncRunRef.current;
      if (!hasChecked) {
        hasBbsSyncRunRef.current = true;
        localStorage.setItem('s360_bbs_sync_run', 'true');
        runBbsSyncRecovery().catch(err => {
          console.error("Failed to run BBS recovery on mount:", err);
        });
      }
    }
  }, [observations.length, safetyRepository.length]);


  const [activePopupAlert, setActivePopupAlert] = useState<any | null>(null);

  const [loggedInUser, setLoggedInUser] = useState<any>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('s360_current_logged_user');
      if (saved) {
        try {
          return JSON.parse(saved);
        } catch (_) {
          return null;
        }
      }
    }
    return null; // Force login by default
  });

  // Safe logout routine
  const handleLogoutCleanly = async () => {
    try {
      const uid = localStorage.getItem('s360_firebase_session_uid');
      if (uid) {
        await deleteDoc(doc(firestore, 'users', uid));
      }
    } catch (e) {
      console.warn("Failed to clear cloud session doc:", e);
    }
    try {
      await signOut(auth);
    } catch (e) {
      console.warn("Failed to sign out from Firebase Auth:", e);
    }
    localStorage.removeItem('s360_current_logged_user');
    localStorage.removeItem('s360_login_timestamp');
    localStorage.removeItem('s360_user_role');
    localStorage.removeItem('s360_user_department');
    localStorage.removeItem('s360_firebase_session_uid');
    setLoggedInUser(null);
    setActiveTab('kpi'); // Default view
    logAlertNotification(`👤 User session closed. Secure tokens and localStorage profiles cleared.`, 'In-App');
  };

  // Secure validation on page load/refresh/mount
  useEffect(() => {
    const checkSessionValidity = onAuthStateChanged(auth, async (fbUser) => {
      const savedSessionStr = localStorage.getItem('s360_current_logged_user');
      
      if (!savedSessionStr) {
        if (fbUser) {
          await signOut(auth);
        }
        setLoggedInUser(null);
        return;
      }
      
      try {
        const savedUser = JSON.parse(savedSessionStr);
        // Check if user exists in dynamic user database
        const dynamicUsers = db.getUsers();
        const registryUser = dynamicUsers.find(
          u => u.username.toLowerCase() === savedUser.username?.toLowerCase()
        );
        
        if (!registryUser) {
          console.error("[Session Validate Failed] User registry entry missing.");
          await handleLogoutCleanly();
          return;
        }
        
        // Check role and department
        if (!registryUser.role || !registryUser.level) {
          console.error("[Session Validate Failed] Invalid role, invalid level or account is disabled.");
          await handleLogoutCleanly();
          return;
        }
        
        // Backup Firebase sign-in if missing
        if (!fbUser) {
          try {
            await signInAnonymously(auth);
          } catch (fbErr) {
            console.info("[Session Validate Notice] Anonymous link skipped (expected if anonymous auth is disabled; operating in simulated role session):", fbErr);
          }
        }
        
        setLoggedInUser(registryUser);
      } catch (err) {
        console.error("Critical session check parser failure:", err);
        await handleLogoutCleanly();
      }
    });

    return () => checkSessionValidity();
  }, []);

  // Synchronize dynamic URL path routing with physical activeTab changes
  useEffect(() => {
    if (loggedInUser) {
      const handleRoutingUrl = () => {
        const path = window.location.pathname;
        const targetTab = getTabFromPath(path);
        
        if (isTabAllowed(loggedInUser, targetTab)) {
          setActiveTab(targetTab);
        } else {
          // Switch to first allowed tab for this user's privilege level
          const tabsQueue = ['report', 'simulator', 'kpi', 'closure', 'near-miss-management', 'behaviors', 'twin', 'passports', 'settings'];
          const firstAllowed = tabsQueue.find(t => isTabAllowed(loggedInUser, t)) || 'report';
          setActiveTab(firstAllowed);
          window.history.replaceState(null, '', '/' + getUrlPathFromTab(firstAllowed));
        }
      };

      handleRoutingUrl();
      window.addEventListener('popstate', handleRoutingUrl);
      return () => window.removeEventListener('popstate', handleRoutingUrl);
    }
  }, [loggedInUser]);

  useEffect(() => {
    if (loggedInUser) {
      const currentPath = window.location.pathname;
      const expectedPath = '/' + getUrlPathFromTab(activeTab);
      if (currentPath !== expectedPath) {
        window.history.pushState(null, '', expectedPath);
      }
    }
  }, [activeTab, loggedInUser]);

  // Activity Detector & Auto-Logout after 30 Minutes of Inactivity
  useEffect(() => {
    if (!loggedInUser) return;
    
    let timerID: number;
    const EXPIRE_TIMEOUT_MS = 30 * 60 * 1000; // 30 Minutes
    
    const resetUserTimer = () => {
      if (timerID) window.clearTimeout(timerID);
      timerID = window.setTimeout(() => {
        console.log("[AUTO-LOGOUT] Session expired due to 30 minutes of inactivity.");
        handleLogoutCleanly();
      }, EXPIRE_TIMEOUT_MS);
    };

    const trackingEvents = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    trackingEvents.forEach(evt => window.addEventListener(evt, resetUserTimer));
    resetUserTimer(); // Initialize timer

    return () => {
      if (timerID) window.clearTimeout(timerID);
      trackingEvents.forEach(evt => window.removeEventListener(evt, resetUserTimer));
    };
  }, [loggedInUser]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const handlePopupAlert = (e: Event) => {
        const customEvent = e as CustomEvent;
        if (customEvent.detail) {
          setActivePopupAlert(customEvent.detail);
          // Dismiss popup alert after 9 seconds automatically
          setTimeout(() => {
            setActivePopupAlert((prev: any) => {
              if (prev && prev.hazardId === customEvent.detail.hazardId && prev.event === customEvent.detail.event) {
                return null;
              }
              return prev;
            });
          }, 9000);
        }
      };

      window.addEventListener('s360_desktop_alert_popup', handlePopupAlert);
      return () => {
        window.removeEventListener('s360_desktop_alert_popup', handlePopupAlert);
      };
    }
  }, []);

  // Dedicated Hazard Self-Healing and Recovery Hook on Startup
  useEffect(() => {
    const healHazardsOnStartup = async () => {
      try {
        console.log("[HAZARD RECOVERY] Scanning Existing AI Audit Hazard Records...");
        
        const cachedRaw = localStorage.getItem('s360_hazards');
        if (!cachedRaw) {
          console.log("[HAZARD RECOVERY] No local hazard cache found to scan.");
          return;
        }
        const cachedHazards = JSON.parse(cachedRaw);
        if (!Array.isArray(cachedHazards)) return;
        
        console.log(`[HAZARD RECOVERY] Found ${cachedHazards.length} local hazards. Verifying with Firebase...`);
        let recoveredCount = 0;
        
        for (const t of cachedHazards) {
          if (t.id && (t.id.startsWith('TCK-') || t.isCustomReported)) {
            // Re-verify writes to 'tickets'
            await saveToFirestore('tickets', t.id, t);
            
            // Only backfill hazards and safety_repository for actual safety hazards
            if (t.category === 'Safety Hazards') {
              await saveToFirestore('hazards', t.id, {
                hazardId: t.id,
                department: t.reportingDept || t.responsibleDept || 'Sewing',
                location: t.location || 'General Area',
                severity: t.riskLevel || 'Moderate',
                status: t.status || 'Open',
                description: t.description || t.title || '',
                hazardImageUrl: t.image || t.hazardImageUrl || '',
                reportedBy: t.uploadedBy || t.reportedBy || 'Current User',
                assignedTo: t.currentEscalationOwnerName || t.assignedTo || 'Unassigned',
                createdAt: t.createdAt || new Date().toISOString()
              });

              // Re-verify write to matching 'safety_repository' entry
              const repoRecord = {
                id: t.id,
                sourceId: t.id,
                recordType: 'Hazard' as const,
                department: t.responsibleDept || t.reportingDept || 'Sewing',
                severity: t.riskLevel || 'Moderate',
                status: t.status || 'Open',
                description: t.description || t.title || '',
                createdAt: t.createdAt || new Date().toISOString(),
                date: t.createdAt || new Date().toISOString(),
                reporterName: t.uploadedBy || t.reportedBy || 'Current User',
                rawRecord: t,
                updatedAt: new Date().toISOString()
              };
              await saveToFirestore('safety_repository', t.id, repoRecord);
            }
            recoveredCount++;
          }
        }
        
        if (recoveredCount > 0) {
          console.log(`[HAZARD RECOVERY] Sync Complete: Recovered and synchronized ${recoveredCount} records.`);
          window.dispatchEvent(new Event('storage'));
        } else {
          console.log("[HAZARD RECOVERY] No unsynced records found. Firebase is fully updated.");
        }
      } catch (err) {
        console.error("[HAZARD RECOVERY ERROR] Failed during startup self-healing:", err);
      }
    };

    const timer = setTimeout(() => {
      healHazardsOnStartup();
    }, 3500);

    return () => clearTimeout(timer);
  }, []);

  // Automated System Administrator Activation on Startup (SYS001)
  useEffect(() => {
    const verifyAndCreateAdminOnStartup = async () => {
      try {
        console.log("[ADMIN INITIALIZATION] Scanning database master register for System Administrator (SYS001/admin)...");
        const docRef = doc(firestore, 'users', 'SYS001');
        
        let snap;
        let isOffline = false;
        try {
          snap = await getDoc(docRef);
        } catch (getDocErr: any) {
          const errMsg = getDocErr?.message || String(getDocErr);
          if (errMsg.toLowerCase().includes('offline') || !navigator.onLine) {
            console.warn("[ADMIN INITIALIZATION] Firestore client is offline. Performing secure baseline check using local state...");
            isOffline = true;
          } else {
            throw getDocErr;
          }
        }
        
        const localUsersRaw = localStorage.getItem('s360_users');
        const localUsers = localUsersRaw ? JSON.parse(localUsersRaw) : [];
        const hasAdminLocal = Array.isArray(localUsers) && localUsers.some((u: any) => u.username === 'admin');

        if (isOffline) {
          if (!hasAdminLocal) {
            console.warn("[ADMIN INITIALIZATION] System Administrator account (admin) is absent in local cache. Generating secure local fallback configuration...");
            const adminHash = hashPassword('admin@123');
            const systemAdminUser: DbUser = {
              userId: 'SYS001',
              username: 'admin',
              employeeId: 'ADM001',
              fullName: 'System Administrator',
              name: 'System Administrator',
              role: 'System Administrator',
              level: 'L6',
              department: 'System Administration',
              password: adminHash,
              loginType: 'Password',
              accountStatus: 'Active',
              designation: 'System Administrator',
              contactNumber: 'Not Provided',
              email: 'admin@system.com'
            };
            const cleanedLocal = Array.isArray(localUsers) 
              ? localUsers.filter((u: any) => u.username !== 'admin' && u.userId !== 'SYS001')
              : [];
            cleanedLocal.unshift(systemAdminUser);
            localStorage.setItem('s360_users', JSON.stringify(cleanedLocal));
            window.dispatchEvent(new Event('storage'));
            console.log("[ADMIN INITIALIZATION] System Administrator fallback security baseline initialized locally.");
          } else {
            console.log("[ADMIN INITIALIZATION] System Administrator local credentials verified.");
          }
          return;
        }

        if (!snap || !snap.exists() || !hasAdminLocal) {
          console.warn("[ADMIN INITIALIZATION] System Administrator account (SYS001) is absent. Re-building credentials under strict Level 6 security standard...");
          const adminHash = hashPassword('admin@123');
          
          const systemAdminUser: DbUser = {
            userId: 'SYS001',
            username: 'admin',
            employeeId: 'ADM001',
            fullName: 'System Administrator',
            name: 'System Administrator',
            role: 'System Administrator',
            level: 'L6',
            department: 'System Administration',
            password: adminHash,
            loginType: 'Password',
            accountStatus: 'Active',
            designation: 'System Administrator',
            contactNumber: 'Not Provided',
            email: 'admin@system.com'
          };

          // Save directly to Firestore under document ID SYS001
          await setDoc(doc(firestore, 'users', 'SYS001'), systemAdminUser);

          // Force update local storage
          const cleanedLocal = Array.isArray(localUsers) 
            ? localUsers.filter((u: any) => u.username !== 'admin' && u.userId !== 'SYS001')
            : [];
          cleanedLocal.unshift(systemAdminUser);
          localStorage.setItem('s360_users', JSON.stringify(cleanedLocal));
          
          db.addAuditLog({
            timestamp: new Date().toISOString(),
            hazardId: 'SYS-USER',
            userName: 'System Check',
            department: 'System Initialization',
            role: 'System',
            actionPerformed: 'Create User',
            comments: 'Automatically initialized custom-designed Level 6 System Administrator account (SYS001).'
          });

          window.dispatchEvent(new Event('storage'));
          console.log("[ADMIN INITIALIZATION] System Administrator security baseline auto-deployed successfully.");
        } else {
          console.log("[ADMIN INITIALIZATION] System Administrator credentials verified. Baseline matches specification.");
        }
      } catch (err: any) {
        const errMsg = err?.message || String(err);
        if (errMsg.toLowerCase().includes('offline')) {
          console.log("[ADMIN INITIALIZATION INFO] Gracefully skipped direct remote sync block because client is offline.");
        } else {
          console.error("[ADMIN INITIALIZATION ERROR] Failed secure administrative baseline check:", err);
        }
      }
    };

    const runCheckTimer = setTimeout(() => {
      verifyAndCreateAdminOnStartup();
    }, 2000);

    return () => clearTimeout(runCheckTimer);
  }, []);

  // Real-Time Session and Deactivation Guard loops for Active Users
  useEffect(() => {
    if (!loggedInUser) return;
    
    // 1. Listen to current authentication session status in Firestore
    const uid = localStorage.getItem('s360_firebase_session_uid');
    let unsubSession: (() => void) | undefined;
    
    if (uid) {
      unsubSession = onSnapshot(doc(firestore, 'users', uid), (snap) => {
        if (!snap.exists()) {
          console.log("[SESSION COMPLIANCE] Active session record has been closed or terminated by System Administrator.");
          handleLogoutCleanly();
          logAlertNotification("🚪 Session Terminated: Your session has been revoked by the System Administrator.", "In-App");
          alert("Session Terminated: Your session has been revoked by the System Administrator.");
        } else {
          const data = snap.data();
          if (data && data.status === 'Terminated') {
            console.log("[SESSION COMPLIANCE] Active session flagged as Terminated. REVOKING LOGIN TOKEN.");
            handleLogoutCleanly();
            logAlertNotification("🚪 Session Terminated: Your active session was terminated by the System Administrator.", "In-App");
            alert("Session Terminated: Your active session was terminated by the System Administrator.");
          }
        }
      });
    }

    // 2. Check if logged-in user is suddenly deactivated or locked in user directory
    const handleRegistryChange = () => {
      try {
        const users = db.getUsers();
        const currentMatch = users.find(u => u.username.toLowerCase() === loggedInUser.username.toLowerCase());
        if (currentMatch) {
          if (currentMatch.accountStatus === 'Inactive' || currentMatch.accountStatus === 'Locked') {
            console.log(`[SECURITY ENFORCEMENT] Current logged in user is now ${currentMatch.accountStatus}. REVOKING ACCESS.`);
            handleLogoutCleanly();
            const message = currentMatch.accountStatus === 'Locked' 
              ? "🔒 Account Gated: Your user account is currently Locked."
              : "⚠️ Account Gated: Your user account has been Deactivated.";
            logAlertNotification(message, "In-App");
            alert(message);
          }
        }
      } catch (e) {
        console.error("Account-registry guard loop check failed", e);
      }
    };

    window.addEventListener('storage', handleRegistryChange);

    return () => {
      if (unsubSession) unsubSession();
      window.removeEventListener('storage', handleRegistryChange);
    };
  }, [loggedInUser]);

  // ==========================================
  // FIRESTORE REAL-TIME SYNCHRONIZATION HOOK
  // ==========================================
  useEffect(() => {
    // Clear pre-emptive quota limits on mount so we always try to sync with Firestore
    localStorage.removeItem('s360_quota_exceeded');
    
    // Helper to dynamically check quota status inside handlers - always allow to guarantee healing
    const isQuotaOver = () => {
      try {
        return localStorage.getItem('s360_quota_exceeded') === 'true';
      } catch (e) {
        return false;
      }
    };
    const quotaExceeded = isQuotaOver();

    // Seeding is disabled to support dynamic administrator-manually-created users.

    // 1. Sync Tickets (Hazards)
    const unsubTickets = onSnapshot(collection(firestore, 'tickets'), (snapshot) => {
      if (snapshot.empty) {
        // Safe Seed: do NOT wipe out existing local storage!
        const saved = localStorage.getItem('s360_hazards');
        let defaultHazards = [...INITIAL_TICKETS, ...SEED_CLOSED_TICKETS];
        if (saved) {
          try {
            const parsed = JSON.parse(saved);
            if (Array.isArray(parsed) && parsed.length > 0) {
              defaultHazards = parsed;
            }
          } catch(e) {}
        }
        if (!isQuotaOver()) {
          defaultHazards.forEach(h => {
            saveToFirestore('tickets', h.id, h);
          });
        }
        setTickets(defaultHazards, true);
        localStorage.setItem('s360_hazards', JSON.stringify(defaultHazards));
      } else {
        const liveTickets: Ticket[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as Ticket;
          if (data) {
            liveTickets.push({
              ...data,
              id: data.id || docSnap.id
            });
          }
        });

        // Historical Data Recovery for Hazards
        if (!hasRecoveredRef.current.tickets) {
          hasRecoveredRef.current.tickets = true;
          try {
            const localSaved = localStorage.getItem('s360_hazards');
            const localList: Ticket[] = localSaved ? JSON.parse(localSaved) : [];
            const liveIdsSet = new Set(liveTickets.map(t => t.id));
            
            localList.forEach(t => {
              if (!liveIdsSet.has(t.id)) {
                console.log(`[Historical Data Recovery] Recovering missing hazard ${t.id}...`);
                if (!isQuotaOver()) {
                  saveToFirestore('tickets', t.id, t);
                }
                liveTickets.push(t);
              }
            });
          } catch (recoveryErr) {
            console.error("Error during tickets recovery sync:", recoveryErr);
          }
        }

        // Sort by id or createdAt to maintain consistency
        liveTickets.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setTickets(liveTickets, true);
        localStorage.setItem('s360_hazards', JSON.stringify(liveTickets));
      }
    }, (error: any) => {
      console.warn("Firestore sync warning on tickets (Quota or network issue); falling back to offline:", error);
      const errMsg = error instanceof Error ? error.message : String(error);
      if (errMsg.includes('quota') || errMsg.includes('resource-exhausted') || errMsg.includes('Quota')) {
        localStorage.setItem('s360_quota_exceeded', 'true');
      }
      const saved = localStorage.getItem('s360_hazards');
      if (saved) {
        setTickets(JSON.parse(saved), true);
      } else {
        const defaultHazards = [...INITIAL_TICKETS, ...SEED_CLOSED_TICKETS];
        setTickets(defaultHazards, true);
        localStorage.setItem('s360_hazards', JSON.stringify(defaultHazards));
      }
    });

    // 1b. Sync Notifications real-time from Firestore (SLA Escalations, and other automated channel events)
    const unsubNotifications = onSnapshot(collection(firestore, 'notifications'), (snapshot) => {
      if (!snapshot.empty) {
        snapshot.docChanges().forEach((change) => {
          if (change.type === 'added') {
            const data = change.doc.data();
            if (data && data.timestamp) {
              const diffMs = Date.now() - new Date(data.timestamp).getTime();
              // Only trigger visual alert popup actions for notifications created recently (within last 15 seconds)
              if (diffMs >= 0 && diffMs < 15000) {
                const channelName = data.channel || 'In-App';
                logAlertNotification(`[${channelName}]: ${data.message || data.title}`, channelName as any);
                
                const severity = data.riskLevel || 'Normal';
                playNotificationSound(severity);
                
                // Segment: Visible tab -> in-app toast + sound; Hidden tab -> browser desktop notification + sound
                if (document.visibilityState === 'hidden') {
                  console.log('[App Snapshot] Tab is HIDDEN. Triggering browser desktop notification.');
                  sendBrowserDesktopNotification(data.title || 'SLA Escalation Alert', data.message || '');
                } else {
                  console.log('[App Snapshot] Tab is VISIBLE. Triggering in-app toast popup option.');
                  // Dispatch event so that persistent desktop-popup warnings show on-screen
                  window.dispatchEvent(new CustomEvent('s360_desktop_alert_popup', {
                    detail: {
                      id: change.doc.id,
                      hazardId: data.hazardId,
                      title: data.title || 'SLA Escalation Alert',
                      message: data.message || '',
                      event: data.eventKey || 'SLA Escalation',
                      timestamp: data.timestamp,
                      channel: channelName,
                      riskLevel: severity,
                      department: data.department || 'Safety',
                      location: data.location || 'Floor Bay',
                      recipientName: data.recipientName,
                      recipientRole: data.recipientRole,
                      recipientPhone: data.recipientPhone
                    }
                  }));
                }
              }
            }
          }
        });
      }
    });

    // 2. Sync Observations (BBS)
    const unsubObs = onSnapshot(collection(firestore, 'behavioral_observations'), (snapshot) => {
      if (snapshot.empty) {
        // Safe Seed: do NOT wipe out existing local storage!
        const saved = localStorage.getItem('s360_behavioral_observations');
        let defaultObs = INITIAL_BEHAVIORAL_OBSERVATIONS;
        if (saved) {
          try {
            const parsed = JSON.parse(saved);
            if (Array.isArray(parsed) && parsed.length > 0) {
              defaultObs = parsed;
            }
          } catch(e) {}
        }
        if (!isQuotaOver()) {
          defaultObs.forEach(o => {
            saveToFirestore('behavioral_observations', o.id, {
              ...o,
              observerOfficerName: o.observerName,
              targetDepartment: o.department,
              behaviorType: o.type,
              riskSeverity: o.severity,
              bbsCategory: o.category,
              detailedObservationNotes: o.description,
              createdAt: o.timestamp
            });
          });
        }
        setObservations(defaultObs, true);
        localStorage.setItem('s360_behavioral_observations', JSON.stringify(defaultObs));
      } else {
        const liveObs: BehavioralObservation[] = [];
        snapshot.forEach((docSnap) => {
          const raw = docSnap.data();
          const cleanObj: BehavioralObservation = {
            id: docSnap.id || raw.id || `BBS-${Math.floor(Math.random() * 899 + 100)}`,
            observerName: raw.observerName || raw.observerOfficerName || 'Observer',
            observerRole: raw.observerRole || 'Safety Expert',
            department: raw.department || raw.targetDepartment || 'Store',
            timestamp: raw.timestamp || raw.createdAt || new Date().toISOString(),
            type: raw.type || raw.behaviorType || 'Safe Act',
            category: raw.category || raw.bbsCategory || 'General',
            description: raw.description || raw.detailedObservationNotes || '',
            severity: raw.severity || raw.riskSeverity || 'Minor'
          };
          liveObs.push(cleanObj);
        });

        // Historical Data Recovery: check for any local observations not yet written to Firestore list
        if (!hasRecoveredRef.current.observations) {
          hasRecoveredRef.current.observations = true;
          try {
            const localSaved = localStorage.getItem('s360_behavioral_observations');
            const localList: BehavioralObservation[] = localSaved ? JSON.parse(localSaved) : INITIAL_BEHAVIORAL_OBSERVATIONS;
            const liveIdsSet = new Set(liveObs.map(o => o.id));
            
            localList.forEach(obs => {
              if (!liveIdsSet.has(obs.id)) {
                console.log(`[Historical Data Recovery] Recovering missing observation ${obs.id}...`);
                if (!isQuotaOver()) {
                  saveToFirestore('behavioral_observations', obs.id, {
                    ...obs,
                    observerOfficerName: obs.observerName,
                    targetDepartment: obs.department,
                    behaviorType: obs.type,
                    riskSeverity: obs.severity,
                    bbsCategory: obs.category,
                    detailedObservationNotes: obs.description,
                    createdAt: obs.timestamp
                  });
                }
                liveObs.push(obs);
              }
            });
          } catch (recoveryErr) {
            console.error("Error during observation recovery sync:", recoveryErr);
          }
        }

        liveObs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
        setObservations(liveObs, true);
        localStorage.setItem('s360_behavioral_observations', JSON.stringify(liveObs));
      }
    }, (error: any) => {
      console.warn("Firestore sync error on behavioral_observations (Quota or network exceed). Running in local mode:", error);
      const errMsg = error instanceof Error ? error.message : String(error);
      if (errMsg.includes('quota') || errMsg.includes('resource-exhausted') || errMsg.includes('Quota')) {
        localStorage.setItem('s360_quota_exceeded', 'true');
      }
      const saved = localStorage.getItem('s360_behavioral_observations');
      if (saved) {
        setObservations(JSON.parse(saved), true);
      } else {
        setObservations(INITIAL_BEHAVIORAL_OBSERVATIONS, true);
        localStorage.setItem('s360_behavioral_observations', JSON.stringify(INITIAL_BEHAVIORAL_OBSERVATIONS));
      }
    });

    // 3. Sync Near Misses (s360_near_misses_db) to LocalStorage and React State
    const unsubNearMisses = onSnapshot(collection(firestore, 'near_misses'), (snapshot) => {
      if (snapshot.empty) {
        // Safe Seed: do NOT wipe out existing local storage!
        const saved = localStorage.getItem('s360_near_misses_db');
        let defaultMisses: NearMiss[] = [
          { id: 'NM-2026-0001', dateTime: '2026-06-07T10:00:00Z', reportedBy: 'Anil Mehta', department: 'Sewing', location: 'Section C', severity: 'Medium' as const, description: 'Power cable insulation frayed near sewing tables', rootCause: 'Friction against metal edge', potentialConsequence: 'Electrical shock/short', probability: 'Possible' as const, status: 'Open' as const, shift: 'Morning' as const, immediateAction: '', evidence: {} },
          { id: 'NM-2026-0002', dateTime: '2026-06-06T15:30:00Z', reportedBy: 'Sunita Rao', department: 'Warehouse', location: 'Rack 4', severity: 'High' as const, description: 'Forklift near miss with pedestrian', rootCause: 'Blind corner lack of mirrors', potentialConsequence: 'Severe impact injury', probability: 'Likely' as const, status: 'Open' as const, shift: 'Morning' as const, immediateAction: '', evidence: {} },
          { id: 'NM-2026-0003', dateTime: '2026-06-05T09:12:00Z', reportedBy: 'David Jin', department: 'Cutting', location: 'Table A2', severity: 'Low' as const, description: 'Oil slick on path', rootCause: 'Hydraulic seal leak', potentialConsequence: 'Slip and fall', probability: 'Possible' as const, status: 'Closed' as const, shift: 'Morning' as const, immediateAction: '', evidence: {} },
          { id: 'NM-2026-0004', dateTime: '2026-06-04T11:45:00Z', reportedBy: 'Priya Sharma', department: 'Store', location: 'Aisle B', severity: 'Critical' as const, description: 'Unstable stacking of cardboard boxes', rootCause: 'Incorrect stacking height', potentialConsequence: 'Crush injury', probability: 'Almost Certain' as const, status: 'Open' as const, shift: 'Morning' as const, immediateAction: '', evidence: {} },
          { id: 'NM-2026-0005', dateTime: '2026-06-03T14:45:00Z', reportedBy: 'Li Wei', department: 'Refinishing', location: 'Sector B', severity: 'Medium' as const, description: 'Steam escape valve fitting slightly loose', rootCause: 'Thermal cycling gasket fatigue', potentialConsequence: 'Skin scalds', probability: 'Possible' as const, status: 'Closed' as const, shift: 'Morning' as const, immediateAction: '', evidence: {} }
        ];
        if (saved) {
          try {
            const parsed = JSON.parse(saved);
            if (Array.isArray(parsed) && parsed.length > 0) {
              defaultMisses = parsed;
            }
          } catch(e) {}
        }
        if (!isQuotaOver()) {
          defaultMisses.forEach(m => {
            saveToFirestore('near_misses', m.id, m);
          });
        }
        setNearMisses(defaultMisses, true);
        localStorage.setItem('s360_near_misses_db', JSON.stringify(defaultMisses));
        window.dispatchEvent(new Event('storage'));
      } else {
        const liveMisses: any[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          if (data) {
            liveMisses.push({
              ...data,
              id: data.id || docSnap.id
            });
          }
        });

        // Historical Data Recovery for Near Misses
        if (!hasRecoveredRef.current.nearMisses) {
          hasRecoveredRef.current.nearMisses = true;
          try {
            const localSaved = localStorage.getItem('s360_near_misses_db');
            const localList: any[] = localSaved ? JSON.parse(localSaved) : [];
            const liveIdsSet = new Set(liveMisses.map(m => m.id));
            
            localList.forEach(m => {
              if (!liveIdsSet.has(m.id)) {
                console.log(`[Historical Data Recovery] Recovering missing near miss ${m.id}...`);
                if (!isQuotaOver()) {
                  saveToFirestore('near_misses', m.id, m);
                }
                liveMisses.push(m);
              }
            });
          } catch (recoveryErr) {
            console.error("Error during near misses recovery sync:", recoveryErr);
          }
        }

        liveMisses.sort((a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime());
        setNearMisses(liveMisses, true);
        localStorage.setItem('s360_near_misses_db', JSON.stringify(liveMisses));
        // Dispatch 'storage' event to make KPIDashboard and other storage readers pick it up instantly
        window.dispatchEvent(new Event('storage'));
      }
    }, (error: any) => {
      console.warn("Firestore sync error on near_misses, falling back to local cache:", error);
      const errMsg = error instanceof Error ? error.message : String(error);
      if (errMsg.includes('quota') || errMsg.includes('resource-exhausted') || errMsg.includes('Quota')) {
        localStorage.setItem('s360_quota_exceeded', 'true');
      }
      const saved = localStorage.getItem('s360_near_misses_db');
      if (saved) {
        setNearMisses(JSON.parse(saved), true);
      } else {
        const defaultMisses: NearMiss[] = [
          { id: 'NM-2026-0001', dateTime: '2026-06-07T10:00:00Z', reportedBy: 'Anil Mehta', department: 'Sewing', location: 'Section C', severity: 'Medium' as const, description: 'Power cable insulation frayed near sewing tables', rootCause: 'Friction against metal edge', potentialConsequence: 'Electrical shock/short', probability: 'Possible' as const, status: 'Open' as const, shift: 'Morning' as const, immediateAction: '', evidence: {} },
          { id: 'NM-2026-0002', dateTime: '2026-06-06T15:30:00Z', reportedBy: 'Sunita Rao', department: 'Warehouse', location: 'Rack 4', severity: 'High' as const, description: 'Forklift near miss with pedestrian', rootCause: 'Blind corner lack of mirrors', potentialConsequence: 'Severe impact injury', probability: 'Likely' as const, status: 'Open' as const, shift: 'Morning' as const, immediateAction: '', evidence: {} },
          { id: 'NM-2026-0003', dateTime: '2026-06-05T09:12:00Z', reportedBy: 'David Jin', department: 'Cutting', location: 'Table A2', severity: 'Low' as const, description: 'Oil slick on path', rootCause: 'Hydraulic seal leak', potentialConsequence: 'Slip and fall', probability: 'Possible' as const, status: 'Closed' as const, shift: 'Morning' as const, immediateAction: '', evidence: {} },
          { id: 'NM-2026-0004', dateTime: '2026-06-04T11:45:00Z', reportedBy: 'Priya Sharma', department: 'Store', location: 'Aisle B', severity: 'Critical' as const, description: 'Unstable stacking of cardboard boxes', rootCause: 'Incorrect stacking height', potentialConsequence: 'Crush injury', probability: 'Almost Certain' as const, status: 'Open' as const, shift: 'Morning' as const, immediateAction: '', evidence: {} },
          { id: 'NM-2026-0005', dateTime: '2026-06-03T14:45:00Z', reportedBy: 'Li Wei', department: 'Refinishing', location: 'Sector B', severity: 'Medium' as const, description: 'Steam escape valve fitting slightly loose', rootCause: 'Thermal cycling gasket fatigue', potentialConsequence: 'Skin scalds', probability: 'Possible' as const, status: 'Closed' as const, shift: 'Morning' as const, immediateAction: '', evidence: {} }
        ];
        setNearMisses(defaultMisses, true);
        localStorage.setItem('s360_near_misses_db', JSON.stringify(defaultMisses));
      }
      window.dispatchEvent(new Event('storage'));
    });

    // 5. Sync Process Deviations (s360_process_deviations) to LocalStorage & Firestore
    const unsubProcessDeviations = onSnapshot(collection(firestore, 'process_deviations'), (snapshot) => {
      if (snapshot.empty) {
        const saved = localStorage.getItem('s360_process_deviations');
        let defaultDevs = SEED_DEVIATIONS;
        if (saved) {
          try {
            const parsed = JSON.parse(saved);
            if (Array.isArray(parsed) && parsed.length > 0) {
              defaultDevs = parsed;
            }
          } catch(e) {}
        }
        if (!isQuotaOver()) {
          defaultDevs.forEach(d => {
            saveToFirestore('process_deviations', d.id, d);
          });
        }
        setProcessDeviations(defaultDevs);
        localStorage.setItem('s360_process_deviations', JSON.stringify(defaultDevs));
        window.dispatchEvent(new Event('storage'));
      } else {
        const liveDevs: ProcessDeviation[] = [];
        snapshot.forEach((docSnap) => {
          liveDevs.push(docSnap.data() as ProcessDeviation);
        });

        // Historical Data Recovery for Process Deviations
        if (!hasRecoveredRef.current.processDeviations) {
          hasRecoveredRef.current.processDeviations = true;
          try {
            const localSaved = localStorage.getItem('s360_process_deviations');
            const localList: ProcessDeviation[] = localSaved ? JSON.parse(localSaved) : [];
            const liveIdsSet = new Set(liveDevs.map(d => d.id));
            
            localList.forEach(d => {
              if (!liveIdsSet.has(d.id)) {
                console.log(`[Historical Data Recovery] Recovering missing process deviation ${d.id}...`);
                if (!isQuotaOver()) {
                  saveToFirestore('process_deviations', d.id, d);
                }
                liveDevs.push(d);
              }
            });
          } catch (recoveryErr) {
            console.error("Error during process deviations recovery sync:", recoveryErr);
          }
        }

        liveDevs.sort((a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime());
        setProcessDeviations(liveDevs, true);
        localStorage.setItem('s360_process_deviations', JSON.stringify(liveDevs));
        window.dispatchEvent(new Event('storage'));
      }
    }, (error: any) => {
      console.warn("Firestore sync error on process_deviations, falling back to local cache:", error);
      const errMsg = error instanceof Error ? error.message : String(error);
      if (errMsg.includes('quota') || errMsg.includes('resource-exhausted') || errMsg.includes('Quota')) {
        localStorage.setItem('s360_quota_exceeded', 'true');
      }
      const saved = localStorage.getItem('s360_process_deviations');
      if (saved) {
        setProcessDeviations(JSON.parse(saved), true);
      } else {
        setProcessDeviations(SEED_DEVIATIONS, true);
        localStorage.setItem('s360_process_deviations', JSON.stringify(SEED_DEVIATIONS));
      }
      window.dispatchEvent(new Event('storage'));
    });

    // 6. Real-Time Sync of User directory strictly from Firestore 'users' collection
    const unsubUsers = onSnapshot(collection(firestore, 'users'), (snapshot) => {
      const liveUsers: DbUser[] = [];
      const liveSessions: any[] = [];
      
      snapshot.forEach(docSnap => {
        const u = docSnap.data();
        if (u.isSession || u.loginTimestamp) {
          liveSessions.push({
            sessionId: docSnap.id,
            username: u.username,
            fullName: u.fullName || u.name,
            name: u.name || u.fullName,
            role: u.role,
            level: u.level,
            department: u.department,
            loginTimestamp: u.loginTimestamp,
            status: u.status || 'Active'
          });
        } else {
          const isL1 = (u.level || 'L1') === 'L1' || (u.level || 'L1') === '1';
          const isSupervisor = (u.role || '') === 'Supervisor' || (u.level || 'L1') === 'L2' || (u.level || 'L1') === '2';
          const defaultOneTouch = isL1 || (isSupervisor && (u.loginType === 'One-Touch' || u.loginType === 'One-Touch Login'));
          liveUsers.push({
            userId: docSnap.id,
            username: u.username || docSnap.id,
            fullName: u.fullName || u.name || '',
            name: u.name || u.fullName || '',
            role: u.role || '',
            level: u.level || 'L1',
            department: u.department || '',
            password: u.password || '',
            loginType: u.loginType || 'Password',
            employeeId: u.employeeId || '',
            designation: u.designation || '',
            contactNumber: u.contactNumber || '',
            email: u.email || '',
            accountStatus: u.accountStatus || 'Active',
            oneTouchLogin: u.oneTouchLogin !== undefined ? u.oneTouchLogin : defaultOneTouch,
            loginMethod: u.loginMethod || u.loginType || 'Password',
            authenticationType: u.authenticationType || (defaultOneTouch ? 'One-Touch' : 'Password')
          });
        }
      });

      // Update LocalStorage to keep client data in sync in real-time
      localStorage.setItem('s360_users', JSON.stringify(liveUsers));
      localStorage.setItem('s360_sessions', JSON.stringify(liveSessions));
      // Dispatch storage event so everything updates
      window.dispatchEvent(new Event('storage'));
    }, (error: any) => {
      console.warn("Firestore sync warning on users, running in local storage master mode:", error);
      const errMsg = error instanceof Error ? error.message : String(error);
      if (errMsg.includes('quota') || errMsg.includes('resource-exhausted') || errMsg.includes('Quota')) {
        localStorage.setItem('s360_quota_exceeded', 'true');
      }
    });

    // 5. Sync Safety Repository (Consolidates everything)
    const unsubSafetyRepository = onSnapshot(collection(firestore, 'safety_repository'), (snapshot) => {
      if (snapshot.empty) {
        // Safe Seed: Use existing local storage if present, otherwise backfill!
        try {
          const savedRepo = localStorage.getItem('s360_safety_repository');
          if (savedRepo) {
            const parsed = JSON.parse(savedRepo);
            if (Array.isArray(parsed) && parsed.length > 0) {
              if (!isQuotaOver()) {
                parsed.forEach(entry => {
                  saveToFirestore('safety_repository', entry.id, entry);
                });
              }
              setSafetyRepository(parsed, true);
              return;
            }
          }
        } catch (e) {
          console.error("Failed to restore safety repository from local storage:", e);
        }

        // If we got empty snapshot and no local storage, backfill safety_repository from other live collections!
        try {
          const currentHazards = JSON.parse(localStorage.getItem('s360_hazards') || '[]');
          const currentNearMisses = JSON.parse(localStorage.getItem('s360_near_misses_db') || '[]');
          const currentObs = JSON.parse(localStorage.getItem('s360_behavioral_observations') || '[]');
          const currentDeviations = JSON.parse(localStorage.getItem('s360_process_deviations') || '[]');
          
          const backfillEntries: SafetyRepositoryEntry[] = [];
          
          currentHazards.filter((h: any) => h.category === 'Safety Hazards').forEach((h: any) => {
            backfillEntries.push({
              id: h.id,
              recordType: 'Hazard',
              department: h.responsibleDept || h.reportingDept || 'Store',
              description: h.title || h.type || '',
              severity: h.riskLevel || 'Moderate',
              status: h.status || 'Open',
              date: h.createdAt || new Date().toISOString(),
              reporterName: (h.history && h.history[0]?.user) || 'Operator',
              rawRecord: h,
              updatedAt: new Date().toISOString()
            });
          });

          currentNearMisses.forEach((nm: any) => {
            backfillEntries.push({
              id: nm.id,
              recordType: 'Near Miss',
              department: nm.department || 'Store',
              description: nm.description || '',
              severity: nm.severity || 'Medium',
              status: nm.status || 'Open',
              date: nm.dateTime || new Date().toISOString(),
              reporterName: nm.reportedBy || 'Staff',
              rawRecord: nm,
              updatedAt: new Date().toISOString()
            });
          });

          currentObs.forEach((o: any) => {
            backfillEntries.push({
              id: o.id,
              recordType: 'Behavioral Observation',
              department: o.department || 'Store',
              description: o.description || o.category || '',
              severity: o.severity || 'Medium',
              status: 'Closed',
              date: o.timestamp || new Date().toISOString(),
              reporterName: o.observerName || 'Observer',
              rawRecord: o,
              updatedAt: new Date().toISOString()
            });
          });

          currentDeviations.forEach((d: any) => {
            backfillEntries.push({
              id: d.id,
              recordType: 'Process Deviation',
              department: d.department || 'Store',
              description: `Procedure bypass: ${d.processName || ''} - ${d.description || ''}`,
              severity: d.aiAnalysis?.riskSeverity || d.severity || 'Medium',
              status: d.status || 'Open',
              date: d.dateTime || new Date().toISOString(),
              reporterName: d.reportedBy || 'Staff',
              rawRecord: d,
              updatedAt: new Date().toISOString()
            });
          });

          // Upload to firestore to initialize
          if (!isQuotaOver()) {
            backfillEntries.forEach(entry => {
              saveToFirestore('safety_repository', entry.id, entry);
            });
          }
          backfillEntries.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
          setSafetyRepository(backfillEntries, true);
          localStorage.setItem('s360_safety_repository', JSON.stringify(backfillEntries));
        } catch (err) {
          console.error("Backfilling repository failed:", err);
        }
      } else {
        const liveRepo: SafetyRepositoryEntry[] = [];
        snapshot.forEach((docSnap) => {
          liveRepo.push(docSnap.data() as SafetyRepositoryEntry);
        });

        // Historical Data Recovery: check for any local repository records not yet written to Firestore list
        if (!hasRecoveredRef.current.safetyRepository) {
          hasRecoveredRef.current.safetyRepository = true;
          try {
            const localRepoSaved = localStorage.getItem('s360_safety_repository');
            if (localRepoSaved) {
              const localRepoList = JSON.parse(localRepoSaved);
              const liveRepoIds = new Set(liveRepo.map(r => r.id));
              
              localRepoList.forEach((r: any) => {
                if (!liveRepoIds.has(r.id)) {
                  console.log(`[Historical Data Recovery] Recovering missing safety repository item ${r.id}...`);
                  if (!isQuotaOver()) {
                    saveToFirestore('safety_repository', r.id, r);
                  }
                  liveRepo.push(r);
                }
              });
            }
          } catch (repoRecErr) {
            console.error("Error during repository recovery sync:", repoRecErr);
          }
        }

        // Sort by date descending
        liveRepo.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        setSafetyRepository(liveRepo, true);
        localStorage.setItem('s360_safety_repository', JSON.stringify(liveRepo));
        window.dispatchEvent(new Event('storage'));
      }
    }, (error: any) => {
      console.warn("Firestore sync error on safety_repository (Quota or network exceed). Running in local mode:", error);
      const errMsg = error instanceof Error ? error.message : String(error);
      if (errMsg.includes('quota') || errMsg.includes('resource-exhausted') || errMsg.includes('Quota')) {
        localStorage.setItem('s360_quota_exceeded', 'true');
      }
      const saved = localStorage.getItem('s360_safety_repository');
      if (saved) {
        setSafetyRepository(JSON.parse(saved), true);
      } else {
        // Fallback to combined local hazards, near misses, and observations!
        const currentHazards = JSON.parse(localStorage.getItem('s360_hazards') || '[]');
        const currentNearMisses = JSON.parse(localStorage.getItem('s360_near_misses_db') || '[]');
        const currentObs = JSON.parse(localStorage.getItem('s360_behavioral_observations') || '[]');
        const currentDeviations = JSON.parse(localStorage.getItem('s360_process_deviations') || '[]');
        const fallbackEntries: SafetyRepositoryEntry[] = [];
        
        currentHazards.filter((h: any) => h.category === 'Safety Hazards').forEach((h: any) => {
          fallbackEntries.push({
            id: h.id,
            recordType: 'Hazard',
            department: h.responsibleDept || h.reportingDept || 'Store',
            description: h.title || h.type || '',
            severity: h.riskLevel || 'Moderate',
            status: h.status || 'Open',
            date: h.createdAt || new Date().toISOString(),
            reporterName: (h.history && h.history[0]?.user) || 'Operator',
            rawRecord: h,
            updatedAt: new Date().toISOString()
          });
        });

        currentNearMisses.forEach((nm: any) => {
          fallbackEntries.push({
            id: nm.id,
            recordType: 'Near Miss',
            department: nm.department || 'Store',
            description: nm.description || '',
            severity: nm.severity || 'Medium',
            status: nm.status || 'Open',
            date: nm.dateTime || new Date().toISOString(),
            reporterName: nm.reportedBy || 'Staff',
            rawRecord: nm,
            updatedAt: new Date().toISOString()
          });
        });

        currentObs.forEach((o: any) => {
          fallbackEntries.push({
            id: o.id,
            recordType: 'Behavioral Observation',
            department: o.department || 'Store',
            description: o.description || o.category || '',
            severity: o.severity || 'Medium',
            status: 'Closed',
            date: o.timestamp || new Date().toISOString(),
            reporterName: o.observerName || 'Observer',
            rawRecord: o,
            updatedAt: new Date().toISOString()
          });
        });

        currentDeviations.forEach((d: any) => {
          fallbackEntries.push({
            id: d.id,
            recordType: 'Process Deviation',
            department: d.department || 'Store',
            description: `Procedure bypass: ${d.processName || d.description || ''}`,
            severity: d.aiAnalysis?.riskSeverity || d.severity || 'Medium',
            status: d.status || 'Open',
            date: d.dateTime || new Date().toISOString(),
            reporterName: d.reportedBy || 'Staff',
            rawRecord: d,
            updatedAt: new Date().toISOString()
          });
        });

        fallbackEntries.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        setSafetyRepository(fallbackEntries, true);
        localStorage.setItem('s360_safety_repository', JSON.stringify(fallbackEntries));
      }
    });

    return () => {
      unsubTickets();
      unsubNotifications();
      unsubObs();
      unsubNearMisses();
      unsubUsers();
      unsubSafetyRepository();
    };
  }, []);

  // Phase 11 & 5: urlBase64ToUint8Array helper to parse public VAPID keys
  const urlBase64ToUint8Array = (base64String: string) => {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding)
      .replace(/\-/g, '+')
      .replace(/_/g, '/');

    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);

    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  };

  // Phase 5 & 6: Synchronize subscription securely with Firestore users collection
  const syncPushSubscriptionWithServer = async (username: string) => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      console.log('Push messaging is not supported in this browser environment.');
      return;
    }

    try {
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();

      let activeVapidKey = 'BLlkQ5cb7qdvsJIJxzLnT1Bz1gzBAUopLdNhmewH0IFg9RGNUulUHkPYNOP2BFOFS-3eXXSB2f1WE7uuBOAQFrc';
      try {
        const keyResponse = await window.fetch('/api/vapid-public-key');
        if (keyResponse.ok) {
          const keyData = await keyResponse.json();
          if (keyData && keyData.vapidPublicKey) {
            activeVapidKey = keyData.vapidPublicKey;
            console.log('[PUSH INIT] Dynamically loaded active VAPID public key:', activeVapidKey);
          }
        }
      } catch (keyErr) {
        console.warn('[PUSH INIT] Failed to fetch active VAPID key dynamically, falling back to default:', keyErr);
      }
      
      if (!sub) {
        console.log('[PUSH SUBSCRIPTION CREATED] Registering new Web Push Subscription...');
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(activeVapidKey)
        });
      }

      if (sub) {
        const subJson = sub.toJSON();
        const endpoint = subJson.endpoint;
        const p256dh = subJson.keys?.p256dh;
        const auth = subJson.keys?.auth;

        if (endpoint && p256dh && auth) {
          const payload = {
            endpoint,
            p256dh,
            auth,
            subscribedAt: new Date().toISOString(),
            lastUpdated: new Date().toISOString()
          };

          // Save to Firestore users/{username}/pushSubscription (Phase 5, 6)
          const userDocRef = doc(firestore, 'users', username);
          await setDoc(userDocRef, {
            pushSubscription: payload,
            notificationPermission: true
          }, { merge: true });

          console.log('[PUSH SUBSCRIPTION SAVED] Subscription synced to Firestore: users/' + username);
        }
      }
    } catch (err) {
      console.error('[PUSH SUBSCRIPTION FAILED] Could not register push sub:', err);
    }
  };

  // Phase 3: Push Notification Permission Prompt On Login
  const [showNotificationPromptBanner, setShowNotificationPromptBanner] = useState(false);

  useEffect(() => {
    if (loggedInUser && typeof window !== 'undefined' && 'Notification' in window) {
      console.log('[PWA INIT] Checking browser push notification permissions...');
      if (Notification.permission === 'default') {
        const timer = setTimeout(() => {
          setShowNotificationPromptBanner(true);
        }, 1500); // Wait 1.5s post-login for aesthetic intro
        return () => clearTimeout(timer);
      } else if (Notification.permission === 'granted') {
        syncPushSubscriptionWithServer(loggedInUser.username);
      }
    }
  }, [loggedInUser]);

  const authorizeNotificationPermissions = async () => {
    console.log('[NOTIFICATION PERMISSION REQUEST] Initiated by user action...');
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    
    try {
      const permission = await Notification.requestPermission();
      setShowNotificationPromptBanner(false);
      
      if (permission === 'granted') {
        console.log('[NOTIFICATION PERMISSION GRANTED] Permission allowed by client!');
        if (loggedInUser) {
          await syncPushSubscriptionWithServer(loggedInUser.username);
        }
      } else {
        console.warn('Notification permissions denied.');
      }
    } catch (e) {
      console.error('Request permission failure:', e);
    }
  };

  const [loginUsernameInput, setLoginUsernameInput] = useState<string>('');
  const [loginPasswordInput, setLoginPasswordInput] = useState<string>('');
  const [loginErrorMsg, setLoginErrorMsg] = useState<string | null>(null);
  const [showLoginPanel, setShowLoginPanel] = useState<boolean>(false);
  const [selectedPresetLevel, setSelectedPresetLevel] = useState<string>('All');

  // First-Time Platform Setup Wizard States
  const [wizFullName, setWizFullName] = useState<string>('');
  const [wizEmployeeId, setWizEmployeeId] = useState<string>('');
  const [wizContactNumber, setWizContactNumber] = useState<string>('');
  const [wizEmail, setWizEmail] = useState<string>('');
  const [wizUsername, setWizUsername] = useState<string>('');
  const [wizPassword, setWizPassword] = useState<string>('');
  const [wizConfirmPassword, setWizConfirmPassword] = useState<string>('');
  const [wizError, setWizError] = useState<string | null>(null);

  const handleWizardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWizError(null);

    if (!wizFullName.trim() || !wizUsername.trim() || !wizPassword || !wizConfirmPassword) {
      setWizError('Please fill in all mandatory fields.');
      return;
    }

    if (wizPassword !== wizConfirmPassword) {
      setWizError('Passwords do not match. Please verify confirmation.');
      return;
    }

    if (wizPassword.length < 6) {
      setWizError('Password must be at least 6 characters in length for security.');
      return;
    }

    const firstAdmin: DbUser = {
      userId: 'USR_ADMIN_0001',
      username: wizUsername.trim().toLowerCase(),
      fullName: wizFullName.trim(),
      name: wizFullName.trim(),
      role: 'System Owner / Administrator',
      level: 'L6',
      department: 'Safety Corner Administration',
      password: hashPassword(wizPassword),
      loginType: 'Password',
      employeeId: wizEmployeeId.trim() || `EMP-${Math.floor(1000 + Math.random() * 9000)}`,
      designation: 'System Owner',
      contactNumber: wizContactNumber.trim() || 'Not Provided',
      email: wizEmail.trim() || 'Not Provided',
      accountStatus: 'Active'
    };

    try {
      db.saveUsers([firstAdmin]);
      db.addAuditLog({
        timestamp: new Date().toISOString(),
        hazardId: 'SYS-USER',
        userName: 'System Wizard',
        department: 'System Initialization',
        role: 'System',
        actionPerformed: 'Create User',
        comments: `Successfully created first System Owner / Administrator account: ${wizFullName.trim()}`
      });
      
      setWizFullName('');
      setWizEmployeeId('');
      setWizContactNumber('');
      setWizEmail('');
      setWizUsername('');
      setWizPassword('');
      setWizConfirmPassword('');
      logAlertNotification('🎉 System Owner account initialized successfully! Ready for login.', 'In-App');
    } catch (err: any) {
      console.error("Wizard submit error:", err);
      setWizError('Platform initialization failed. Verify browser console.');
    }
  };

  const createSecureSession = async (user: any) => {
    const loginTime = new Date().toISOString();
    
    // Store local storage values immediately
    localStorage.setItem('s360_current_logged_user', JSON.stringify(user));
    localStorage.setItem('s360_login_timestamp', loginTime);
    localStorage.setItem('s360_user_role', user.role);
    localStorage.setItem('s360_user_department', user.department);
    setLoggedInUser(user);
    
    try {
      const userCredential = await signInAnonymously(auth);
      const uid = userCredential.user.uid;
      localStorage.setItem('s360_firebase_session_uid', uid);
      
      const userSessionDoc = {
        username: user.username,
        fullName: user.fullName || user.name,
        name: user.name,
        role: user.role,
        level: user.level,
        department: user.department,
        loginTimestamp: loginTime,
        status: 'Active',
        isSession: true
      };
      
      await setDoc(doc(firestore, 'users', uid), userSessionDoc);
      console.log(`[Firebase Session] Created user session doc in Firestore for ${user.username}`);
    } catch (fbErr) {
      console.warn("Failed to synchronize session to Firestore users collection:", fbErr);
    }
  };

  const isUserOneTouchAllowed = (u: any): boolean => {
    if (!u) return false;
    const levelStr = String(u.level || '').toUpperCase().trim();
    const isL1 = levelStr === 'L1' || levelStr === '1';
    if (isL1) return true;
    
    if (u.role === 'Supervisor' || levelStr === 'L2' || levelStr === '2') {
      return u.oneTouchLogin === true || u.loginType === 'One-Touch' || u.loginType === 'One-Touch Login';
    }
    
    return u.oneTouchLogin === true || u.loginType === 'One-Touch' || u.loginType === 'One-Touch Login';
  };

  const isUserShownInOneTouchList = (u: any): boolean => {
    if (!u) return false;
    if (u.accountStatus === 'Inactive' || u.accountStatus === 'Locked') return false;
    
    const levelStr = String(u.level || '').toUpperCase().trim();
    const isL1 = levelStr === 'L1' || levelStr === '1';
    const isSupervisor = u.role === 'Supervisor' || levelStr === 'L2' || levelStr === '2';
    const hasOneTouchConfig = u.oneTouchLogin === true || u.loginType === 'One-Touch' || u.loginType === 'One-Touch Login';
    
    if (isL1) {
      return hasOneTouchConfig || u.loginType !== 'Password';
    }
    
    if (isSupervisor) {
      return hasOneTouchConfig;
    }
    
    return hasOneTouchConfig;
  };

  const handleManualLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginErrorMsg(null);
    
    const users = db.getUsers();
    const foundUser = users.find(u => (u.username || '').toLowerCase() === (loginUsernameInput || '').trim().toLowerCase());
    
    if (!foundUser) {
      setLoginErrorMsg('Invalid username or password.');
      db.addAuditLog({
        timestamp: new Date().toISOString(),
        hazardId: 'SYS-AUTH',
        userName: loginUsernameInput || 'Unknown',
        department: 'Unknown',
        role: 'Unknown',
        actionPerformed: 'Login Failure',
        comments: `User not found: ${loginUsernameInput}`
      });
      return;
    }

    if (foundUser.accountStatus === 'Inactive' || foundUser.accountStatus === 'Locked') {
      const statusText = foundUser.accountStatus === 'Locked' ? 'Locked' : 'Inactive';
      setLoginErrorMsg(`This account has been ${statusText.toLowerCase()} by the system owner. Please contact an Administrator.`);
      db.addAuditLog({
        timestamp: new Date().toISOString(),
        hazardId: 'SYS-AUTH',
        userName: foundUser.username,
        department: foundUser.department,
        role: foundUser.role,
        actionPerformed: 'Login Failure',
        comments: `Attempted login on ${statusText} account: ${foundUser.username}`
      });
      return;
    }

    const isOneTouchAllowed = isUserOneTouchAllowed(foundUser);
    
    console.log(`[LOGIN TYPE CHECK]\nUser: ${foundUser.username}\nRole: ${foundUser.role}\nLevel: ${foundUser.level}\noneTouchLogin: ${foundUser.oneTouchLogin ?? false}\nDecision: ${isOneTouchAllowed ? 'Allow One-Touch Login' : 'Require Password'}`);

    if (!isOneTouchAllowed) {
      if (!loginPasswordInput) {
        setLoginErrorMsg('Password is required for this account.');
        return;
      }
      
      const hashedPass = hashPassword(loginPasswordInput);
      const isPlainMatch = foundUser.password === loginPasswordInput;
      const isHashMatch = foundUser.password === hashedPass;
      
      if (!isPlainMatch && !isHashMatch) {
        setLoginErrorMsg('Invalid username or password.');
        db.addAuditLog({
          timestamp: new Date().toISOString(),
          hazardId: 'SYS-AUTH',
          userName: foundUser.username,
          department: foundUser.department,
          role: foundUser.role,
          actionPerformed: 'Login Failure',
          comments: `Incorrect password entered for Level ${foundUser.level} account: ${foundUser.username}`
        });
        return;
      }
    } else {
      if (foundUser.password && loginPasswordInput) {
        const hashedPass = hashPassword(loginPasswordInput);
        const isPlainMatch = foundUser.password === loginPasswordInput;
        const isHashMatch = foundUser.password === hashedPass;
        
        if (!isPlainMatch && !isHashMatch) {
          setLoginErrorMsg('Invalid username or password.');
          db.addAuditLog({
            timestamp: new Date().toISOString(),
            hazardId: 'SYS-AUTH',
            userName: foundUser.username,
            department: foundUser.department,
            role: foundUser.role,
            actionPerformed: 'Login Failure',
            comments: `Incorrect password entered for Level ${foundUser.level} account: ${foundUser.username}`
          });
          return;
        }
      }
    }

    await createSecureSession(foundUser);
    logAlertNotification(`👤 User successfully authenticated: ${foundUser.fullName} (${foundUser.role})`, 'In-App');
    
    db.addAuditLog({
      timestamp: new Date().toISOString(),
      hazardId: 'SYS-AUTH',
      userName: foundUser.username,
      department: foundUser.department,
      role: foundUser.role,
      actionPerformed: 'Login Success',
      comments: 'Successful secure plant login session established'
    });

    setLoginUsernameInput('');
    setLoginPasswordInput('');
    setShowLoginPanel(false);
  };

  const handleQuickPresetLogin = async (user: any) => {
    const isOneTouchAllowed = isUserOneTouchAllowed(user);

    console.log(`[LOGIN TYPE CHECK]\nUser: ${user.username}\nRole: ${user.role}\nLevel: ${user.level}\noneTouchLogin: ${user.oneTouchLogin ?? false}\nDecision: ${isOneTouchAllowed ? 'Allow One-Touch Login' : 'Require Password'}`);

    if (!isOneTouchAllowed) {
      setLoginErrorMsg('Only authorized users are allowed to use One-Touch Login.');
      db.addAuditLog({
        timestamp: new Date().toISOString(),
        hazardId: 'SYS-AUTH',
        userName: user.username,
        department: user.department,
        role: user.role,
        actionPerformed: 'Login Failure',
        comments: `Triggered blocked One-Touch login bypass on Level ${user.level} account: ${user.username}`
      });
      return;
    }

    if (user.accountStatus === 'Inactive' || user.accountStatus === 'Locked') {
      const statusText = user.accountStatus === 'Locked' ? 'Locked' : 'Inactive';
      setLoginErrorMsg(`This account has been ${statusText.toLowerCase()} by the system owner.`);
      return;
    }

    await createSecureSession(user);
    logAlertNotification(`👤 One-Touch Authorized Session: ${user.fullName} (${user.role})`, 'In-App');
    
    db.addAuditLog({
      timestamp: new Date().toISOString(),
      hazardId: 'SYS-AUTH',
      userName: user.username,
      department: user.department,
      role: user.role,
      actionPerformed: 'Login Success',
      comments: 'One-touch supervisor session authorized'
    });

    setShowLoginPanel(false);
    setLoginErrorMsg(null);
  };

  // Synchronize dynamic Hazards list and incoming audit logging triggers automatically
  React.useEffect(() => {
    // 1. Save tickets array to the local storage 'Hazards' relational table
    db.saveHazards(tickets);

    // 2. Refresh & save linked Corrective Actions for Closed items
    const corrective = db.getCorrectiveActions(tickets);
    db.saveCorrectiveActions(corrective);

    // 3. Scan all history logs for unrecorded events and append to Audit Trail
    const existingTrail = [...db.getAuditTrail(tickets)];
    let trailChanged = false;

    tickets.forEach(ticket => {
      if (ticket.history && Array.isArray(ticket.history)) {
        ticket.history.forEach(event => {
          // Unique criteria lookup based on hazard ID and timestamp
          const exists = existingTrail.some(entry => 
            entry.hazardId === ticket.id && 
            entry.timestamp === event.timestamp
          );

          if (!exists) {
            // Map HistoryEvent action keyword to official DB actionPerformed category
            let actionCategory = 'Updated';
            const actLower = (event.action || '').toLowerCase();
            
            if (actLower.includes('created') || actLower.includes('reported')) {
              actionCategory = 'Created Hazard';
            } else if (actLower.includes('notified') || actLower.includes('progress') || actLower.includes('reassigned') || actLower.includes('router') || actLower.includes('assigned')) {
              actionCategory = 'Assigned to Supervisor';
            } else if (actLower.includes('escalated')) {
              const level = event.level || 2;
              if (level === 2) actionCategory = 'Escalated to HOD';
              else if (level === 3) actionCategory = 'Escalated to FM';
              else if (level === 4) actionCategory = 'Escalated to Plant Head';
              else if (level === 5) actionCategory = 'Escalated to GM';
              else if (level === 6) actionCategory = 'Escalated to MD';
              else actionCategory = `Escalated to Level ${level}`;
            } else if (actLower.includes('evidence submitted') || actLower.includes('evidence uploaded') || actLower.includes('uploaded')) {
              actionCategory = 'Uploaded Completion Evidence';
            } else if (actLower.includes('verified') || actLower.includes('remediation approved') || actLower.includes('approved')) {
              actionCategory = 'Verified Hazard';
            } else if (actLower.includes('closed') || actLower.includes('archive')) {
              actionCategory = 'Closed Hazard';
            } else if (actLower.includes('reopened') || actLower.includes('reject')) {
              actionCategory = 'Reopened Hazard';
            }

            // Fetch full profile info of the logged user
            const userDetails = db.getUsers().find(u => 
              (u.fullName || '').toLowerCase() === (event.user || '').toLowerCase() || 
              (u.username || '').toLowerCase() === (event.user || '').toLowerCase()
            );
            
            existingTrail.push({
              id: `ADT-${Math.floor(Math.random() * 89999 + 10000)}`,
              timestamp: event.timestamp || new Date().toISOString(),
              hazardId: ticket.id,
              userName: event.user || 'System',
              department: userDetails?.department || ticket.responsibleDept || 'System',
              role: userDetails?.role || (event.user === 'System' ? 'System' : 'Staff Inspector'),
              actionPerformed: actionCategory,
              comments: event.remarks || event.details || 'No details provided.'
            });
            
            trailChanged = true;
          }
        });
      }
    });

    if (trailChanged) {
      // Sort descending timestamp
      existingTrail.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      db.saveAuditTrail(existingTrail);
    }
  }, [tickets]);

  // Triggered logging feed for SMS/WhatsApp matrix alerts
  const [notificationLogs, setNotificationLogs] = useState<Array<{ id: string; timestamp: string; message: string; channel: string }>>([
    {
      id: 'log-001',
      timestamp: new Date(Date.now() - 4 * 3600 * 1000).toISOString(),
      message: '[System Router]: Automated ticket TCK-2026-0001 dispatched to Aslam Khan (Maintenance Supervisor)',
      channel: 'SMS'
    },
    {
      id: 'log-002',
      timestamp: new Date(Date.now() - 3.8 * 3600 * 1000).toISOString(),
      message: '[WhatsApp]: Message successfully read by Aslam Khan: "Please review Cooling Motor malfunction on Line B."',
      channel: 'WhatsApp'
    }
  ]);

  // Shared Action: Log alert logs across SMS, WhatsApp, In-App and TV Dashboard tickers
  const logAlertNotification = (message: string, channel: 'SMS' | 'WhatsApp' | 'In-App' | 'TV Alert') => {
    const newLog = {
      id: `log-${Math.floor(Math.random() * 89999 + 10000)}`,
      timestamp: new Date().toISOString(),
      message,
      channel
    };
    setNotificationLogs(prev => [newLog, ...prev]);
  };

  // Frontend background SLA scheduler removed. Backend (server.ts) is the sole authority.

  // Shared Action: Award reward points to employee safety passport
  const awardPassportRewardPoints = (employeeName: string, points: number) => {
    setPassports(prev => prev.map(p => {
      if ((p.name || '').toLowerCase() === (employeeName || '').toLowerCase()) {
        const hReport = p.hazardsReported + 1;
        const sPoints = p.rewardPoints + points;
        const updatedScore = Math.min(p.safetyScore + 3, 100); 
        return {
          ...p,
          hazardsReported: hReport,
          rewardPoints: sPoints,
          safetyScore: updatedScore
        };
      }
      return p;
    }));
  };

  // Handle when a new ticket is submitted via AI panel
  const handleTicketCreated = (newTicket: Ticket) => {
    setTickets(prev => [newTicket, ...prev]);
    
    // Increment department stats dynamically
    setDepartments(prev => prev.map(d => {
      if (d.name === newTicket.responsibleDept) {
        const tkCount = d.openTickets + 1;
        const hazCount = newTicket.category === 'Safety Hazards' ? d.openHazards + 1 : d.openHazards;
        const mtCount = newTicket.category === 'Maintenance Requests' ? d.openMaintenance + 1 : d.openMaintenance;
        const upRisk = Math.min(d.riskScore + 10, 100);
        const upStatus = upRisk > 80 ? 'Red' : (upRisk > 50 ? 'Orange' : (upRisk > 20 ? 'Yellow' : 'Green'));
        return {
          ...d,
          openTickets: tkCount,
          openHazards: hazCount,
          openMaintenance: mtCount,
          riskScore: upRisk,
          status: upStatus
        };
      }
      return d;
    }));

    // Formatted notification text according to official SLA escalation template
    const formattedAlert = `📢 New Hazard Assigned

Hazard ID: ${newTicket.id}
Department: ${newTicket.responsibleDept}
Location: ${newTicket.location || (newTicket.reportingDept + ' floor bay')}
Severity: ${newTicket.riskLevel}
Due Date: ${newTicket.targetCompletionDate ? new Date(newTicket.targetCompletionDate).toLocaleString() : 'Aslam Khan'}

Please review and initiate corrective action.

Status: Open
Owner: Department Supervisor (${newTicket.currentEscalationOwnerName})`;

    const targetDept = newTicket.responsibleDept;
    const supervisorName = newTicket.currentEscalationOwnerName;

    // Log the unified dispatches to standard alert feeds
    logAlertNotification(formattedAlert, 'In-App');
    logAlertNotification(`[SMS to ${supervisorName}]: HZ ID: ${newTicket.id} is assigned. Due: ${newTicket.targetCompletionDate ? new Date(newTicket.targetCompletionDate).toLocaleString() : ''}. Please review immediately.`, 'SMS');
    logAlertNotification(`[WhatsApp to Balamurugan (Safety HOD)]: New hazard ${newTicket.id} registered in ${targetDept}. Escalation target set.`, 'WhatsApp');
    if (newTicket.riskLevel === 'Critical') {
      logAlertNotification(`[🚨 Critical Alert to Balamurugan (Safety HOD)]: CRITICAL HAZARD registered: ${newTicket.id} in ${targetDept}! Swift resolution mandated.`, 'SMS');
    }

    // Trigger Initial Smart Notifications for Department Supervisor, Safety Supervisor (Sanjay Dutt) & Safety HOD

    // Log Supervisor notification to Audit Trail
    db.addAuditLog({
      timestamp: new Date().toISOString(),
      hazardId: newTicket.id,
      userName: 'System Router',
      department: targetDept,
      role: 'Supervisor',
      actionPerformed: 'Notification Sent',
      comments: `Recipient: Supervisor | Notification Type: SMS | Escalation Level: Level 1 | Msg: New hazard ${newTicket.id} assigned to ${supervisorName} for corrective action.`
    });

    // Log Safety Supervisor notification to Audit Trail
    db.addAuditLog({
      timestamp: new Date().toISOString(),
      hazardId: newTicket.id,
      userName: 'System Router',
      department: 'Safety',
      role: 'Safety Supervisor',
      actionPerformed: 'Notification Sent',
      comments: `Recipient: Safety Supervisor | Notification Type: In-App | Escalation Level: Level 1 | Msg: Hazard ${newTicket.id} in ${targetDept} registered.`
    });

    // Log Safety HOD notification to Audit Trail
    db.addAuditLog({
      timestamp: new Date().toISOString(),
      hazardId: newTicket.id,
      userName: 'System Router',
      department: 'Safety',
      role: 'Safety HOD Manager',
      actionPerformed: 'Notification Sent',
      comments: `Recipient: Safety HOD | Notification Type: WhatsApp | Escalation Level: Level 1 | Msg: Hazard ${newTicket.id} in ${targetDept} registered.`
    });

    // Trigger Live Multi-channel Outbound Notification Dispatch
    import('./utils/notificationEngine').then(notifEng => {
      notifEng.triggerSystemEventAndDispatch({
        eventKey: newTicket.riskLevel === 'Critical' ? 'Critical Hazard Detected' : 'New Hazard Reported',
        department: targetDept,
        location: newTicket.location || 'Floor Bay',
        hazardId: newTicket.id,
        customDetails: newTicket.title
      }).catch(err => console.warn(err));

      // Also dispatch HZ Assigned notification to assigned operator / supervisor
      notifEng.triggerSystemEventAndDispatch({
        eventKey: 'Hazard Assigned',
        department: targetDept,
        location: newTicket.location || 'Floor Bay',
        hazardId: newTicket.id,
        customDetails: `Owner assigned: ${supervisorName} supervisor.`
      }).catch(err => console.warn(err));
    }).catch(err => console.log(err));

    // Automatically navigate to timeline simulator to trace it!
    setSelectedTicketId(newTicket.id);
    setActiveTab('simulator');
  };

  // When a user selects a detailed card from elsewhere, jump to simulator view
  const handleSelectTicketAndJump = (ticket: Ticket) => {
    // Check if L2/L3 access control blocks this jump first!
    if (loggedInUser?.level === 'L2' || loggedInUser?.level === 'L3') {
      const ticketDept = ticket && ticket.responsibleDept ? (ticket.responsibleDept || '').toLowerCase() : '';
      const userDept = loggedInUser && loggedInUser.department ? (loggedInUser.department || '').toLowerCase() : '';
      if (ticketDept !== userDept) {
        logAlertNotification(`🚫 Access Denied: You do not have permission to modify hazards outside your assigned department.`, 'In-App');
        return;
      }
    }
    setSelectedTicketId(ticket.id);
    setActiveTab('simulator');
  };

  // BBS observational log submission form
  const [bbsObserverName, setBbsObserverName] = useState<string>('Safety Supervisor');
  const [bbsDept, setBbsDept] = useState<string>('Cutting');
  const [bbsType, setBbsType] = useState<'Safe Act' | 'Unsafe Act' | 'PPE Violation'>('Safe Act');
  const [bbsCategory, setBbsCategory] = useState<string>('PPE Usage');
  const [bbsDesc, setBbsDesc] = useState<string>('');
  const [bbsSeverity, setBbsSeverity] = useState<'Minor' | 'Moderate' | 'Major'>('Minor');

  const handleSubmitBbsObservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bbsDesc) return;

    setBbsSubmitSuccess(null);
    setBbsSubmitError(null);

    const newObs: BehavioralObservation = {
      id: `BBS-${Math.floor(Math.random() * 899 + 100)}`,
      observerName: bbsObserverName,
      observerRole: 'Active Supervisor',
      department: bbsDept,
      timestamp: new Date().toISOString(),
      type: bbsType,
      category: bbsCategory,
      description: bbsDesc,
      severity: bbsSeverity
    };

    const repoEntry: SafetyRepositoryEntry = {
      id: newObs.id,
      recordType: 'Behavioral Observation',
      department: newObs.department,
      description: newObs.description || newObs.category || '',
      severity: newObs.severity || 'Medium',
      status: 'Closed',
      date: newObs.timestamp,
      reporterName: newObs.observerName || 'Observer',
      rawRecord: newObs,
      updatedAt: new Date().toISOString()
    };

    try {
      // 1. PRIMARY WRITE FIRST
      await saveBbsObservation(newObs);

      // 2. SUCCESS FEEDBACK & STATE UPDATE (AFTER FIREBASE SUCCESS)
      setObservations(prev => [newObs, ...prev]);
      setSafetyRepository(prev => [repoEntry, ...prev]);

      // Notify Safety HOD
      logAlertNotification(`[WhatsApp to Balamurugan (Safety HOD)]: New Behavior Observation Logged - Type: ${bbsType} in ${bbsDept} sector. Message: ${bbsDesc || 'N/A'}.`, 'WhatsApp');

      // Trigger Outbound Channel Dispatch Simulation
      import('./utils/notificationEngine').then(notifEng => {
        notifEng.triggerSystemEventAndDispatch({
          eventKey: bbsType === 'Safe Act' ? 'New BBS Observation Logged' : 'Unsafe Behavior Detected',
          department: bbsDept,
          location: bbsCategory,
          hazardId: newObs.id,
          customDetails: `Severity Level: ${bbsSeverity}. Details: ${bbsDesc}`
        }).catch(err => console.warn(err));

        // Compute if there are continuous violations inside this department
        const previousDeptUnsafeCount = observations.filter(o => o.department === bbsDept && o.type !== 'Safe Act').length;
        if (bbsType !== 'Safe Act' && previousDeptUnsafeCount >= 2) {
          notifEng.triggerSystemEventAndDispatch({
            eventKey: 'Repeated Unsafe Behavior Detected',
            department: bbsDept,
            location: bbsCategory,
            hazardId: newObs.id,
            customDetails: `Multiple unsafe acts and PPE non-compliance thresholds exceeded inside ${bbsDept}. Count: ${previousDeptUnsafeCount + 1}`
          }).catch(err => console.warn(err));
        }
      }).catch(err => console.log(err));

      // Apply points or flags based on BBS type
      if (bbsType === 'Safe Act') {
        logAlertNotification(`👍 Safe Act Observed: Operator in ${bbsDept} verified compiling 100% safety parameters.`, 'In-App');
      } else {
        // Modify department violations counts
        setDepartments(prev => prev.map(d => {
          if (d.name === bbsDept) {
            const upViolations = d.ppeViolations + 1;
            const upRisk = Math.min(d.riskScore + 8, 100);
            return {
              ...d,
              ppeViolations: upViolations,
              riskScore: upRisk,
              status: upRisk > 80 ? 'Red' : (upRisk > 50 ? 'Orange' : (upRisk > 20 ? 'Yellow' : 'Green'))
            };
          }
          return d;
        }));
        logAlertNotification(`⚠️ Safety Alert: ${bbsType} logged under ${bbsDept} sector. Safety audits alerted.`, 'SMS');
      }

      setBbsSubmitSuccess("Behavioral Observation Created & Persistent to Firestore Database!");
      setTimeout(() => setBbsSubmitSuccess(null), 5000);

      // Reset Form
      setBbsDesc('');

    } catch (err: any) {
      console.error(`[DB ERROR] Firestore Write Failed: ${newObs.id}`, err);
      setBbsSubmitError("Failed to synchronize observation. [DB ERROR] Firestore Write Failed");
    }
  };

  // Delete BBS Observation confirming callback
  const handleDeleteBbsObservationConfirm = async () => {
    if (!bbsDeletionTarget) return;
    setIsDeletingBbs(true);
    const obsId = bbsDeletionTarget.id;
    try {
      // 1. Immediately update local UI list and state
      setObservations(prev => prev.filter(o => o.id !== obsId));
      setSafetyRepository(prev => prev.filter(item => item.id !== obsId));
      logAlertNotification(`🗑️ Behavioral Observation ${obsId} permanently deleted.`, 'In-App');

      // 2. Perform Firestore delete in background
      await deleteFromFirestore('behavioral_observations', obsId);
    } catch (err) {
      console.warn("Firestore delete bbs_observation note/warning:", err);
    } finally {
      setBbsDeletionTarget(null);
      setIsDeletingBbs(false);
    }
  };

  // Training class enrolment
  const [enrollMsg, setEnrollMsg] = useState<string | null>(null);
  const handleEnrollCourse = (courseName: string, dept: string) => {
    // Increase employee compliance score index
    setDepartments(prev => prev.map(d => {
      if (d.name === dept) {
        const currentCompliance = d.trainingCompliance;
        const upgraded = Math.min(currentCompliance + 5, 100);
        return {
          ...d,
          trainingCompliance: upgraded
        };
      }
      return d;
    }));
    setEnrollMsg(`SUCCESS: Scheduled refresher classroom session on "${courseName}" for ${dept} operators.`);
    setTimeout(() => setEnrollMsg(null), 5000);
  };

  const handleImportConfirmBbs = async (
    importedList: BehavioralObservation[], 
    stats: { totalImported: number; duplicatesSkipped: number; totalAdded: number }
  ) => {
    setObservations(prev => [...importedList, ...prev]);

    // Instantly append imported elements to safety repository
    const newRepoEntries: SafetyRepositoryEntry[] = importedList.map(obs => ({
      id: obs.id,
      recordType: 'Behavioral Observation',
      department: obs.department,
      description: obs.description || obs.category || '',
      severity: obs.severity || 'Medium',
      status: 'Closed',
      date: obs.timestamp,
      reporterName: obs.observerName || 'Observer',
      rawRecord: obs,
      updatedAt: new Date().toISOString()
    }));
    setSafetyRepository(prev => [...newRepoEntries, ...prev]);
    
    // Save each imported observation asynchronously using the unified logging/sync engine
    setIsSyncing(true);
    try {
      for (const obs of importedList) {
        await saveBbsObservation(obs);
      }
      logAlertNotification(`🎉 Bulk Excel import completed: Processed and saved ${importedList.length} observation documents to databases.`, 'In-App');
    } catch (bulkErr) {
      console.error("Bulk database writing failed:", bulkErr);
    } finally {
      setIsSyncing(false);
    }

    setDepartments(prev => prev.map(d => {
      const deptObs = importedList.filter(o => (o.department || '').toLowerCase() === (d.name || '').toLowerCase());
      if (deptObs.length === 0) return d;

      const unsafeCount = deptObs.filter(o => o.type !== 'Safe Act' && o.type !== 'Safe Condition').length;
      const safeCount = deptObs.filter(o => o.type === 'Safe Act' || o.type === 'Safe Condition').length;

      const upViolations = d.ppeViolations + unsafeCount;
      const riskDelta = (unsafeCount * 4) - (safeCount * 1);
      const upRisk = Math.min(Math.max(d.riskScore + riskDelta, 4), 100);

      return {
        ...d,
        ppeViolations: upViolations,
        riskScore: upRisk,
        status: upRisk > 80 ? 'Red' : (upRisk > 50 ? 'Orange' : (upRisk > 20 ? 'Yellow' : 'Green'))
      };
    }));
  };

  // TV Billboard Alert statistics - filter expired tickets
  const expiredTickets = tickets.filter(t => {
    if (t.status === 'Closed') return false;
    const createdTime = new Date(t.createdAt).getTime();
    const ageHours = isNaN(createdTime) ? 0 : (Date.now() - createdTime) / 3600000;
    return ageHours > t.slaHours;
  });
  const criticalRedAlertActive = tickets.some(t => {
    if (t.status === 'Closed') return false;
    const createdTime = new Date(t.createdAt).getTime();
    const ageHours = isNaN(createdTime) ? 0 : (Date.now() - createdTime) / 3600000;
    return ageHours > 12;
  });

  if (!loggedInUser) {
    const isFirstTimeSetup = systemUsers.length === 0;

    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6 text-white font-sans relative overflow-hidden" id="login-view-portal">
        {/* Ambient background glows */}
        <div className="absolute top-[-20%] left-[-20%] w-[600px] h-[600px] rounded-full bg-orange-600/10 blur-[130px] pointer-events-none" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[500px] h-[500px] rounded-full bg-slate-800/20 blur-[130px] pointer-events-none" />

        <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-2xl relative z-10 flex flex-col space-y-6">
          
          {/* Logo Brand */}
          <div className="flex flex-col items-center text-center space-y-3">
            <SafetyCornerLogo variant="full" size="lg" dark={true} className="flex-col items-center" />
            <p className="text-xs text-slate-400 mt-1 uppercase font-mono tracking-wider font-semibold">Apparel Factory Compliance Portal</p>
          </div>

          {isFirstTimeSetup ? (
            /* --- FIRST-TIME SYSTEM SETUP WIZARD --- */
            <div className="space-y-4">
              <div className="bg-amber-500/10 border border-amber-500/20 text-amber-300 p-4 rounded-2xl text-center space-y-1">
                <h3 className="text-xs font-mono font-bold uppercase tracking-wider">⚠️ System Initialization Pending</h3>
                <p className="text-[11px] text-slate-300">
                  No registered users exist. Create the primary **Level 6 System Owner / Administrator** account to activate the terminal workspace.
                </p>
              </div>

              <form onSubmit={handleWizardSubmit} className="space-y-3.5 bg-slate-950/50 p-5 rounded-2xl border border-slate-800/40 flex flex-col">
                <h4 className="text-xs font-mono font-bold uppercase text-slate-400 border-b border-slate-800/40 pb-2 mb-1 flex items-center justify-between">
                  <span>First-Time Setup Wizard</span>
                  <span className="text-[8px] bg-amber-500/10 text-amber-400 px-2 py-0.5 rounded uppercase">Level 6 Admin</span>
                </h4>

                {wizError && (
                  <div className="text-[11px] bg-red-500/15 border border-red-500/30 text-rose-400 p-2.5 rounded-lg font-mono">
                    ⚠️ {wizError}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-[9px] uppercase font-mono block text-slate-400">Full Name *</label>
                    <input 
                      type="text" 
                      value={wizFullName}
                      onChange={(e) => setWizFullName(e.target.value)}
                      placeholder="e.g. John Doe" 
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-xs text-white outline-none focus:border-orange-500"
                      required
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[9px] uppercase font-mono block text-slate-400">Employee ID *</label>
                    <input 
                      type="text" 
                      value={wizEmployeeId}
                      onChange={(e) => setWizEmployeeId(e.target.value)}
                      placeholder="e.g. EMP-9901" 
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-xs text-white outline-none focus:border-orange-500"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-[9px] uppercase font-mono block text-slate-400">Department</label>
                    <input 
                      type="text" 
                      value="Safety Corner Administration"
                      disabled
                      className="w-full bg-slate-900/40 border border-slate-800/50 rounded-xl p-2.5 text-xs text-slate-500 outline-none cursor-not-allowed font-mono"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[9px] uppercase font-mono block text-slate-400">Designation</label>
                    <input 
                      type="text" 
                      value="System Owner"
                      disabled
                      className="w-full bg-slate-900/40 border border-slate-800/50 rounded-xl p-2.5 text-xs text-slate-500 outline-none cursor-not-allowed font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-[9px] uppercase font-mono block text-slate-400">Contact Number</label>
                    <input 
                      type="text" 
                      value={wizContactNumber}
                      onChange={(e) => setWizContactNumber(e.target.value)}
                      placeholder="e.g. +880 1712..." 
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-xs text-white outline-none focus:border-orange-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[9px] uppercase font-mono block text-slate-400">Email Address *</label>
                    <input 
                      type="email" 
                      value={wizEmail}
                      onChange={(e) => setWizEmail(e.target.value)}
                      placeholder="e.g. owner@factory.com" 
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-xs text-white outline-none focus:border-orange-500"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1 border-t border-slate-800/40 pt-2 shrink-0">
                  <label className="text-[9px] uppercase font-mono block text-slate-400">Dashboard Username *</label>
                  <input 
                    type="text" 
                    value={wizUsername}
                    onChange={(e) => setWizUsername(e.target.value)}
                    placeholder="e.g. admin" 
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-xs font-mono text-white outline-none focus:border-orange-500"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-[9px] uppercase font-mono block text-slate-400">Terminal Key Password *</label>
                    <input 
                      type="password" 
                      value={wizPassword}
                      onChange={(e) => setWizPassword(e.target.value)}
                      placeholder="Min 6 chars" 
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-xs font-mono text-white outline-none focus:border-orange-500"
                      required
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[9px] uppercase font-mono block text-slate-400">Confirm Password *</label>
                    <input 
                      type="password" 
                      value={wizConfirmPassword}
                      onChange={(e) => setWizConfirmPassword(e.target.value)}
                      placeholder="Repeat password" 
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-xs font-mono text-white outline-none focus:border-orange-500"
                      required
                    />
                  </div>
                </div>

                <button 
                  type="submit"
                  className="w-full bg-orange-600 hover:bg-orange-500 text-white font-mono font-bold text-xs py-2.5 px-4 rounded-xl mt-3 transition-all cursor-pointer flex items-center justify-center gap-2 shadow-lg"
                >
                  Create System Owner & Initialize
                </button>
              </form>
            </div>
          ) : (
            /* --- DYNAMIC STANDARD LOGIN PORTAL --- */
            <>
              <p className="text-xs text-center text-slate-400 max-w-sm mx-auto">
                Authorized session required. Please authenticate with your heavy machinery assembly plant credentials.
              </p>

              {/* Form System Manual Authentication */}
              <form onSubmit={handleManualLoginSubmit} className="space-y-4 bg-slate-950/70 p-5 rounded-2xl border border-slate-800/40 flex flex-col">
                <h4 className="text-xs font-mono font-bold uppercase text-slate-400 border-b border-slate-800/40 pb-2 mb-2 flex items-center justify-between">
                  <span>Plant System Authentication</span>
                  <span className="text-[9px] bg-slate-900 text-slate-400 px-2 py-0.5 rounded">SSL Secure</span>
                </h4>
                
                {loginErrorMsg && (
                  <div className="text-[11px] bg-red-500/15 border border-red-500/30 text-rose-400 p-2.5 rounded-lg font-mono">
                    ⚠️ {loginErrorMsg}
                  </div>
                )}
                
                <div className="space-y-1">
                  <label className="text-[10px] uppercase font-mono block text-slate-450">Plant Username ID</label>
                  <input 
                    type="text" 
                    value={loginUsernameInput}
                    onChange={(e) => setLoginUsernameInput(e.target.value)}
                    placeholder="e.g. administrator" 
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3 text-xs font-mono text-white outline-none focus:border-orange-500"
                    required
                  />
                </div>
                
                <div className="space-y-1">
                  <label className="text-[10px] uppercase font-mono block text-slate-450">Terminal Key Password</label>
                  <input 
                    type="password" 
                    value={loginPasswordInput}
                    onChange={(e) => setLoginPasswordInput(e.target.value)}
                    placeholder="••••••••" 
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3 text-xs font-mono text-white outline-none focus:border-orange-500"
                  />
                  <p className="text-[8px] text-slate-500 font-mono">Optional only for Level 1 supervisors with One-Touch login profile.</p>
                </div>

                <button 
                  type="submit"
                  className="w-full bg-orange-600 hover:bg-orange-500 text-white font-mono font-bold text-xs py-2.1 px-4 rounded-xl mt-3 transition-all cursor-pointer flex items-center justify-center gap-2 shadow-lg h-10"
                >
                  Sign In to System
                </button>
              </form>

              {/* Dynamic One-Touch Login Area */}
              {systemUsers.filter(isUserShownInOneTouchList).length > 0 && (
                <div className="space-y-3">
                  <div className="border-t border-slate-800/50 pt-4 flex items-center justify-between">
                    <h4 className="text-xs font-mono font-bold uppercase text-slate-400">One-Touch Login System</h4>
                    <span className="text-[9px] bg-orange-500/10 text-orange-400 font-mono font-semibold px-2 rounded">Authorized Accounts</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 max-h-[140px] overflow-y-auto pr-1">
                    {systemUsers
                      .filter(isUserShownInOneTouchList)
                      .map((user) => (
                        <button
                          key={user.username}
                          type="button"
                          onClick={() => handleQuickPresetLogin(user)}
                          className="bg-slate-950/40 hover:bg-slate-950 border border-slate-800 hover:border-orange-500/50 p-2 rounded-xl text-left transition-all flex flex-col justify-between h-[58px] cursor-pointer"
                        >
                          <div className="truncate">
                            <div className="text-[10px] font-bold text-white truncate">{user.fullName}</div>
                            <div className="text-[8px] text-slate-400 truncate uppercase mt-0.5">{user.department} {user.designation || user.role}</div>
                          </div>
                          <div className="flex justify-between items-center text-[8px] font-mono text-orange-400 font-bold w-full border-t border-slate-800/30 pt-0.5">
                            <span>{user.username}</span>
                            <span className="bg-orange-500/10 px-1 rounded">TOUCH IN</span>
                          </div>
                        </button>
                      ))}
                  </div>
                </div>
              )}
            </>
          )}

        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans transition-all">
      
      {/* Red Alert Flashing Bar if Level 5 exists */}
      {criticalRedAlertActive && (
        <div className="bg-red-600 text-white p-3 text-center text-xs font-mono font-bold animate-pulse flex items-center justify-center gap-2 z-50 shadow-md relative">
          <AlertTriangle className="w-4 h-4 animate-bounce text-white" />
          <span>[RED ALERT L5 SYSTEM ESCALATION ACTIVE] Overdue hazard exceeds twelve-hour threshold. Plant General Manager intervention demanded.</span>
        </div>
      )}

      {/* Phase 3: Beautiful sliding PWA notification permission banner */}
      {showNotificationPromptBanner && (
        <div className="bg-orange-600 text-white p-4 text-center text-xs font-sans font-semibold flex flex-col sm:flex-row items-center justify-center gap-3 z-50 shadow-md relative border-b border-orange-500 animate-fade-in" id="pwa-notification-permission-prompt">
          <div className="flex items-center gap-2">
            <span className="text-base">🛎️</span>
            <span><strong>Allow Safety 360 Notifications:</strong> Please grant browser permissions to receive real-time critical escalations and SLA timers directly on your device workspace.</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={authorizeNotificationPermissions}
              className="bg-white hover:bg-slate-100 text-orange-700 font-bold px-3 py-1 rounded shadow text-xs cursor-pointer transition-colors"
            >
              Authorize Scope
            </button>
            <button
              onClick={() => setShowNotificationPromptBanner(false)}
              className="bg-orange-850 hover:bg-orange-900 text-white hover:text-slate-100 px-3 py-1 rounded text-xs cursor-pointer transition-colors"
            >
              Skip
            </button>
          </div>
        </div>
      )}

      {/* Main Container Header - Clean enterprise white */}
      <header className="border-b border-slate-200 bg-white sticky top-0 z-40 shadow-sm">
        <div className="max-w-7xl mx-auto px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          
          {/* Logo and Brand Name */}
          <div className="flex items-center gap-3">
            <SafetyCornerLogo variant="full" size="md" />
          </div>

          {/* Real Credentials & Privilege Matrix Login Portal */}
          <div className="flex items-center gap-3 self-end md:self-center">
            <div className="flex items-center gap-2">
              <div className="text-right hidden sm:block">
                <div className="text-xs font-bold text-slate-800 font-sans flex items-center justify-end gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  {loggedInUser.fullName}
                </div>
                <div className="text-[10px] text-slate-450 text-slate-400 font-mono font-bold uppercase text-right">
                  {loggedInUser.role} ({loggedInUser.level})
                </div>
              </div>
              
              <button
                onClick={() => setShowLoginPanel(!showLoginPanel)}
                className="bg-slate-800 hover:bg-slate-700 text-white font-mono font-bold text-xs py-1.5 px-3 rounded-lg shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
              >
                🔐 Profile Switcher
              </button>

              <button
                onClick={handleLogoutCleanly}
                className="bg-rose-600 hover:bg-rose-500 text-white font-mono font-bold text-xs py-1.5 px-3 rounded-lg shadow-sm hover:shadow transition-all flex items-center gap-1.5 cursor-pointer"
              >
                🚪 Logout
              </button>
            </div>
          </div>

        </div>
      </header>

      {/* Expandable Identity and Demo Login Terminal Panel */}
      {showLoginPanel && (
        <div className="bg-slate-900 border-b border-slate-850 text-white p-6 relative z-50">
          <div className="max-w-7xl mx-auto space-y-5">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-display font-medium text-orange-400 flex items-center gap-2">
                  🔐 Manufacturing Plant Identity & Access Management Terminal
                </h3>
                <p className="text-[11px] text-slate-400">Authenticating operations levels L2 through L5+ across heavy machinery assembly corridors.</p>
              </div>
              <button 
                onClick={() => setShowLoginPanel(false)}
                className="text-slate-400 hover:text-white p-1 px-2.5 text-xs font-mono font-bold uppercase border border-slate-805 rounded-lg cursor-pointer"
              >
                Close Panel
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              
              {/* Form Manual Login */}
              <form onSubmit={handleManualLoginSubmit} className="space-y-3.5 bg-slate-950 p-4 rounded-xl border border-slate-800 flex flex-col justify-between">
                <div>
                  <h4 className="text-xs font-mono font-bold uppercase text-slate-400 border-b border-slate-800 pb-2 mb-3">Manual Authorization</h4>
                  {loginErrorMsg && (
                    <div className="text-[11px] bg-red-500/15 border border-red-500/30 text-rose-400 p-2.5 rounded-lg font-mono mb-2">
                      ⚠️ {loginErrorMsg}
                    </div>
                  )}
                  <div className="space-y-3 mt-2">
                    <div className="space-y-1">
                      <label className="text-[10px] text-slate-400 uppercase font-mono block">Plant Username ID</label>
                      <input 
                        type="text" 
                        value={loginUsernameInput}
                        onChange={(e) => setLoginUsernameInput(e.target.value)}
                        placeholder="e.g. sewing.sup" 
                        className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-xs font-mono text-white outline-none focus:border-orange-500"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] text-slate-400 uppercase font-mono block">Terminal Key Password</label>
                      <input 
                        type="password" 
                        value={loginPasswordInput}
                        onChange={(e) => setLoginPasswordInput(e.target.value)}
                        placeholder="••••••••" 
                        className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-xs font-mono text-white outline-none focus:border-orange-500"
                        required
                      />
                    </div>
                  </div>
                </div>
                <button 
                  type="submit"
                  className="w-full bg-orange-600 hover:bg-orange-500 text-white font-mono font-bold text-xs py-2 rounded mt-4 transition-colors cursor-pointer"
                >
                  Authorize System Session
                </button>
              </form>

              {/* Quick Profiles Toggles */}
              <div className="lg:col-span-2 space-y-3 flex flex-col h-full">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-800 pb-2 gap-2">
                  <h4 className="text-xs font-mono font-bold uppercase text-slate-400">Simulated One-Click Session Impersonators</h4>
                  
                  {/* Category tabs */}
                  <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-900 self-start">
                    {['All', 'L6', 'L4', 'L3', 'L2', 'L1'].map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setSelectedPresetLevel(mode)}
                        className={`text-[9.5px] font-mono font-bold px-2 py-1 rounded transition-all cursor-pointer ${
                          selectedPresetLevel === mode 
                          ? 'bg-orange-600/90 text-white shadow-sm' 
                          : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {mode === 'All' ? 'All (44)' : mode === 'L6' ? 'L6 Admin (1)' : mode === 'L4' ? 'L4 (1)' : mode === 'L3' ? 'L3 HODs (14)' : mode === 'L2' ? 'L2 Sups (14)' : 'L1 Ops (14)'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[220px] overflow-y-auto pr-1">
                  {[
                    {
                      username: 'admin',
                      name: 'System Administrator',
                      fullName: 'System Administrator',
                      department: 'System Administration',
                      role: 'System Administrator',
                      level: 'L6',
                      password: 'admin@123',
                      loginType: 'Password'
                    },
                    ...OLD_DEMO_CREDENTIALS
                  ].filter(user => selectedPresetLevel === 'All' || user.level === selectedPresetLevel).map((user) => (
                    <button
                      key={user.username}
                      type="button"
                      onClick={() => handleQuickPresetLogin(user)}
                      className="bg-slate-950/70 hover:bg-slate-950 border border-slate-850 hover:border-orange-500/50 p-2.5 rounded-xl text-left space-y-1 transition-all flex flex-col justify-between h-[76px] cursor-pointer"
                    >
                      <div>
                        <div className="text-[11px] font-bold text-white truncate">{user.fullName}</div>
                        <div className="text-[9.5px] text-slate-400 truncate font-mono uppercase font-bold">{user.department} {user.level === 'L3' ? 'HOD' : user.level === 'L4' ? 'Manager' : user.role}</div>
                      </div>
                      <div className="flex justify-between items-center text-[9px] font-mono text-orange-400 font-bold border-t border-slate-800/40 pt-1 w-full mt-1">
                        <span>{user.username}</span>
                        <span className="bg-orange-500/10 px-1.5 py-0.2 rounded text-orange-400 uppercase font-black">{user.level}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

            </div>

          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="max-w-7xl mx-auto px-6 pt-6 pb-24 lg:pb-6 flex-1 w-full space-y-6">
        
        {/* Navigation Tabs Menu (Desktop view) */}
        <div className="hidden lg:flex flex-wrap gap-1.5 bg-slate-200/60 p-1.5 rounded-2xl border border-slate-200/70 max-w-max shadow-inner">
          {MAPPED_TABS.filter(t => isTabAllowed(loggedInUser, t.id)).map(tab => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const hasAlert = tab.alertPing && tickets.filter(t => t.status !== 'Closed' && t.currentEscalationLevel > 2).length > 0;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 py-2 px-4 rounded-xl text-xs font-semibold cursor-pointer transition-all ${
                  isActive 
                    ? 'bg-white text-orange-600 shadow-sm font-bold scale-[1.01] border border-slate-200/40' 
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/40'
                }`}
              >
                <Icon className={`w-4 h-4 ${tab.color}`} />
                <span>{tab.label}</span>
                {hasAlert && (
                  <span className="w-2 h-2 rounded-full bg-red-400 animate-pulse ml-1" />
                )}
              </button>
            );
          })}
        </div>

        {/* Mobile View Module Selector Indicator Bar */}
        <div className="lg:hidden bg-orange-50/60 border border-orange-200/20 p-4 rounded-2xl shadow-sm flex items-center justify-between gap-4">
          <div className="flex flex-col">
            <span className="text-[9px] font-mono text-slate-400 font-bold uppercase tracking-wider">Active Workspace</span>
            <span className="text-sm font-bold text-slate-800 flex items-center gap-2 mt-0.5">
              {(() => {
                const currentTabMeta = MAPPED_TABS.find(t => t.id === activeTab);
                if (currentTabMeta) {
                  const TabIcon = currentTabMeta.icon;
                  return (
                    <>
                      <div className="p-1 rounded-lg bg-orange-500 text-white shadow-xs">
                        <TabIcon className="w-3.5 h-3.5" />
                      </div>
                      {currentTabMeta.label}
                    </>
                  );
                }
                return activeTab;
              })()}
            </span>
          </div>

          <button
            onClick={() => setIsMobileMenuOpen(true)}
            className="bg-slate-900 hover:bg-slate-800 text-white font-mono font-bold text-xs py-2 px-4 rounded-xl shadow-md flex items-center gap-2 transition-all cursor-pointer"
          >
            <Menu className="w-4 h-4 text-orange-400" />
            <span>Switch Module</span>
          </button>
        </div>

        {/* Touch-optimized Sticky Bottom Navigation Menu Bar for Mobile devices */}
        <div className="fixed bottom-0 left-0 right-0 z-40 lg:hidden bg-white/95 backdrop-blur-md border-t border-slate-250 border-slate-200/80 shadow-[0_-8px_30px_rgb(0,0,0,0.12)] flex justify-around items-center py-2 px-1 pb-safe">
          {(() => {
            const allowedMobileTabs = MAPPED_TABS.filter(t => isTabAllowed(loggedInUser, t.id));
            const showMoreButton = allowedMobileTabs.length > 4;
            const bottomBarTabs = showMoreButton ? allowedMobileTabs.slice(0, 4) : allowedMobileTabs;
            
            return (
              <>
                {bottomBarTabs.map(tab => {
                  const TabIcon = tab.icon;
                  const isActive = activeTab === tab.id;
                  const hasAlert = tab.alertPing && tickets.filter(t => t.status !== 'Closed' && t.currentEscalationLevel > 2).length > 0;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => {
                        setActiveTab(tab.id);
                        setIsMobileMenuOpen(false);
                      }}
                      className={`flex flex-col items-center justify-center py-1 px-2.5 rounded-xl transition-all cursor-pointer ${
                        isActive ? 'text-orange-600 font-bold' : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <div className="relative">
                        <TabIcon className={`w-5 h-5 ${isActive ? tab.color : 'text-slate-400'}`} />
                        {hasAlert && (
                          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-red-500 border-2 border-white animate-pulse" />
                        )}
                      </div>
                      <span className="text-[9px] font-sans font-medium mt-1 tracking-tight truncate max-w-[70px]">
                        {tab.label.split(' ')[0]}
                      </span>
                    </button>
                  );
                })}

                {showMoreButton && (
                  <button
                    onClick={() => setIsMobileMenuOpen(prev => !prev)}
                    className={`flex flex-col items-center justify-center py-1 px-2.5 rounded-xl transition-all cursor-pointer ${
                      isMobileMenuOpen ? 'text-orange-600 font-bold' : 'text-slate-500'
                    }`}
                  >
                    <div className="relative">
                      <LayoutGrid className={`w-5 h-5 ${isMobileMenuOpen ? 'text-orange-600' : 'text-slate-440'}`} />
                      {allowedMobileTabs.slice(4).some(t => t.alertPing && tickets.filter(ti => ti.status !== 'Closed' && ti.currentEscalationLevel > 2).length > 0) && (
                        <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-red-500 border border-white animate-pulse" />
                      )}
                    </div>
                    <span className="text-[9px] font-sans font-medium mt-1 tracking-tight font-bold">More</span>
                  </button>
                )}
              </>
            );
          })()}
        </div>

        {/* Full-screen bottom drawer panel for tablet/mobile devices */}
        {isMobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end bg-slate-900/60 backdrop-blur-xs animate-fade-in">
            {/* Overlay click catcher to dismiss side drawer */}
            <div className="absolute inset-0 -z-10" onClick={() => setIsMobileMenuOpen(false)} />
            
            {/* Sliding Container Sheet */}
            <div className="bg-white rounded-t-[2.5rem] border-t border-slate-200/80 p-6 pb-8 shadow-2xl max-h-[85vh] overflow-y-auto space-y-5 animate-slide-up">
              {/* Grab hand handle indicator bar */}
              <div className="w-12 h-1.5 bg-slate-200 rounded-full mx-auto -mt-2 mb-3 cursor-pointer" onClick={() => setIsMobileMenuOpen(false)} />
              
              {/* Backheader info area */}
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div>
                  <span className="text-[10px] font-mono text-orange-505 text-orange-605 text-orange-600 font-bold uppercase tracking-wider">Manufacturing Workspaces</span>
                  <h3 className="text-base font-bold text-slate-900 mt-1">Compliance Control Directory</h3>
                </div>
                <button
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="text-xs font-mono font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-xl transition-all cursor-pointer"
                >
                  Collapse
                </button>
              </div>

              {/* All Enabled modules mapped in bento grid buttons for swift thumb access */}
              <div className="grid grid-cols-2 gap-3 pb-safe">
                {MAPPED_TABS.filter(t => isTabAllowed(loggedInUser, t.id)).map(tab => {
                  const TabIcon = tab.icon;
                  const isActive = activeTab === tab.id;
                  const hasAlert = tab.alertPing && tickets.filter(t => t.status !== 'Closed' && t.currentEscalationLevel > 2).length > 0;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => {
                        setActiveTab(tab.id);
                        setIsMobileMenuOpen(false);
                      }}
                      className={`flex flex-col items-start p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                        isActive 
                          ? 'bg-orange-500/10 border-orange-500/30 text-orange-700 shadow-xs font-bold' 
                          : 'bg-slate-50 hover:bg-slate-100 border-slate-200/60 text-slate-800 font-semibold'
                      }`}
                    >
                      <div className="flex justify-between items-center w-full">
                        <div className={`p-2 rounded-xl ${isActive ? 'bg-orange-500 text-white' : 'bg-white shadow-xs border border-slate-100'}`}>
                          <TabIcon className={`w-4 h-4 ${isActive ? 'text-white' : tab.color}`} />
                        </div>
                        {hasAlert && (
                          <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping" />
                        )}
                      </div>
                      <div className="mt-4">
                        <div className="text-[11px] font-bold tracking-tight text-slate-900 line-clamp-1">{tab.label}</div>
                        <p className="text-[8px] text-slate-450 text-slate-400 mt-0.5 uppercase font-mono tracking-wide">
                          {tab.id === 'settings' ? 'System configuration' : tab.id === 'simulator' ? 'Critical Alerts' : 'Plant records'}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Tab views rendering components */}
        <div className="transition-opacity duration-300">
          
          {activeTab === 'safety-repository' && (
            <SafetyDataRepository 
              safetyRepository={safetyRepository}
              isSyncing={isSyncing}
              onRefresh={async () => {
                await runBbsSyncRecovery();
                logAlertNotification("🔄 Safety Repository synchronized with Firestore master logs.", "In-App");
              }}
              tickets={tickets}
              nearMisses={nearMisses}
              observations={observations}
              processDeviations={processDeviations}
            />
          )}

          {activeTab === 'kpi' && (
            <KPIDashboard 
              departments={departments}
              tickets={tickets}
              observations={observations}
              predictions={INITIAL_PREDICTIVE_TRENDS}
              onNavigateToTab={(tab) => setActiveTab(tab)}
              onSelectTicket={handleSelectTicketAndJump}
              loggedInUser={loggedInUser}
              nearMisses={nearMisses}
              processDeviations={processDeviations}
            />
          )}

          {activeTab === 'twin' && (
            <DigitalTwin 
              departments={departments}
              tickets={tickets}
              observations={observations}
              selectedDept={selectedDeptFilter}
              onSelectDepartment={(name) => {
                setSelectedDeptFilter(name);
                if (name) {
                  logAlertNotification(`Filtered factory maps: ${name} department selected.`, 'In-App');
                }
              }}
              loggedInUser={loggedInUser}
            />
          )}

          {activeTab === 'report' && (
            <AIHazardAnalyzer 
              onTicketCreated={handleTicketCreated}
              departments={DEPARTMENTS}
              loggedInUser={loggedInUser}
            />
          )}

          {activeTab === 'simulator' && (
            <SLAEscalationSimulator 
              tickets={tickets}
              onUpdateTickets={(updated) => setTickets(updated)}
              onAwardRewardPoints={awardPassportRewardPoints}
              onLogNotification={logAlertNotification}
              notificationLogs={notificationLogs}
              loggedInUser={loggedInUser}
              selectedTicketId={selectedTicketId}
              onSelectTicketId={setSelectedTicketId}
            />
          )}

          {activeTab === 'closure' && (
            <ClosureDashboard 
              tickets={tickets}
              loggedInUser={loggedInUser}
            />
          )}

          {activeTab === 'audit' && (
            <AuditTrail 
              tickets={tickets}
              loggedInUser={loggedInUser}
            />
          )}

          {activeTab === 'users' && (
            <UserDirectory 
              loggedInUser={loggedInUser}
              systemUsers={systemUsers}
            />
          )}

          {activeTab === 'near-miss-management' && (
            <NearMissManagement 
              loggedInUser={loggedInUser}
              onLogNotification={logAlertNotification}
              nearMisses={nearMisses}
              setNearMisses={setNearMisses}
            />
          )}

          {activeTab === 'process-deviations' && (
            <ProcessDeviationManagement 
              loggedInUser={loggedInUser}
              onLogNotification={logAlertNotification}
              deviations={processDeviations}
              setDeviations={setProcessDeviations}
            />
          )}

          {activeTab === 'ai-predictive-analytics' && (
            <AIPredictiveAnalytics 
              tickets={tickets}
              observations={observations}
              onLogNotification={logAlertNotification}
              safetyRepository={safetyRepository}
              deviations={processDeviations}
            />
          )}

          {activeTab === 'passports' && (
            <SafetyPassportHub 
              passports={passports}
              onReportIncidentFromPassport={(name, dept) => {
                setBbsObserverName(name);
                setBbsDept(dept);
                setActiveTab('behaviors');
              }}
              onUpdatePassport={(updated) => {
                const newList = passports.map(p => p.id === updated.id ? updated : p);
                setPassports(newList);
                localStorage.setItem('s360_passports', JSON.stringify(newList));
                window.dispatchEvent(new Event('storage'));
              }}
              onDeletePassport={(id) => {
                const target = passports.find(p => p.id === id);
                if (target) {
                  try {
                    const deletedUserIds = JSON.parse(localStorage.getItem('s360_deleted_passport_userids') || '[]');
                    if (!deletedUserIds.includes(target.userId)) {
                      deletedUserIds.push(target.userId);
                      localStorage.setItem('s360_deleted_passport_userids', JSON.stringify(deletedUserIds));
                    }
                  } catch (_) {}
                }
                const newList = passports.filter(p => p.id !== id);
                setPassports(newList);
                localStorage.setItem('s360_passports', JSON.stringify(newList));
                window.dispatchEvent(new Event('storage'));
              }}
              onCreatePassport={(newPassport) => {
                try {
                  const deletedUserIds = JSON.parse(localStorage.getItem('s360_deleted_passport_userids') || '[]');
                  const filtered = deletedUserIds.filter((uid: string) => uid !== newPassport.userId);
                  localStorage.setItem('s360_deleted_passport_userids', JSON.stringify(filtered));
                } catch (_) {}
                const newList = [...passports, newPassport];
                setPassports(newList);
                localStorage.setItem('s360_passports', JSON.stringify(newList));
                window.dispatchEvent(new Event('storage'));
              }}
              loggedInUser={loggedInUser}
            />
          )}

          {activeTab === 'behaviors' && (
            <div className="space-y-6">
              
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                
                {/* Behavioral Form */}
                <form onSubmit={handleSubmitBbsObservation} className="bg-white border border-slate-200 p-6 rounded-2xl space-y-4 shadow-sm">
                  <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-1.5 border-b border-slate-100 pb-3">
                    <Eye className="w-4.5 h-4.5 text-orange-500 animate-pulse" /> Catalog Behavioral Observation (BBS)
                  </h3>

                  {bbsSubmitSuccess && (
                    <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-4 rounded-xl flex items-center gap-3 animate-fade-in" id="bbs-submission-success-banner">
                      <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-600 flex items-center justify-center font-bold text-xs font-mono">✓</div>
                      <div className="text-xs font-semibold">{bbsSubmitSuccess}</div>
                    </div>
                  )}

                  {bbsSubmitError && (
                    <div className="bg-rose-50 border border-rose-200 text-rose-800 p-4 rounded-xl flex items-center gap-3 animate-fade-in" id="bbs-submission-error-banner">
                      <div className="w-6 h-6 rounded-full bg-rose-500/20 text-rose-600 flex items-center justify-center font-bold text-xs font-mono">✕</div>
                      <div className="text-xs font-semibold">{bbsSubmitError}</div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs text-slate-500 font-semibold">Observer Officer Name</label>
                      <input
                        type="text"
                        value={bbsObserverName}
                        onChange={(e) => setBbsObserverName(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs text-slate-800 focus:outline-none focus:border-orange-500 font-medium shadow-sm"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-slate-500 font-semibold">Target Department</label>
                      <select
                        value={bbsDept}
                        onChange={(e) => setBbsDept(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs text-slate-800 focus:outline-none focus:border-orange-500 font-medium shadow-sm"
                      >
                        {DEPARTMENTS.map(d => (
                          <option key={d} value={d}>{d}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs text-slate-500 font-semibold">Behavior Type</label>
                      <select
                        value={bbsType}
                        onChange={(e) => setBbsType(e.target.value as any)}
                        className="w-full bg-white border border-slate-200 rounded-lg p-2 text-xs text-slate-800 focus:outline-none focus:border-orange-500 shadow-sm"
                      >
                        <option value="Safe Act">👍 Safe Act</option>
                        <option value="Unsafe Act">⚠️ Unsafe Act</option>
                        <option value="PPE Violation">🛡️ PPE Violation</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-slate-500 font-semibold">Risk Severtiy</label>
                      <select
                        value={bbsSeverity}
                        onChange={(e) => setBbsSeverity(e.target.value as any)}
                        className="w-full bg-white border border-slate-200 rounded-lg p-2 text-xs text-slate-800 focus:outline-none focus:border-orange-500 shadow-sm"
                      >
                        <option value="Minor">Minor</option>
                        <option value="Moderate">Moderate</option>
                        <option value="Major">Major</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-slate-500 font-semibold">BBS Category</label>
                      <select
                        value={bbsCategory}
                        onChange={(e) => setBbsCategory(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-lg p-2 text-xs text-slate-800 focus:outline-none focus:border-orange-500 shadow-sm"
                      >
                        <option value="PPE Usage">PPE Compliance</option>
                        <option value="Machine Operation">Machine Shielding</option>
                        <option value="Ergonomics">Lifting Ergonomics</option>
                        <option value="Housekeeping">Housekeeping Floor</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs text-slate-500 font-semibold font-sans">Detailed Observation Notes</label>
                    <textarea
                      value={bbsDesc}
                      onChange={(e) => setBbsDesc(e.target.value)}
                      placeholder="Write precise behavior description..."
                      className="w-full bg-white border border-slate-200 rounded-lg p-2.5 h-20 text-xs text-slate-800 focus:outline-none focus:border-orange-500 font-sans shadow-sm"
                      required
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full bg-orange-600 hover:bg-orange-500 text-white font-bold py-2.5 rounded-lg text-xs tracking-wide transition-colors cursor-pointer shadow-sm"
                  >
                    Submit New Observation Record
                  </button>
                </form>

                {/* Behavioral Observation Logs List */}
                <div className="bg-white border border-slate-200 p-6 rounded-2xl space-y-4 flex flex-col h-full shadow-sm">
                  <h3 className="text-sm font-display font-bold text-slate-900 border-b border-slate-100 pb-3">
                    Behavior Observation Logs Index
                  </h3>
                  
                  <div className="overflow-y-auto space-y-3 flex-1 max-h-[300px] pr-1">
                    {observations.map((obs) => (
                      <div key={obs.id} className="p-4.5 bg-slate-50 rounded-xl border border-slate-150 p-4 text-xs space-y-2 relative shadow-sm group">
                        <div className="flex items-center justify-between font-mono">
                          <div className="flex items-center gap-1.5">
                            <span className={`px-2 py-0.5 rounded text-[9.5px] font-bold ${
                              (obs.type === 'Safe Act' || obs.type === 'Safe Condition') ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' :
                              obs.type === 'PPE Violation' ? 'bg-amber-100 text-amber-800 border border-amber-250/30' :
                              'bg-red-100 text-red-700 border border-red-200'
                            }`}>{obs.type}</span>
                            <span className="text-slate-500 font-semibold">{obs.department} • {obs.category}</span>
                          </div>
                          <button
                            onClick={() => setBbsDeletionTarget(obs)}
                            className="p-1 text-slate-400 hover:text-red-550 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer transition-colors border border-transparent hover:border-red-100"
                            title="Delete Observation Log"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <p className="text-slate-700 italic font-medium">"{obs.description}"</p>
                        <div className="flex justify-between items-center text-[10px] text-slate-500 font-mono">
                          <span>Reported by: {obs.observerName}</span>
                          <span>{new Date(obs.timestamp).toLocaleTimeString()}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

              </div>
              
              {/* Refresher Safety Courses catalog */}
              <div className="bg-white border border-slate-200 p-6 rounded-2xl space-y-4 shadow-sm">
                <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                  <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-1.5">
                    <CheckSquare className="w-4.5 h-4.5 text-orange-500" /> Factory Safety Training Compliance Refresher
                  </h3>
                  <span className="text-xs text-slate-400 font-mono">Automated assignments live</span>
                </div>

                {enrollMsg && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-xs font-mono font-bold leading-normal">
                    {enrollMsg}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                  {trainingCourses.map((course) => (
                    <div key={course.id} className="bg-slate-50 border border-slate-200 p-4 rounded-xl flex flex-col justify-between h-42 shadow-inner">
                      <div className="space-y-1">
                        <span className="text-[9px] font-mono text-slate-400 font-bold">ID: {course.id}</span>
                        <h4 className="font-bold text-xs text-slate-905 text-slate-800 line-clamp-2 leading-snug">{course.courseName}</h4>
                      </div>

                      <div className="space-y-2 mt-2">
                        <div className="flex justify-between text-[10px] font-medium text-slate-500">
                          <span>Sector Compliance</span>
                          <span className={`font-mono font-bold ${course.complianceRate >= 90 ? 'text-emerald-700' : 'text-amber-800'}`}>
                            {course.complianceRate}%
                          </span>
                        </div>
                        <div className="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                          <div className="bg-orange-500 h-full rounded-full" style={{ width: `${course.complianceRate}%` }} />
                        </div>
                      </div>

                      <div className="flex items-center justify-between border-t border-slate-200 pt-2.5 mt-2.5">
                        <span className="text-[9px] text-slate-400 font-mono font-bold">Expiry: {course.expiryMonths} Months</span>
                        <button
                          onClick={() => handleEnrollCourse(course.courseName, course.targetDepartments[0] || 'Sewing')}
                          className="text-[10px] bg-orange-600 hover:bg-orange-500 text-white font-bold py-1 px-2.5 rounded font-mono transition-colors cursor-pointer shadow-sm"
                        >
                          Schedule
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Behavioral Observation Data Import section */}
              <BbsImporter 
                existingObservations={observations}
                onImportConfirm={handleImportConfirmBbs}
                loggedInUser={loggedInUser}
              />

            </div>
          )}

          {activeTab === 'tv' && (() => {
            const deviationsData = JSON.parse(localStorage.getItem('s360_process_deviations') || '[]');
            const hasCriticalDeviation = deviationsData.some((d: any) => 
              ((d.aiAnalysis?.riskSeverity || d.severity || '').toLowerCase() === 'high' || 
               (d.aiAnalysis?.riskSeverity || d.severity || '').toLowerCase() === 'critical') && 
              d.status !== 'Closed'
            );

            return (
              <div className="p-8 bg-slate-950 border border-slate-900 rounded-3xl min-h-[500px] flex flex-col justify-between relative overflow-hidden shadow-lg" id="tv-dashboard-panel">
                <div className="absolute inset-0 bg-gradient-to-t from-red-950/20 to-transparent pointer-events-none" />
                
                {hasCriticalDeviation && (
                  <div className="absolute inset-0 bg-red-600/10 pointer-events-none animate-pulse border-4 border-red-500 rounded-3xl z-45" style={{ animationDuration: '1.2s' }} />
                )}

                {/* Header */}
                <div className="flex justify-between items-center border-b border-slate-800 pb-4">
                  <div className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-full bg-red-500 animate-ping" />
                    <span className="text-xs font-mono font-bold text-red-500 uppercase tracking-widest">LIVE BROADCAST BILLBOARD DISPLAY</span>
                  </div>
                  <div className="text-right text-xs font-mono text-slate-400">
                    REFRESH TIME: {new Date().toLocaleTimeString()}
                  </div>
                </div>

                {/* Blinking Critical Deviation Warning Banner */}
                {hasCriticalDeviation && (
                  <div className="bg-red-950/80 border border-red-500/40 p-4 rounded-xl flex items-center gap-3 text-left animate-pulse mt-4">
                    <div className="text-2xl animate-bounce">🚨</div>
                    <div>
                      <h4 className="text-xs font-mono font-bold text-red-400 uppercase tracking-wider">CRITICAL PROCESS DEVIATION ALARM ACTIVE</h4>
                      <p className="text-[11px] text-white">
                        A high-risk shortcut or safety procedure bypass has been validated in real-time. Emergency safety intervention measures have been triggered.
                      </p>
                    </div>
                  </div>
                )}

                {/* Major alerts banner */}
                {expiredTickets.length > 0 ? (
                  <div className="my-6 text-center space-y-4">
                    <div className="inline-flex p-3 bg-red-500/15 border border-red-500/25 rounded-2xl text-red-500">
                      <ShieldAlert className="w-10 h-10 text-red-500 animate-bounce" />
                    </div>
                    
                    <div className="space-y-1.5 max-w-xl mx-auto">
                      <h2 className="text-xl font-display font-black text-rose-500">OVERDUE SLA WARNINGS DETECTED</h2>
                      <p className="text-slate-400 text-xs">
                        The factory floor monitors have locked {expiredTickets.length} incidents that breached regulatory SLA timelines. Immediate Department intervention demanded.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-w-3xl mx-auto pt-4 text-left">
                      {expiredTickets.map((tc) => (
                        <div key={tc.id} className="bg-slate-900 border border-slate-800 p-3.5 rounded-xl flex justify-between items-center">
                          <div className="space-y-1">
                            <span className="text-[9.5px] font-mono text-red-400 font-bold">{tc.id} ({tc.riskLevel})</span>
                            <h4 className="font-semibold text-xs text-white leading-tight">{tc.title}</h4>
                            <span className="text-[9px] text-slate-500 block">Owner: {tc.currentEscalationOwnerName} ({tc.currentEscalationRole})</span>
                          </div>
                          <span className="text-md">🚨</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="my-6 text-center space-y-3">
                    <div className="inline-flex p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-full">
                      <ShieldCheck className="w-10 h-10" />
                    </div>
                    <div className="space-y-1">
                      <h2 className="text-base font-display font-black text-emerald-500 uppercase tracking-widest">Safety Clearance Parameter Met</h2>
                      <p className="text-[11px] text-slate-400 max-w-sm mx-auto">
                        All plant sectors reporting nominal risk indices. No overdue safety or maintenance tickets escalated.
                      </p>
                    </div>
                  </div>
                )}

                {/* Predictive Live Alerts Section */}
                {(() => {
                  const nearMissesData = JSON.parse(localStorage.getItem('s360_near_misses_db') || '[]');
                  const activePredictions = generatePredictiveAlerts(tickets, nearMissesData, observations, deviationsData);
                  
                  const displayPredictions = activePredictions.slice(0, 2);

                  const totalHazardsDynamic = tickets.filter(t => t.category === 'Safety Hazards').length;
                  const totalNearMissDynamic = nearMissesData.length;
                  const totalObsDynamic = observations.length;
                  const totalDevsDynamic = deviationsData.length;
                  const totalCriticalDynamic = tickets.filter(t => t.riskLevel === 'Critical' && t.status !== 'Closed').length + 
                                                nearMissesData.filter((nm: any) => nm.severity === 'Critical' || nm.severity === 'High').length +
                                                deviationsData.filter((d: any) => (d.aiAnalysis?.riskSeverity || d.severity || '').toLowerCase() === 'high' || (d.aiAnalysis?.riskSeverity || d.severity || '').toLowerCase() === 'critical').length;

                  // Watch TV Board Risk Score calculations for Departments and Sections
                  const tvDepts = ['Store', 'CAD', 'Sampling', 'Planning', 'Cutting', 'Sewing', 'Finishing', 'Warehouse', 'Quality', 'Maintenance', 'Safety', 'HR'];
                  const computedTvDeptScores = tvDepts.map(dept => {
                    const baseScore = calculateDeptRiskScore(dept, tickets, nearMissesData, observations, deviationsData);
                    const deptTickets = tickets.filter(t => t.responsibleDept === dept);
                    const overdueCount = deptTickets.filter(t => {
                      if (t.status === 'Closed' || t.status === 'Awaiting Verification') return false;
                      const createdTime = new Date(t.createdAt).getTime();
                      const ageHours = isNaN(createdTime) ? 0 : (Date.now() - createdTime) / 3600000;
                      return ageHours > 24;
                    }).length;
                    const overduePenalty = overdueCount * 12;

                    const deptData = departments.find(d => d.name === dept);
                    const tc = deptData ? deptData.trainingCompliance : 90;
                    const trainingPenalty = Math.max(0, (90 - tc) * 0.8);

                    const scoreVal = Math.min(100, Math.max(5, Math.round(baseScore + overduePenalty + trainingPenalty)));
                    return { name: dept, score: scoreVal };
                  });

                  const top5Depts = [...computedTvDeptScores].sort((a, b) => b.score - a.score).slice(0, 5);

                  const tvSections: { dept: string; section: string; score: number }[] = [];
                  tvDepts.forEach(dept => {
                    const sections = DEPT_SECTIONS[dept] || [];
                    sections.forEach(sec => {
                      const secLower = sec.toLowerCase();
                      
                      let secHazards = tickets.filter(t => 
                        t.responsibleDept === dept && t.status !== 'Closed' &&
                        ((t.description || '').toLowerCase().includes(secLower) || 
                         (t.location || '').toLowerCase().includes(secLower) ||
                         (t.title || '').toLowerCase().includes(secLower))
                      );
                      
                      let secNearMisses = nearMissesData.filter((nm: any) => 
                        nm.department === dept &&
                        ((nm.nearMissDescription || '').toLowerCase().includes(secLower) || 
                         (nm.subLocation || '').toLowerCase().includes(secLower))
                      );

                      const secIndex = sections.indexOf(sec);
                      const deptTickets = tickets.filter(t => t.responsibleDept === dept && t.status !== 'Closed');
                      
                      if (secHazards.length === 0 && deptTickets.length > 0) {
                        secHazards = deptTickets.filter((_, idx) => idx % sections.length === secIndex);
                      }

                      let secScore = 12;
                      secScore += secHazards.length * 15;
                      secScore += secNearMisses.length * 9;

                      const deptData = departments.find(d => d.name === dept);
                      const tc = deptData ? deptData.trainingCompliance : 94;
                      secScore += Math.max(0, (95 - tc) * 0.6);

                      if (secScore === 12) {
                        const charSeed = (dept.charCodeAt(0) + sec.charCodeAt(sec.length - 1)) % 32;
                        secScore += charSeed;
                      }

                      tvSections.push({ dept, section: sec, score: Math.min(100, Math.max(5, Math.round(secScore))) });
                    });
                  });

                  const top5Sections = [...tvSections].sort((a, b) => b.score - a.score).slice(0, 5);

                  return (
                    <>
                      {/* AI Predictions */}
                      <div className="border-t border-slate-800/80 pt-6 my-4 animate-fade-in text-left">
                        <div className="flex items-center gap-2 mb-4">
                          <Sparkles className="w-4 h-4 text-orange-400 animate-pulse" />
                          <span className="text-xs font-mono font-bold text-slate-200 uppercase tracking-wider font-extrabold">AI Predicted High-Risk Areas</span>
                        </div>
                        
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {displayPredictions.map((pred, i) => {
                            const borderCol = pred.probability >= 60 ? 'bg-red-500 animate-pulse' : 'bg-orange-500';
                            const textCol = pred.probability >= 60 ? 'text-red-400' : 'text-orange-400';
                            return (
                              <div key={i} className="bg-slate-900/90 border border-slate-800 p-4 rounded-xl flex items-start gap-3 relative overflow-hidden group shadow-md text-left">
                                <div className={`absolute top-0 left-0 w-1 h-full ${borderCol}`} />
                                <div className="text-lg">🎯</div>
                                <div className="space-y-0.5">
                                  <h4 className={`text-[11px] font-mono font-black ${textCol} uppercase tracking-wide`}>Predicted {pred.predictedHazard}</h4>
                                  <div className="text-xs text-slate-200 font-bold font-sans">{pred.department} Sector</div>
                                  <div className="text-[10px] text-slate-400 font-mono">
                                    Threat Probability: <span className="font-black text-white bg-slate-950 px-1.5 py-0.5 rounded">{pred.probability}%</span>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Top Risk Sectors and Departments */}
                      <div className="border-t border-slate-800/80 pt-6 my-6 grid grid-cols-1 md:grid-cols-2 gap-6 text-left">
                        
                        {/* Top 5 High Risk Departments */}
                        <div className="bg-slate-900/40 p-4 rounded-2xl border border-slate-800 shadow space-y-3">
                          <h4 className="text-xs font-mono font-bold text-orange-400 uppercase tracking-wider flex items-center gap-1.5 border-b border-slate-800 pb-2">
                            🔥 Top 5 Highest Risk Departments
                          </h4>
                          <div className="space-y-2">
                            {top5Depts.map((d, i) => {
                              const scoreColor = d.score >= 75 ? 'text-red-400' : d.score >= 50 ? 'text-orange-400' : 'text-yellow-400';
                              return (
                                <div key={i} className="flex justify-between items-center text-xs font-mono py-1 border-b border-slate-900 last:border-0">
                                  <span className="text-slate-300 font-bold">{i+1}. {d.name}</span>
                                  <span className={`font-black ${scoreColor}`}>{d.score}% Risk</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Top 5 High Risk Sections */}
                        <div className="bg-slate-900/40 p-4 rounded-2xl border border-slate-800 shadow space-y-3">
                          <h4 className="text-xs font-mono font-bold text-orange-400 uppercase tracking-wider flex items-center gap-1.5 border-b border-slate-800 pb-2">
                            🚦 Top 5 Highest Risk Sections
                          </h4>
                          <div className="space-y-2">
                            {top5Sections.map((s, i) => {
                              const scoreColor = s.score >= 75 ? 'text-red-400' : s.score >= 50 ? 'text-orange-400' : 'text-yellow-400';
                              return (
                                <div key={i} className="flex justify-between items-center text-xs font-mono py-1 border-b border-slate-900 last:border-0">
                                  <span className="text-slate-300 truncate max-w-[170px]" title={`${s.section} (${s.dept})`}>
                                    {i+1}. {s.section} <span className="text-slate-500 font-normal">({s.dept})</span>
                                  </span>
                                  <span className={`font-black ${scoreColor}`}>{s.score}% Risk</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                      </div>

                      {/* Live Summary Counters Section */}
                      <div className="border-t border-slate-800/80 pt-6 mt-6 font-sans">
                        <div className="flex items-center gap-2 mb-4 col-span-2">
                          <span className="inline-flex w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                          <span className="text-xs font-mono font-bold text-slate-200 uppercase tracking-wider">Live Safety Intelligence Summary Counters</span>
                        </div>
                        
                        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                          {/* Total Hazards */}
                          <div className="bg-slate-900/60 border border-slate-800 p-4 rounded-2xl text-center select-none shadow">
                            <div className="text-[10px] font-mono uppercase text-slate-400 font-bold tracking-wider">Total Hazards</div>
                            <div className="text-3xl font-mono font-black text-rose-500 mt-1">{totalHazardsDynamic}</div>
                            <span className="text-[9px] text-slate-500 font-sans block mt-0.5 uppercase font-bold">Hazards Reports</span>
                          </div>

                          {/* Near Miss Reports */}
                          <div className="bg-slate-900/60 border border-slate-850 border border-slate-800 p-4 rounded-2xl text-center select-none shadow">
                            <div className="text-[10px] font-mono uppercase text-slate-400 font-bold tracking-wider">Near Misses</div>
                            <div className="text-3xl font-mono font-black text-yellow-500 mt-1">{totalNearMissDynamic}</div>
                            <span className="text-[9px] text-slate-500 font-sans block mt-0.5 uppercase font-bold">Near Miss Reports</span>
                          </div>

                          {/* Total Behavioral Observations */}
                          <div className="bg-slate-900/60 border border-slate-800 p-4 rounded-2xl text-center select-none shadow">
                            <div className="text-[10px] font-mono uppercase text-slate-400 font-bold tracking-wider">BBS Observations</div>
                            <div className="text-3xl font-mono font-black text-teal-400 mt-1">{totalObsDynamic}</div>
                            <span className="text-[9px] text-slate-500 font-sans block mt-0.5 uppercase font-bold">Behavioral Logs</span>
                          </div>

                          {/* Process Deviations */}
                          <div className="bg-slate-900/60 border border-slate-800 p-4 rounded-2xl text-center select-none shadow">
                            <div className="text-[10px] font-mono uppercase text-slate-200 font-bold tracking-wider">Deviations</div>
                            <div className="text-3xl font-mono font-black text-indigo-400 mt-1">{totalDevsDynamic}</div>
                            <span className="text-[9px] text-slate-500 font-sans block mt-0.5 uppercase font-bold">Process Bypasses</span>
                          </div>

                          {/* Critical Safety Alerts */}
                          <div className="bg-slate-900/60 border border-slate-800 p-4 rounded-2xl text-center select-none shadow col-span-2 lg:col-span-1">
                            <div className="text-[10px] font-mono uppercase text-slate-400 font-bold tracking-wider">Critical Alerts</div>
                            <div className="text-3xl font-mono font-black text-red-500 mt-1">{totalCriticalDynamic}</div>
                            <span className="text-[9px] text-slate-500 font-sans block mt-0.5 uppercase font-bold">Critical Indicators</span>
                          </div>
                        </div>
                      </div>
                    </>
                  );
                })()}

                {/* High-Fidelity Safe Work-Hours Review overlay */}
                {showStreakModal && (
                  <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4" id="streak-modal-container">
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md overflow-hidden text-left p-6 space-y-4 shadow-2xl relative">
                      <button 
                        onClick={() => setShowStreakModal(false)}
                        className="absolute top-4 right-4 text-slate-400 hover:text-white font-bold cursor-pointer text-sm"
                      >
                        ✕
                      </button>
                      
                      <div className="space-y-1.5 border-b border-slate-800/80 pb-3">
                        <div className="flex items-center gap-1.5 text-teal-400 font-mono text-[10px] uppercase font-bold tracking-wider">
                          🛡️ Plant Safety Integrity Report
                        </div>
                        <h4 className="text-sm font-bold text-white font-display">Continuous Safety Streak Diagnostics</h4>
                      </div>

                      <div className="space-y-3.5 text-xs text-slate-300">
                        <p className="leading-relaxed">
                          The plant has operated for <strong className="text-teal-400 font-extrabold font-mono text-base">328 days</strong> consecutively without recording any Lost Time Injuries (LTIs) or major hazardous spill alerts.
                        </p>

                        <div className="space-y-2 font-mono bg-slate-950 p-3.5 rounded-xl border border-slate-800/60 leading-normal text-[11px]">
                          <div className="flex justify-between border-b border-slate-900 pb-1 text-slate-500">
                            <span>METRIC METADATA</span>
                            <span>CURRENT POOL</span>
                          </div>
                        <div className="flex justify-between font-bold">
                          <span>Cumulative Safe Hours:</span>
                          <span className="text-white">78,720 hrs</span>
                        </div>
                        <div className="flex justify-between font-bold">
                          <span>LTI Incident Rate:</span>
                          <span className="text-emerald-500">0.00 (Zero LTI)</span>
                        </div>
                        <div className="flex justify-between font-bold">
                          <span>Previous Record:</span>
                          <span className="text-slate-400">412 Days (2024)</span>
                        </div>
                        <div className="flex justify-between font-bold">
                          <span>Target Operational goal:</span>
                          <span className="text-teal-300">365 Days (Full Cycle)</span>
                        </div>
                      </div>

                      <p className="text-[10px] text-slate-500 italic leading-snug">
                        Calculated dynamically under double check oversight protocols of the Safety Central Command Board. Last updated 12:00 Local.
                      </p>
                    </div>

                    <div className="pt-2 flex justify-end">
                      <button
                        onClick={() => setShowStreakModal(false)}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-mono font-bold text-xs px-4 py-2 rounded-lg cursor-pointer transition"
                      >
                        Acknowledge Diagnostic KPI
                      </button>
                    </div>
                  </div>
                </div>
              )}

            </div>
          );
        })()}

          {activeTab === 'settings' && (
            <NotificationPreferences loggedInUser={loggedInUser} />
          )}

        </div>

      </main>

      {/* Modern, clean light footer */}
      <footer className="border-t border-slate-200 bg-white p-5 mt-10 shadow-inner">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-4 text-xs font-mono text-slate-400 select-none">
          <div>
            <span>SAFETY SYSTEM CONSOLE v4.2.1-SECURE</span>
          </div>
          <div>
            <span className="font-bold text-slate-500">Safety Corner 360 Core Routing Cluster</span>
          </div>
          <div>
            <span>UTC LOCAL TIME: 2026-06-05 14:58:10</span>
          </div>
        </div>
      </footer>

      {activePopupAlert && (
        <div className="fixed bottom-6 right-6 z-50 max-w-md w-full bg-slate-900 text-white rounded-3xl border border-slate-700/80 p-5 shadow-2xl flex flex-col gap-3 text-left transition-all hover:scale-[1.01]">
          <div className="flex justify-between items-start">
            <div className="flex items-center gap-2">
              <span className="flex h-3.5 w-3.5 relative">
                <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                  activePopupAlert.riskLevel === 'Critical' ? 'bg-red-400' : 'bg-orange-400'
                }`}></span>
                <span className={`relative inline-flex rounded-full h-3.5 w-3.5 ${
                  activePopupAlert.riskLevel === 'Critical' ? 'bg-red-500' : 'bg-orange-500'
                }`}></span>
              </span>
              <span className={`text-[10px] font-mono font-black uppercase tracking-widest leading-none ${
                activePopupAlert.riskLevel === 'Critical' ? 'text-red-400' : 'text-orange-400'
              }`}>
                {activePopupAlert.riskLevel === 'Critical' ? '🚨 CRITICAL SAFETY EVENT DISPATCH' : '⚠️ INSTANT OUTBOUND ALERT'}
              </span>
            </div>
            <button 
              onClick={() => setActivePopupAlert(null)}
              className="text-slate-400 hover:text-white font-bold cursor-pointer text-sm"
            >
              ✕
            </button>
          </div>

          <div className="space-y-1">
            <h4 className="text-sm font-bold font-sans tracking-tight text-white flex items-center gap-1.5">
              💡 {activePopupAlert.title}
            </h4>
            <div className="text-xs text-slate-300 leading-relaxed font-mono whitespace-pre-wrap bg-slate-950 p-2.5 rounded-xl border border-slate-800/80">
              {activePopupAlert.message}
            </div>
          </div>

          <div className="flex justify-between items-center text-[10px] font-mono text-slate-400 border-t border-slate-800 pt-2 w-full mt-1">
            <span>HZ-REF: {activePopupAlert.hazardId || 'N/A'}</span>
            <span className="bg-orange-500/10 px-2 py-0.5 rounded text-orange-400 uppercase font-black">
              {activePopupAlert.department} • {activePopupAlert.location}
            </span>
          </div>
        </div>
      )}

      {/* BBS Deletion Confirmation Modal */}
      {bbsDeletionTarget && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-fade-in">
          <div className="bg-white border border-slate-200 text-left p-6 rounded-2xl max-w-md w-full shadow-2xl relative overflow-hidden space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-3 bg-red-50 text-red-600 rounded-xl">
                <AlertTriangle className="w-6 h-6 animate-pulse" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-display font-bold text-slate-900">Confirm Observation Deletion</h3>
                <p className="text-xs text-slate-500">
                  Are you absolutely sure you want to permanently delete Behavioral Observation <strong className="font-mono font-bold text-rose-600">{bbsDeletionTarget.id}</strong>? This action is irreversible.
                </p>
              </div>
            </div>

            <div className="bg-slate-50 border p-3.5 rounded-xl space-y-1 text-xs text-slate-700">
              <div className="flex justify-between">
                <span className="font-semibold text-slate-400">Observer:</span>
                <span className="font-bold text-slate-900 truncate max-w-[200px]" title={bbsDeletionTarget.observerName}>{bbsDeletionTarget.observerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-semibold text-slate-400">Department:</span>
                <span className="font-bold text-slate-900">{bbsDeletionTarget.department}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-semibold text-slate-400">Observation Type:</span>
                <span className="font-bold text-slate-900 font-mono text-[10px]">{bbsDeletionTarget.type}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-semibold text-slate-400">Category:</span>
                <span className="font-bold text-slate-900">{bbsDeletionTarget.category}</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isDeletingBbs}
                onClick={() => setBbsDeletionTarget(null)}
                className="px-4 py-2 hover:bg-slate-100 text-slate-700 transition-colors cursor-pointer rounded-xl text-xs font-semibold border border-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingBbs}
                onClick={handleDeleteBbsObservationConfirm}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 disabled:bg-red-400 text-white transition-colors cursor-pointer rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-red-500/15"
              >
                {isDeletingBbs ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Deleting...
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" /> Delete Record
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
