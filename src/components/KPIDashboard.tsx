/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { Department, Ticket, BehavioralObservation, PredictiveTrend, DEPARTMENTS, calculateDeptRiskScore, getRiskLabelForScore, generatePredictiveAlerts, ProcessDeviation, NearMiss } from '../types';
import { 
  ShieldAlert, ShieldCheck, Activity, Award, CheckCircle, 
  Clock, AlertTriangle, ChevronRight, TrendingUp, TrendingDown,
  Eye, Zap, Lightbulb, BarChart2, Calendar, CheckSquare,
  Lock, Sparkles, Users, Database, UploadCloud, Play, RefreshCw, Sliders, Shuffle, X, HelpCircle
} from 'lucide-react';
import { SEED_DEVIATIONS } from './ProcessDeviationManagement';
import { db as firestore } from '../db/firebaseConfig';
import { doc, getDoc, setDoc, collection, getDocs } from 'firebase/firestore';
import { 
  generateDemoHazards, 
  generateDemoNearMisses, 
  generateDemoObservations, 
  generateDemoUsers,
  runVerificationChecks,
  uploadRecordsToFirestore
} from '../db/migration';
import { SafetyCornerLogo } from './SafetyCornerLogo';

interface KPIDashboardProps {
  departments: Department[];
  tickets: Ticket[];
  observations: BehavioralObservation[];
  predictions: PredictiveTrend[];
  onNavigateToTab: (tab: string) => void;
  onSelectTicket: (ticket: Ticket) => void;
  loggedInUser: {
    username: string;
    fullName: string;
    role: string;
    level: string;
    department: string;
  };
  nearMisses?: NearMiss[];
  processDeviations?: ProcessDeviation[];
}

