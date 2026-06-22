import React, { useState, useEffect, useRef } from 'react';
import { 
  AlertTriangle, ShieldAlert, BadgeAlert, Cpu, Activity, TrendingUp, History, 
  Layers, ChevronRight, CheckCircle, FileText, Upload, PlusCircle, 
  Play, Bell, BellOff, RefreshCw, BarChart2, ShieldCheck, HelpCircle, 
  User, Zap, Filter, Calendar, ListFilter, Trash2, Eye, Download, Info, Check, Clock, Shuffle
} from 'lucide-react';
import { ProcessDeviation, DEPARTMENTS, SafetyRepositoryEntry } from '../types';
import { saveToFirestore, deleteFromFirestore } from '../db/db';

interface ProcessDeviationManagementProps {
  loggedInUser: any;
  onLogNotification?: (message: string, channel: 'SMS' | 'WhatsApp' | 'In-App' | 'TV Alert') => void;
  deviations?: ProcessDeviation[];
  setDeviations?: React.Dispatch<React.SetStateAction<ProcessDeviation[]>>;
}

// Sample starting seed deviations to populate the UI gracefully if first loaded
export const SEED_DEVIATIONS: ProcessDeviation[] = [
  {
    id: "PD-2026-0001",
    reportedBy: "Sanjay Dutt",
    department: "Warehouse",
    dateTime: "2026-06-08T10:15:00Z",
    location: "Row C - Raw Materials Area",
    processName: "Pre-work high-loader fork inspection",
    violationType: "Inspection Skipped",
    description: "The daily checklist was bypassed in order to rush the morning fabric roll drop off. High-loader forklift was operated without checking low fluid pressure logs.",
    relatedHazardId: "",
    relatedNearMissId: "",
    rootCauseSection: {
      skippedProcess: "Forklift Morning Compliance Inspect",
      responsiblePerson: "Forklift Operator",
      whySkipped: "Strict loading dock timings and backlog pressure.",
      resultingHazard: "Potential hydraulic fluid pressure burst during overhead lift.",
      preventable: "Yes, by adding a driver-ID terminal lock that only unlocks when inspection is digitally completed."
    },
    aiAnalysis: {
      rootCause: "Driver bypassed standard telemetry inspection protocol because loading schedule buffers are extremely narrow.",
      riskSeverity: "High",
      potentialConsequences: "Severe mechanical lockup or drop of heavy goods from height during rack distribution.",
      likelihoodOfRecurrence: "Likely",
      recommendedCorrectiveAction: "Implement hardware interlocking where vehicles are disabled until the ignition checklist telemetry signs off.",
      isOfflineSimulated: true
    },
    status: "Under Review"
  },
  {
    id: "PD-2026-0002",
    reportedBy: "Meenakshi Nathan",
    department: "Maintenance",
    dateTime: "2026-06-07T14:30:00Z",
    processName: "Steam iron thermal boiler servicing",
    violationType: "Machine Safety Bypass",
    description: "Maintenance technician bypassed the primary lockout/tagout (LOTO) key, opening boiler housing unit while sub-valves were still primed under 3.5 bar steam heat pressure.",
    location: "Finishing - Press Room",
    relatedHazardId: "HZ-0012",
    relatedNearMissId: "",
    rootCauseSection: {
      skippedProcess: "Full steam line separation and pressure lock scheme",
      responsiblePerson: "Senior Maintenance Engineer",
      whySkipped: "Minor micro-leak repair was perceived as safe for live-line hot intervention.",
      resultingHazard: "Extreme steam scald heat flash exposure.",
      preventable: "Yes, by introducing hard safety valves that cannot be micro-unscrewed while physical pressure exceeds 0.2 bar."
    },
    aiAnalysis: {
      rootCause: "LOTO protocol ignored due to overconfidence in localized micro-valves during rapid repair turnaround.",
      riskSeverity: "Critical",
      potentialConsequences: "Explosive hot steam discharge and severe full-body thermal scald injuries.",
      likelihoodOfRecurrence: "Possible",
      recommendedCorrectiveAction: "Impose zero-tolerance rules on live steam interventions; lock critical steam keys in dual-control supervisor master safes.",
      isOfflineSimulated: true
    },
    status: "Open"
  }
];

export default function ProcessDeviationManagement({ 
  loggedInUser,
  onLogNotification,
  deviations: passedDeviations,
  setDeviations: setPassedDeviations
}: ProcessDeviationManagementProps) {
  // Load database state from localStorage or seed if not passed via props
  const [localDeviations, setLocalDeviations] = useState<ProcessDeviation[]>(() => {
    const saved = localStorage.getItem('s360_process_deviations');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        return SEED_DEVIATIONS;
      }
    }
    return SEED_DEVIATIONS;
  });

  const deviations = passedDeviations !== undefined ? passedDeviations : localDeviations;
  const setDeviations = setPassedDeviations !== undefined ? setPassedDeviations : setLocalDeviations;

  // Navigation states
  const [activeSubTab, setActiveSubTab] = useState<'records' | 'submit' | 'dashboard'>('records');
  const [selectedDeviation, setSelectedDeviation] = useState<ProcessDeviation | null>(null);

  // Deletion states
  const [deletionTarget, setDeletionTarget] = useState<ProcessDeviation | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Handle manual deletion of process deviation data
  const handleDeleteConfirm = async () => {
    if (!deletionTarget) return;
    setIsDeleting(true);
    const targetId = deletionTarget.id;
    try {
      // 1. Remove from active state immediately so the UI reacts instantly
      setDeviations(prev => prev.filter(item => item.id !== targetId));

      // 2. Trigger notification logging
      if (onLogNotification) {
        onLogNotification(`🗑️ Process Deviation record ${targetId} permanently deleted.`, 'In-App');
      }

      // 3. Update active details and targets
      if (selectedDeviation && selectedDeviation.id === targetId) {
        setSelectedDeviation(null);
      }

      // 4. Do background FireStore delete call
      await deleteFromFirestore('process_deviations', targetId);
    } catch (err) {
      console.warn("Firestore delete process_deviation note/warning:", err);
    } finally {
      setDeletionTarget(null);
      setIsDeleting(false);
    }
  };

  // Form State
  const [reportedByName, setReportedByName] = useState<string>(loggedInUser?.fullName || 'Sanjay Dutt');
  const [formDept, setFormDept] = useState<string>('Warehouse');
  const [formLocation, setFormLocation] = useState<string>('');
  const [formDateTime, setFormDateTime] = useState<string>(new Date().toISOString().substring(0, 16));
  const [formProcessName, setFormProcessName] = useState<string>('');
  const [formViolationType, setFormViolationType] = useState<string>('Safety Procedure Violation');
  const [formDescription, setFormDescription] = useState<string>('');
  const [formEvidencePhoto, setFormEvidencePhoto] = useState<string>('');
  const [formRelatedHazardId, setFormRelatedHazardId] = useState<string>('');
  const [formRelatedNearMissId, setFormRelatedNearMissId] = useState<string>('');

  // Root cause section states
  const [formSkippedProcess, setFormSkippedProcess] = useState<string>('');
  const [formResponsiblePerson, setFormResponsiblePerson] = useState<string>('');
  const [formWhySkipped, setFormWhySkipped] = useState<string>('');
  const [formResultingHazard, setFormResultingHazard] = useState<string>('');
  const [formPreventable, setFormPreventable] = useState<string>('');

  // Filtering states
  const [filterDept, setFilterDept] = useState<string>('');
  const [filterType, setFilterType] = useState<string>('');
  const [filterSeverity, setFilterSeverity] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Sync to local storage
  useEffect(() => {
    localStorage.setItem('s360_process_deviations', JSON.stringify(deviations));
    
    // Read the safety repository entries to check and write matching process deviations locally
    let safetyRepoEntries: SafetyRepositoryEntry[] = [];
    try {
      const saved = localStorage.getItem('s360_safety_repository');
      if (saved) {
        safetyRepoEntries = JSON.parse(saved);
      }
    } catch (e) {}

    let updatedRepo = false;

    // Filter out any obsolete Process Deviation entries that have been deleted
    const deviationIds = new Set(deviations.map(d => d.id));
    const prunedRepo = safetyRepoEntries.filter((item: any) => {
      if (item.recordType === 'Process Deviation') {
        return deviationIds.has(item.id);
      }
      return true;
    });

    if (prunedRepo.length !== safetyRepoEntries.length) {
      safetyRepoEntries = prunedRepo;
      updatedRepo = true;
    }

    deviations.forEach(d => {
      // Create matching SafetyRepositoryEntry
      const repoEntry: SafetyRepositoryEntry = {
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
      };

      // Also ensure it is synchronized inside the safetyRepoEntries array
      const existingIdx = safetyRepoEntries.findIndex((e: any) => e.id === d.id);
      if (existingIdx > -1) {
        const existing = safetyRepoEntries[existingIdx];
        if (existing.status !== repoEntry.status || 
            existing.severity !== repoEntry.severity || 
            existing.description !== repoEntry.description ||
            JSON.stringify(existing.rawRecord) !== JSON.stringify(repoEntry.rawRecord)) {
          safetyRepoEntries[existingIdx] = repoEntry;
          updatedRepo = true;
        }
      } else {
        safetyRepoEntries.unshift(repoEntry);
        updatedRepo = true;
      }
    });

    if (updatedRepo) {
      localStorage.setItem('s360_safety_repository', JSON.stringify(safetyRepoEntries));
    }

    // Dispatch structural update for real-time widgets in other loaded views
    window.dispatchEvent(new Event('storage'));
  }, [deviations]);

  // Handle Photo uploading as base64 helper
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setFormEvidencePhoto(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  // State for AI Analysis Trigger
  const [isAiAnalyzing, setIsAiAnalyzing] = useState<boolean>(false);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Submit manual deviation form
  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formProcessName.trim() || !formDescription.trim()) {
      alert("Please provide the Process Name and a Description of the violation.");
      return;
    }

    const newId = `PD-2026-${Math.floor(1000 + Math.random() * 9000)}`;
    setIsAiAnalyzing(true);

    const initialRecord: ProcessDeviation = {
      id: newId,
      reportedBy: reportedByName,
      department: formDept,
      dateTime: formDateTime + ":00Z",
      location: formLocation || 'Operational floor zone',
      processName: formProcessName,
      violationType: formViolationType,
      description: formDescription,
      evidencePhoto: formEvidencePhoto || undefined,
      relatedHazardId: formRelatedHazardId || undefined,
      relatedNearMissId: formRelatedNearMissId || undefined,
      rootCauseSection: {
        skippedProcess: formSkippedProcess || 'Unregistered operating steps',
        responsiblePerson: formResponsiblePerson || 'Operator on station',
        whySkipped: formWhySkipped || 'Operational backlog speed overrides',
        resultingHazard: formResultingHazard || 'Potential tool damage/injury risk',
        preventable: formPreventable || 'Yes, with system physical guard interlocks'
      },
      status: 'Open'
    };

    try {
      // Trigger API proxy to Gemini backend
      const response = await fetch('/api/analyze-deviation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          processName: initialRecord.processName,
          violationType: initialRecord.violationType,
          description: initialRecord.description,
          skippedProcess: initialRecord.rootCauseSection.skippedProcess,
          responsiblePerson: initialRecord.rootCauseSection.responsiblePerson,
          whySkipped: initialRecord.rootCauseSection.whySkipped,
          resultingHazard: initialRecord.rootCauseSection.resultingHazard,
          preventable: initialRecord.rootCauseSection.preventable
        })
      });

      const resJson = await response.json();
      if (resJson.success && resJson.data) {
        initialRecord.aiAnalysis = resJson.data;
      }
    } catch (apiErr) {
      console.warn("AI deviation analysis API failed, running offline fallback generator", apiErr);
      // Offline fallback
      initialRecord.aiAnalysis = {
        rootCause: "Local process step bypassed to bypass production cycle times.",
        riskSeverity: "High",
        potentialConsequences: "Downstream standard safety failure or plant damage.",
        likelihoodOfRecurrence: "Possible",
        recommendedCorrectiveAction: "Reinforce standard safety checklists and implement physical locks on equipment switches.",
        isOfflineSimulated: true
      };
    } finally {
      setIsAiAnalyzing(false);
    }

    try {
      // 1. PRIMARY WRITE FIRST WITH BLOCKING AWAIT
      await saveToFirestore('process_deviations', initialRecord.id, initialRecord);

      // 2. SUCCESS FEEDBACK & COHESIVE STATE UPDATES (AFTER FIREBASE SUCCESS)
      const updated = [initialRecord, ...deviations];
      setDeviations(updated);

      // Dynamic notification triggers based on severity
      const finalSeverity = initialRecord.aiAnalysis?.riskSeverity || 'High';
      if (onLogNotification) {
        onLogNotification(
          `🚨 Procedure Violation [${newId}] logged: "${formProcessName}" bypassed in ${formDept}`,
          'In-App'
        );
        
        onLogNotification(
          `[WhatsApp to Supervisor]: Deviation ${newId} assigned under your line: "${formProcessName}" bypassed. Urgent audit required.`,
          'WhatsApp'
        );

        // Notify HOD, Safety HOD and Factory Manager
        onLogNotification(
          `[SMS to Department HOD]: ${formDept} standard compliance omission logged: ${newId}. Reason: ${formWhySkipped || 'Production strain'}.`,
          'SMS'
        );

        onLogNotification(
          `[TV Board Alert]: Procedure deviation reported in ${formDept} sector. Safety HOD notified.`,
          'TV Alert'
        );

        if (finalSeverity === 'Critical' || finalSeverity === 'High') {
          onLogNotification(
            `[SMS to Factory Manager & Safety HOD]: Critical Procedure Violation detected in ${formDept}! Immediate safety audit triggered.`,
            'SMS'
          );
        }
      }

      // Reset fields
      setFormProcessName('');
      setFormDescription('');
      setFormLocation('');
      setFormEvidencePhoto('');
      setFormSkippedProcess('');
      setFormResponsiblePerson('');
      setFormWhySkipped('');
      setFormResultingHazard('');
      setFormPreventable('');
      setFormRelatedHazardId('');
      setFormRelatedNearMissId('');

      setSubmitSuccess("Process Deviation Recorded & Persistent on Firestore Database!");
      setTimeout(() => {
        setSubmitSuccess(null);
        setActiveSubTab('records');
      }, 3000);

    } catch (err: any) {
      console.error(`[DB ERROR] Firestore Write Failed for ${initialRecord.id}:`, err);
      setSubmitError("Failed to synchronize record! [DB ERROR] Firestore Write Failed");
    }
  };

  // Run AI Re-analysis tool
  const triggerAiReanalysis = async (d: ProcessDeviation) => {
    setIsAiAnalyzing(true);
    try {
      const response = await fetch('/api/analyze-deviation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          processName: d.processName,
          violationType: d.violationType,
          description: d.description,
          skippedProcess: d.rootCauseSection.skippedProcess,
          responsiblePerson: d.rootCauseSection.responsiblePerson,
          whySkipped: d.rootCauseSection.whySkipped,
          resultingHazard: d.rootCauseSection.resultingHazard,
          preventable: d.rootCauseSection.preventable
        })
      });

      const resJson = await response.json();
      if (resJson.success && resJson.data) {
        const itemToUpdate = deviations.find(x => x.id === d.id);
        if (itemToUpdate) {
          const updatedDoc = {
            ...itemToUpdate,
            aiAnalysis: resJson.data,
            status: "Under Review" as any
          };
          await saveToFirestore('process_deviations', d.id, updatedDoc);
        }
        setDeviations(prev => prev.map(item => {
          if (item.id === d.id) {
            return {
              ...item,
              aiAnalysis: resJson.data,
              status: "Under Review"
            };
          }
          return item;
        }));
        // Update selected view
        setSelectedDeviation(prev => prev && prev.id === d.id ? {
          ...prev,
          aiAnalysis: resJson.data,
          status: "Under Review"
        } : prev);

        if (onLogNotification) {
          onLogNotification(`🧠 Process deviation [${d.id}] re-analyzed successfully by Gemini AI.`, 'In-App');
        }
      }
    } catch (err) {
      console.warn("Reanalysis api error", err);
      alert("Failed to save changes: [DB ERROR] Firestore Write Failed");
    } finally {
      setIsAiAnalyzing(false);
    }
  };

  // Change Status helper
  const updateDeviationStatus = async (id: string, newStatus: any) => {
    const target = deviations.find(x => x.id === id);
    if (target) {
      const updatedDoc = { ...target, status: newStatus };
      try {
        await saveToFirestore('process_deviations', id, updatedDoc);
        setDeviations(prev => prev.map(d => {
          if (d.id === id) {
            return { ...d, status: newStatus };
          }
          return d;
        }));
        if (selectedDeviation && selectedDeviation.id === id) {
          setSelectedDeviation(prev => prev ? { ...prev, status: newStatus } : null);
        }
        if (onLogNotification) {
          onLogNotification(`📌 Process violation ${id} status updated to: ${newStatus}`, 'In-App');
        }
      } catch (err) {
        console.error(`[DB ERROR] Firestore Write Failed during status update: ${id}`, err);
        alert("Failed to save status on server: [DB ERROR] Firestore Write Failed");
      }
    }
  };

  // Filters logic
  const filteredDeviations = deviations.filter(d => {
    if (filterDept && d.department !== filterDept) return false;
    if (filterType && d.violationType !== filterType) return false;
    if (filterSeverity && d.aiAnalysis?.riskSeverity !== filterSeverity) return false;
    
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      const textMatch = 
        (d.id || '').toLowerCase().includes(query) ||
        (d.processName || '').toLowerCase().includes(query) ||
        (d.reportedBy || '').toLowerCase().includes(query) ||
        (d.description || '').toLowerCase().includes(query);
      if (!textMatch) return false;
    }
    return true;
  });

  // KPI Dashboard Calculations
  const totalViolations = deviations.length;
  const openViolations = deviations.filter(d => d.status === 'Open' || d.status === 'Under Review' || d.status === 'In Progress').length;
  const closedViolations = deviations.filter(d => d.status === 'Closed' || d.status === 'Corrected').length;

  // Top violated procedures counter
  const procedureCounts: Record<string, number> = {};
  deviations.forEach(d => {
    const key = d.processName || "Unspecified SOP";
    procedureCounts[key] = (procedureCounts[key] || 0) + 1;
  });
  const topViolated = Object.entries(procedureCounts)
    .sort((a,b) => b[1] - a[1])
    .slice(0, 3);

  // Department-wise counter
  const deptCounts: Record<string, number> = {};
  deviations.forEach(d => {
    deptCounts[d.department] = (deptCounts[d.department] || 0) + 1;
  });

  // Repeat violations where a certain department has > 1 violation on same procedure
  const repeatViolationsList: { dept: string; processName: string; count: number }[] = [];
  const deptProcGroup: Record<string, Record<string, number>> = {};
  deviations.forEach(d => {
    const dName = d.department;
    const pName = d.processName;
    if (!deptProcGroup[dName]) deptProcGroup[dName] = {};
    deptProcGroup[dName][pName] = (deptProcGroup[dName][pName] || 0) + 1;
  });
  Object.entries(deptProcGroup).forEach(([dName, procMap]) => {
    Object.entries(procMap).forEach(([pName, count]) => {
      if (count > 1) {
        repeatViolationsList.push({ dept: dName, processName: pName, count });
      }
    });
  });

  return (
    <div className="space-y-6 animate-fade-in font-sans text-left">
      
      {/* Title Header Cover */}
      <div className="bg-slate-950 border border-slate-900 p-6 rounded-2xl text-white relative overflow-hidden flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="absolute -right-24 -bottom-24 w-72 h-72 rounded-full bg-rose-500/10 blur-3xl pointer-events-none" />
        
        <div className="space-y-1 relative z-10">
          <div className="flex items-center gap-2">
            <Shuffle className="w-5 h-5 text-rose-500 animate-spin" style={{ animationDuration: '6s' }} />
            <h2 className="text-lg font-display font-medium text-white tracking-tight">Process Deviation & Procedure Violation Management</h2>
          </div>
          <p className="text-xs text-slate-400 max-w-xl">
            Track, audit, and remediate bypassed safety protocols, skipped SOP inspect operations, PPE omissions, and Lockout/Tagout infractions.
          </p>
        </div>

        {/* Tab Sub-system button menu */}
        <div className="flex gap-2 relative z-10">
          <button 
            onClick={() => { setActiveSubTab('records'); setSelectedDeviation(null); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
              activeSubTab === 'records' ? 'bg-white text-slate-950 shadow' : 'bg-slate-800 text-slate-350 hover:bg-slate-750'
            }`}
          >
            📋 Records
          </button>
          <button 
            onClick={() => setActiveSubTab('submit')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
              activeSubTab === 'submit' ? 'bg-white text-slate-950 shadow' : 'bg-slate-800 text-slate-350 hover:bg-slate-750'
            }`}
          >
            ➕ Log Deviation
          </button>
          <button 
            onClick={() => setActiveSubTab('dashboard')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
              activeSubTab === 'dashboard' ? 'bg-white text-slate-950 shadow' : 'bg-slate-800 text-slate-350 hover:bg-slate-750'
            }`}
          >
            📊 KPI Metrics
          </button>
        </div>
      </div>

      {/* RENDER TAB 1: Records Table & Master List */}
      {activeSubTab === 'records' && !selectedDeviation && (
        <div className="space-y-4">
          
          {/* Quick Stats Panel */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border rounded-2xl p-4 shadow-sm flex items-center justify-between">
              <div>
                <span className="text-[10px] text-slate-400 font-mono font-bold uppercase">Total Violations</span>
                <div className="text-2xl font-mono font-bold text-slate-900 mt-1">{totalViolations}</div>
              </div>
              <Activity className="w-8 h-8 text-rose-550 text-rose-550/20 text-rose-500" strokeWidth={1.5} />
            </div>
            <div className="bg-white border rounded-2xl p-4 shadow-sm flex items-center justify-between">
              <div>
                <span className="text-[10px] text-slate-400 font-mono font-bold uppercase">Open / Investigating</span>
                <div className="text-2xl font-mono font-bold text-amber-600 mt-1">{openViolations}</div>
              </div>
              <Clock className="w-8 h-8 text-amber-550 text-amber-550/20 text-amber-500" strokeWidth={1.5} />
            </div>
            <div className="bg-white border rounded-2xl p-4 shadow-sm flex items-center justify-between">
              <div>
                <span className="text-[10px] text-slate-400 font-mono font-bold uppercase">Remediated / Closed</span>
                <div className="text-2xl font-mono font-bold text-emerald-600 mt-1">{closedViolations}</div>
              </div>
              <ShieldCheck className="w-8 h-8 text-emerald-555 text-emerald-555/20 text-emerald-550 text-emerald-650" strokeWidth={1.5} />
            </div>
          </div>

          {/* Filters shelf */}
          <div className="bg-white border p-4 rounded-2xl flex flex-wrap gap-3 items-center justify-between shadow-sm">
            <div className="flex flex-wrap gap-2 items-center">
              <span className="text-xs text-slate-500 font-bold flex items-center gap-1">
                <Filter className="w-3.5 h-3.5" /> Filter by:
              </span>
              
              <select 
                value={filterDept} 
                onChange={e => setFilterDept(e.target.value)} 
                className="text-xs p-1.5 border rounded-lg bg-slate-50 font-medium"
              >
                <option value="">All Departments</option>
                {DEPARTMENTS.map(d => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>

              <select 
                value={filterType} 
                onChange={e => setFilterType(e.target.value)} 
                className="text-xs p-1.5 border rounded-lg bg-slate-50 font-medium max-w-[200px]"
              >
                <option value="">All Violation Types</option>
                <option value="Safety Procedure Violation">Safety Procedure Violation</option>
                <option value="Quality Procedure Violation">Quality Procedure Violation</option>
                <option value="Maintenance Procedure Violation">Maintenance Procedure Violation</option>
                <option value="PPE Non-Compliance">PPE Non-Compliance</option>
                <option value="Machine Safety Bypass">Machine Safety Bypass</option>
                <option value="Inspection Skipped">Inspection Skipped</option>
                <option value="Unauthorized Operation">Unauthorized Operation</option>
                <option value="Housekeeping Non-Compliance">Housekeeping Non-Compliance</option>
                <option value="Training Non-Compliance">Training Non-Compliance</option>
              </select>

              <select 
                value={filterSeverity} 
                onChange={e => setFilterSeverity(e.target.value)} 
                className="text-xs p-1.5 border rounded-lg bg-slate-50 font-medium"
              >
                <option value="">All Severities</option>
                <option value="Low">Low Risk</option>
                <option value="Medium">Medium Risk</option>
                <option value="High">High Risk</option>
                <option value="Critical">Critical Risk</option>
              </select>
            </div>

            <input 
              type="text" 
              placeholder="Search deviations, reported, SOP..." 
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="text-xs px-3 py-1.5 border rounded-lg bg-slate-50 focus:outline-none focus:border-rose-500 w-full sm:w-64"
            />
          </div>

          {/* Table list */}
          <div className="bg-white border rounded-2xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 border-b font-semibold text-slate-500 uppercase font-mono text-[10px]">
                  <tr>
                    <th className="p-3">Deviation ID</th>
                    <th className="p-3">Process / SOP name</th>
                    <th className="p-3">Department</th>
                    <th className="p-3">Type</th>
                    <th className="p-3">Reported By</th>
                    <th className="p-3">Risk Level</th>
                    <th className="p-3">State</th>
                    <th className="p-3 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y text-slate-700">
                  {filteredDeviations.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-12 text-center text-slate-400">
                        <Shuffle className="w-10 h-10 text-slate-300 mx-auto mb-2" strokeWidth={1} />
                        <h4 className="font-bold text-slate-700">No Process Deviations Found</h4>
                        <p className="text-[11px] text-slate-400 mt-1">Adjust your filters or submit a new SOP violation report above.</p>
                      </td>
                    </tr>
                  ) : (
                    filteredDeviations.map(d => {
                      const sev = d.aiAnalysis?.riskSeverity || 'Medium';
                      let badgeCol = "bg-orange-50 text-orange-700 border-orange-200";
                      if (sev === 'Low') badgeCol = "bg-slate-50 text-slate-600 border-slate-200";
                      if (sev === 'High') badgeCol = "bg-red-50 text-red-600 border-red-200";
                      if (sev === 'Critical') badgeCol = "bg-rose-950 text-rose-300 border-rose-900 font-extrabold animate-pulse";

                      let statusBadge = "bg-slate-100 text-slate-800";
                      if (d.status === 'Open') statusBadge = "bg-rose-50 text-rose-700 border border-rose-200";
                      if (d.status === 'Under Review') statusBadge = "bg-amber-50 text-amber-700 border border-amber-200";
                      if (d.status === 'In Progress') statusBadge = "bg-blue-50 text-blue-700 border border-blue-200";
                      if (d.status === 'Closed' || d.status === 'Corrected') statusBadge = "bg-emerald-50 text-emerald-700 border border-emerald-200";

                      return (
                        <tr key={d.id} className="hover:bg-slate-50/50 transition-colors">
                          <td className="p-3 font-mono font-bold text-rose-600">{d.id}</td>
                          <td className="p-3">
                            <div className="font-semibold text-slate-900">{d.processName}</div>
                            <div className="text-[10px] text-slate-400 truncate max-w-[200px]">{d.description}</div>
                          </td>
                          <td className="p-3 font-medium">{d.department}</td>
                          <td className="p-3 text-[11px] font-mono text-slate-500">{d.violationType}</td>
                          <td className="p-3 font-medium">{d.reportedBy}</td>
                          <td className="p-3">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${badgeCol}`}>
                              {sev}
                            </span>
                          </td>
                          <td className="p-3">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${statusBadge}`}>
                              {d.status}
                            </span>
                          </td>
                          <td className="p-3 text-center">
                            <div className="flex justify-center items-center gap-1.5">
                              <button 
                                onClick={() => setSelectedDeviation(d)}
                                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 hover:text-rose-600 hover:bg-rose-50 text-slate-700 rounded text-xs font-semibold cursor-pointer border border-transparent hover:border-rose-200 transition-colors"
                              >
                                Audit Details
                              </button>
                              <button 
                                onClick={() => setDeletionTarget(d)}
                                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer transition-colors border border-transparent hover:border-red-100"
                                title="Delete Deviation Log"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* RENDER DETAILED VIOLATION REPORT DOSSIER */}
      {selectedDeviation && (
        <div className="bg-white border rounded-2xl p-6 shadow-sm space-y-6">
          <div className="flex items-center justify-between border-b pb-4">
            <div className="flex items-center gap-2">
              <button 
                onClick={() => setSelectedDeviation(null)}
                className="text-slate-400 hover:text-slate-800 text-xs font-bold flex items-center gap-1"
              >
                ← Back
              </button>
              <div className="h-4 w-px bg-slate-200" />
              <div className="font-mono text-slate-400 font-bold">Dossier: <span className="text-rose-600">{selectedDeviation.id}</span></div>
            </div>

            <div className="flex items-center gap-2">
              {isAiAnalyzing ? (
                <span className="text-xs text-rose-500 font-bold flex items-center gap-1 animate-pulse">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Analyzing...
                </span>
              ) : (
                <button 
                  onClick={() => triggerAiReanalysis(selectedDeviation)}
                  className="px-2.5 py-1 text-xs border border-rose-200 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer flex items-center gap-1"
                >
                  <Cpu className="w-3 h-3" /> Re-run AI Auditor
                </button>
              )}

              <select 
                value={selectedDeviation.status}
                onChange={e => updateDeviationStatus(selectedDeviation.id, e.target.value as any)}
                className="text-xs p-1.5 border rounded-lg bg-slate-50 font-bold"
              >
                <option value="Open">Open</option>
                <option value="Under Review">Under Review</option>
                <option value="In Progress">In Progress</option>
                <option value="Corrected">Corrected</option>
                <option value="Closed">Closed</option>
              </select>

              <button 
                onClick={() => setDeletionTarget(selectedDeviation)}
                className="px-2.5 py-1.5 bg-red-50 text-red-600 hover:bg-red-100 hover:text-red-700 transition-colors rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer border border-red-200/50"
                title="Delete Process Deviation Document"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            
            {/* Left Detail section */}
            <div className="lg:col-span-7 space-y-5 text-left">
              
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-mono font-bold">{selectedDeviation.violationType}</span>
                <h3 className="text-base font-bold text-slate-900 mt-1">{selectedDeviation.processName}</h3>
                <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" /> Date reported: {new Date(selectedDeviation.dateTime).toLocaleString()} • Location: {selectedDeviation.location}
                </p>
              </div>

              {/* Physical details block */}
              <div className="bg-slate-50 p-4 border border-slate-100 rounded-xl space-y-3">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider font-mono">1. Situation Omission Summary</h4>
                <p className="text-xs text-slate-700 leading-normal font-medium bg-white border p-3 rounded-lg shadow-inner">
                  "{selectedDeviation.description}"
                </p>

                {/* Evidence Photo */}
                {selectedDeviation.evidencePhoto && (
                  <div className="space-y-1">
                    <span className="text-[10px] text-slate-450 uppercase font-bold text-slate-500">Evidence Image:</span>
                    <div className="border rounded-lg overflow-hidden max-w-sm">
                      <img src={selectedDeviation.evidencePhoto} alt="Evidence" referrerPolicy="no-referrer" className="w-full h-auto object-cover max-h-48" />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-2 border rounded-lg bg-white">
                    <span className="text-[9px] text-slate-450 uppercase block font-bold text-slate-500">Reported By:</span>
                    <strong className="text-slate-850 text-slate-900">{selectedDeviation.reportedBy}</strong>
                  </div>
                  <div className="p-2 border rounded-lg bg-white">
                    <span className="text-[9px] text-slate-450 uppercase block font-bold text-slate-500">Factory Department:</span>
                    <strong className="text-slate-850 text-slate-900">{selectedDeviation.department}</strong>
                  </div>
                </div>
              </div>

              {/* Linked items */}
              {(selectedDeviation.relatedHazardId || selectedDeviation.relatedNearMissId) && (
                <div className="bg-blue-50/50 border border-blue-100 p-4 rounded-xl space-y-2">
                  <h4 className="text-xs font-bold text-blue-900 uppercase font-mono">🔗 Linked Incidents & Records</h4>
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    {selectedDeviation.relatedHazardId && (
                      <span className="px-2.5 py-1 bg-white border border-blue-200 rounded-lg text-blue-800 font-mono font-bold">
                        Linked Hazard ID: <strong className="text-rose-600">{selectedDeviation.relatedHazardId}</strong>
                      </span>
                    )}
                    {selectedDeviation.relatedNearMissId && (
                      <span className="px-2.5 py-1 bg-white border border-blue-200 rounded-lg text-blue-800 font-mono font-bold">
                        Linked Near Miss ID: <strong className="text-amber-600">{selectedDeviation.relatedNearMissId}</strong>
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* User Ground Root Cause Analysis */}
              <div className="border p-4 rounded-xl space-y-3">
                <h4 className="text-xs font-semibold text-slate-900 uppercase font-mono border-b pb-1.5 flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-slate-500" /> Ground Root Cause Analysis
                </h4>
                
                <div className="space-y-2 text-xs">
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold block">What Process Was Skipped?</span>
                    <div className="font-semibold text-slate-800 mt-0.5">{selectedDeviation.rootCauseSection.skippedProcess}</div>
                  </div>
                  <div className="border-t pt-1.5">
                    <span className="text-[10px] text-slate-400 font-bold block">Who Was Responsible?</span>
                    <div className="font-semibold text-slate-800 mt-0.5">{selectedDeviation.rootCauseSection.responsiblePerson}</div>
                  </div>
                  <div className="border-t pt-1.5">
                    <span className="text-[10px] text-slate-400 font-bold block">Why Was It Skipped?</span>
                    <div className="font-semibold text-slate-800 mt-0.5">{selectedDeviation.rootCauseSection.whySkipped}</div>
                  </div>
                  <div className="border-t pt-1.5">
                    <span className="text-[10px] text-slate-400 font-bold block">What Hazard Occurred As A Result?</span>
                    <div className="font-semibold text-slate-800 mt-0.5">{selectedDeviation.rootCauseSection.resultingHazard}</div>
                  </div>
                  <div className="border-t pt-1.5">
                    <span className="text-[10px] text-slate-400 font-bold block">Could The Incident Have Been Prevented?</span>
                    <div className="font-semibold text-slate-800 mt-0.5">{selectedDeviation.rootCauseSection.preventable}</div>
                  </div>
                </div>
              </div>

            </div>

            {/* Right details AI Auditor Section */}
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-slate-950 text-slate-100 p-5 rounded-2xl space-y-4 shadow border border-slate-900 relative overflow-hidden">
                <div className="absolute -right-20 -top-20 w-48 h-48 rounded-full bg-indigo-500/10 blur-2xl pointer-events-none" />
                
                <div className="flex items-center gap-1.5 border-b border-slate-800 pb-3">
                  <Cpu className="w-5 h-5 text-indigo-400 animate-pulse" />
                  <div>
                    <h3 className="text-sm font-display font-medium text-white">AI Compliance Analytics Dossier</h3>
                    <p className="text-[9.5px] text-slate-400">Gemini generative safety compliance audit report</p>
                  </div>
                </div>

                {selectedDeviation.aiAnalysis ? (
                  <div className="space-y-4 text-xs font-sans text-slate-300">
                    
                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-slate-900 p-2.5 rounded-lg border border-slate-800">
                        <span className="text-[9px] text-slate-500 uppercase block font-bold">Risk Severity</span>
                        <strong className={`font-mono font-bold mt-1 inline-block ${
                          selectedDeviation.aiAnalysis.riskSeverity === 'Critical' ? 'text-rose-500 animate-pulse' :
                          selectedDeviation.aiAnalysis.riskSeverity === 'High' ? 'text-red-400' :
                          selectedDeviation.aiAnalysis.riskSeverity === 'Medium' ? 'text-amber-400' : 'text-slate-400'
                        }`}>
                          🚨 {selectedDeviation.aiAnalysis.riskSeverity}
                        </strong>
                      </div>

                      <div className="bg-slate-900 p-2.5 rounded-lg border border-slate-800">
                        <span className="text-[9px] text-slate-500 uppercase block font-bold">Recurrence Likelihood</span>
                        <strong className="font-mono mt-1 text-slate-100 font-bold inline-block">
                          🔄 {selectedDeviation.aiAnalysis.likelihoodOfRecurrence}
                        </strong>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[9.5px] uppercase font-mono font-black text-indigo-400 block">Root Cause Determination</span>
                      <p className="p-3 bg-slate-900/50 border border-slate-850 rounded-lg text-[11px] leading-normal italic text-slate-200">
                        "{selectedDeviation.aiAnalysis.rootCause}"
                      </p>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[9.5px] uppercase font-mono font-black text-indigo-400 block">Potential Consequences if unmitigated</span>
                      <p className="p-3 bg-slate-900/50 border border-slate-850 rounded-lg text-[11px] leading-normal text-slate-200">
                        {selectedDeviation.aiAnalysis.potentialConsequences}
                      </p>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[9.5px] uppercase font-mono font-black text-emerald-400 block">Suggested Corrective Action</span>
                      <p className="p-3 bg-emerald-950/20 border border-emerald-900/50 text-emerald-250 rounded-lg text-[11.5px] leading-normal font-semibold text-emerald-200">
                        ✅ {selectedDeviation.aiAnalysis.recommendedCorrectiveAction}
                      </p>
                    </div>

                    {selectedDeviation.aiAnalysis.isOfflineSimulated && (
                      <div className="text-[9px] font-mono text-slate-500 text-center">
                        * Running offline rules-based backup analyst profile *
                      </div>
                    )}

                  </div>
                ) : (
                  <div className="p-8 text-center text-slate-400 space-y-3">
                    <HelpCircle className="w-8 h-8 mx-auto text-indigo-400 animate-bounce" />
                    <h4 className="text-xs font-bold text-slate-200">No Audit Done Yet</h4>
                    <p className="text-[10px]">Gemini compliance engine is waiting to inspect this violation.</p>
                    <button 
                      onClick={() => triggerAiReanalysis(selectedDeviation)}
                      className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold cursor-pointer shadow"
                    >
                      Audit Bypasses
                    </button>
                  </div>
                )}
              </div>
            </div>

          </div>
        </div>
      )}

      {/* RENDER TAB 2: Submission Form */}
      {activeSubTab === 'submit' && (
        <form onSubmit={handleSubmitForm} className="bg-white border p-6 rounded-2xl shadow-sm space-y-6">
          <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-1.5 border-b pb-3 border-slate-100">
            <Shuffle className="w-5 h-5 text-rose-500" /> Log Procedure Omission / Violation Action
          </h3>

          {submitSuccess && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-4 rounded-xl flex items-center gap-3 animate-fade-in animate-none" id="pd-submission-success-banner">
              <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-600 flex items-center justify-center font-bold text-xs">✓</div>
              <div className="text-xs font-semibold">{submitSuccess}</div>
            </div>
          )}

          {submitError && (
            <div className="bg-rose-50 border border-rose-200 text-rose-800 p-4 rounded-xl flex items-center gap-3 animate-fade-in animate-none" id="pd-submission-error-banner">
              <div className="w-6 h-6 rounded-full bg-rose-500/20 text-rose-600 flex items-center justify-center font-bold text-xs">✕</div>
              <div className="text-xs font-semibold">{submitError}</div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            
            <div className="space-y-1.5 text-left">
              <label className="text-xs text-slate-500 font-semibold">Reported By (Reporter Office Name)</label>
              <input 
                type="text" 
                value={reportedByName}
                onChange={e => setReportedByName(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="space-y-1.5 text-left">
              <label className="text-xs text-slate-500 font-semibold">Department / sector</label>
              <select 
                value={formDept}
                onChange={e => setFormDept(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs font-bold focus:outline-none focus:border-rose-500"
              >
                {DEPARTMENTS.map(d => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5 text-left">
              <label className="text-xs text-slate-500 font-semibold">Specific Location details</label>
              <input 
                type="text" 
                placeholder="e.g., Compressor room bay 4, Sewing Aisle 3"
                value={formLocation}
                onChange={e => setFormLocation(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs text-slate-800 focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="space-y-1.5 text-left">
              <label className="text-xs text-slate-500 font-semibold">Process / SOP name bypassed</label>
              <input 
                type="text" 
                placeholder="e.g., Lockout/Tagout valve isolation, Blade inspect"
                value={formProcessName}
                onChange={e => setFormProcessName(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs text-slate-800 font-bold focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="space-y-1.5 text-left">
              <label className="text-xs text-slate-500 font-semibold">Violation Type classification</label>
              <select 
                value={formViolationType}
                onChange={e => setFormViolationType(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs text-slate-800 focus:outline-none focus:border-rose-500"
              >
                <option value="Safety Procedure Violation">Safety Procedure Violation</option>
                <option value="Quality Procedure Violation">Quality Procedure Violation</option>
                <option value="Maintenance Procedure Violation">Maintenance Procedure Violation</option>
                <option value="PPE Non-Compliance">PPE Non-Compliance</option>
                <option value="Machine Safety Bypass">Machine Safety Bypass</option>
                <option value="Inspection Skipped">Inspection Skipped</option>
                <option value="Unauthorized Operation">Unauthorized Operation</option>
                <option value="Housekeeping Non-Compliance">Housekeeping Non-Compliance</option>
                <option value="Training Non-Compliance">Training Non-Compliance</option>
              </select>
            </div>

            <div className="space-y-1.5 text-left">
              <label className="text-xs text-slate-500 font-semibold">Date & Time of occurrence</label>
              <input 
                type="datetime-local" 
                value={formDateTime}
                onChange={e => setFormDateTime(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs text-slate-800 focus:outline-none focus:border-rose-500"
              />
            </div>
          </div>

          <div className="space-y-1.5 text-left">
            <label className="text-xs text-slate-500 font-semibold">Factual Description of standard violation action</label>
            <textarea 
              rows={4}
              placeholder="Provide a chronological description of how the procedure was bypassed, what steps were omitted by the employee, and any immediate physical impact on safety."
              value={formDescription}
              onChange={e => setFormDescription(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs text-slate-800 focus:outline-none focus:border-rose-500"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            
            <div className="space-y-1.5 text-left">
              <label className="text-xs text-slate-500 font-semibold">Related Hazard Ticket ID (Optional link)</label>
              <input 
                type="text" 
                placeholder="e.g. HZ-001 or equivalent"
                value={formRelatedHazardId}
                onChange={e => setFormRelatedHazardId(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs text-slate-800 focus:outline-none focus:border-rose-500 font-mono"
              />
            </div>

            <div className="space-y-1.5 text-left">
              <label className="text-xs text-slate-500 font-semibold">Related Near Miss Ticket ID (Optional link)</label>
              <input 
                type="text" 
                placeholder="e.g. NMR-1490 or equivalent"
                value={formRelatedNearMissId}
                onChange={e => setFormRelatedNearMissId(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs text-slate-800 focus:outline-none focus:border-rose-500 font-mono"
              />
            </div>

          </div>

          {/* Evidence drag drop / selector files */}
          <div className="space-y-2 text-left">
            <label className="text-xs text-slate-500 font-bold">Evidence Photo Attachment</label>
            <div className="border border-dashed border-slate-300 rounded-xl p-6 text-center hover:bg-slate-50 hover:border-rose-450 transition-all cursor-pointer relative">
              <Upload className="w-10 h-10 text-slate-400 mx-auto mb-2" strokeWidth={1} />
              <p className="text-xs font-bold text-slate-700">Drag & drop or Click to upload violation evidence</p>
              <p className="text-[10px] text-slate-400 mt-1">Accepts standard factory photos (.jpg, .png)</p>
              <input 
                type="file" 
                accept="image/*"
                onChange={handlePhotoUpload}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>
            {formEvidencePhoto && (
              <div className="flex items-center gap-2 mt-2 bg-slate-50 border p-2 rounded-lg max-w-sm">
                <img src={formEvidencePhoto} alt="Draft" className="w-12 h-12 object-cover rounded" />
                <div>
                  <span className="text-[10px] text-slate-500 block font-bold">Preview uploaded (Base64)</span>
                  <button type="button" onClick={() => setFormEvidencePhoto('')} className="text-xs text-rose-600 hover:underline">Remove</button>
                </div>
              </div>
            )}
          </div>

          {/* Core Root Cause Segment */}
          <div className="border p-5 rounded-2xl bg-indigo-50/20 text-left space-y-4">
            <h4 className="text-xs font-extrabold text-slate-800 uppercase font-mono tracking-widest border-b pb-1.5">
              2. Mandatory Safety Root Cause Analysis Data
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs text-slate-500 font-semibold">What step/checklist process was skipped?</label>
                <input 
                  type="text" 
                  placeholder="e.g., LOTO panel lockdown before panel open"
                  value={formSkippedProcess}
                  onChange={e => setFormSkippedProcess(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs text-slate-805"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-slate-500 font-semibold">Who was responsible for enforcing it?</label>
                <input 
                  type="text" 
                  placeholder="e.g., Senior Maintenance Technician, Line 4 Lead"
                  value={formResponsiblePerson}
                  onChange={e => setFormResponsiblePerson(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs text-slate-805"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-slate-500 font-semibold">Why was it skipped? (Root Cause context)</label>
                <input 
                  type="text" 
                  placeholder="e.g., Production rush, lack of key storage"
                  value={formWhySkipped}
                  onChange={e => setFormWhySkipped(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs text-slate-805"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-slate-500 font-semibold">What hazard or near miss occurred as a result?</label>
                <input 
                  type="text" 
                  placeholder="e.g., Boiler thermal blow off, needle puncture"
                  value={formResultingHazard}
                  onChange={e => setFormResultingHazard(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs text-slate-805"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-slate-500 font-semibold">Could the incident have been prevented? What hardware/software is needed?</label>
              <textarea 
                rows={2}
                placeholder="Detail technical preventive locks, smart sensor limits, better safety signaling lights."
                value={formPreventable}
                onChange={e => setFormPreventable(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs text-slate-805"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t">
            <button 
              type="button" 
              onClick={() => setActiveSubTab('records')}
              className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
            >
              Cancel
            </button>
            <button 
              type="submit" 
              className="px-5 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl cursor-pointer shadow flex items-center gap-1.5"
            >
              {isAiAnalyzing ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Submission & Analyzing...
                </>
              ) : (
                <>
                  <CheckCircle className="w-4 h-4" /> Save Record & AI Analyze
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* RENDER TAB 3: Metrics & KPIs */}
      {activeSubTab === 'dashboard' && (
        <div className="space-y-6">
          
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-white border p-5 rounded-2xl shadow-sm text-left col-span-1">
              <span className="text-[10px] text-slate-400 font-mono font-black uppercase">Top Violated Procedures</span>
              <div className="mt-4 space-y-3">
                {topViolated.map(([sop, count], idx) => (
                  <div key={idx} className="bg-slate-50/50 p-2 border rounded-xl flex items-center justify-between text-xs font-medium">
                    <span className="truncate max-w-[150px] font-bold text-slate-800">{sop}</span>
                    <span className="px-2 py-0.5 bg-rose-50 text-rose-750 font-mono font-bold text-[10px] rounded border border-rose-100">
                      {count} times
                    </span>
                  </div>
                ))}
                {topViolated.length === 0 && (
                  <span className="text-xs text-slate-400">No procedures logged yet.</span>
                )}
              </div>
            </div>

            <div className="bg-white border p-5 rounded-2xl shadow-sm text-left col-span-2">
              <span className="text-[10px] text-slate-400 font-mono font-black uppercase block">Department-wise Breakdown</span>
              <div className="mt-4 grid grid-cols-2 gap-4">
                {Object.entries(deptCounts).map(([dept, count]) => (
                  <div key={dept} className="flex justify-between items-center text-xs font-semibold p-2.5 bg-slate-50/50 border rounded-xl">
                    <span>🏢 {dept}</span>
                    <span className="px-2 py-0.5 bg-slate-950 text-white font-bold font-mono text-[10px] rounded-md">
                      {count} violations
                    </span>
                  </div>
                ))}
                {Object.keys(deptCounts).length === 0 && (
                  <span className="text-xs text-slate-400 col-span-2 text-center p-8">No department violations registered.</span>
                )}
              </div>
            </div>

            <div className="bg-white border p-5 rounded-2xl shadow-sm text-left col-span-1">
              <span className="text-[10px] text-slate-400 font-mono font-black uppercase">Repeat Deviation Alerts</span>
              <div className="mt-4 space-y-3">
                {repeatViolationsList.map((rep, idx) => (
                  <div key={idx} className="bg-rose-50 border border-rose-100 p-2.5 rounded-xl space-y-1">
                    <div className="flex justify-between items-center text-xs font-display font-extrabold text-rose-900">
                      <span>{rep.dept} sector</span>
                      <span className="px-1.5 py-0.5 bg-rose-950 text-rose-300 text-[9px] rounded font-mono font-black uppercase animate-pulse">RECURRENT</span>
                    </div>
                    <p className="text-[10px] text-slate-650 leading-relaxed font-semibold">
                      "{rep.processName}" was bypassed <strong className="text-rose-600 underline font-black">{rep.count} times</strong>! High danger of future incidents.
                    </p>
                  </div>
                ))}
                {repeatViolationsList.length === 0 && (
                  <div className="p-8 text-center text-slate-400 text-xs">
                    <ShieldCheck className="w-8 h-8 text-emerald-500 mx-auto mb-1" strokeWidth={1.5} />
                    <strong>No Repeat Violations</strong>
                    <p className="text-[10px] text-slate-400">All standard processes are strictly single incidents or secure.</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Graphic Bar summary of audit levels */}
          <div className="bg-white border rounded-2xl p-6 text-left shadow-sm space-y-4">
            <h4 className="text-xs font-bold text-slate-800 uppercase font-mono tracking-wider border-b pb-2">
              🏭 Factory Floor Compliance Analysis
            </h4>

            <p className="text-xs text-slate-500 leading-relaxed font-medium">
              This intelligence graph illustrates standard procedure compliance health across key manufacturing clusters. Bypassing inspections and Lockout/Tagout are marked as extremely critical threats.
            </p>

            <div className="space-y-4 max-w-3xl">
              <div>
                <div className="flex justify-between items-center text-xs mb-1 font-semibold text-slate-700">
                  <span>Warehouse Compliance Level (Schedule strain)</span>
                  <span className="font-mono text-[10px] font-bold text-rose-600">65% Safe</span>
                </div>
                <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden border">
                  <div className="h-full bg-rose-500" style={{ width: '65%' }} />
                </div>
              </div>

              <div>
                <div className="flex justify-between items-center text-xs mb-1 font-semibold text-slate-700">
                  <span>Sewing & Packing Line compliance (Tactile fatigue)</span>
                  <span className="font-mono text-[10px] font-bold text-emerald-600">92% Safe</span>
                </div>
                <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden border">
                  <div className="h-full bg-emerald-500" style={{ width: '92%' }} />
                </div>
              </div>

              <div>
                <div className="flex justify-between items-center text-xs mb-1 font-semibold text-slate-700">
                  <span>Boiler & Generator Heavy Maintenance (Overconfidence)</span>
                  <span className="font-mono text-[10px] font-bold text-amber-600">78% Safe</span>
                </div>
                <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden border">
                  <div className="h-full bg-amber-500" style={{ width: '78%' }} />
                </div>
              </div>
            </div>
          </div>

        </div>
      )}

      {/* Deletion Confirmation Modal */}
      {deletionTarget && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-fade-in">
          <div className="bg-white border border-slate-150 text-left p-6 rounded-2xl max-w-md w-full shadow-2xl relative overflow-hidden space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-3 bg-red-50 text-red-600 rounded-xl">
                <AlertTriangle className="w-6 h-6 animate-pulse" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-display font-bold text-slate-900">Confirm Record Deletion</h3>
                <p className="text-xs text-slate-500">
                  Are you absolutely sure you want to permanently delete process deviation record <strong className="font-mono font-bold text-rose-600">{deletionTarget.id}</strong>? This action is irreversible.
                </p>
              </div>
            </div>

            <div className="bg-slate-50 border p-3.5 rounded-xl space-y-1 text-xs text-slate-700">
              <div className="flex justify-between">
                <span className="font-semibold text-slate-400">Process/SOP:</span>
                <span className="font-bold text-slate-900 truncate max-w-[200px]" title={deletionTarget.processName}>{deletionTarget.processName}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-semibold text-slate-400">Department:</span>
                <span className="font-bold text-slate-900">{deletionTarget.department}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-semibold text-slate-400">Violation Type:</span>
                <span className="font-bold text-slate-900 font-mono text-[10px]">{deletionTarget.violationType}</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeletionTarget(null)}
                className="px-4 py-2 hover:bg-slate-100 text-slate-700 transition-colors cursor-pointer rounded-xl text-xs font-semibold border border-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleDeleteConfirm}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 disabled:bg-red-400 text-white transition-colors cursor-pointer rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-red-500/15"
              >
                {isDeleting ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Deleting...
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" /> Yes, Delete Record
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