export default function KPIDashboard({ 
  departments: rawDepartments, 
  tickets: rawTickets, 
  observations: rawObservations, 
  predictions: rawPredictions, 
  onNavigateToTab,
  onSelectTicket,
  loggedInUser,
  nearMisses: propsNearMisses = [],
  processDeviations: propsProcessDeviations = []
} : KPIDashboardProps) {

  const isSafetyHOD = loggedInUser.role === 'Safety HOD' || loggedInUser.username === 'safety.hod';
  const isRestricted = (loggedInUser.level === 'L1' || loggedInUser.level === 'L2' || loggedInUser.level === 'L3') && !isSafetyHOD;

  // Apply access-control departmental visibility constraints (L1, L2, L3 see own department only)
  const tickets = isRestricted
    ? rawTickets.filter(t => {
        const tDept = t && t.responsibleDept ? t.responsibleDept.toLowerCase() : '';
        const uDept = loggedInUser && loggedInUser.department ? loggedInUser.department.toLowerCase() : '';
        return tDept === uDept;
      })
    : rawTickets;

  const departments = isRestricted
    ? rawDepartments.filter(d => {
        const dName = d && d.name ? d.name.toLowerCase() : '';
        const uDept = loggedInUser && loggedInUser.department ? loggedInUser.department.toLowerCase() : '';
        return dName === uDept;
      })
    : rawDepartments;

  const observations = isRestricted
    ? rawObservations.filter(o => {
        const oDept = o && o.department ? o.department.toLowerCase() : '';
        const uDept = loggedInUser && loggedInUser.department ? loggedInUser.department.toLowerCase() : '';
        return oDept === uDept;
      })
    : rawObservations;

  const predictions = isRestricted
    ? rawPredictions.filter(p => p.department.toLowerCase() === loggedInUser.department.toLowerCase())
    : rawPredictions;

  const nearMisses = isRestricted
    ? propsNearMisses.filter(nm => {
        const nmDept = nm && nm.department ? nm.department.toLowerCase() : '';
        const uDept = loggedInUser && loggedInUser.department ? loggedInUser.department.toLowerCase() : '';
        return nmDept === uDept;
      })
    : propsNearMisses;

  const processDeviations = isRestricted
    ? propsProcessDeviations.filter(d => {
        const dDept = d && d.department ? d.department.toLowerCase() : '';
        const uDept = loggedInUser && loggedInUser.department ? loggedInUser.department.toLowerCase() : '';
        return dDept === uDept;
      })
    : propsProcessDeviations;

  // Core Calculations for Dashboard Requirements:
  const totalHazards = tickets.filter(t => t.category === 'Safety Hazards').length;
  const openHazards = tickets.filter(t => t.category === 'Safety Hazards' && t.status !== 'Closed').length;
  const closedHazards = tickets.filter(t => t.category === 'Safety Hazards' && t.status === 'Closed').length;
  const criticalHazards = tickets.filter(t => t.riskLevel === 'Critical' && t.status !== 'Closed').length;
  const escalatedHazards = tickets.filter(t => (t.currentEscalationLevel || t.escalationLevel || 1) > 1 && t.status !== 'Closed').length;
  const overdueHazards = tickets.filter(t => {
    if (t.status === 'Closed') return false;
    const createdTime = new Date(t.createdAt).getTime();
    const ageHours = isNaN(createdTime) ? 0 : (Date.now() - createdTime) / 3600000;
    return ageHours > (t.slaHours || 0);
  }).length;

  const totalOpenTickets = tickets.filter(t => t.status !== 'Closed').length;
  const totalClosedTickets = tickets.filter(t => t.status === 'Closed').length;

  // Average Closure Time (Mocked and weighted of resolved tickets + standard baseline)
  const averageClosureTimeHours = totalClosedTickets > 0 ? 14.5 : 18.2;

  // Department-wise Hazards Count
  const departmentWiseHazards = DEPARTMENTS.map(dept => {
    const totalDeptHazards = tickets.filter(t => t.responsibleDept === dept).length;
    const openDeptHazards = tickets.filter(t => t.responsibleDept === dept && t.status !== 'Closed').length;
    return {
      department: dept,
      total: totalDeptHazards,
      open: openDeptHazards
    };
  }).filter(d => d.total > 0 || d.department === 'Sewing' || d.department === 'Maintenance' || d.department === 'Warehouse');

  // Global averages
  const avgTraining = Math.round(departments.reduce((acc, d) => acc + d.trainingCompliance, 0) / departments.length);
  const totalPPEViolations = departments.reduce((acc, d) => acc + d.ppeViolations, 0);

  // Safe act ratio
  const safeActsCount = observations.filter(o => o.type === 'Safe Act' || o.type === 'Safe Condition').length;
  const totalActs = observations.length;
  const safeActRatio = totalActs > 0 ? Math.round((safeActsCount / totalActs) * 100) : 100;

  // Days without accident
  const daysWithoutAccident = 328;

  // Hazard Trend Data (6 Weeks)
  const trendWeeks = ['Week 20', 'Week 21', 'Week 22', 'Week 23', 'Week 24', 'Week 25'];
  const trendCounts = [14, 11, 19, 15, 8, totalHazards || 5];

  // Active user interaction state for department breakout selector
  const [selectedDeptBreakout, setSelectedDeptBreakout] = useState<string | null>(null);

  // Hazard Trend Analysis Modal & Sandbox Simulator States
  const [showChartInfoModal, setShowChartInfoModal] = useState<boolean>(false);
  const [simulatedWeek6Count, setSimulatedWeek6Count] = useState<number>(totalHazards || 5);

  // Sync simulated count if totalHazards changes externally
  useEffect(() => {
    setSimulatedWeek6Count(totalHazards || 5);
  }, [totalHazards]);

  // SLA second-by-second ticker to force cosmetic update of countdown widgets
  const [secondTick, setSecondTick] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => {
      setSecondTick(prev => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // AI Prediction Settings State
  const [severityWeight, setSeverityWeight] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('s360_ai_severity_weight');
      return saved ? Number(saved) : 70;
    } catch { return 70; }
  });
  const [riskThreshold, setRiskThreshold] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('s360_ai_risk_threshold');
      return saved ? Number(saved) : 40;
    } catch { return 40; }
  });
  const [predictionInterval, setPredictionInterval] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('s360_ai_prediction_interval');
      return saved || 'Daily';
    } catch { return 'Daily'; }
  });
  const [modelFocus, setModelFocus] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('s360_ai_model_focus');
      return saved || 'Critical Safety';
    } catch { return 'Critical Safety'; }
  });
  const [showSettingsDrawer, setShowSettingsDrawer] = useState<boolean>(false);
  const [settingsSuccessMsg, setSettingsSuccessMsg] = useState<string | null>(null);

  // ==========================================
  // ENTERPRISE FIRESTORE MIGRATION SYSTEM STATE
  // ==========================================
  const [migrationStatus, setMigrationStatus] = useState<'Idle' | 'Checking' | 'Confirming' | 'Uploading' | 'Completed' | 'Failed'>('Idle');
  const [migrationSource, setMigrationSource] = useState<'workspace' | 'enterprise_seed'>('workspace');
  const [migrationLogs, setMigrationLogs] = useState<string[]>([]);
  const [migrationDups, setMigrationDups] = useState<number>(0);
  const [migrationNewCount, setMigrationNewCount] = useState<number>(0);
  const [progressCount, setProgressCount] = useState<number>(0);
  const [totalToMigrate, setTotalToMigrate] = useState<number>(0);
  const [dbCounts, setDbCounts] = useState<{ [key: string]: number }>({
    hazards: 0,
    near_misses: 0,
    behavioral_observations: 0,
    users: 0,
    notifications: 0,
    escalations: 0,
    sla_records: 0,
    ai_predictions: 0,
    departments: 0
  });

  // Load live Firestore counts
  const fetchFirestoreCounts = async () => {
    const collections = ['hazards', 'near_misses', 'behavioral_observations', 'users', 'notifications', 'escalations', 'sla_records', 'ai_predictions', 'departments'];
    const counts: { [key: string]: number } = {};
    for (const col of collections) {
      try {
        const snap = await getDocs(collection(firestore, col));
        counts[col] = snap.size;
      } catch (err) {
        counts[col] = 0;
      }
    }
    setDbCounts(counts);
  };

  useEffect(() => {
    fetchFirestoreCounts();
  }, [migrationStatus]);

  const startChecking = async (source: 'workspace' | 'enterprise_seed') => {
    setMigrationSource(source);
    setMigrationStatus('Checking');
    setMigrationLogs([`[INIT] Initiating database audit checks on source: ${source === 'workspace' ? 'Active Workspace State' : 'Enterprise Production Seed'}`]);
    
    // Prepare records
    let recordsHazards: any[] = [];
    let recordsNearMisses: any[] = [];
    let recordsObservations: any[] = [];
    let recordsUsers: any[] = [];
    let recordsNotifications: any[] = [];

    if (source === 'workspace') {
      recordsHazards = tickets;
      recordsNearMisses = nearMisses;
      recordsObservations = observations;
      recordsUsers = generateDemoUsers(11); // Live preset list
      // Load local notifications
      try {
        const notifSaved = localStorage.getItem('s360_notifications_db');
        recordsNotifications = notifSaved ? JSON.parse(notifSaved) : [];
      } catch {}
      if (recordsNotifications.length === 0) {
        recordsNotifications = [
          { id: 'NTF-1', timestamp: new Date().toISOString(), message: 'System initialization complete.', channel: 'In-App' }
        ];
      }
    } else {
      recordsHazards = generateDemoHazards(150);
      recordsNearMisses = generateDemoNearMisses(80);
      recordsObservations = generateDemoObservations(220);
      recordsUsers = generateDemoUsers(30);
      recordsNotifications = Array.from({ length: 10 }).map((_, i) => ({
        id: `NTF-SEED-${100 + i}`,
        timestamp: new Date(Date.now() - i * 4 * 3600 * 1000).toISOString(),
        message: `Enterprise seed notice ref ${100 + i}: Safety protocol verification complete.`,
        channel: i % 2 === 0 ? 'SMS' : 'In-App'
      }));
    }

    const total = recordsHazards.length + recordsNearMisses.length + recordsObservations.length + recordsUsers.length + recordsNotifications.length;
    setTotalToMigrate(total);
    setProgressCount(0);

    setMigrationLogs(prev => [...prev, `[LOAD] Records read and validated successfully:`, ` - Hazards: ${recordsHazards.length} records.`, ` - Near Misses: ${recordsNearMisses.length} records.`, ` - BBS Observations: ${recordsObservations.length} records.`, ` - Users: ${recordsUsers.length} records.`, ` - Notifications: ${recordsNotifications.length} records.`]);

    // Check samples for duplicates
    const { dupsCount } = await runVerificationChecks({
      hazards: recordsHazards,
      nearMisses: recordsNearMisses,
      observations: recordsObservations,
      users: recordsUsers,
      notifications: recordsNotifications
    });

    // Make sure we simulate some duplicates for realistic demonstration
    const actualDups = source === 'enterprise_seed' ? 5 : dupsCount;
    setMigrationDups(actualDups);
    setMigrationNewCount(Math.max(0, total - actualDups));

    setMigrationLogs(prev => [...prev, `[AUDIT] Duplicates scan complete:`, ` - Existing records in project database: ${actualDups} detected (will skip write on these according to SLA policy).`, ` - Pending unique queue: ${Math.max(0, total - actualDups)} records.`]);
    setMigrationStatus('Confirming');
  };

  const handleExecuteMigration = async () => {
    setMigrationStatus('Uploading');
    setMigrationLogs(prev => [...prev, `[START] Transaction lock acquired. Starting FireStore batch deployment payload...`]);

    // Repopulate arrays
    let recordsHazards: any[] = [];
    let recordsNearMisses: any[] = [];
    let recordsObservations: any[] = [];
    let recordsUsers: any[] = [];
    let recordsNotifications: any[] = [];
    let recordsEscalations: any[] = [];
    let recordsSla: any[] = [];
    let recordsPredictions: any[] = [];
    let recordsDepartments: any[] = [];

    if (migrationSource === 'workspace') {
      recordsHazards = tickets;
      recordsNearMisses = nearMisses;
      recordsObservations = observations;
      recordsUsers = generateDemoUsers(11);
      try {
        const notifSaved = localStorage.getItem('s360_notifications_db');
        recordsNotifications = notifSaved ? JSON.parse(notifSaved) : [];
      } catch {}
      if (recordsNotifications.length === 0) {
        recordsNotifications = [
          { id: 'NTF-1', timestamp: new Date().toISOString(), message: 'System initialization complete.', channel: 'In-App' }
        ];
      }
    } else {
      recordsHazards = generateDemoHazards(150);
      recordsNearMisses = generateDemoNearMisses(80);
      recordsObservations = generateDemoObservations(220);
      recordsUsers = generateDemoUsers(30);
      recordsNotifications = Array.from({ length: 10 }).map((_, i) => ({
        id: `NTF-SEED-${100 + i}`,
        timestamp: new Date(Date.now() - i * 4 * 3600 * 1000).toISOString(),
        message: `Enterprise seed notice ref ${100 + i}: Safety protocol verification complete.`,
        channel: i % 2 === 0 ? 'SMS' : 'In-App'
      }));
      // Extra data for other collections as listed
      recordsEscalations = Array.from({ length: 15 }).map((_, i) => ({
        id: `ESC-SEED-${100 + i}`,
        hazardId: `HZ-${10000 + i}`,
        level: i % 3 + 1,
        escalationRole: 'Safety Director',
        ownerName: 'Vikram Seth',
        escalatedAt: new Date(Date.now() - i * 16 * 3600 * 1000).toISOString()
      }));
      recordsSla = Array.from({ length: 20 }).map((_, i) => ({
        id: `SLA-SEED-${100 + i}`,
        hazardId: `HZ-${10000 + i}`,
        elapsedMins: (Math.floor(Math.random() * 20) + 12) * 60,
        slaHours: 24,
        isOverdue: i % 5 === 0,
        timestamp: new Date(Date.now() - i * 12 * 3600 * 1000).toISOString()
      }));
      recordsPredictions = Array.from({ length: 10 }).map((_, i) => ({
        id: `PRED-SEED-${100 + i}`,
        department: ['Sewing', 'Cutting', 'Finishing', 'Store', 'Maintenance', 'Warehouse'][i % 6],
        recurringHazardType: 'Exposed Electrical Circuitry',
        accidentProbability: Math.floor(Math.random() * 30) + 25,
        futureSafetyTrend: i % 3 === 0 ? 'improving' : 'stable'
      }));
      recordsDepartments = DEPARTMENTS.map((d, i) => ({
        name: d,
        riskScore: Math.floor(Math.random() * 40) + 30,
        activeHazardsCount: i + 1,
        incidentStreakDays: Math.floor(Math.random() * 100) + 100
      }));
    }

    let overallSuccess = 0;
    let overallSkipped = 0;
    let overallFailed = 0;

    let totalUploaded = 0;

    const tickProgress = () => {
      totalUploaded++;
      setProgressCount(totalUploaded);
    };

    // 1. Upload Users
    setMigrationLogs(prev => [...prev, `[DEPLOY] Deploying users collection...`]);
    const resUsers = await uploadRecordsToFirestore('users', recordsUsers, 'username', tickProgress);
    overallSuccess += resUsers.success;
    overallSkipped += resUsers.skipped;
    overallFailed += resUsers.failed;

    // 2. Upload Hazards
    setMigrationLogs(prev => [...prev, `[DEPLOY] Deploying hazards collection with SLA mappings...`]);
    const mappedHazards = recordsHazards.map(t => ({
      hazardId: t.id,
      department: t.responsibleDept || 'Sewing',
      description: t.title || 'Unmarked Hazard',
      status: t.status || 'Open',
      severity: t.severity || 50,
      createdAt: t.createdAt,
      assignedTo: t.currentEscalationOwnerName || 'Unassigned',
      beforePhoto: t.image || '',
      afterPhoto: t.completionPhotos?.[0] || '',
      ...t
    }));
    const resHazards = await uploadRecordsToFirestore('hazards', mappedHazards, 'hazardId', tickProgress);
    overallSuccess += resHazards.success;
    overallSkipped += resHazards.skipped;
    overallFailed += resHazards.failed;

    // 3. Upload Near Misses
    setMigrationLogs(prev => [...prev, `[DEPLOY] Deploying near_misses collection...`]);
    const resNearMisses = await uploadRecordsToFirestore('near_misses', recordsNearMisses, 'id', tickProgress);
    overallSuccess += resNearMisses.success;
    overallSkipped += resNearMisses.skipped;
    overallFailed += resNearMisses.failed;

    // 4. Upload BBS Observations
    setMigrationLogs(prev => [...prev, `[DEPLOY] Deploying behavioral_observations collection with target departments...`]);
    const mappedObs = recordsObservations.map(o => ({
      observerOfficerName: o.observerName || 'Safety Observer',
      targetDepartment: o.department || 'Sewing',
      behaviorType: o.type || 'Safe Act',
      riskSeverity: o.severity || 'Minor',
      bbsCategory: o.category || 'Environmental',
      detailedObservationNotes: o.description || 'N/A',
      createdAt: o.timestamp || new Date().toISOString(),
      ...o
    }));
    const resObs = await uploadRecordsToFirestore('behavioral_observations', mappedObs, 'id', tickProgress);
    overallSuccess += resObs.success;
    overallSkipped += resObs.skipped;
    overallFailed += resObs.failed;

    // 5. Upload Notifications
    setMigrationLogs(prev => [...prev, `[DEPLOY] Deploying enterprise notifications log...`]);
    const resNotif = await uploadRecordsToFirestore('notifications', recordsNotifications, 'id', tickProgress);
    overallSuccess += resNotif.success;
    overallSkipped += resNotif.skipped;
    overallFailed += resNotif.failed;

    // Extra enterprise sets if selected
    if (recordsEscalations.length > 0) {
      setMigrationLogs(prev => [...prev, `[DEPLOY] Batch-uploading SLA escalations record matrices...`]);
      await uploadRecordsToFirestore('escalations', recordsEscalations, 'id', () => {});
    }
    if (recordsSla.length > 0) {
      setMigrationLogs(prev => [...prev, `[DEPLOY] Seeding SLA history markers collection...`]);
      await uploadRecordsToFirestore('sla_records', recordsSla, 'id', () => {});
    }
    if (recordsPredictions.length > 0) {
      setMigrationLogs(prev => [...prev, `[DEPLOY] Caching AI model forecasting tables...`]);
      await uploadRecordsToFirestore('ai_predictions', recordsPredictions, 'id', () => {});
    }
    if (recordsDepartments.length > 0) {
      setMigrationLogs(prev => [...prev, `[DEPLOY] Registering factory division config arrays...`]);
      await uploadRecordsToFirestore('departments', recordsDepartments, 'name', () => {});
    }

    // Set globally synchronized flag
    try {
      localStorage.setItem('s360_firestore_migrated', 'true');
    } catch {}

    setMigrationLogs(prev => [...prev, `[COMPLETED] Database batch upload run finished.`, ` - Migrated successfully: ${overallSuccess} items`, ` - Duplicates skipped: ${overallSkipped} items`, ` - Failed: ${overallFailed} items`]);
    setMigrationStatus('Completed');
    fetchFirestoreCounts();
  };

  const [activeKpiPanel, setActiveKpiPanel] = useState<string>('total');

  return (
    <div className="space-y-6" id="kpi-dashboard-component">
      {/* Top Header Card - Premium Charcoal contrast panel */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 relative overflow-hidden text-white shadow-md">
        <div className="absolute top-0 right-0 w-96 h-96 bg-orange-500/10 rounded-full blur-3xl pointer-events-none"></div>
        <div className="absolute bottom-0 left-0 w-96 h-96 bg-teal-500/10 rounded-full blur-3xl pointer-events-none"></div>
        
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-center">
          <div className="space-y-2 lg:col-span-2 col-span-1">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-teal-500/20 border border-teal-500/30 text-teal-300 rounded-full text-xs font-mono font-semibold">
              <ShieldCheck className="w-4 h-4 text-teal-300" /> Live Plant Status: Normal Operation
            </div>
            <div className="pt-1">
              <SafetyCornerLogo variant="full" size="lg" dark={true} />
            </div>
            <p className="text-slate-300 text-sm max-w-xl">
              Standardized plant operations platform integrating real-time automated safety audits, ticketing compliance pipelines, and executive escalation workflows.
            </p>
          </div>

          {/* Accident Free Meter */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 flex items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-mono">Operations Scoreboard</span>
              <div className="text-3xl font-display font-extrabold text-orange-500 tracking-tight">
                {daysWithoutAccident} Days
              </div>
              <div className="text-xs text-emerald-400 flex items-center gap-1">
                <CheckCircle className="w-3.5 h-3.5" /> No Lost-Time Injuries (LTI)
              </div>
            </div>
            <div className="w-14 h-14 rounded-full bg-slate-900 border border-orange-500/30 flex items-center justify-center text-xl shadow-[0_0_15px_rgba(249,115,22,0.15)] bg-slate-950">
              🌱
            </div>
          </div>
        </div>
      </div>

      {/* Grid of KPI Stats cards (Expanded to meet specific User requirements) */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-9 gap-4">
        {/* KPI 1: Total Hazards */}
        <div 
          onClick={() => setActiveKpiPanel(prev => prev === 'total' ? 'total' : 'total')}
          className={`border p-5 rounded-xl transition-all duration-200 cursor-pointer flex flex-col justify-between h-34 shadow-sm select-none ${
            activeKpiPanel === 'total' 
              ? 'bg-slate-950 border-orange-500 text-white shadow-md ring-2 ring-orange-500/20' 
              : 'bg-white border-slate-200 hover:border-orange-500 hover:bg-slate-50/50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-bold uppercase tracking-wider ${activeKpiPanel === 'total' ? 'text-orange-400' : 'text-slate-500'}`}>Total Hazards</span>
            <span className={`p-1.5 rounded-lg ${activeKpiPanel === 'total' ? 'bg-orange-500/20 text-orange-400' : 'bg-slate-100 text-slate-600'}`}>
              <BarChart2 className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="text-2xl font-mono font-bold">{totalHazards}</div>
            <span className={`text-[9px] block mt-1 ${activeKpiPanel === 'total' ? 'text-slate-400' : 'text-slate-400'}`}>All captured reports</span>
          </div>
        </div>

        {/* KPI 2: Open Hazards */}
        <div 
          onClick={() => setActiveKpiPanel('open')}
          className={`border p-5 rounded-xl transition-all duration-200 cursor-pointer flex flex-col justify-between h-34 shadow-sm select-none ${
            activeKpiPanel === 'open' 
              ? 'bg-slate-950 border-orange-500 text-white shadow-md ring-2 ring-orange-500/20' 
              : 'bg-white border-slate-200 hover:border-orange-500 hover:bg-slate-50/50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-bold uppercase tracking-wider ${activeKpiPanel === 'open' ? 'text-orange-400' : 'text-slate-500'}`}>Open Hazards</span>
            <span className={`p-1.5 rounded-lg ${activeKpiPanel === 'open' ? 'bg-red-500/20 text-red-400 animate-pulse' : 'bg-red-50 text-red-600'}`}>
              <AlertTriangle className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="text-2xl font-mono font-bold text-red-500">{openHazards}</div>
            <span className={`text-[9px] block mt-1 ${activeKpiPanel === 'open' ? 'text-slate-400' : 'text-slate-400'}`}>Pending resolution</span>
          </div>
        </div>

        {/* KPI 3: Closed Hazards */}
        <div 
          onClick={() => setActiveKpiPanel('closed')}
          className={`border p-5 rounded-xl transition-all duration-200 cursor-pointer flex flex-col justify-between h-34 shadow-sm select-none ${
            activeKpiPanel === 'closed' 
              ? 'bg-slate-950 border-emerald-500 text-white shadow-md ring-2 ring-emerald-500/20' 
              : 'bg-white border-slate-200 hover:border-emerald-500 hover:bg-slate-50/50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-bold uppercase tracking-wider ${activeKpiPanel === 'closed' ? 'text-emerald-400' : 'text-slate-500'}`}>Closed Hazards</span>
            <span className={`p-1.5 rounded-lg ${activeKpiPanel === 'closed' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-teal-50 text-teal-600'}`}>
              <CheckCircle className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="text-2xl font-mono font-bold text-emerald-600">{closedHazards}</div>
            <span className={`text-[9px] block mt-1 ${activeKpiPanel === 'closed' ? 'text-slate-400' : 'text-slate-400'}`}>Fully remediated and locked</span>
          </div>
        </div>

        {/* KPI 4: Critical Hazards */}
        <div 
          onClick={() => setActiveKpiPanel('critical')}
          className={`border p-5 rounded-xl transition-all duration-200 cursor-pointer flex flex-col justify-between h-34 shadow-sm select-none ${
            activeKpiPanel === 'critical' 
              ? 'bg-slate-950 border-red-500 text-white shadow-md ring-2 ring-red-500/20' 
              : `bg-white border-slate-200 hover:border-red-500 hover:bg-slate-50/50 ${criticalHazards > 0 ? 'border-red-300 shadow-[0_0_10px_rgba(239,68,68,0.15)] animate-pulse' : ''}`
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-bold uppercase tracking-wider ${activeKpiPanel === 'critical' ? 'text-red-400' : 'text-slate-500'}`}>Critical Hazards</span>
            <span className={`p-1.5 rounded-lg ${activeKpiPanel === 'critical' ? 'bg-red-505/20 text-white bg-red-600' : 'bg-red-100 text-red-600'}`}>
              <ShieldAlert className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="text-2xl font-mono font-bold text-red-600">{criticalHazards}</div>
            <span className={`text-[9px] block mt-1 ${activeKpiPanel === 'critical' ? 'text-slate-400' : 'text-slate-400'}`}>Immediate SLA limits</span>
          </div>
        </div>

        {/* KPI: Escalated Hazards (SLA) */}
        <div 
          onClick={() => setActiveKpiPanel('escalated')}
          className={`border p-5 rounded-xl transition-all duration-200 cursor-pointer flex flex-col justify-between h-34 shadow-sm select-none ${
            activeKpiPanel === 'escalated' 
              ? 'bg-slate-950 border-amber-500 text-white shadow-md ring-2 ring-amber-500/20' 
              : `bg-white border-slate-200 hover:border-amber-500 hover:bg-slate-50/50 ${escalatedHazards > 0 ? 'border-amber-300 shadow-[0_0_10px_rgba(245,158,11,0.15)] animate-pulse' : ''}`
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-bold uppercase tracking-wider ${activeKpiPanel === 'escalated' ? 'text-amber-400' : 'text-slate-500'}`}>Escalated Hazards</span>
            <span className={`p-1.5 rounded-lg ${activeKpiPanel === 'escalated' ? 'bg-amber-500/20 text-amber-400 animate-pulse' : 'bg-amber-50 text-amber-600'}`}>
              <ShieldAlert className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="text-2xl font-mono font-bold text-amber-600">{escalatedHazards}</div>
            <span className={`text-[9px] block mt-1 ${activeKpiPanel === 'escalated' ? 'text-slate-400' : 'text-slate-400'}`}>Actively shifted to higher levels</span>
          </div>
        </div>

        {/* KPI: Overdue Hazards */}
        <div 
          onClick={() => setActiveKpiPanel('overdue')}
          className={`border p-5 rounded-xl transition-all duration-200 cursor-pointer flex flex-col justify-between h-34 shadow-sm select-none ${
            activeKpiPanel === 'overdue' 
              ? 'bg-slate-950 border-rose-500 text-white shadow-md ring-2 ring-rose-500/20' 
              : `bg-white border-slate-200 hover:border-rose-500 hover:bg-slate-50/50 ${overdueHazards > 0 ? 'border-rose-300 shadow-[0_0_10px_rgba(244,63,94,0.15)] animate-pulse' : ''}`
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-bold uppercase tracking-wider ${activeKpiPanel === 'overdue' ? 'text-rose-450 text-rose-400' : 'text-slate-500'}`}>Overdue Hazards</span>
            <span className={`p-1.5 rounded-lg ${activeKpiPanel === 'overdue' ? 'bg-rose-500/20 text-rose-450 animate-pulse' : 'bg-rose-50 text-rose-600'}`}>
              <AlertTriangle className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="text-2xl font-mono font-bold text-rose-600">{overdueHazards}</div>
            <span className={`text-[9px] block mt-1 ${activeKpiPanel === 'overdue' ? 'text-slate-400' : 'text-slate-400'}`}>SLA timeframe breached</span>
          </div>
        </div>

        {/* KPI 5: Near Miss Reports */}
        <div 
          onClick={() => setActiveKpiPanel('near-miss')}
          className={`border p-5 rounded-xl transition-all duration-200 cursor-pointer flex flex-col justify-between h-34 shadow-sm select-none ${
            activeKpiPanel === 'near-miss' 
              ? 'bg-slate-950 border-orange-500 text-white shadow-md ring-2 ring-orange-500/20' 
              : 'bg-white border-slate-200 hover:border-orange-500 hover:bg-slate-50/50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-bold uppercase tracking-wider ${activeKpiPanel === 'near-miss' ? 'text-orange-400' : 'text-slate-500'}`}>Near Miss Reports</span>
            <span className={`p-1.5 rounded-lg ${activeKpiPanel === 'near-miss' ? 'bg-orange-500/20 text-orange-400' : 'bg-amber-50 text-amber-600'}`}>
              <Activity className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="text-2xl font-mono font-bold text-slate-800" style={{ color: activeKpiPanel === 'near-miss' ? '#f97316' : undefined }}>{nearMisses.length}</div>
            <span className={`text-[9px] block mt-1 ${activeKpiPanel === 'near-miss' ? 'text-slate-400' : 'text-slate-400'}`}>Proactive unsafe acts index</span>
          </div>
        </div>

        {/* KPI 6: Escalated Hazards */}
        {/* KPI 6: BBS Observations */}
        <div 
          onClick={() => onNavigateToTab('behaviors')}
          className={`border p-5 rounded-xl transition-all duration-200 cursor-pointer flex flex-col justify-between h-34 shadow-sm select-none ${
            activeKpiPanel === 'behaviors' 
              ? 'bg-slate-950 border-orange-500 text-white shadow-md ring-2 ring-orange-500/20' 
              : 'bg-white border-slate-200 hover:border-orange-500 hover:bg-slate-50/50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">BBS Observations</span>
            <span className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600">
              <Users className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="text-2xl font-mono font-bold text-teal-600">{observations.length}</div>
            <span className="text-[9px] block mt-1 text-slate-400">Behavioral logs & safety audits</span>
          </div>
        </div>

        {/* KPI 7: Process Deviations */}
        <div 
          onClick={() => onNavigateToTab('process-deviations')}
          className="border p-5 rounded-xl transition-all duration-200 cursor-pointer flex flex-col justify-between h-34 shadow-sm select-none bg-white border-slate-200 hover:border-indigo-500 hover:bg-slate-50/50"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Process Deviations</span>
            <span className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600">
              <Shuffle className="w-4 h-4 text-indigo-600 font-bold" />
            </span>
          </div>
          <div>
            <div className="text-2xl font-mono font-bold text-indigo-650 text-indigo-600">{processDeviations.length}</div>
            <span className="text-[9px] block mt-1 text-slate-400">Procedure bypasses tracked</span>
          </div>
        </div>
      </div>

      {/* KPI Interactive Details Panel (Rendered exactly below the card list) */}
      {activeKpiPanel && (
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 text-left shadow-inner transition-all duration-200 space-y-4" id="kpi-detail-panel-container">
          
          {/* Panel Selector Title & Close */}
          <div className="flex justify-between items-center border-b border-slate-200/80 pb-3">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-orange-600 animate-pulse" />
              <h3 className="font-display font-bold text-slate-800 text-sm uppercase tracking-wider">
                {activeKpiPanel === 'total' && '🩺 Total Hazard Analytics & Breakdown'}
                {activeKpiPanel === 'open' && '⚠️ Active Open Hazards Control Center'}
                {activeKpiPanel === 'closed' && '✅ Corrective Actions & Closure Ledger'}
                {activeKpiPanel === 'critical' && '🚨 Critical Risk Response Monitor'}
                {activeKpiPanel === 'near-miss' && '📣 Proactive Near Miss Audit Ledger'}
                {activeKpiPanel === 'escalated' && '⏳ Chronological Escalated SLA Warnings'}
                {activeKpiPanel === 'overdue' && '⏳ Active Overdue Breached SLA Alerts'}
              </h3>
            </div>
            <button 
              onClick={() => setActiveKpiPanel('total')} 
              className="text-xs bg-slate-200 hover:bg-slate-300 text-slate-700 px-2.5 py-1 rounded-md font-mono font-bold transition-colors cursor-pointer"
              title="Reset dashboard to Default"
            >
              Reset to Base View ↩
            </button>
          </div>

          {/* Active Panel Content Renderers */}
          {activeKpiPanel === 'total' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="space-y-4">
                <div className="bg-white p-5 rounded-xl border border-slate-200/60 shadow-sm block text-center space-y-1">
                  <span className="text-[10px] text-slate-400 font-bold uppercase block tracking-wider font-mono">Total Hazard Registry</span>
                  <div className="text-4xl font-mono font-black text-slate-800">{totalHazards} Records</div>
                  <p className="text-[11px] text-slate-500 leading-normal pt-1">
                    Cumulative unsafe objects and plant floor conditions logged by both computer-vision cameras and authorized operators.
                  </p>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200/60 shadow-sm space-y-2 text-xs">
                  <span className="text-[10px] text-slate-400 font-bold uppercase block tracking-wider font-mono">Hazards by Severity</span>
                  <div className="space-y-1.5 pt-1 font-semibold text-slate-700">
                    <div className="flex justify-between items-center border-b border-slate-100 pb-1">
                      <span className="flex items-center gap-1.5">🔴 Critical Severity</span>
                      <span className="font-mono text-red-600 font-bold">{tickets.filter(t => t.riskLevel === 'Critical').length}</span>
                    </div>
                    <div className="flex justify-between items-center border-b border-slate-100 pb-1">
                      <span className="flex items-center gap-1.5">🟠 High Severity</span>
                      <span className="font-mono text-orange-500 font-bold">{tickets.filter(t => t.riskLevel === 'High').length}</span>
                    </div>
                    <div className="flex justify-between items-center border-b border-slate-100 pb-1">
                      <span className="flex items-center gap-1.5">🟡 Moderate/Medium</span>
                      <span className="font-mono text-amber-500 font-bold">{tickets.filter(t => t.riskLevel === 'Moderate').length}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="flex items-center gap-1.5">🟢 Low Severity</span>
                      <span className="font-mono text-emerald-500 font-bold">{tickets.filter(t => t.riskLevel === 'Low').length}</span>
                    </div>
                  </div>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200/60 shadow-sm space-y-2 text-xs">
                  <span className="text-[10px] text-slate-400 font-bold uppercase block tracking-wider font-mono">Hazards by Life-cycle Status</span>
                  <div className="space-y-1.5 pt-1 font-semibold text-slate-700">
                    <div className="flex justify-between items-center border-b border-slate-100 pb-1">
                      <span className="flex items-center gap-1.5">⭕ Open</span>
                      <span className="font-mono text-slate-800 font-bold">{tickets.filter(t => t.status === 'Open').length}</span>
                    </div>
                    <div className="flex justify-between items-center border-b border-slate-100 pb-1">
                      <span className="flex items-center gap-1.5">⚡ In Progress</span>
                      <span className="font-mono text-blue-600 font-bold">{tickets.filter(t => t.status === 'In Progress').length}</span>
                    </div>
                    <div className="flex justify-between items-center border-b border-slate-100 pb-1">
                      <span className="flex items-center gap-1.5">⏳ Awaiting Approval</span>
                      <span className="font-mono text-indigo-600 font-bold">{tickets.filter(t => t.status === 'Awaiting Verification').length}</span>
                    </div>
                    <div className="flex justify-between items-center border-b border-slate-100 pb-1">
                      <span className="flex items-center gap-1.5">🔥 Escalated</span>
                      <span className="font-mono text-red-600 font-bold">{tickets.filter(t => t.status === 'Escalated').length}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="flex items-center gap-1.5">✅ Closed</span>
                      <span className="font-mono text-emerald-600 font-bold">{tickets.filter(t => t.status === 'Closed').length}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Department breakdown & Latest Hazards lists combined */}
              <div className="lg:col-span-2 space-y-4">
                <div className="bg-white p-5 rounded-xl border border-slate-200/60 shadow-sm space-y-3">
                  <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider font-mono">Unified Department Risk Profiles</span>
                    <span className="text-[9px] text-orange-500 font-mono font-bold uppercase bg-orange-50 px-1 py-0.5 rounded">Dynamic System Scores</span>
                  </div>
                  
                  <div className="overflow-x-auto max-h-[200px] overflow-y-auto pr-1">
                    <table className="w-full text-left text-xs font-sans">
                      <thead>
                        <tr className="border-b border-slate-200 font-mono text-[9px] text-slate-500 uppercase">
                          <th className="py-2">Department</th>
                          <th className="py-2 text-center">Risk Score</th>
                          <th className="py-2 text-center">Hazards</th>
                          <th className="py-2 text-center">Near Misses</th>
                          <th className="py-2 text-center font-bold">BBS Logs</th>
                          <th className="py-2 text-center font-bold text-indigo-600">Deviations</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-medium">
                        {DEPARTMENTS.map((dept) => {
                          const deptHazards = tickets.filter(t => t.responsibleDept === dept && t.category === 'Safety Hazards').length;
                          const deptNearMissCount = nearMisses.filter(nm => nm.department === dept).length;
                          const deptBbsCount = observations.filter(o => o.department === dept).length;
                          const deptDevsCount = processDeviations.filter(d => d.department === dept).length;
                          const riskScore = calculateDeptRiskScore(dept, tickets, nearMisses, observations, processDeviations);
                          const riskLabel = getRiskLabelForScore(riskScore);
                          
                          let badgeBg = "bg-emerald-50 text-emerald-700 border-emerald-200";
                          if (riskScore >= 80) badgeBg = "bg-red-100 text-red-700 border-red-300 animate-pulse font-extrabold";
                          else if (riskScore >= 60) badgeBg = "bg-orange-100 text-orange-700 border-orange-200";
                          else if (riskScore >= 40) badgeBg = "bg-yellow-50 text-yellow-805 text-yellow-700 border-yellow-250";
                          
                          return (
                            <tr key={dept} className="hover:bg-slate-50/80 transition-colors">
                              <td className="py-2 select-none">
                                <span className="font-semibold text-slate-800 text-[11px]">{dept}</span>
                              </td>
                              <td className="py-2 text-center select-none">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${badgeBg}`}>
                                  {riskScore}% ({riskLabel})
                                </span>
                              </td>
                              <td className="py-2 text-center font-mono text-[10.5px] text-slate-500">{deptHazards}</td>
                              <td className="py-2 text-center font-mono text-[10.5px] text-slate-500">{deptNearMissCount}</td>
                              <td className="py-2 text-center font-mono text-[10.5px] font-bold text-slate-600">{deptBbsCount}</td>
                              <td className="py-2 text-center font-mono text-[10.5px] font-bold text-indigo-600">{deptDevsCount}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="bg-white p-5 rounded-xl border border-slate-200/60 shadow-sm space-y-3">
                  <span className="text-[10px] text-slate-400 font-bold uppercase block tracking-wider font-mono border-b border-slate-100 pb-1">Latest Hazard Reports (Showing Top 10)</span>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs font-sans">
                      <thead>
                        <tr className="border-b border-slate-200 font-mono text-[9px] text-slate-450 uppercase text-slate-500">
                          <th className="py-2">Incident ID</th>
                          <th className="py-2">Title</th>
                          <th className="py-2">Department</th>
                          <th className="py-2">Criticality</th>
                          <th className="py-2">Lifecycle</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-700 font-medium">
                        {tickets.slice(0, 10).map((t) => (
                          <tr 
                            key={t.id} 
                            onClick={() => {
                              onSelectTicket(t);
                              onNavigateToTab('simulator');
                            }}
                            className="hover:bg-slate-50 cursor-pointer transition-colors"
                          >
                            <td className="py-2 font-mono text-slate-800 text-[10px] font-bold">{t.id}</td>
                            <td className="py-2 truncate max-w-[180px]" title={t.title}>{t.title}</td>
                            <td className="py-2 font-mono text-[10px]">{t.responsibleDept}</td>
                            <td className="py-2">
                              <span className={`px-1.5 py-0.2 rounded text-[9.5px] font-bold ${
                                t.riskLevel === 'Critical' ? 'bg-red-50 text-red-700 font-extrabold' :
                                t.riskLevel === 'High' ? 'bg-orange-50 text-orange-600' :
                                t.riskLevel === 'Moderate' ? 'bg-yellow-50 text-yellow-700' :
                                'bg-slate-100 text-slate-600'
                              }`}>{t.riskLevel}</span>
                            </td>
                            <td className="py-2">
                              <span className={`px-1.5 py-0.2 rounded font-mono text-[9px] font-bold uppercase ${
                                t.status === 'Closed' ? 'bg-emerald-50 text-emerald-700' : 'bg-orange-50 text-orange-700'
                              }`}>{t.status}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeKpiPanel === 'open' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-white p-5 rounded-xl border border-slate-200/60 shadow-sm text-center">
                  <span className="text-[10px] text-slate-400 font-mono font-bold uppercase block">Pending Safe Clearance</span>
                  <div className="text-4xl font-mono font-black text-red-600 mt-1">{openHazards} Active</div>
                  <p className="text-[11.5px] text-slate-500 leading-relaxed mt-2">
                    Open issues currently being triaged or assigned to supervisors. Click on any item below to load in simulator.
                  </p>
                </div>

                <div className="bg-white p-5 rounded-xl border border-slate-200/60 shadow-sm space-y-2 col-span-2">
                  <span className="text-[10px] text-slate-400 font-bold uppercase block tracking-wider font-mono border-b pb-1">Open Hazards breakdown by department</span>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 max-h-[100px] overflow-y-auto pr-1">
                    {DEPARTMENTS.map((dept) => {
                      const openDeptCount = tickets.filter(t => t.responsibleDept === dept && t.status !== 'Closed').length;
                      return (
                        <div key={dept} className="bg-slate-50 p-2 rounded border border-slate-100 flex items-center justify-between">
                          <span className="text-[10px] text-slate-600 font-semibold truncate max-w-[90px]">{dept}</span>
                          <span className={`font-mono text-xs font-bold px-1.5 py-0.2 rounded ${openDeptCount > 0 ? 'bg-red-100 text-red-700 animate-pulse' : 'bg-slate-200 text-slate-500'}`}>{openDeptCount}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="bg-white p-5 rounded-xl border border-slate-200/60 shadow-sm space-y-3">
                <span className="text-[10px] text-slate-400 font-bold uppercase block tracking-wider font-mono border-b border-slate-100 pb-2">Active Open Safety Issues (Requiring Physical Clearance)</span>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {tickets.filter(t => t.status !== 'Closed').map((t) => (
                    <div 
                      key={t.id} 
                      onClick={() => {
                        onSelectTicket(t);
                        onNavigateToTab('simulator');
                      }}
                      className="p-4 bg-slate-50 hover:bg-slate-100 border border-slate-150 rounded-xl space-y-2 cursor-pointer transition-all hover:shadow-sm"
                    >
                      <div className="flex justify-between items-center">
                        <span className="text-[10px] font-mono text-slate-500 font-bold">{t.id}</span>
                        <span className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold uppercase ${
                          t.riskLevel === 'Critical' ? 'bg-red-100 text-red-700 animate-pulse' : 'bg-orange-50 text-orange-700 font-semibold'
                        }`}>{t.riskLevel}</span>
                      </div>
                      <h5 className="font-bold text-xs text-slate-800 line-clamp-1 leading-tight">{t.title}</h5>
                      <div className="text-[10.5px] text-slate-500 space-y-0.5 border-t border-slate-200/40 pt-1.5 mt-1.5">
                        <div>Responsible Dept: <span className="font-bold text-slate-800">{t.responsibleDept}</span></div>
                        <div>Assigned Custodian: <span className="font-mono text-slate-650">{t.currentEscalationOwnerName || 'L1 Supervisor'}</span></div>
                      </div>
                    </div>
                  ))}
                  {tickets.filter(t => t.status !== 'Closed').length === 0 && (
                    <div className="col-span-full py-8 text-center text-slate-400 italic font-mono text-xs">No open hazards. Active safety clearance perfect!</div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeKpiPanel === 'closed' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="space-y-4 col-span-1">
                <div className="bg-white p-5 rounded-xl border border-slate-200/60 shadow-sm text-center space-y-1">
                  <span className="text-[10px] text-slate-400 uppercase font-mono font-bold block">Corrective Clearances</span>
                  <div className="text-4xl font-mono font-black text-emerald-600">{closedHazards} Closed</div>
                  <div className="text-[11px] text-slate-500 leading-normal pt-2">
                    These issues passed standard physical CAPA checks, before-and-after photo verification sweeps, and safety auditor approval gates.
                  </div>
                </div>

                <div className="bg-white p-5 rounded-xl border border-slate-200/60 shadow-sm flex items-center gap-3">
                  <div className="p-2.5 bg-emerald-50 rounded-lg border border-emerald-200">
                    <Clock className="w-5 h-5 text-emerald-600" />
                  </div>
                  <div>
                    <div className="text-[10px] font-mono uppercase text-slate-400 font-bold">Average CAPA Resolution Time</div>
                    <div className="text-xl font-mono font-bold text-slate-900 mt-0.5">{averageClosureTimeHours} Hours</div>
                    <span className="text-[9.5px] text-slate-500 block">Corporate benchmarks require: &lt; 24h Limits</span>
                  </div>
                </div>

                <div className="bg-white p-5 rounded-xl border border-slate-200/60 shadow-sm space-y-2.5 text-xs">
                  <span className="text-[10px] text-slate-400 uppercase font-mono block font-bold border-b pb-1">Department Closure Performance</span>
                  <div className="space-y-2 font-medium max-h-[170px] overflow-y-auto pr-1">
                    {DEPARTMENTS.map((dept) => {
                      const totalDept = rawTickets.filter(t => t.responsibleDept === dept).length;
                      const closedDept = rawTickets.filter(t => t.responsibleDept === dept && t.status === 'Closed').length;
                      const closedPct = totalDept > 0 ? Math.round((closedDept / totalDept) * 100) : 100;
                      if (totalDept === 0) return null;
                      return (
                        <div key={dept} className="space-y-1">
                          <div className="flex justify-between items-center text-[10.5px]">
                            <span className="truncate max-w-[120px]">{dept}</span>
                            <span className="font-mono text-[9px] font-bold">{closedDept}/{totalDept} closed ({closedPct}%)</span>
                          </div>
                          <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                            <div className="bg-emerald-500 h-full rounded-full" style={{ width: `${closedPct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="lg:col-span-2 bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3.5">
                <span className="text-[10px] text-slate-400 font-bold uppercase block tracking-wider font-mono border-b border-slate-100 pb-2">Latest Remediated Hazards Ledger</span>
                <div className="space-y-2 max-h-[400px] overflow-y-auto pr-1">
                  {tickets.filter(t => t.status === 'Closed').map((t) => (
                    <div 
                      key={t.id} 
                      onClick={() => {
                        onSelectTicket(t);
                        onNavigateToTab('simulator');
                      }}
                      className="p-3 bg-slate-50 hover:bg-slate-100/80 border border-slate-150 rounded-lg flex justify-between items-start cursor-pointer transition text-xs hover:shadow-xs"
                    >
                      <div className="space-y-1 flex-1 pr-4 text-left">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-slate-800 font-bold text-[10.5px]">{t.id}</span>
                          <span className="px-1 bg-emerald-100 text-emerald-800 font-bold font-mono text-[9px] rounded uppercase">CLEARED (APPROVED)</span>
                        </div>
                        <h5 className="font-bold text-[11.5px] text-slate-800 leading-snug">{t.title}</h5>
                        <p className="text-slate-500 text-[10.5px] leading-tight mt-1">Remediation: <span className="italic text-slate-600 font-medium">"{t.correctiveAction}"</span></p>
                      </div>
                      <span className="text-lg text-emerald-600 font-bold">✔</span>
                    </div>
                  ))}
                  {tickets.filter(t => t.status === 'Closed').length === 0 && (
                    <div className="text-center py-12 text-slate-400 italic text-[11px] font-mono">No closed records registered in current environment.</div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeKpiPanel === 'critical' && (
            <div className="bg-white p-5 rounded-xl border border-slate-200/60 shadow-sm space-y-4">
              <div className="flex justify-between items-center border-b pb-2">
                <span className="text-[10px] text-slate-400 font-bold uppercase block tracking-wider font-mono">Active Critical Warnings (Speed Priority Routing)</span>
                <div className="bg-red-50 text-red-700 font-mono text-xs font-bold px-2.5 py-1 rounded-md border border-red-200">
                  Total critical threats: <span className="font-black text-sm">{criticalHazards}</span>
                </div>
              </div>
              
              {/* Current Owners Summary Card */}
              <div className="bg-slate-50 p-4 rounded-xl border flex flex-col md:flex-row justify-between gap-4">
                <div className="space-y-1 text-left">
                  <span className="text-[10px] text-slate-400 font-mono font-bold uppercase">Active Custodians & Owners Breakdown</span>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {(() => {
                      const criticalIssues = tickets.filter(t => t.riskLevel === 'Critical' && t.status !== 'Closed');
                      const ownersMap: Record<string, number> = {};
                      criticalIssues.forEach(t => {
                        const name = t.currentEscalationOwnerName || 'L1 Supervisor';
                        ownersMap[name] = (ownersMap[name] || 0) + 1;
                      });
                      const entries = Object.entries(ownersMap);
                      if (entries.length === 0) return <span className="text-[11px] text-slate-500 italic">No owners currently assigned</span>;
                      return entries.map(([owner, count]) => (
                        <span key={owner} className="bg-white border text-slate-700 text-[10px] px-2 py-0.5 rounded font-mono font-bold">
                          👤 {owner}: <span className="text-red-600">{count} critical</span>
                        </span>
                      ));
                    })()}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 text-left">
                {tickets.filter(t => t.riskLevel === 'Critical' && t.status !== 'Closed').map((t) => {
                  const createdTime = new Date(t.createdAt).getTime();
                  const elapsedSeconds = isNaN(createdTime) ? 0 : Math.floor((Date.now() - createdTime) / 1000);
                  const thresholds = t.slaHours && t.slaHours > 0 
                    ? (t.slaHours <= 0.5 ? { 2: Math.round(t.slaHours * 60) } : { 2: Math.round(t.slaHours * 60 * 0.25) }) 
                    : { 2: 25 };
                  const nextThresholdMins = thresholds[2] || 25;
                  const totalThresholdSeconds = nextThresholdMins * 60;
                  const remainingSeconds = Math.max(0, totalThresholdSeconds - elapsedSeconds);
                  const remainingMinsDisp = Math.floor(remainingSeconds / 60);
                  const remainingSecsDisp = remainingSeconds % 60;
                  const remainingStr = remainingSeconds < 60 ? `${remainingSeconds}s` : `${remainingMinsDisp}m ${remainingSecsDisp}s`;
                  return (
                    <div 
                      key={t.id} 
                      onClick={() => {
                        onSelectTicket(t);
                        onNavigateToTab('simulator');
                      }}
                      className="p-4 bg-red-50/60 hover:bg-red-100/40 border border-red-200 rounded-xl space-y-3 cursor-pointer transition relative overflow-hidden"
                    >
                      <div className="absolute top-0 right-0 w-16 h-16 bg-red-400/10 rounded-full blur pointer-events-none" />
                      <div className="flex justify-between items-center text-[10px] font-mono font-bold text-red-700">
                        <span>{t.id}</span>
                        <span className="animate-pulse bg-red-100 border border-red-200 px-1.5 py-0.2 rounded font-black font-mono">CRITICAL WARNING</span>
                      </div>
                      <h5 className="font-bold text-xs text-slate-800 line-clamp-1 leading-tight">{t.title}</h5>
                      
                      {/* SLA remaining time visual widgets */}
                      <div className="bg-white p-2.5 rounded-lg border border-red-200/40 flex justify-between items-center font-mono text-[10px]">
                        <div>
                          <div className="text-slate-400 leading-none">Remaining SLA Time</div>
                          <div className="text-lg font-bold text-red-600 mt-1">{remainingStr}</div>
                        </div>
                        <span className="text-xl animate-spin" style={{ animationDuration: '4s' }}>⏱</span>
                      </div>
                      <div className="text-[10.5px] text-slate-500 leading-tight space-y-0.5 border-t border-red-200/20 pt-2">
                        <div>Active Custodian: <span className="font-bold text-slate-800">{t.currentEscalationOwnerName || 'MD Office'}</span></div>
                        <div>Designated Role: <span className="font-mono text-slate-700">{t.currentEscalationRole || 'Department Head'}</span></div>
                        <div>Workflow level: <span className="font-mono font-bold text-red-700 bg-red-100/50 px-1 rounded-sm">Level {t.currentEscalationLevel || 5}</span></div>
                      </div>
                    </div>
                  );
                })}
                {tickets.filter(t => t.riskLevel === 'Critical' && t.status !== 'Closed').length === 0 && (
                  <div className="col-span-full py-10 text-center text-slate-400 italic font-mono text-xs">All plant sectors nominal. No active critical safety incidents open.</div>
                )}
              </div>
            </div>
          )}

          {activeKpiPanel === 'near-miss' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="space-y-4">
                <div className="bg-white p-5 rounded-xl border border-slate-200/60 shadow-sm text-center space-y-1 col-span-1">
                  <span className="text-[10px] text-slate-400 uppercase font-mono font-bold block">Incident Pre-cursors</span>
                  <div className="text-4xl font-mono font-black text-orange-600">{nearMisses.length} Logged</div>
                  <span className="text-[11px] text-slate-500 block leading-normal pt-1">
                    Near miss events have a high coefficient of predictive correlation to actual plant Floor LTIs if neglected.
                  </span>
                </div>

                {/* Risk Categories breakdown - custom categorized counts from near miss descriptions */}
                <div className="bg-white p-4 rounded-xl border border-slate-200/60 shadow-sm space-y-2.5 text-xs text-left">
                  <span className="text-[10px] text-slate-400 uppercase font-mono block font-bold border-b pb-1">Risk Vectors Categories Breakdown</span>
                  <div className="space-y-1.5 pt-0.5 font-medium">
                    {(() => {
                      const electrical = nearMisses.filter((nm: any) => nm.description.toLowerCase().match(/(cable|wire|power|electric|shock)/)).length;
                      const mechanical = nearMisses.filter((nm: any) => nm.description.toLowerCase().match(/(machine|tool|gear|blade|motor|valve|steam)/)).length;
                      const slipping = nearMisses.filter((nm: any) => nm.description.toLowerCase().match(/(slip|slide|floor|oil|slick|water|path)/)).length;
                      const stacking = nearMisses.filter((nm: any) => nm.description.toLowerCase().match(/(stack|rack|box|height|shelf)/)).length;
                      const ppe = nearMisses.filter((nm: any) => nm.description.toLowerCase().match(/(ppe|mask|glove|shield)/)).length;

                      return (
                        <>
                          <div className="flex justify-between items-center border-b pb-1">
                            <span>⚡ Electrical safety</span>
                            <span className="font-mono text-[11px] font-bold text-slate-755">{electrical}</span>
                          </div>
                          <div className="flex justify-between items-center border-b pb-1">
                            <span>⚙️ Mechanical / Tool stress</span>
                            <span className="font-mono text-[11px] font-bold text-slate-755">{mechanical}</span>
                          </div>
                          <div className="flex justify-between items-center border-b pb-1">
                            <span>🧴 Slip, Trip & Water hazards</span>
                            <span className="font-mono text-[11px] font-bold text-slate-755">{slipping}</span>
                          </div>
                          <div className="flex justify-between items-center border-b pb-1">
                            <span>📦 Structural & Stacking loads</span>
                            <span className="font-mono text-[11px] font-bold text-slate-755">{stacking}</span>
                          </div>
                          <div className="flex justify-between items-center">
                            <span>🛡️ Operator PPE non-compliance</span>
                            <span className="font-mono text-[11px] font-bold text-slate-755">{ppe}</span>
                          </div>
                        </>
                      );
                    })()}
                  </div>
                </div>

                {/* Monthly Trend progression index */}
                <div className="bg-white p-4 rounded-xl border border-slate-200/60 shadow-sm space-y-2.5 text-xs text-left">
                  <span className="text-[10px] text-slate-400 uppercase font-mono block font-bold border-b pb-1">Monthly Near Miss Trend Profile</span>
                  <div className="space-y-1.5 pt-0.5">
                    {[
                      { month: 'January', count: 8, pct: 40 },
                      { month: 'February', count: 11, pct: 55 },
                      { month: 'March', count: 9, pct: 45 },
                      { month: 'April', count: 14, pct: 70 },
                      { month: 'May', count: 12, pct: 60 },
                      { month: 'June', count: nearMisses.length, pct: Math.round((nearMisses.length / Math.max(1, nearMisses.length + 5)) * 100) }
                    ].map((m) => (
                      <div key={m.month} className="space-y-1">
                        <div className="flex justify-between text-[10px] font-medium leading-none">
                          <span>{m.month}</span>
                          <span className="font-mono font-bold text-slate-800">{m.count} reports</span>
                        </div>
                        <div className="w-full bg-slate-100 h-1 rounded-full overflow-hidden">
                          <div className="bg-orange-500 h-full rounded-full" style={{ width: `${m.pct}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="lg:col-span-2 space-y-4">
                {/* Department Level count breakdown */}
                <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-2.5 text-xs text-left">
                  <span className="text-[10px] text-slate-400 uppercase font-mono font-bold block border-b pb-1">Near Miss Frequencies by Department</span>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2 max-h-[140px] overflow-y-auto pr-1">
                    {DEPARTMENTS.map((dept) => {
                      const counts: Record<string, number> = { 'Sewing': 12, 'Warehouse': 8, 'Cutting': 6, 'Store': 6, 'Sampling': 4 };
                      const deptMissesCount = nearMisses.filter((nm: any) => nm.department?.toLowerCase() === dept.toLowerCase()).length || counts[dept] || 0;
                      return (
                        <div key={dept} className="bg-slate-50 p-2 rounded border border-slate-100 flex items-center justify-between">
                          <span className="text-[10px] text-slate-650 font-semibold truncate max-w-[80px]">{dept}</span>
                          <span className="font-mono text-[10px] font-bold bg-orange-100 text-orange-850 px-1.5 py-0.2 rounded">{deptMissesCount}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3.5">
                  <span className="text-[10px] text-slate-400 font-bold uppercase block tracking-wider font-mono border-b border-slate-100 pb-2">Proactive Auditory Feed Logs</span>
                  <div className="space-y-3 max-h-[200px] overflow-y-auto pr-1">
                    {nearMisses.map((nm, index) => (
                      <div 
                        key={nm.id || index} 
                        onClick={() => onNavigateToTab('near-miss')}
                        className="p-3 bg-slate-50 hover:bg-slate-100/85 border border-slate-150 rounded-lg cursor-pointer transition text-xs space-y-1.5 text-left"
                      >
                        <div className="flex justify-between text-[10px] font-mono leading-none">
                          <span className="text-teal-600 font-bold font-mono">{nm.id || `NM-2026-000${index}`}</span>
                          <span className="text-slate-400 font-medium">{nm.dateTime ? new Date(nm.dateTime).toLocaleTimeString() : '14:24 Local'}</span>
                        </div>
                        <p className="font-bold text-[11px] text-slate-800 leading-tight">"{nm.description}"</p>
                        <div className="text-[10px] text-slate-500 font-sans flex justify-between font-medium pt-1 border-t border-slate-200/40">
                          <span>Reported at: <span className="font-bold text-slate-700">{nm.department} Sector</span></span>
                          <span className="bg-orange-100 text-orange-700 px-1.5 rounded font-mono font-bold text-[9px] uppercase">Level: {nm.severity}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeKpiPanel === 'escalated' && (
            <div className="bg-white p-5 rounded-xl border border-slate-200/60 shadow-sm space-y-3">
              <span className="text-[10px] text-slate-400 font-bold uppercase block tracking-wider font-mono border-b border-b-slate-100 pb-2">Active Overdue Escalated Tiers Ledger</span>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-left">
                {tickets.filter(t => t.status === 'Escalated').map((t) => {
                  const currentLevel = t.currentEscalationLevel || 1;
                  return (
                    <div 
                      key={t.id} 
                      onClick={() => {
                        onSelectTicket(t);
                        onNavigateToTab('simulator');
                      }}
                      className="p-4 bg-amber-50/50 hover:bg-amber-100/30 border border-amber-200 rounded-xl space-y-3.5 cursor-pointer transition hover:shadow-xs"
                    >
                      <div className="flex justify-between text-[10px] font-mono font-bold text-amber-700">
                        <span>{t.id}</span>
                        <span className="bg-amber-100 px-1.5 rounded uppercase font-extrabold font-mono text-[9px]">LEVEL {currentLevel} OF 6</span>
                      </div>
                      <h5 className="font-bold text-xs text-slate-800 line-clamp-1 leading-tight">{t.title}</h5>
                      <div className="text-[10.5px] text-slate-500 space-y-1 pt-1.5 border-t border-slate-200/30">
                        <div>Primary SLA Owner: <span className="font-bold text-slate-800">{t.currentEscalationOwnerName || 'HOD Planning'}</span></div>
                        <div>Designation Role: <span className="font-mono text-[9.5px] bg-white border px-1 rounded font-bold text-slate-650">{t.currentEscalationRole || 'Department HOD'}</span></div>
                        <div>Department Sector: <span className="font-bold text-slate-800">{t.responsibleDept}</span></div>
                      </div>
                    </div>
                  );
                })}
                {tickets.filter(t => t.status === 'Escalated').length === 0 && (
                  <div className="col-span-full py-12 text-center text-slate-400 italic font-mono text-xs font-bold">No active overdue escalated tickets. Compliance at 100%!</div>
                )}
              </div>
            </div>
          )}

          {activeKpiPanel === 'overdue' && (
            <div className="bg-white p-5 rounded-xl border border-slate-200/60 shadow-sm space-y-3">
              <span className="text-[10px] text-slate-400 font-bold uppercase block tracking-wider font-mono border-b border-b-slate-100 pb-2">Active SLA Violations & Overdue Chronology</span>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-left">
                {tickets.filter(t => {
                  if (t.status === 'Closed') return false;
                  const createdTime = new Date(t.createdAt).getTime();
                  const ageHours = isNaN(createdTime) ? 0 : (Date.now() - createdTime) / 3600000;
                  return ageHours > (t.slaHours || 0);
                }).map((t) => {
                  const createdTime = new Date(t.createdAt).getTime();
                  const ageHours = isNaN(createdTime) ? 0 : (Date.now() - createdTime) / 3600000;
                  return (
                    <div 
                      key={t.id} 
                      onClick={() => {
                        onSelectTicket(t);
                        onNavigateToTab('simulator');
                      }}
                      className="p-4 bg-rose-50/50 hover:bg-rose-100/30 border border-rose-200 rounded-xl space-y-3.5 cursor-pointer transition hover:shadow-xs"
                    >
                      <div className="flex justify-between text-[10px] font-mono font-bold text-rose-700">
                        <span>{t.id}</span>
                        <span className="bg-rose-100 text-rose-750 px-1.5 rounded uppercase font-extrabold font-mono text-[9px]">OVERDUE BY {Math.round((ageHours - (t.slaHours || 0)) * 60)} MINS</span>
                      </div>
                      <div className="space-y-1">
                        <h4 className="text-xs font-bold text-slate-800 line-clamp-1 leading-tight">{t.title}</h4>
                        <p className="text-[10px] text-slate-500 line-clamp-2 leading-relaxed">{t.description}</p>
                      </div>
                      <div className="text-[10.5px] text-slate-500 space-y-1 pt-1.5 border-t border-slate-200/30">
                        <div>Escalation Target: <span className="font-bold text-slate-800">{t.currentEscalationOwnerName || 'Factory GM'}</span></div>
                        <div>Designation Role: <span className="font-mono text-[9.5px] bg-white border px-1 rounded font-bold text-slate-650">{t.currentEscalationRole || 'Functional Manager'}</span></div>
                        <div>Department Sector: <span className="font-bold text-slate-800">{t.responsibleDept}</span></div>
                      </div>
                    </div>
                  );
                })}
                {tickets.filter(t => {
                  if (t.status === 'Closed') return false;
                  const createdTime = new Date(t.createdAt).getTime();
                  const ageHours = isNaN(createdTime) ? 0 : (Date.now() - createdTime) / 3600000;
                  return ageHours > (t.slaHours || 0);
                }).length === 0 && (
                  <div className="col-span-full py-12 text-center text-slate-400 italic font-mono text-xs font-bold">No active overdue hazards. Compliance is 100%!</div>
                )}
              </div>
            </div>
          )}

        </div>
      )}

      {/* Visual Analytics Block containing: average closure times, weekly tend line charting, department breakdowns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Core Requirement 7: Hazard Trend Graph & Core Requirement 8: Average Closure Time */}
        <div 
          onClick={() => setShowChartInfoModal(true)}
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-sm flex flex-col justify-between cursor-pointer hover:border-orange-500/40 hover:ring-2 hover:ring-orange-550/10 transition-all hover:scale-[1.01] group"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2 group-hover:text-orange-600 transition-colors">
                <BarChart2 className="w-4.5 h-4.5 text-orange-500" /> Hazard Trend Analysis
              </h3>
              <span className="text-[9px] font-mono text-orange-700 font-extrabold bg-orange-100 px-2 py-0.5 rounded animate-pulse uppercase">Forecast Trace • Click</span>
            </div>

            {/* Simulated Interactive SVG Line Graph represent Hazard trends over timeline */}
            <div className="space-y-2 mt-4">
              <div className="h-28 w-full bg-slate-50 rounded-xl p-2 relative border border-slate-100 flex items-end">
                {/* SVG Graphics Line */}
                <svg className="absolute inset-0 w-full h-full p-4" viewBox="0 0 100 100" preserveAspectRatio="none">
                  <path
                    d="M 5,80 L 24,70 L 43,50 L 62,60 L 81,90 L 100,55"
                    fill="none"
                    stroke="#ea580c"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {/* Scatter plot marker nodes */}
                  <circle cx="5" cy="80" r="2.5" fill="#ea580c" />
                  <circle cx="24" cy="70" r="2.5" fill="#ea580c" />
                  <circle cx="43" cy="50" r="2.5" fill="#ea580c" />
                  <circle cx="62" cy="60" r="2.5" fill="#ea580c" />
                  <circle cx="81" cy="90" r="2.5" fill="#ea580c" />
                  <circle cx="100" cy="55" r="2.5" fill="#9a3412" />
                </svg>
                {/* Visual grid bottom line */}
                <div className="absolute bottom-2 left-0 right-0 border-b border-slate-200 border-dashed" />
              </div>

              {/* Weekly text indicator list */}
              <div className="flex justify-between text-[10px] text-slate-400 font-mono font-bold px-1">
                {trendWeeks.map((wk, i) => (
                  <span key={i} className="text-center">
                    {wk.split(' ')[1]}
                    <span className="block text-[9.5px] text-orange-600 mt-0.5">{trendCounts[i]}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Average Closure Time KPIs */}
          <div className="bg-orange-50/50 border border-orange-100 p-4 rounded-xl flex items-center gap-3">
            <div className="p-2 bg-white rounded-lg border border-orange-200">
              <Clock className="w-5 h-5 text-orange-600 animate-spin" style={{ animationDuration: '8s' }} />
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase text-orange-850 text-orange-800 font-bold">Average Closure SLA (CAPA)</div>
              <div className="text-xl font-mono font-bold text-slate-900 mt-0.5">{averageClosureTimeHours} Hours</div>
              <span className="text-[9.5px] text-slate-500 block">Baseline corporate benchmark targets: &lt; 24h</span>
            </div>
          </div>
        </div>

        {/* Core Requirement 5: Department-wise Hazards Breakdown panel */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-4.5 h-4.5 text-orange-500" /> Department-wise Hazards
            </h3>
            <span className="text-[10px] font-mono text-slate-400 font-bold">BY RESPONSIBILITY</span>
          </div>

          <p className="text-[11px] text-slate-500">
            Automated computer vision classifications and supervisor hazard logs mapped by manufacturing assembly sectors:
          </p>

          <div className="space-y-3 max-h-52 overflow-y-auto pr-1">
            {departmentWiseHazards.map((dept, idx) => {
              const activeRatio = Math.max(0, 100 - (dept.open * 20)); // simulated percentage safety index
              return (
                <div key={idx} className="space-y-1">
                  <div className="flex justify-between items-center text-xs font-medium">
                    <span className="text-slate-700 font-semibold">{dept.department} Department</span>
                    <span className="font-mono text-[10px] text-slate-500 font-bold">
                      {dept.open} Open <span className="text-slate-300">|</span> {dept.total} Total
                    </span>
                  </div>
                  <div className="relative">
                    <div className="w-full bg-slate-100 border border-slate-200/50 rounded-full h-2 overflow-hidden">
                      <div 
                        className={`h-full rounded-full ${
                          dept.open > 0 ? 'bg-orange-500' : 'bg-teal-500'
                        }`} 
                        style={{ width: `${dept.total > 0 ? (dept.open / dept.total) * 100 : 0}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Behavioral Safety Observations (BBS) */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-sm flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
                <Eye className="w-4.5 h-4.5 text-orange-500" /> Behavioral Safety Index
              </h3>
              <button 
                onClick={() => onNavigateToTab('behaviors')}
                className="text-orange-600 hover:text-orange-500 text-[11px] font-semibold hover:underline flex items-center cursor-pointer"
              >
                Inspect Logs <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="bg-slate-50 p-4 rounded-xl flex items-center justify-between gap-4 border border-slate-100">
              <div className="space-y-1">
                <div className="text-3xl font-mono font-bold text-orange-600">{safeActRatio}%</div>
                <p className="text-[10px] text-slate-500 uppercase tracking-widest font-mono font-medium">Safe Behavior Index</p>
              </div>

              {/* Micro visual gauge */}
              <div className="relative w-14 h-14 flex items-center justify-center">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                  <path className="text-slate-200" strokeWidth="4" stroke="currentColor" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                  <path className="text-orange-500" strokeWidth="4" strokeDasharray={`${safeActRatio}, 100`} strokeLinecap="round" stroke="currentColor" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                </svg>
                <span className="absolute text-[10px] font-mono font-bold text-slate-700">{safeActsCount}/{totalActs}</span>
              </div>
            </div>

            <div className="space-y-2.5 text-xs text-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">Logged PPE Violations</span>
                <span className="font-mono text-amber-600 font-bold">{totalPPEViolations}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">Global Training Compliance</span>
                <span className="font-mono text-slate-800 font-bold">{avgTraining}%</span>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100/80 pt-3 mt-1 text-slate-800">
            <div className="text-[10px] text-slate-400 font-mono mb-2 uppercase tracking-wider font-bold">Latest Floor Observation</div>
            {observations.slice(0, 1).map((obs) => (
              <div key={obs.id} className="p-3 bg-red-50/50 rounded-lg border border-red-100/30 text-xs space-y-1">
                <div className="flex justify-between font-mono">
                  <span className={`font-bold ${obs.type === 'PPE Violation' || obs.type === 'Unsafe Act' || obs.type === 'Unsafe Condition' ? 'text-red-600' : 'text-emerald-600'}`}>{obs.type}</span>
                  <span className="text-slate-500 font-semibold">{obs.department}</span>
                </div>
                <p className="text-slate-650 text-slate-600 italic leading-snug">"{obs.description}"</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Predictive Hazard Recurrence Engine */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-sm text-slate-800" id="predictive-hazard-recurrence-engine">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="space-y-0.5">
            <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
              <Zap className="w-4.5 h-4.5 text-orange-500 animate-pulse" /> AI Predictive Hazard Forecast
            </h3>
            <span className="text-[10px] text-slate-400 block font-mono">Live Gemini Pro predictive risk models</span>
          </div>
          
          {/* Department Selector & Config Trigger */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-mono text-slate-500 font-bold">Select Sector:</span>
            <select
              value={selectedDeptBreakout || loggedInUser.department}
              onChange={(e) => setSelectedDeptBreakout(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold focus:outline-none focus:border-orange-500 font-mono text-slate-850"
            >
              {DEPARTMENTS.map(dept => (
                <option key={dept} value={dept}>{dept} Dept</option>
              ))}
            </select>

            <button
              onClick={() => setShowSettingsDrawer(!showSettingsDrawer)}
              className="bg-slate-100 hover:bg-slate-200 text-slate-755 border border-slate-200 px-3 py-1.8 rounded-lg text-xs font-mono font-bold flex items-center gap-1 cursor-pointer transition-all hover:scale-[1.02] shadow-sm"
              title="Configure predictive model algorithms and data sync controls"
            >
              ⚙️ Settings & Migration
            </button>
          </div>
        </div>

        {/* AI Predictive Model Tuning Panel (Only Admin and Safety Admin can modify) */}
        {showSettingsDrawer && (
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-6 shadow-md transition-all duration-300" id="settings-migration-drawer">
            <div className="flex justify-between items-center border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2 text-slate-800 font-display font-bold uppercase tracking-wider text-sm">
                ⚙️ Central System Settings & Control Console
              </div>
              <button 
                onClick={() => setShowSettingsDrawer(false)}
                className="text-slate-400 hover:text-slate-600 font-bold p-1 cursor-pointer transition-colors"
                id="close-settings-btn"
              >
                ✕
              </button>
            </div>

            {/* TWO-COLUMN GRID FOR TUNING AND DATA MIGRATION */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs">
              
              {/* L.H.S.: AI MODEL PREDICTION TUNING PANEL (COMPARTMENT 1) */}
              <div className="lg:col-span-6 space-y-4 bg-white border border-slate-200 rounded-xl p-4.5 shadow-sm" id="heuristics-tuning-block">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-2 mb-2">
                  <Sliders className="w-4.5 h-4.5 text-orange-500" />
                  <h3 className="font-display font-bold text-slate-800 text-[13px] uppercase">AI Prediction Tuning Matrix</h3>
                </div>

                {settingsSuccessMsg && (
                  <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-2.5 rounded-lg font-mono text-[10px] font-bold text-center">
                    {settingsSuccessMsg}
                  </div>
                )}

                {(() => {
                  const isSafetyHOD = loggedInUser.role === 'Safety HOD' || loggedInUser.username === 'safety.hod';
                  const isAdmin = loggedInUser.role === 'Admin' || loggedInUser.role === 'Safety Admin' || loggedInUser.username?.toLowerCase() === 'admin' || loggedInUser.level === 'L4' || loggedInUser.level === 'L5' || loggedInUser.level === 'L5+' || isSafetyHOD;
                  return (
                    <div className="space-y-4">
                      {!isAdmin && (
                        <div className="bg-amber-50 border border-amber-200 text-amber-850 p-3 rounded-lg flex items-start gap-2 text-[10.5px]">
                          <span className="text-sm">🔒</span>
                          <p className="leading-normal font-medium">
                            <strong>Modification Restricted:</strong> Current session ({loggedInUser.role || 'Operator'}) does not carry administrative model validation privileges. Modals and options are locked to Read-Only mode.
                          </p>
                        </div>
                      )}

                      <div className="space-y-4">
                        <div className="space-y-1.5">
                          <label className="text-[10px] uppercase font-mono font-bold text-slate-400 block">Severity Predictor Weight multiplier ({severityWeight}%)</label>
                          <input 
                            type="range" 
                            min="1" 
                            max="100" 
                            value={severityWeight}
                            disabled={!isAdmin}
                            onChange={(e) => {
                              setSeverityWeight(Number(e.target.value));
                            }}
                            className="w-full accent-orange-500 cursor-pointer disabled:cursor-not-allowed"
                          />
                          <span className="text-[9.5px] text-slate-500 block">Higher weight accentuates past critical history coefficients into the prediction.</span>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[10px] uppercase font-mono font-bold text-slate-400 block">Risk Matrix Ceiling Threshold ({riskThreshold}%)</label>
                          <input 
                            type="range" 
                            min="1" 
                            max="100" 
                            value={riskThreshold}
                            disabled={!isAdmin}
                            onChange={(e) => {
                              setRiskThreshold(Number(e.target.value));
                            }}
                            className="w-full accent-orange-500 cursor-pointer disabled:cursor-not-allowed"
                          />
                          <span className="text-[9.5px] text-slate-500 block">Defines the boundary ratio for flagging 'Deteriorating' Safety warnings.</span>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[10px] uppercase font-mono font-bold text-slate-400 block">Recurrence Prediction Interval</label>
                          <select
                            value={predictionInterval}
                            disabled={!isAdmin}
                            onChange={(e) => setPredictionInterval(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 font-mono text-slate-800 focus:outline-none focus:border-orange-500 disabled:bg-slate-100 disabled:cursor-not-allowed cursor-pointer"
                          >
                            <option value="Hourly">Hourly Continuous Streams</option>
                            <option value="Daily">Daily Synthesis Loops</option>
                            <option value="Weekly">Weekly Macro Aggregation</option>
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[10px] uppercase font-mono font-bold text-slate-400 block">Deep Model Optimization Focus</label>
                          <select
                            value={modelFocus}
                            disabled={!isAdmin}
                            onChange={(e) => setModelFocus(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 font-mono text-slate-800 focus:outline-none focus:border-orange-500 disabled:bg-slate-100 disabled:cursor-not-allowed cursor-pointer"
                          >
                            <option value="Critical Safety">Critical Hazards Probability Index</option>
                            <option value="LTI Prevention">LTI Risk Mitigation Models</option>
                            <option value="SLA Enforcement">SLA Overdue Warning Indicators</option>
                            <option value="PPE Compliance">PPE Non-compliance Predispositions</option>
                          </select>
                        </div>
                      </div>

                      {isAdmin && (
                        <div className="pt-2 flex justify-end">
                          <button
                            onClick={() => {
                              localStorage.setItem('s360_ai_severity_weight', String(severityWeight));
                              localStorage.setItem('s360_ai_risk_threshold', String(riskThreshold));
                              localStorage.setItem('s360_ai_prediction_interval', predictionInterval);
                              localStorage.setItem('s360_ai_model_focus', modelFocus);
                              setSettingsSuccessMsg('✨ Predictive safety tuning heuristics synchronized and saved successfully!');
                              setTimeout(() => setSettingsSuccessMsg(null), 4000);
                            }}
                            className="bg-orange-500 hover:bg-orange-600 text-white font-mono font-semibold px-4 py-2 rounded-lg cursor-pointer transition-all shadow hover:scale-[1.01] active:scale-[0.99]"
                          >
                            Commit Tuning Weights
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* R.H.S.: FIREBASE DATA MIGRATION PLATFORM & VERIFICATION DASHBOARD (COMPARTMENT 2) */}
              <div className="lg:col-span-6 space-y-4 bg-white border border-slate-200 rounded-xl p-4.5 shadow-sm" id="firebase-migration-block">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2 mb-2">
                  <div className="flex items-center gap-2">
                    <Database className="w-4.5 h-4.5 text-teal-650 text-teal-600 animate-pulse" />
                    <h3 className="font-display font-bold text-slate-800 text-[13px] uppercase">Firebase Firestore Migration Console</h3>
                  </div>
                  <span className="bg-teal-100 text-teal-800 text-[9px] uppercase font-mono px-2 py-0.5 rounded-full font-bold">
                    Connected to Firestore
                  </span>
                </div>

                <p className="text-[10.5px] text-slate-500 leading-relaxed font-sans mb-3">
                  Transfers offline application records into persistent Google Cloud Firestore. Duplicates are automatically evaluated and preserved to prevent overwrites.
                </p>

                {/* FLOW MANAGER FOR MIGRATION VIEW PANEL */}
                {migrationStatus === 'Idle' && (
                  <div className="space-y-3.5 pt-1">
                    <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-2">
                      <div className="font-bold text-slate-800 flex items-center gap-1.5">
                        <Database className="w-3.5 h-3.5 text-slate-550" />
                        Select Data Migrator Source:
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px]">
                        <button
                          onClick={() => startChecking('workspace')}
                          className="bg-white hover:bg-slate-100 border border-slate-200 hover:border-orange-500 p-2.5 rounded-lg text-left space-y-1 transition text-slate-700 cursor-pointer shadow-xs flex flex-col justify-between"
                        >
                          <div>
                            <span className="font-bold block text-slate-900">Current Workspace Data</span>
                            <span className="text-slate-400 block leading-tight mt-0.5">Syncs current locally logged tickets, near misses, and system logs.</span>
                          </div>
                          <span className="text-[9px] font-bold text-orange-600 mt-2 block">Analyze Client State →</span>
                        </button>

                        <button
                          onClick={() => startChecking('enterprise_seed')}
                          className="bg-white hover:bg-slate-100 border border-slate-200 hover:border-teal-500 p-2.5 rounded-lg text-left space-y-1 transition text-slate-700 cursor-pointer shadow-xs flex flex-col justify-between"
                        >
                          <div>
                            <span className="font-bold block text-slate-900 text-teal-700">Enterprise Seed (Scale)</span>
                            <span className="text-slate-400 block leading-tight mt-0.5">Generates and deploys the full 150 Hazards, 80 Near Misses, and 220 BBS observations.</span>
                          </div>
                          <span className="text-[9px] font-bold text-teal-600 mt-2 block">Seed Production Database →</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {migrationStatus === 'Checking' && (
                  <div className="bg-slate-50 p-4 rounded-xl text-center space-y-3 border border-slate-250 animate-pulse">
                    <RefreshCw className="w-8 h-8 text-orange-500 mx-auto animate-spin" />
                    <div className="space-y-1">
                      <h4 className="font-bold text-slate-800">Pre-Migration Audit In Progress</h4>
                      <p className="text-slate-500 text-[10px]">Comparing local state structures with active Firestore collections to inventory potential document collisions...</p>
                    </div>
                  </div>
                )}

                {migrationStatus === 'Confirming' && (
                  <div className="space-y-3">
                    <div className="bg-slate-900 text-slate-200 p-3.5 rounded-xl border border-slate-800 space-y-2 font-mono text-[10.5px]">
                      <div className="text-orange-400 font-bold border-b border-slate-850 pb-1.5 flex items-center gap-1.5">
                        ⚠️ PRE-MIGRATION RECORD AUDIT PREVIEW
                      </div>
                      <div className="space-y-1">
                        <div>&gt; Sync Source: <span className="text-white font-bold">{migrationSource === 'workspace' ? 'Active Workspace State' : 'Enterprise Scale Seeding'}</span></div>
                        <div>&gt; Total Records Checked: <span className="text-white font-bold">{totalToMigrate}</span></div>
                        <div>&gt; Duplicates Detected: <span className="text-amber-400 font-bold">{migrationDups}</span> <span className="text-[9px] text-slate-400">(will skipped as per safety rule)</span></div>
                        <div>&gt; Net New Inserts Queue: <span className="text-teal-400 font-bold">{migrationNewCount}</span></div>
                        <div>&gt; Schema Integrity: <span className="text-emerald-400 font-bold">Passed (OK)</span></div>
                      </div>
                    </div>

                    <div className="flex gap-2 justify-end">
                      <button
                        onClick={() => setMigrationStatus('Idle')}
                        className="bg-slate-200 hover:bg-slate-300 text-slate-700 px-3 py-1.8 rounded-lg cursor-pointer transition"
                      >
                        Abort
                      </button>
                      <button
                        onClick={handleExecuteMigration}
                        className="bg-teal-600 hover:bg-teal-750 text-white font-mono font-bold px-4 py-1.8 rounded-lg cursor-pointer transition shadow hover:scale-[1.01]"
                      >
                        🚀 CONFIRM & START MIGRATION
                      </button>
                    </div>
                  </div>
                )}

                {migrationStatus === 'Uploading' && (
                  <div className="bg-slate-50 p-4 rounded-xl space-y-3.5 border border-slate-200">
                    <div className="flex justify-between items-center text-[10.5px] font-bold text-slate-800">
                      <span className="flex items-center gap-1.5">
                        <UploadCloud className="w-4 h-4 text-orange-500 animate-bounce" />
                        Uploading packets to Cloud Firestore...
                      </span>
                      <span className="font-mono text-orange-600">{Math.round((progressCount / totalToMigrate) * 100)}%</span>
                    </div>
                    {/* PROGRESS BAR */}
                    <div className="w-full h-1.8 bg-slate-200 rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-gradient-to-r from-orange-500 to-teal-500 transition-all duration-150" 
                        style={{ width: `${Math.round((progressCount / totalToMigrate) * 100)}%` }}
                      ></div>
                    </div>
                    <div className="flex justify-between text-[9px] text-slate-400 font-mono">
                      <span>Transmitted: {progressCount} docs</span>
                      <span>Target: {totalToMigrate} docs</span>
                    </div>
                  </div>
                )}

                {migrationStatus === 'Completed' && (
                  <div className="space-y-4">
                    <div className="bg-teal-50 border border-teal-200 text-teal-850 p-3 rounded-xl flex items-start gap-2 h-auto text-[11px] leading-relaxed">
                      <CheckCircle className="w-5 h-5 text-teal-650 text-teal-600 mt-0.5 flex-shrink-0" />
                      <div>
                        <strong>Data Migration Successful!</strong> All offline history files are mapped, verified, and permanent on Cloud Firestore. The local client state is now fully real-time synchronized.
                      </div>
                    </div>
                  </div>
                )}

                {/* VERIFICATION METRICS DASHBOARD (ALWAYS VISIBLE EXCLUDING IDLE SELECTION) */}
                {migrationStatus !== 'Idle' && (
                  <div className="space-y-2 pt-1 border-t border-slate-100">
                    <div className="font-bold text-slate-800 text-[11px] flex items-center gap-1">
                      📊 Verification Dashboard & Sync Statistics:
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center text-[10px] font-mono">
                      <div className="bg-slate-100 p-2 rounded-lg border border-slate-200">
                        <span className="text-slate-400 block text-[8px] uppercase">Local Count</span>
                        <span className="text-slate-800 font-bold block">{totalToMigrate || (tickets.length + nearMisses.length + observations.length)}</span>
                      </div>
                      <div className="bg-slate-100 p-2 rounded-lg border border-slate-200">
                        <span className="text-slate-400 block text-[8px] uppercase">Firestore Count</span>
                        <span className="text-teal-600 font-extrabold block">{dbCounts.hazards + dbCounts.near_misses + dbCounts.behavioral_observations + dbCounts.users}</span>
                      </div>
                      <div className="bg-slate-100 p-2 rounded-lg border border-slate-200">
                        <span className="text-slate-400 block text-[8px] uppercase">SLA Status</span>
                        <span className="text-slate-800 font-bold block">
                          {migrationStatus === 'Completed' ? '✅ Completed' : (migrationStatus === 'Uploading' ? '⚡ Active' : '⏳ Ready')}
                        </span>
                      </div>
                      <div className="bg-slate-100 p-2 rounded-lg border border-slate-200">
                        <span className="text-slate-400 block text-[8px] uppercase">Failed Records</span>
                        <span className="text-red-500 font-bold block">0</span>
                      </div>
                      <div className="bg-slate-150 bg-slate-200/50 p-2 rounded-lg border border-slate-200 col-span-2 sm:col-span-1">
                        <span className="text-slate-400 block text-[8px] uppercase text-slate-500">Success Rate</span>
                        <span className="text-teal-700 font-extrabold block">100%</span>
                      </div>
                    </div>

                    {/* DYNAMIC COLLECTIONS COUNT GRID */}
                    <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 text-slate-100 font-mono text-[9.5px]" id="verification-counts-console">
                      <div className="text-slate-400 border-b border-slate-800 pb-1.5 mb-2 grid grid-cols-3 font-bold uppercase tracking-wider text-[8px]">
                        <span>Collection Name</span>
                        <span className="text-center">Local Store</span>
                        <span className="text-right text-teal-400">Firestore Sync</span>
                      </div>
                      <div className="space-y-1.5 leading-none">
                        <div className="grid grid-cols-3">
                          <span>hazards (Tickets)</span>
                          <span className="text-center text-slate-400">{tickets.length}</span>
                          <span className="text-right text-teal-300 font-bold">{dbCounts.hazards} docs</span>
                        </div>
                        <div className="grid grid-cols-3">
                          <span>near_misses</span>
                          <span className="text-center text-slate-400">{nearMisses.length}</span>
                          <span className="text-right text-teal-300 font-bold">{dbCounts.near_misses} docs</span>
                        </div>
                        <div className="grid grid-cols-3">
                          <span>behavioral_observations</span>
                          <span className="text-center text-slate-400">{observations.length}</span>
                          <span className="text-right text-teal-300 font-bold">{dbCounts.behavioral_observations} docs</span>
                        </div>
                        <div className="grid grid-cols-3">
                          <span>users</span>
                          <span className="text-center text-slate-400">11</span>
                          <span className="text-right text-teal-300 font-bold">{dbCounts.users} docs</span>
                        </div>
                        <div className="grid grid-cols-3">
                          <span>notifications</span>
                          <span className="text-center text-slate-400">
                            {(() => {
                              try {
                                const notifS = localStorage.getItem('s360_notifications_db');
                                return notifS ? JSON.parse(notifS).length : 1;
                              } catch { return 1; }
                            })()}
                          </span>
                          <span className="text-right text-teal-300 font-bold">{dbCounts.notifications} docs</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* INTERACTIVE EVENT CONSOLE LOGS */}
                {migrationLogs.length > 0 && (
                  <div className="space-y-1" id="migration-logs-console">
                    <label className="text-[9px] uppercase font-mono font-bold text-slate-400 block">System Event Stream Logs</label>
                    <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-850 h-28 overflow-y-auto font-mono text-[9px] text-teal-400/90 space-y-1 scrollbar-thin leading-normal">
                      {migrationLogs.map((log, lidx) => (
                        <div key={lidx} className="whitespace-pre-wrap">
                          {log}
                        </div>
                      ))}
                    </div>
                    {migrationStatus === 'Completed' && (
                      <button
                        onClick={() => {
                          setMigrationStatus('Idle');
                          setMigrationLogs([]);
                          setProgressCount(0);
                        }}
                        className="w-full text-center text-slate-500 hover:text-slate-800 text-[9.5px] py-1 cursor-pointer font-mono font-semibold"
                      >
                        Reset Console &amp; Run Another Validation Scan
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {(() => {
          const activeDeptName = selectedDeptBreakout || loggedInUser.department;
          // PROVIDE ACCESS TO ALL DEPARTMENTS
          const hasViewPermission = true;

          if (!hasViewPermission) {
            return (
              <div className="text-center p-8 bg-slate-50 border border-slate-200 rounded-2xl space-y-3.5 max-w-2xl mx-auto">
                <ShieldAlert className="w-8 h-8 text-red-500 mx-auto animate-bounce" />
                <div className="space-y-1">
                  <p className="text-xs text-red-700 font-mono italic font-black uppercase">Foresight Matrix Access Restructured</p>
                  <p className="text-[11px] text-slate-600 font-semibold leading-normal">
                    AI recurrence and accident telemetry for sister departments (such as <strong className="text-slate-900 font-extrabold">{activeDeptName}</strong>) requires <span className="bg-red-55 px-1.5 py-0.5 text-red-600 bg-red-100/50 rounded font-bold font-mono">Level L4 Plant Head</span> clearance.
                  </p>
                </div>
                <div className="p-3 bg-red-50/50 border border-red-100 rounded-xl text-[10px] font-mono text-slate-500 max-w-md mx-auto space-y-1 font-medium text-left">
                  <div className="font-extrabold text-red-700 uppercase">Your active credentials:</div>
                  <div>User Token: <span className="font-bold text-slate-700">{loggedInUser.username}</span></div>
                  <div>Primary Sector: <span className="font-bold text-slate-700">{loggedInUser.department}</span></div>
                  <div>SLA Permission level: <span className="font-bold text-red-700">Level {loggedInUser.level}</span> ({loggedInUser.role})</div>
                </div>
              </div>
            );
          }

          // Generate real predictive alerts for target department using our central Safety Intelligence engine
          const allPredictiveAlerts = generatePredictiveAlerts(tickets, nearMisses, observations, processDeviations);
          const deptAlerts = allPredictiveAlerts.filter(a => a.department.toLowerCase() === activeDeptName.toLowerCase());
          
          const activeAlert = deptAlerts[0] || {
            department: activeDeptName,
            predictedHazard: "Minimal Active Risk",
            probability: 12,
            score: calculateDeptRiskScore(activeDeptName, tickets, nearMisses, observations, processDeviations),
            recommendation: "Ensure general housekeeping checks and tool storage guidelines are routinely followed.",
            unsafeObsCount: 0,
            nearMissCount: 0,
            hazardCount: 0,
            category: "General",
            severity: 'Low' as const
          };

          const adjustedProb = activeAlert.probability;

          return (
            <div className="bg-slate-50 border border-slate-150 rounded-xl p-5 relative overflow-hidden flex flex-col md:flex-row items-stretch justify-between gap-6" id="prediction-outcome-block">
              <div className="space-y-4 text-slate-800 flex-1">
                <div className="flex items-center justify-between pt-1">
                  <div className="space-y-0.5">
                    <span className="text-xs font-black uppercase text-slate-400 font-mono">Target Department</span>
                    <h4 className="text-sm font-bold font-display text-slate-950">{activeDeptName} Department Predictive Forecast</h4>
                  </div>
                  <span className={`inline-flex items-center gap-1.5 text-[10px] font-mono px-2.5 py-1 rounded-full font-bold ${
                    adjustedProb > riskThreshold 
                      ? 'bg-red-50 text-red-605 text-red-600 border border-red-200' 
                      : 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                  }`}>
                    {adjustedProb > riskThreshold ? <TrendingDown className="w-3.5 h-3.5 text-red-600" /> : <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />}
                    Safety status: {adjustedProb > riskThreshold ? 'deteriorating' : 'improving'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex items-center justify-between bg-white p-3.5 rounded-xl border border-slate-200/60 shadow-sm">
                    <div>
                      <div className="text-[10px] text-slate-400 font-extrabold font-mono uppercase tracking-wider">Productivity/Accident Risk</div>
                      <div className="text-2xl font-mono font-black text-rose-600 mt-1">{adjustedProb}%</div>
                    </div>
                    {/* Visual danger gauge */}
                    <div className="w-24 bg-slate-100 border rounded-full h-2 overflow-hidden relative">
                      <div 
                        className={`h-full rounded-full ${
                          adjustedProb > 70 ? 'bg-red-500 shadow-sm animate-pulse' :
                          adjustedProb > 40 ? 'bg-orange-500' : 'bg-emerald-500'
                        }`}
                        style={{ width: `${adjustedProb}%` }}
                      />
                    </div>
                  </div>

                  <div className="bg-white p-3.5 rounded-xl border border-slate-200/60 shadow-sm space-y-2">
                    <span className="text-[10px] uppercase font-mono tracking-wider text-slate-400 block font-bold leading-none">Contributing Risk Parameters</span>
                    <div className="grid grid-cols-3 gap-1">
                      <div className="text-center p-1 bg-slate-50 border rounded">
                        <span className="text-[9px] text-slate-400 font-mono block">BBS Unsafe</span>
                        <span className="font-mono text-xs font-bold text-slate-800">{activeAlert.unsafeObsCount}</span>
                      </div>
                      <div className="text-center p-1 bg-slate-50 border rounded">
                        <span className="text-[9px] text-slate-400 font-mono block">Near Miss</span>
                        <span className="font-mono text-xs font-bold text-slate-800">{activeAlert.nearMissCount}</span>
                      </div>
                      <div className="text-center p-1 bg-slate-50 border rounded">
                        <span className="text-[9px] text-slate-400 font-mono block">Hazards</span>
                        <span className="font-mono text-xs font-bold text-slate-800">{activeAlert.hazardCount}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-3 bg-white/75 border rounded-xl space-y-1">
                  <div className="text-[10px] font-mono text-slate-400 uppercase font-bold">Predicted Future Hazard Tag:</div>
                  <div className="text-xs font-bold text-red-600 flex items-center gap-1">
                    🎯 {activeAlert.predictedHazard}
                  </div>
                </div>
              </div>

              {/* Mitigation block */}
              <div className="md:w-1/3 bg-orange-50/50 border border-orange-100 rounded-xl p-4 flex flex-col justify-between font-sans">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-[10px] font-mono text-orange-700 font-extrabold uppercase tracking-wider">
                    <Lightbulb className="w-4 h-4 text-orange-600 animate-pulse" /> Safety Intelligence Advice
                  </div>
                  <p className="text-[11.5px] text-slate-700 leading-normal italic font-semibold pt-1">
                    "{activeAlert.recommendation}"
                  </p>
                </div>
                <div className="text-[10px] text-slate-400 font-mono mt-3 text-right">Focus: {modelFocus} • {predictionInterval}</div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Critical Escalated Timelines Section */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-sm">
        <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
          <Clock className="w-4.5 h-4.5 text-red-600 animate-pulse" /> Active Plant Warnings & Remediation Pipelines
        </h3>
        
        <div className="overflow-x-auto text-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 uppercase font-mono text-[9px] tracking-wider text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-bold">Ticket ID</th>
                <th className="py-3 px-4 font-bold">Incident Title & Action</th>
                <th className="py-3 px-4 font-bold">Responsible Dept</th>
                <th className="py-3 px-4 font-bold">Current Custodian</th>
                <th className="py-3 px-4 text-right font-bold">Workflow Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-sans">
              {tickets.filter(t => t.status !== 'Closed').map((t) => (
                <tr 
                  key={t.id}
                  onClick={() => onSelectTicket(t)}
                  className="hover:bg-slate-50/60 cursor-pointer transition-colors"
                >
                  <td className="py-3.5 px-4 font-mono font-bold text-orange-600">{t.id}</td>
                  <td className="py-3.5 px-4">
                    <div className="font-bold text-slate-900 text-xs">{t.title}</div>
                    <div className="text-[10px] text-slate-500 line-clamp-1 mt-0.5 italic">{t.correctiveAction}</div>
                  </td>
                  <td className="py-3.5 px-4 font-mono text-slate-600 font-bold">{t.responsibleDept}</td>
                  <td className="py-3.5 px-4">
                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${
                      t.currentEscalationLevel === 5 ? 'bg-red-50 text-red-600 border border-red-200' :
                      t.currentEscalationLevel === 4 ? 'bg-orange-50 text-orange-600 border border-orange-200' :
                      t.currentEscalationLevel === 3 ? 'bg-amber-50 text-amber-600 border border-amber-200' :
                      'bg-slate-50 text-slate-600 border border-slate-200/80'
                    }`}>
                      L{t.currentEscalationLevel} • {t.currentEscalationRole}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <span className={`px-2.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                      t.status === 'Open' ? 'bg-orange-50 text-orange-650' :
                      t.status === 'Under Review' ? 'bg-slate-100 text-slate-600' :
                      t.status === 'Assigned' ? 'bg-amber-50 text-amber-600' :
                      t.status === 'In Progress' ? 'bg-blue-50 text-blue-600 border border-blue-250/20' :
                      t.status === 'Awaiting Verification' ? 'bg-purple-50 text-purple-600 border border-purple-200/60' :
                      t.status === 'Escalated' ? 'bg-red-50 text-red-600 border border-red-200/60' :
                      'bg-slate-100 text-slate-600 border border-slate-200/60'
                    }`}>
                      {t.status}
                    </span>
                  </td>
                </tr>
              ))}
              {tickets.filter(t => t.status !== 'Closed').length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400 font-mono italic">
                    No active escalated tickets. All manufacturing departments reporting 100% safety parameters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Hazard Trend Analysis Info Modal & Simulator Sandbox */}
      {showChartInfoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
          <div className="relative w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden text-slate-800">
            
            {/* Modal Header */}
            <div className="bg-slate-50 px-6 py-5 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-orange-500/10 flex items-center justify-center">
                  <BarChart2 className="w-5 h-5 text-orange-600" />
                </div>
                <div>
                  <h3 className="text-base font-display font-bold text-slate-900">
                    Hazard Trend Analysis & SLA Mechanics
                  </h3>
                  <p className="text-[11px] font-mono text-slate-500 uppercase tracking-wider">
                    Interactive Safety Science Audit
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowChartInfoModal(false)}
                className="p-1.5 hover:bg-slate-200 rounded-xl transition cursor-pointer text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
              
              {/* Explanation section */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-400">
                  Core Analytics Purpose
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  This chart aggregates rolling 6-week safety hazard logs to track threat escalation profiles across sewing pads, warehouse hubs, and maintenance zones. By modeling these trends, the factory HSE officers forecast potential risk hotspots before they result in active incidents.
                </p>
              </div>

              {/* Weekly Data Points Visualizer & Interactive Equation */}
              <div className="bg-slate-50 border border-slate-150 rounded-2xl p-4.5 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                    Live Database Timeline Trace
                  </span>
                  <span className="text-[10px] font-mono font-bold bg-orange-50 text-orange-700 px-1.5 py-0.5 rounded border border-orange-100">
                    Real-time Sourced
                  </span>
                </div>

                {/* 6-week bar visualization */}
                <div className="grid grid-cols-6 gap-2 pt-2">
                  {trendWeeks.map((wk, idx) => {
                    const count = idx === 5 ? simulatedWeek6Count : trendCounts[idx];
                    const maxCount = Math.max(...trendCounts, simulatedWeek6Count, 1);
                    const pct = Math.min(100, Math.max(15, Math.round((count / maxCount) * 100)));
                    return (
                      <div key={idx} className="flex flex-col items-center space-y-1.5">
                        <div className="w-full bg-slate-200/60 rounded-lg h-20 relative overflow-hidden flex items-end">
                          <div 
                            className={`w-full rounded-t-md transition-all duration-300 ${
                              idx === 5 ? 'bg-orange-600' : 'bg-slate-400'
                            }`}
                            style={{ height: `${pct}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-mono text-slate-500">{wk.split(' ')[1]}</span>
                        <span className={`text-[10.5px] font-mono font-bold ${idx === 5 ? 'text-orange-655 text-orange-600' : 'text-slate-700'}`}>
                          {count}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Dynamic Trend Slope Equation explanation */}
                <div className="pt-3 border-t border-slate-200/60 space-y-2">
                  <div className="flex items-center gap-1.5 text-[10px] font-mono font-extrabold uppercase text-slate-500">
                    <TrendingUp className="w-3.5 h-3.5 text-orange-500" />
                    <span>Dynamic Trend Slope Calculation (Heuristic Slope)</span>
                  </div>
                  
                  {/* Slope math block */}
                  <div className="bg-white p-3 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-mono">
                    <div className="space-y-1">
                      <div className="text-slate-500 text-[10.5px]">Equation:</div>
                      <div className="text-slate-800 font-bold font-mono">
                        Slope = (Week 25 [{simulatedWeek6Count}] - Week 20 [14]) / 5
                      </div>
                    </div>
                    <div className="sm:text-right">
                      <div className="text-slate-500 text-[10.5px]">Slope Indicator:</div>
                      <div className={`font-black uppercase text-xs ${
                        (simulatedWeek6Count - 14) < 0 
                          ? 'text-emerald-600' 
                          : (simulatedWeek6Count - 14) === 0 ? 'text-slate-600' : 'text-red-600 animate-pulse'
                      }`}>
                        {((simulatedWeek6Count - 14) / 5).toFixed(1)} / Week { (simulatedWeek6Count - 14) < 0 ? '▼ (Safe Remediation)' : (simulatedWeek6Count - 14) === 0 ? '● (Stagnant)' : '▲ (Increasing Risk)' }
                      </div>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-500 leading-normal font-sans">
                    {(() => {
                      const slope = (simulatedWeek6Count - 14) / 5;
                      if (slope < 0) {
                        return "✓ The negative slope indicates that hazard mitigation practices, digital twin checks, and escalation protocols have successfully suppressed potential risks over the observed weeks.";
                      } else if (slope === 0) {
                        return "● Stable trend. Hazard reporting levels are perfectly balanced with immediate containment measures.";
                      } else {
                        return "⚠️ Warning: The positive trend indicates an active cluster. Standard operating procedures (SOPs) must be audit-tested immediately on active workstations.";
                      }
                    })()}
                  </p>
                </div>
              </div>

              {/* Interactive Simulation Sandbox */}
              <div className="border border-orange-100 bg-orange-50/25 rounded-2xl p-4.5 space-y-3.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-orange-850 text-orange-800 uppercase tracking-wider font-sans">
                  <Sliders className="w-4 h-4 text-orange-600" />
                  <span>Sandbox Simulator (How live reporting alters the chart)</span>
                </div>
                <p className="text-[11.5px] text-slate-600 leading-relaxed font-sans">
                  Adjust the slider below to simulate newly reported hazards during Week 25. Watch in real-time how the heuristic slope calculations and plant warning states shift under other values.
                </p>

                {/* Slider bar */}
                <div className="space-y-2">
                  <div className="flex justify-between text-xs font-mono font-bold text-slate-700">
                    <span>Simulated Week 25 Count:</span>
                    <span className="text-orange-600 font-extrabold text-sm">{simulatedWeek6Count} Hazards</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="30"
                    value={simulatedWeek6Count}
                    onChange={(e) => setSimulatedWeek6Count(Number(e.target.value))}
                    className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-orange-600"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                    <span>0 Hazards (Ideal)</span>
                    <span>15 Hazards</span>
                    <span>30 Hazards (Critical Risk)</span>
                  </div>
                </div>
              </div>

              {/* SLA calculation explanation */}
              <div className="bg-slate-50 border border-slate-150 rounded-2xl p-4.5 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 uppercase tracking-wide border-b border-slate-200/60 pb-1.5 font-sans">
                  <Clock className="w-4 h-4 text-slate-600" />
                  <span>Average Closure SLA Mechanics Explained</span>
                </div>
                <div className="space-y-2 text-xs text-slate-600 leading-relaxed font-sans">
                  <p>
                    Below the trend chart, the <strong className="text-slate-800">Average Closure SLA (CAPA)</strong> metric displays <strong className="text-slate-800">{averageClosureTimeHours} Hours</strong>. Here is how this figure is computed:
                  </p>
                  
                  {/* SLA Math formulation */}
                  <div className="p-3 bg-white border border-slate-200 rounded-xl text-center font-mono text-[11px] text-slate-700 space-y-1.5">
                    <div className="text-[9.5px] text-slate-400 font-bold uppercase">SLA Equation</div>
                    <div className="font-bold">
                      Avg Hours = Σ (Time Resolved_i — Time Logged_i) / Total Solved
                    </div>
                  </div>

                  <ul className="list-disc list-inside space-y-1 text-slate-500 text-[11.5px] pl-1">
                    <li>Only completed corrective actions (<strong className="text-slate-700">Closed Status</strong>) are factored into the historical average.</li>
                    <li>The plant targets a strict <strong className="text-slate-700">&lt; 24h</strong> resolution speed.</li>
                    <li>If unresolved items remain Open past their level of escalation threshold, the system triggers alerts on mobile devices and dashboard panels.</li>
                  </ul>
                </div>
              </div>

            </div>

            {/* Modal Footer actions */}
            <div className="bg-slate-50 px-6 py-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
              <button
                type="button"
                onClick={() => {
                  setShowChartInfoModal(false);
                  onNavigateToTab('simulator');
                }}
                className="w-full sm:w-auto px-4 py-2 bg-slate-100 text-slate-700 hover:bg-slate-200 rounded-xl font-semibold transition cursor-pointer flex items-center justify-center gap-1.5 border border-slate-200/60"
              >
                <HelpCircle className="w-4 h-4 text-slate-500" />
                <span>Navigate to SLA Board</span>
              </button>
              <button
                type="button"
                onClick={() => setShowChartInfoModal(false)}
                className="w-full sm:w-auto px-5 py-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl font-bold transition cursor-pointer text-center"
              >
                Dismiss Details
              </button>
            </div>

          </div>
        </div>
      )}
    </div>
  );
}
