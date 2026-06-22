import React, { useState, useEffect } from 'react';
import { 
  Database, Shield, AlertTriangle, HelpCircle, CheckCircle2, 
  Search, Filter, Download, FileSpreadsheet, FileText, FileDown,
  RefreshCw, TrendingUp, Calendar, User, Building, CircleDot, Info,
  X, Check, Lock, Edit2, Save, File, Clock, ChevronRight, Paperclip,
  UserCheck, AlertCircle, Trash, Plus, Send, BookOpen, CheckSquare,
  Activity, Sparkles
} from 'lucide-react';
import { SafetyRepositoryEntry, DEPARTMENTS, Ticket, NearMiss, BehavioralObservation, ProcessDeviation } from '../types';
import { doc, getDoc, collection, getDocs } from 'firebase/firestore';
import { db as firestore } from '../db/firebaseConfig';
import { saveToFirestore, db } from '../db/db';

interface SafetyDataRepositoryProps {
  safetyRepository: SafetyRepositoryEntry[];
  isSyncing?: boolean;
  onRefresh?: () => void;
  tickets?: Ticket[];
  nearMisses?: NearMiss[];
  observations?: BehavioralObservation[];
  processDeviations?: ProcessDeviation[];
  loggedInUser?: any;
}

export default function SafetyDataRepository({ 
  safetyRepository: rawSafetyRepository = [], 
  isSyncing = false, 
  onRefresh,
  tickets = [],
  nearMisses = [],
  observations = [],
  processDeviations = [],
  loggedInUser
}: SafetyDataRepositoryProps) {
  
  // Shadow and completely reconcile raw Repository entries to ensure absolute alignment
  const safetyRepository = React.useMemo(() => {
    let list = [...rawSafetyRepository];

    // 1. Resolve Hazard records explicitly from dynamic tickets (category === 'Safety Hazards')
    if (tickets && tickets.length > 0) {
      const hazardTickets = tickets.filter(t => t.category === 'Safety Hazards');
      const mappedHazards: SafetyRepositoryEntry[] = hazardTickets.map(t => ({
        id: t.id,
        recordType: 'Hazard',
        department: t.responsibleDept || t.reportingDept || 'Sewing',
        description: t.title || t.type || t.description || '',
        severity: t.riskLevel || 'Moderate',
        status: t.status || 'Open',
        date: t.createdAt || new Date().toISOString(),
        reporterName: (t.history && t.history.length > 0 && t.history[0]?.user) || t.uploadedBy || 'Operator',
        rawRecord: t,
        updatedAt: t.createdAt || new Date().toISOString()
      }));
      // Filter out raw Hazard records and inject the direct matched ones from live state
      list = list.filter(e => e.recordType !== 'Hazard').concat(mappedHazards);
    } else {
      // If we don't have tickets prop yet, clear or structure standard fallback
      list = list.filter(e => e.recordType !== 'Hazard');
    }

    // 2. Resolve Near Miss records explicitly from nearMisses state
    if (nearMisses && nearMisses.length > 0) {
      const mappedNearMisses: SafetyRepositoryEntry[] = nearMisses.map(nm => ({
        id: nm.id,
        recordType: 'Near Miss',
        department: nm.department || 'Store',
        description: nm.description || '',
        severity: nm.severity || 'Medium',
        status: nm.status || 'Open',
        date: nm.dateTime || new Date().toISOString(),
        reporterName: nm.reportedBy || 'Staff',
        rawRecord: nm,
        updatedAt: nm.dateTime || new Date().toISOString()
      }));
      list = list.filter(e => e.recordType !== 'Near Miss').concat(mappedNearMisses);
    }

    // 3. Resolve Behavioral Observation (BBS) records explicitly from observations state
    if (observations && observations.length > 0) {
      const mappedObs: SafetyRepositoryEntry[] = observations.map(o => ({
        id: o.id,
        recordType: 'Behavioral Observation',
        department: o.department || 'Store',
        description: o.description || o.category || '',
        severity: o.severity || 'Medium',
        status: 'Closed',
        date: o.timestamp || new Date().toISOString(),
        reporterName: o.observerName || 'Observer',
        rawRecord: o,
        updatedAt: o.timestamp || new Date().toISOString()
      }));
      list = list.filter(e => e.recordType !== 'Behavioral Observation').concat(mappedObs);
    }

    // 4. Resolve Process Deviation records explicitly from processDeviations state
    if (processDeviations && processDeviations.length > 0) {
      const mappedDeviations: SafetyRepositoryEntry[] = processDeviations.map(d => ({
        id: d.id,
        recordType: 'Process Deviation',
        department: d.department || 'Store',
        description: `Shortcut violation: ${d.processName || ''} - ${d.description || ''}`,
        severity: d.aiAnalysis?.riskSeverity || d.severity || 'Medium',
        status: d.status || 'Open',
        date: d.dateTime || new Date().toISOString(),
        reporterName: d.reportedBy || 'Staff',
        rawRecord: d,
        updatedAt: d.dateTime || new Date().toISOString()
      }));
      list = list.filter(e => e.recordType !== 'Process Deviation').concat(mappedDeviations);
    }

    // Sort combined reconciled repository list by date descending
    return list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [rawSafetyRepository, tickets, nearMisses, observations, processDeviations]);

  // Filtering states
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedType, setSelectedType] = useState('All');
  const [selectedDept, setSelectedDept] = useState('All');
  const [selectedSeverity, setSelectedSeverity] = useState('All');
  const [selectedStatus, setSelectedStatus] = useState('All');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [searchReporter, setSearchReporter] = useState('');

  // Local sync message
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  // --- HAZARD INFORMATION DRAWER/MODAL STATES ---
  const [selectedHazardId, setSelectedHazardId] = useState<string | null>(null);
  const [selectedHazardData, setSelectedHazardData] = useState<Ticket | null>(null);
  const [isDetailLoading, setIsDetailLoading] = useState<boolean>(false);
  const [isDetailEditMode, setIsDetailEditMode] = useState<boolean>(false);
  const [activeDetailTab, setActiveDetailTab] = useState<'overview' | 'actions' | 'workflow' | 'comments'>('overview');

  // --- ALTERNATIVE DETAILED STATES FOR OTHER SAFETY LOG ITEMS ---
  const [selectedRecordType, setSelectedRecordType] = useState<'Hazard' | 'Near Miss' | 'Behavioral Observation' | 'Process Deviation' | null>(null);
  const [selectedNearMissData, setSelectedNearMissData] = useState<NearMiss | null>(null);
  const [selectedObsData, setSelectedObsData] = useState<BehavioralObservation | null>(null);
  const [selectedDevData, setSelectedDevData] = useState<ProcessDeviation | null>(null);
  
  // Comment inputs
  const [internalCommentInput, setInternalCommentInput] = useState('');
  const [safetyNotesInput, setSafetyNotesInput] = useState('');
  const [managementRemarksInput, setManagementRemarksInput] = useState('');
  const [closureRemarksInput, setClosureRemarksInput] = useState('');

  // Editable fields form state
  const [editForm, setEditForm] = useState({
    title: '',
    description: '',
    location: '',
    responsibleDept: '',
    reportingDept: '',
    riskLevel: 'Moderate' as any,
    status: 'Open' as any,
    assignedTo: '',
    correctiveAction: '',
    preventiveAction: '',
    targetCompletionDate: '',
    currentEscalationOwnerName: '',
    currentEscalationRole: '',
  });

  // Toggles for approval indicators
  const [approvals, setApprovals] = useState({
    supervisorReview: false,
    supervisorDate: '',
    hodApproval: false,
    hodDate: '',
    safetyVerification: false,
    safetyDate: '',
    closureApproval: false,
    closureDate: '',
  });

  // Recurring Hazard state variables
  const [why1, setWhy1] = useState('');
  const [why2, setWhy2] = useState('');
  const [why3, setWhy3] = useState('');
  const [why4, setWhy4] = useState('');
  const [why5, setWhy5] = useState('');

  const [temporaryFix, setTemporaryFix] = useState('');
  const [permanentFix, setPermanentFix] = useState('');
  const [verificationDate, setVerificationDate] = useState('');
  const [effectivenessReview, setEffectivenessReview] = useState('');
  const [effectivenessStatus, setEffectivenessStatus] = useState<'Effective' | 'Ineffective' | 'Pending Review' | 'Awaiting Observation'>('Awaiting Observation');

  // Check authorization – Levels L3, L4, L5, L6 are authorized
  const userLevel = String(loggedInUser?.level || '').toUpperCase().trim();
  const isAuthorized = userLevel === 'L3' || userLevel === 'L4' || userLevel === 'L5' || userLevel === 'L6' || userLevel === '3' || userLevel === '4' || userLevel === '5' || userLevel === '6' || String(loggedInUser?.role || '').toLowerCase().includes('manager') || String(loggedInUser?.role || '').toLowerCase().includes('hod') || String(loggedInUser?.role || '').toLowerCase().includes('director') || String(loggedInUser?.role || '').toLowerCase().includes('admin');

  const handleOpenHazardDetails = async (hazardId: string) => {
    setSelectedHazardId(hazardId);
    setIsDetailLoading(true);
    setIsDetailEditMode(false);
    setActiveDetailTab('overview');

    try {
      const docRef = doc(firestore, 'tickets', hazardId);
      const docSnap = await getDoc(docRef);
      
      let ticketData: Ticket | null = null;
      if (docSnap.exists()) {
        ticketData = docSnap.data() as Ticket;
      } else {
        // Fallback search in raw records
        const localMatch = safetyRepository.find(e => e.id === hazardId);
        if (localMatch && localMatch.rawRecord) {
          ticketData = localMatch.rawRecord;
        }
      }

      if (ticketData) {
        setSelectedHazardData(ticketData);
        
        // Initialize form states
        setEditForm({
          title: ticketData.title || '',
          description: ticketData.description || '',
          location: ticketData.location || '',
          responsibleDept: ticketData.responsibleDept || '',
          reportingDept: ticketData.reportingDept || '',
          riskLevel: ticketData.riskLevel || 'Moderate',
          status: ticketData.status || 'Open',
          assignedTo: ticketData.assignedTo || '',
          correctiveAction: ticketData.correctiveAction || '',
          preventiveAction: ticketData.preventiveAction || '',
          targetCompletionDate: ticketData.targetCompletionDate ? ticketData.targetCompletionDate.slice(0, 10) : '',
          currentEscalationOwnerName: ticketData.currentEscalationOwnerName || '',
          currentEscalationRole: ticketData.currentEscalationRole || '',
        });

        // Initialize 5-Why contributing factors
        let w1 = '', w2 = '', w3 = '', w4 = '', w5 = '';
        if (ticketData.contributingFactors) {
          try {
            const parsed = JSON.parse(ticketData.contributingFactors);
            if (parsed && typeof parsed === 'object') {
              w1 = parsed.why1 || '';
              w2 = parsed.why2 || '';
              w3 = parsed.why3 || '';
              w4 = parsed.why4 || '';
              w5 = parsed.why5 || '';
            }
          } catch (e) {
            console.warn("Failed to parse contributing factors JSON:", e);
          }
        }
        setWhy1(w1);
        setWhy2(w2);
        setWhy3(w3);
        setWhy4(w4);
        setWhy5(w5);

        setTemporaryFix(ticketData.temporaryFix || '');
        setPermanentFix(ticketData.permanentFix || '');
        setVerificationDate(ticketData.verificationDate ? ticketData.verificationDate.slice(0, 10) : '');
        setEffectivenessReview(ticketData.effectivenessReview || '');
        setEffectivenessStatus(ticketData.effectivenessStatus || 'Awaiting Observation');

        // Initialize comment section inputs if present on ticket
        const existingComments = (ticketData as any).commentsSection || {};
        setInternalCommentInput(existingComments.internalComments || '');
        setSafetyNotesInput(existingComments.safetyTeamNotes || '');
        setManagementRemarksInput(existingComments.managementRemarks || '');
        setClosureRemarksInput(existingComments.closureRemarks || '');

        // Initialize approval checkboxes
        const existingApprovals = (ticketData as any).approvalsWorkflow || {};
        setApprovals({
          supervisorReview: !!existingApprovals.supervisorReview,
          supervisorDate: existingApprovals.supervisorDate || '',
          hodApproval: !!existingApprovals.hodApproval,
          hodDate: existingApprovals.hodDate || '',
          safetyVerification: !!existingApprovals.safetyVerification,
          safetyDate: existingApprovals.safetyDate || '',
          closureApproval: !!existingApprovals.closureApproval,
          closureDate: existingApprovals.closureDate || '',
        });

        // Trigger dynamic system audit logging
        db.addAuditLog({
          timestamp: new Date().toISOString(),
          hazardId: ticketData.id,
          userName: loggedInUser?.fullName || loggedInUser?.username || 'Operator',
          department: loggedInUser?.department || 'Production',
          role: loggedInUser?.role || 'Staff Representative',
          actionPerformed: 'Viewed Hazard Details',
          comments: `Viewed full hazard docket file ${ticketData.id}.`
        });
      }
    } catch (err) {
      console.error("Error loading hazard details:", err);
    } finally {
      setIsDetailLoading(false);
    }
  };

  const [rcSubmitSuccess, setRcSubmitSuccess] = useState<string | null>(null);
  const [rcSubmitError, setRcSubmitError] = useState<string | null>(null);

  const handleSaveRca = async () => {
    if (!selectedHazardData || !selectedHazardId) return;
    setIsDetailLoading(true);
    setRcSubmitSuccess(null);
    setRcSubmitError(null);
    try {
      const nowIso = new Date().toISOString();
      const serializedWhys = JSON.stringify({ why1, why2, why3, why4, why5 });
      const currentHistory = selectedHazardData.history || [];
      const newHistoryEvent = {
        timestamp: nowIso,
        action: 'Completed Root Cause Analysis (5-Why)',
        user: loggedInUser?.fullName || 'HSE Analyst',
        role: loggedInUser?.role || 'Safety Professional',
        details: 'Systematic 5-Why Analysis performed. Root Cause status advanced to [Root Cause Completed].'
      };

      const mergedTicket = {
        ...selectedHazardData,
        contributingFactors: serializedWhys,
        rootCauseStatus: 'Root Cause Completed' as const,
        history: [newHistoryEvent, ...currentHistory]
      };

      await saveToFirestore('tickets', selectedHazardId, mergedTicket);
      
      const localTix = JSON.parse(localStorage.getItem('s360_hazards') || '[]');
      const filtered = localTix.filter((t: any) => t.id !== selectedHazardId);
      filtered.unshift(mergedTicket);
      localStorage.setItem('s360_hazards', JSON.stringify(filtered));

      const localRepo = JSON.parse(localStorage.getItem('s360_safety_repository') || '[]');
      const filteredRepo = localRepo.filter((r: any) => r.id !== selectedHazardId);
      const matchedRepo = localRepo.find((r: any) => r.id === selectedHazardId) || {
        id: selectedHazardId,
        sourceId: selectedHazardId,
        recordType: 'Hazard' as const,
        department: mergedTicket.responsibleDept || mergedTicket.reportingDept || 'Sewing',
        severity: mergedTicket.riskLevel || 'Moderate',
        status: mergedTicket.status || 'Open',
        description: mergedTicket.description || mergedTicket.title || '',
        createdAt: mergedTicket.createdAt || nowIso,
        date: mergedTicket.createdAt || nowIso,
        reporterName: mergedTicket.reportedBy || 'Current User',
        updatedAt: nowIso
      };
      filteredRepo.unshift({
        ...matchedRepo,
        rawRecord: mergedTicket,
        updatedAt: nowIso
      });
      localStorage.setItem('s360_safety_repository', JSON.stringify(filteredRepo));

      if (onRefresh) onRefresh();

      setSelectedHazardData(mergedTicket);
      setRcSubmitSuccess('Root Cause Analysis (5-Why) Saved & Synchronized Successfully!');

      db.addAuditLog({
        timestamp: nowIso,
        hazardId: selectedHazardId,
        userName: loggedInUser?.fullName || 'HSE Specialist',
        department: loggedInUser?.department || 'Safety Directorate',
        role: loggedInUser?.role || 'Safety Coordinator',
        actionPerformed: 'Root Cause Analysis Completed',
        comments: `Submitted full 5-Why methodology log for repeat hazard cluster ID ${selectedHazardId}.`
      });

      window.dispatchEvent(new Event('storage'));
      setTimeout(() => setRcSubmitSuccess(null), 4000);
    } catch (err) {
      console.error(err);
      setRcSubmitError('Failed to save Root Cause Analysis.');
    } finally {
      setIsDetailLoading(false);
    }
  };

  const handleSaveCapa = async () => {
    if (!selectedHazardData || !selectedHazardId) return;
    setIsDetailLoading(true);
    setRcSubmitSuccess(null);
    setRcSubmitError(null);
    try {
      const nowIso = new Date().toISOString();
      const currentHistory = selectedHazardData.history || [];
      const newHistoryEvent = {
        timestamp: nowIso,
        action: 'Updated CAPA Tracking Properties',
        user: loggedInUser?.fullName || 'HSE Manager',
        role: loggedInUser?.role || 'Quality HSE Auditor',
        details: `Temporary fix: "${temporaryFix}", permanent fix: "${permanentFix}". Status updated to: ${effectivenessStatus}.`
      };

      const mergedTicket = {
        ...selectedHazardData,
        temporaryFix,
        permanentFix,
        verificationDate: verificationDate ? new Date(verificationDate).toISOString() : '',
        effectivenessReview,
        effectivenessStatus,
        history: [newHistoryEvent, ...currentHistory]
      };

      await saveToFirestore('tickets', selectedHazardId, mergedTicket);

      const localTix = JSON.parse(localStorage.getItem('s360_hazards') || '[]');
      const filtered = localTix.filter((t: any) => t.id !== selectedHazardId);
      filtered.unshift(mergedTicket);
      localStorage.setItem('s360_hazards', JSON.stringify(filtered));

      const localRepo = JSON.parse(localStorage.getItem('s360_safety_repository') || '[]');
      const filteredRepo = localRepo.filter((r: any) => r.id !== selectedHazardId);
      const matchedRepo = localRepo.find((r: any) => r.id === selectedHazardId) || {
        id: selectedHazardId,
        sourceId: selectedHazardId,
        recordType: 'Hazard' as const,
        department: mergedTicket.responsibleDept || mergedTicket.reportingDept || 'Sewing',
        severity: mergedTicket.riskLevel || 'Moderate',
        status: mergedTicket.status || 'Open',
        description: mergedTicket.description || mergedTicket.title || '',
        createdAt: mergedTicket.createdAt || nowIso,
        date: mergedTicket.createdAt || nowIso,
        reporterName: mergedTicket.reportedBy || 'Current User',
        updatedAt: nowIso
      };
      filteredRepo.unshift({
        ...matchedRepo,
        rawRecord: mergedTicket,
        updatedAt: nowIso
      });
      localStorage.setItem('s360_safety_repository', JSON.stringify(filteredRepo));

      if (onRefresh) onRefresh();

      setSelectedHazardData(mergedTicket);
      setRcSubmitSuccess('CAPA Tracking details updated successfully!');

      db.addAuditLog({
        timestamp: nowIso,
        hazardId: selectedHazardId,
        userName: loggedInUser?.fullName || 'HSE Auditor',
        department: loggedInUser?.department || 'Safety Dept',
        role: loggedInUser?.role || 'HSE Manager',
        actionPerformed: 'CAPA Trackers Updated',
        comments: `Updated Temporary/Permanent correctives and set Effectiveness Check Status to ${effectivenessStatus} in ${selectedHazardId}.`
      });

      window.dispatchEvent(new Event('storage'));
      setTimeout(() => setRcSubmitSuccess(null), 4000);
    } catch (err) {
      console.error(err);
      setRcSubmitError('Failed to save CAPA.');
    } finally {
      setIsDetailLoading(false);
    }
  };

  const handleOpenRecordDetails = (item: SafetyRepositoryEntry) => {
    setSelectedRecordType(item.recordType);
    setSelectedHazardId(item.id); // Re-use for drawer toggle / backdrop
    setIsDetailLoading(false);

    if (item.recordType === 'Hazard') {
      handleOpenHazardDetails(item.id);
    } else if (item.recordType === 'Near Miss') {
      setSelectedNearMissData(item.rawRecord || null);
      setSelectedHazardData(null);
      db.addAuditLog({
        timestamp: new Date().toISOString(),
        hazardId: item.id,
        userName: loggedInUser?.fullName || loggedInUser?.username || 'Operator',
        department: loggedInUser?.department || 'Production',
        role: loggedInUser?.role || 'Staff Representative',
        actionPerformed: 'Viewed Near Miss Details',
        comments: `Viewed full near miss docket file ${item.id}.`
      });
    } else if (item.recordType === 'Behavioral Observation') {
      setSelectedObsData(item.rawRecord || null);
      setSelectedHazardData(null);
      db.addAuditLog({
        timestamp: new Date().toISOString(),
        hazardId: item.id,
        userName: loggedInUser?.fullName || loggedInUser?.username || 'Operator',
        department: loggedInUser?.department || 'Production',
        role: loggedInUser?.role || 'Staff Representative',
        actionPerformed: 'Viewed BBS Observation Details',
        comments: `Viewed full BBS Observation docket file ${item.id}.`
      });
    } else if (item.recordType === 'Process Deviation') {
      setSelectedDevData(item.rawRecord || null);
      setSelectedHazardData(null);
      db.addAuditLog({
        timestamp: new Date().toISOString(),
        hazardId: item.id,
        userName: loggedInUser?.fullName || loggedInUser?.username || 'Operator',
        department: loggedInUser?.department || 'Production',
        role: loggedInUser?.role || 'Staff Representative',
        actionPerformed: 'Viewed Process Deviation Details',
        comments: `Viewed full process deviation docket file ${item.id}.`
      });
    }
  };

  const handleCloseDetailDrawer = () => {
    setSelectedHazardId(null);
    setSelectedHazardData(null);
    setSelectedRecordType(null);
    setSelectedNearMissData(null);
    setSelectedObsData(null);
    setSelectedDevData(null);
    setIsDetailEditMode(false);
  };

  const handleSaveHazardEdits = async () => {
    if (!selectedHazardData) return;
    setIsDetailLoading(true);

    try {
      const nowIso = new Date().toISOString();
      const newHistoryEvent = {
        timestamp: nowIso,
        action: 'Dossier Modified',
        user: loggedInUser?.fullName || loggedInUser?.username || 'Authorized Officer',
        role: loggedInUser?.role || 'Safety Coordinator',
        details: `Updated general specifications and corrective workflows. State transitioned to: ${editForm.status}.`
      };

      const updatedHistory = [newHistoryEvent, ...(selectedHazardData.history || [])];

      const mergedTicket: Ticket = {
        ...selectedHazardData,
        title: editForm.title,
        description: editForm.description,
        location: editForm.location,
        responsibleDept: editForm.responsibleDept,
        reportingDept: editForm.reportingDept,
        riskLevel: editForm.riskLevel,
        status: editForm.status,
        assignedTo: editForm.assignedTo,
        correctiveAction: editForm.correctiveAction,
        preventiveAction: editForm.preventiveAction,
        targetCompletionDate: editForm.targetCompletionDate ? new Date(editForm.targetCompletionDate).toISOString() : selectedHazardData.targetCompletionDate,
        currentEscalationOwnerName: editForm.currentEscalationOwnerName,
        currentEscalationRole: editForm.currentEscalationRole,
        history: updatedHistory,
        // Preserve or set any comments input values
        commentsSection: {
          internalComments: internalCommentInput,
          safetyTeamNotes: safetyNotesInput,
          managementRemarks: managementRemarksInput,
          closureRemarks: closureRemarksInput,
        },
        approvalsWorkflow: approvals,
      } as any;

      if (editForm.status === 'Closed' && !mergedTicket.closureDate) {
        mergedTicket.closureDate = nowIso;
      }

      await saveToFirestore('tickets', selectedHazardId!, mergedTicket);
      setSelectedHazardData(mergedTicket);
      setIsDetailEditMode(false);

      db.addAuditLog({
        timestamp: nowIso,
        hazardId: selectedHazardId!,
        userName: loggedInUser?.fullName || loggedInUser?.username || 'Operator',
        department: loggedInUser?.department || 'Production',
        role: loggedInUser?.role || 'Staff Representative',
        actionPerformed: 'Modified Hazard Dossier',
        comments: `Saved edits, severity/risk level, corrective action, and workflow variables to ${selectedHazardId}.`
      });
    } catch (err) {
      console.error("Failed to persist hazard changes:", err);
    } finally {
      setIsDetailLoading(false);
    }
  };

  const handleCommentInputSubmit = async (commentCategory: 'internal' | 'safety' | 'management' | 'closure') => {
    if (!selectedHazardData) return;
    
    let inputValue = '';
    if (commentCategory === 'internal') inputValue = internalCommentInput;
    else if (commentCategory === 'safety') inputValue = safetyNotesInput;
    else if (commentCategory === 'management') inputValue = managementRemarksInput;
    else if (commentCategory === 'closure') inputValue = closureRemarksInput;

    if (!inputValue.trim()) return;

    setIsDetailLoading(true);

    try {
      const nowIso = new Date().toISOString();
      const categoryLabel = commentCategory === 'internal' ? 'Internal Comment' :
                            commentCategory === 'safety' ? 'Safety Board notes' :
                            commentCategory === 'management' ? 'Management remarks' : 'Closure review';

      const commentEvent = {
        timestamp: nowIso,
        action: 'Comment added',
        user: loggedInUser?.fullName || loggedInUser?.username || 'Expert Desk',
        role: loggedInUser?.role || 'Auditor',
        details: `[${categoryLabel}] ${inputValue.trim()}`
      };

      const updatedHistory = [commentEvent, ...(selectedHazardData.history || [])];

      const currentComments = (selectedHazardData as any).commentsSection || {};
      const updatedCommentsSec = {
        ...currentComments,
        internalComments: commentCategory === 'internal' ? inputValue : currentComments.internalComments,
        safetyTeamNotes: commentCategory === 'safety' ? inputValue : currentComments.safetyTeamNotes,
        managementRemarks: commentCategory === 'management' ? inputValue : currentComments.managementRemarks,
        closureRemarks: commentCategory === 'closure' ? inputValue : currentComments.closureRemarks,
      };

      const mergedTicket = {
        ...selectedHazardData,
        history: updatedHistory,
        commentsSection: updatedCommentsSec,
      };

      await saveToFirestore('tickets', selectedHazardId!, mergedTicket);
      setSelectedHazardData(mergedTicket as any);

      // Clean comment state input
      if (commentCategory === 'internal') setInternalCommentInput('');
      else if (commentCategory === 'safety') setSafetyNotesInput('');
      else if (commentCategory === 'management') setManagementRemarksInput('');
      else if (commentCategory === 'closure') setClosureRemarksInput('');

      db.addAuditLog({
        timestamp: nowIso,
        hazardId: selectedHazardId!,
        userName: loggedInUser?.fullName || loggedInUser?.username || 'Operator',
        department: loggedInUser?.department || 'Production',
        role: loggedInUser?.role || 'Staff Representative',
        actionPerformed: `Comment Posted`,
        comments: `Added note: "${inputValue.slice(0, 35)}..." inside ${categoryLabel} workspace.`
      });
    } catch (err) {
      console.error("Failed to post comment:", err);
    } finally {
      setIsDetailLoading(false);
    }
  };

  const handleToggleSpecificApproval = async (step: 'supervisorReview' | 'hodApproval' | 'safetyVerification' | 'closureApproval') => {
    if (!selectedHazardData) return;
    // Read-only check
    if (!isAuthorized) return;

    const nowIso = new Date().toISOString();
    const updatedApprovals = {
      ...approvals,
      [step]: !approvals[step],
      [`${step}Date`]: !approvals[step] ? nowIso : '',
    };

    setApprovals(updatedApprovals as any);

    const stepLabel = step === 'supervisorReview' ? 'Supervisor Review Signed' :
                      step === 'hodApproval' ? 'HOD Approval Authorised' :
                      step === 'safetyVerification' ? 'Safety Team Final Verification Verified' : 'Closure Approved';

    const approvalHistoryEvent = {
      timestamp: nowIso,
      action: !approvals[step] ? 'Milestone Approved' : 'Milestone Revoked',
      user: loggedInUser?.fullName || loggedInUser?.username || 'Auditing Desk',
      role: loggedInUser?.role || 'Manager',
      details: `${stepLabel} by ${loggedInUser?.fullName || 'Manager'}.`
    };

    const updatedHistory = [approvalHistoryEvent, ...(selectedHazardData.history || [])];

    const mergedTicket = {
      ...selectedHazardData,
      history: updatedHistory,
      approvalsWorkflow: updatedApprovals,
    };

    try {
      await saveToFirestore('tickets', selectedHazardId!, mergedTicket);
      setSelectedHazardData(mergedTicket as any);

      db.addAuditLog({
        timestamp: nowIso,
        hazardId: selectedHazardId!,
        userName: loggedInUser?.fullName || loggedInUser?.username || 'Authority',
        department: loggedInUser?.department || 'Management',
        role: loggedInUser?.role || 'Auditor',
        actionPerformed: !approvals[step] ? 'Approved Milestone' : 'Revoked Milestone',
        comments: `${stepLabel} milestone status modded for ticket ${selectedHazardId}`
      });
    } catch (err) {
      console.error("Error setting approval toggle:", err);
    }
  };

  // Stats Counters
  const totalRecords = safetyRepository.length;
  const hazardRecords = safetyRepository.filter(e => e.recordType === 'Hazard').length;
  const nearMissRecords = safetyRepository.filter(e => e.recordType === 'Near Miss').length;
  const bbsRecords = safetyRepository.filter(e => e.recordType === 'Behavioral Observation').length;
  const deviationRecords = safetyRepository.filter(e => e.recordType === 'Process Deviation').length;
  
  const criticalRecords = safetyRepository.filter(e => 
    (e.severity || '').toLowerCase() === 'critical' || (e.severity || '').toLowerCase() === 'high' || (e.severity || '').toLowerCase() === 'major'
  ).length;

  const openRecords = safetyRepository.filter(e => 
    (e.status || '').toLowerCase() !== 'closed' && (e.status || '').toLowerCase() !== 'completed'
  ).length;

  const closedRecords = safetyRepository.filter(e => 
    (e.status || '').toLowerCase() === 'closed' || (e.status || '').toLowerCase() === 'completed'
  ).length;

  // Filtered Records
  const filteredRecords = safetyRepository.filter(record => {
    // 1. Search Query
    const query = (searchTerm || '').toLowerCase().trim();
    if (query) {
      const matchId = (record.id || '').toLowerCase().includes(query);
      const matchDept = (record.department || '').toLowerCase().includes(query);
      const matchDesc = (record.description || '').toLowerCase().includes(query);
      const matchReporter = (record.reporterName || '').toLowerCase().includes(query);
      if (!matchId && !matchDept && !matchDesc && !matchReporter) {
        return false;
      }
    }

    // 2. Record Type
    if (selectedType !== 'All' && record.recordType !== selectedType) {
      return false;
    }

    // 3. Department
    if (selectedDept !== 'All' && record.department !== selectedDept) {
      return false;
    }

    // 4. Severity
    if (selectedSeverity !== 'All') {
      const recSev = (record.severity || '').toLowerCase();
      const selSev = selectedSeverity.toLowerCase();
      
      if (selSev === 'critical' && recSev !== 'critical') return false;
      if (selSev === 'high' && recSev !== 'high' && recSev !== 'major') return false;
      if (selSev === 'moderate' && recSev !== 'moderate' && recSev !== 'medium') return false;
      if (selSev === 'low' && recSev !== 'low' && recSev !== 'minor') return false;
    }

    // 5. Status
    if (selectedStatus !== 'All') {
      const recStat = (record.status || '').toLowerCase();
      const selStat = selectedStatus.toLowerCase();
      if (selStat === 'open' && (recStat === 'closed' || recStat === 'completed')) return false;
      if (selStat === 'closed' && recStat !== 'closed' && recStat !== 'completed') return false;
      if (selStat === 'under review' && recStat !== 'under review') return false;
      if (selStat === 'in progress' && recStat !== 'in progress') return false;
    }

    // 6. Date Range
    if (startDate) {
      const recDate = new Date(record.date);
      const sDate = new Date(startDate);
      if (recDate < sDate) return false;
    }
    if (endDate) {
      const recDate = new Date(record.date);
      // set to end of the day
      const eDate = new Date(endDate);
      eDate.setHours(23, 59, 59, 999);
      if (recDate > eDate) return false;
    }

    // 7. Reporter Name Search
    if (searchReporter.trim()) {
      const repQuery = searchReporter.toLowerCase().trim();
      if (!(record.reporterName || '').toLowerCase().includes(repQuery)) {
        return false;
      }
    }

    return true;
  });

  // Department Table Data
  const departmentStats = DEPARTMENTS.map(deptName => {
    const deptRecords = safetyRepository.filter(r => (r.department || '').toLowerCase() === deptName.toLowerCase());
    const hazards = deptRecords.filter(r => r.recordType === 'Hazard').length;
    const nearMisses = deptRecords.filter(r => r.recordType === 'Near Miss').length;
    const bbs = deptRecords.filter(r => r.recordType === 'Behavioral Observation').length;
    
    const criticalIssues = deptRecords.filter(r => 
      (r.severity || '').toLowerCase() === 'critical' || (r.severity || '').toLowerCase() === 'high' || (r.severity || '').toLowerCase() === 'major'
    ).length;

    // Calculate a dynamic risk score from repository data
    // Weighted formula: hazards load (3 * open_hazards + 1 * closed), near misses (2.5 * nm), bbs (1.5 * unsafe bbs)
    const openHazardsCount = deptRecords.filter(r => r.recordType === 'Hazard' && (r.status || '').toLowerCase() !== 'closed').length;
    const closedHazardsCount = deptRecords.filter(r => r.recordType === 'Hazard' && (r.status || '').toLowerCase() === 'closed').length;
    
    let scoreBase = (openHazardsCount * 25) + (closedHazardsCount * 5) + (nearMisses * 15) + (bbs * 8);
    let finalRiskScore = Math.min(100, Math.max(12, Math.round(scoreBase / Math.max(1, deptRecords.length / 2))));
    if (deptRecords.length === 0) finalRiskScore = 0;

    return {
      name: deptName,
      hazards,
      nearMisses,
      bbs,
      criticalIssues,
      riskScore: finalRiskScore
    };
  });

  // Client-side Exporters
  const triggerExport = (format: 'CSV' | 'XLSX' | 'PDF', filterType: 'Hazard' | 'Near Miss' | 'Behavioral Observation' | 'All') => {
    // Filter rows based on type
    const exportRows = safetyRepository.filter(r => filterType === 'All' || r.recordType === filterType);
    
    if (exportRows.length === 0) {
      setExportMessage(`⚠️ No records found for type "${filterType}" to export.`);
      setTimeout(() => setExportMessage(null), 3000);
      return;
    }

    if (format === 'CSV') {
      const csvHeaders = ['Record ID', 'Record Type', 'Department', 'Description', 'Severity', 'Status', 'Date', 'Reporter Name'];
      const csvRows = exportRows.map(r => [
        `"${r.id}"`,
        `"${r.recordType}"`,
        `"${r.department}"`,
        `"${r.description.replace(/"/g, '""')}"`,
        `"${r.severity}"`,
        `"${r.status}"`,
        `"${new Date(r.date).toLocaleDateString()}"`,
        `"${r.reporterName.replace(/"/g, '""')}"`
      ]);
      const csvContent = "data:text/csv;charset=utf-8," 
        + [csvHeaders.join(','), ...csvRows.map(row => row.join(','))].join('\n');
      
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement("a");
      link.setAttribute("href", encodedUri);
      link.setAttribute("download", `SafetyRepository_${filterType.replace(/\s+/g, '_')}_Export_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setExportMessage(`✅ Successfully exported ${exportRows.length} safety logs in CSV format.`);
      setTimeout(() => setExportMessage(null), 4000);

    } else if (format === 'XLSX') {
      // Build Excel XML spreadsheet format
      let excelXml = `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet" xmlns:html="http://www.w3.org/TR/REC-html40">`;
      excelXml += `<Styles><Style ss:ID="Header"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#E45B0C" ss:Pattern="Solid"/></Style></Styles>`;
      excelXml += `<Worksheet ss:Name="Safety Records"><Table>`;
      
      // Headers
      excelXml += `<Row>`;
      ['Record ID', 'Record Type', 'Department', 'Description', 'Severity', 'Status', 'Date', 'Reporter Name'].forEach(h => {
        excelXml += `<Cell ss:StyleID="Header"><Data ss:Type="String">${h}</Data></Cell>`;
      });
      excelXml += `</Row>`;

      // Data Rows
      exportRows.forEach(r => {
        excelXml += `<Row>`;
        excelXml += `<Cell><Data ss:Type="String">${r.id}</Data></Cell>`;
        excelXml += `<Cell><Data ss:Type="String">${r.recordType}</Data></Cell>`;
        excelXml += `<Cell><Data ss:Type="String">${r.department}</Data></Cell>`;
        excelXml += `<Cell><Data ss:Type="String">${r.description}</Data></Cell>`;
        excelXml += `<Cell><Data ss:Type="String">${r.severity}</Data></Cell>`;
        excelXml += `<Cell><Data ss:Type="String">${r.status}</Data></Cell>`;
        excelXml += `<Cell><Data ss:Type="String">${new Date(r.date).toLocaleDateString()}</Data></Cell>`;
        excelXml += `<Cell><Data ss:Type="String">${r.reporterName}</Data></Cell>`;
        excelXml += `</Row>`;
      });

      excelXml += `</Table></Worksheet></Workbook>`;
      
      const blob = new Blob([excelXml], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const uri = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", uri);
      link.setAttribute("download", `SafetyRepository_${filterType.replace(/\s+/g, '_')}_Export_${new Date().toISOString().slice(0, 10)}.xlsx`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setExportMessage(`✅ Successfully generated and exported ${exportRows.length} safety logs as Excel Spreadsheet (.xlsx).`);
      setTimeout(() => setExportMessage(null), 4000);

    } else if (format === 'PDF') {
      // Build a clean, styled print frame containing the safety logs table
      const printWindow = window.open('', '_blank');
      if (!printWindow) {
        setExportMessage(`⚠️ Popup blocker is active. Please allow popups to export PDF.`);
        setTimeout(() => setExportMessage(null), 4000);
        return;
      }

      const reportHtml = `
        <html>
          <head>
            <title>Central Safety Data Repository Summary - ${filterType} Records</title>
            <style>
              body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; padding: 30px; color: #1e293b; }
              h1 { font-size: 24px; color: #ea580c; border-bottom: 2px solid #f97316; padding-bottom: 10px; margin-bottom: 5px; }
              .meta { font-size: 11px; font-family: monospace; color: #64748b; margin-bottom: 30px; }
              .summary-grid { display: grid; grid-template-cols: repeat(4, 1fr); gap: 15px; margin-bottom: 30px; }
              .stat-card { border: 1px solid #e2e8f0; padding: 15px; border-radius: 8px; background-color: #f8fafc; }
              .stat-val { font-size: 20px; font-weight: bold; color: #0f172a; margin-top: 5px; }
              .stat-lbl { font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: bold; }
              table { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 12px; }
              th, td { border: 1px solid #cbd5e1; padding: 10px 8px; text-align: left; }
              th { background-color: #f1f5f9; font-weight: bold; color: #334155; }
              tr:nth-child(even) { background-color: #f8fafc; }
              .badge { display: inline-block; padding: 2px 6px; font-size: 10px; font-weight: bold; border-radius: 4px; text-transform: uppercase; }
              .badge-critical { background-color: #fecaca; color: #991b1b; }
              .badge-high { background-color: #ffedd5; color: #c2410c; }
              .badge-moderate { background-color: #fef08a; color: #854d0e; }
              .badge-low { background-color: #dcfce7; color: #166534; }
              @media print {
                button { display: none; }
                body { padding: 10px; }
              }
            </style>
          </head>
          <body>
            <h1>CENTRAL SAFETY DATA REPOSITORY REPORT</h1>
            <div class="meta">EXPORT SCOPE: ${filterType.toUpperCase()} | GENERATED ON: ${new Date().toLocaleString()} | SOURCE: FIRESTORE INSTANCE</div>
            
            <div class="summary-grid">
              <div class="stat-card">
                <div class="stat-lbl">Total Records Selected</div>
                <div class="stat-val">${exportRows.length}</div>
              </div>
              <div class="stat-card">
                <div class="stat-lbl">Hazards Included</div>
                <div class="stat-val">${exportRows.filter(r => r.recordType === 'Hazard').length}</div>
              </div>
              <div class="stat-card">
                <div class="stat-lbl">Near Misses Included</div>
                <div class="stat-val">${exportRows.filter(r => r.recordType === 'Near Miss').length}</div>
              </div>
              <div class="stat-card">
                <div class="stat-lbl">BBS Observations</div>
                <div class="stat-val">${exportRows.filter(r => r.recordType === 'Behavioral Observation').length}</div>
              </div>
            </div>

            <table>
              <thead>
                <tr>
                  <th style="width: 10%;">ID</th>
                  <th style="width: 15%;">Type</th>
                  <th style="width: 15%;">Department</th>
                  <th style="width: 30%;">Description</th>
                  <th style="width: 10%;">Severity</th>
                  <th style="width: 10%;">Status</th>
                  <th style="width: 10%;">Date</th>
                </tr>
              </thead>
              <tbody>
                ${exportRows.map(r => `
                  <tr>
                    <td><strong>${r.id}</strong></td>
                    <td>${r.recordType}</td>
                    <td>${r.department}</td>
                    <td>${r.description}</td>
                    <td><span class="badge badge-${(r.severity || '').toLowerCase()}">${r.severity}</span></td>
                    <td><span style="font-weight: 500">${r.status}</span></td>
                    <td>${new Date(r.date).toLocaleDateString()}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>

            <div style="margin-top: 40px; font-size: 10px; color: #94a3b8; text-align: center; border-top: 1px dashed #cbd5e1; padding-top: 15px;">
              Confidential - For Apparel safety monitoring internal deployment only. Signed by Safety Director of Factory Management.
            </div>

            <script>
              window.onload = function() {
                window.print();
              }
            </script>
          </body>
        </html>
      `;

      printWindow.document.write(reportHtml);
      printWindow.document.close();
      setExportMessage(`✅ Successfully triggered PDF generation print engine for ${exportRows.length} entries.`);
      setTimeout(() => setExportMessage(null), 4000);
    }
  };

  return (
    <div className="space-y-6 text-left animate-fade-in font-sans">
      
      {/* Upper Module Info Header */}
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl text-white relative overflow-hidden flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="absolute -right-24 -bottom-24 w-72 h-72 rounded-full bg-orange-500/10 blur-3xl pointer-events-none" />
        
        <div className="space-y-1.5 relative z-10">
          <div className="flex items-center gap-2">
            <span className="bg-orange-500/10 p-1.5 rounded-xl border border-orange-500/20 text-orange-400">
              <Database className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-lg font-display font-bold text-white tracking-tight">Central Safety Data Repository</h2>
              <p className="text-xs text-slate-400">
                Primary Master Source database consolidating Hazard Reports, Near Misses, and Behavioral Observations.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto relative z-10">
          {onRefresh && (
            <button 
              onClick={onRefresh}
              disabled={isSyncing}
              className="px-3 py-1.5 bg-slate-900 border border-slate-800 hover:border-slate-700 disabled:opacity-55 text-slate-300 text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer shadow transition-all"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} /> 
              {isSyncing ? 'Synchronizing Firestore...' : 'Sync Central DB'}
            </button>
          )}
          <span className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[10px] font-mono px-2 py-1 rounded-md uppercase font-bold tracking-wider">
            ● Firestore Connected
          </span>
        </div>
      </div>

      {exportMessage && (
        <div className="p-3 bg-amber-50 border border-amber-200 text-xs text-amber-800 rounded-xl flex items-center gap-2 font-mono">
          <Info className="w-4 h-4 text-amber-500 shrink-0" />
          <span>{exportMessage}</span>
        </div>
      )}

      {/* Repo Health Scoring Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3.5">
        
        <div className="bg-white border border-slate-200 p-4 rounded-2xl relative overflow-hidden flex flex-col justify-between h-[105px] shadow-sm">
          <div className="text-slate-500 text-[10px] font-mono uppercase font-bold tracking-wider flex items-center justify-between">
            <span>Total Safety Records</span>
            <Database className="w-3.5 h-3.5 text-orange-500" />
          </div>
          <div className="space-y-0.5">
            <div className="text-[28px] font-black text-slate-900 leading-none tracking-tight">{totalRecords}</div>
            <div className="text-[9px] text-slate-400">Accumulated Master Entries</div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 p-4 rounded-2xl relative overflow-hidden flex flex-col justify-between h-[105px] shadow-sm">
          <div className="text-slate-500 text-[10px] font-mono uppercase font-bold tracking-wider flex items-center justify-between">
            <span>Hazard Records</span>
            <Shield className="w-3.5 h-3.5 text-amber-500" />
          </div>
          <div className="space-y-0.5">
            <div className="text-[28px] font-black text-amber-600 leading-none tracking-tight">{hazardRecords}</div>
            <div className="text-[9px] text-slate-400">Industrial & Quality Tickets</div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 p-4 rounded-2xl relative overflow-hidden flex flex-col justify-between h-[105px] shadow-sm">
          <div className="text-slate-500 text-[10px] font-mono uppercase font-bold tracking-wider flex items-center justify-between">
            <span>Near Miss Records</span>
            <AlertTriangle className="w-3.5 h-3.5 text-orange-500" />
          </div>
          <div className="space-y-0.5">
            <div className="text-[28px] font-black text-orange-500 leading-none tracking-tight">{nearMissRecords}</div>
            <div className="text-[9px] text-slate-400">Prevented Incident Alerts</div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 p-4 rounded-2xl relative overflow-hidden flex flex-col justify-between h-[105px] shadow-sm">
          <div className="text-slate-500 text-[10px] font-mono uppercase font-bold tracking-wider flex items-center justify-between">
            <span>Behavioral (BBS)</span>
            <HelpCircle className="w-3.5 h-3.5 text-blue-500" />
          </div>
          <div className="space-y-0.5">
            <div className="text-[28px] font-black text-blue-600 leading-none tracking-tight">{bbsRecords}</div>
            <div className="text-[9px] text-slate-400">Industrial Safety Audits</div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 p-4 rounded-2xl relative overflow-hidden flex flex-col justify-between h-[105px] shadow-sm">
          <div className="text-slate-500 text-[10px] font-mono uppercase font-bold tracking-wider flex items-center justify-between">
            <span>Deviations</span>
            <RefreshCw className="w-3.5 h-3.5 text-indigo-550 text-indigo-500 font-bold" />
          </div>
          <div className="space-y-0.5">
            <div className="text-[28px] font-black text-indigo-600 leading-none tracking-tight">{deviationRecords}</div>
            <div className="text-[9px] text-slate-400">Procedure bypass bypasses</div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 p-4 rounded-2xl relative overflow-hidden flex flex-col justify-between h-[105px] shadow-sm">
          <div className="text-slate-500 text-[10px] font-mono uppercase font-bold tracking-wider flex items-center justify-between">
            <span>Critical Records</span>
            <span className="w-2.5 h-2.5 bg-red-600 rounded-full animate-ping" />
          </div>
          <div className="space-y-0.5">
            <div className="text-[28px] font-black text-red-600 leading-none tracking-tight">{criticalRecords}</div>
            <div className="text-[9px] text-slate-400">High Risk Active Hazards</div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 p-4 rounded-2xl relative overflow-hidden flex flex-col justify-between h-[105px] shadow-sm">
          <div className="text-slate-500 text-[10px] font-mono uppercase font-bold tracking-wider flex items-center justify-between">
            <span>Open Records</span>
            <CircleDot className="w-3.5 h-3.5 text-orange-400" />
          </div>
          <div className="space-y-0.5">
            <div className="text-[28px] font-black text-orange-600 leading-none tracking-tight">{openRecords}</div>
            <div className="text-[9px] text-slate-400">Awaiting Closure / Action</div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 p-4 rounded-2xl relative overflow-hidden flex flex-col justify-between h-[105px] shadow-sm">
          <div className="text-slate-500 text-[10px] font-mono uppercase font-bold tracking-wider flex items-center justify-between">
            <span>Closed Records</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
          </div>
          <div className="space-y-0.5">
            <div className="text-[28px] font-black text-emerald-600 leading-none tracking-tight">{closedRecords}</div>
            <div className="text-[9px] text-slate-400">Approved Remediated Logs</div>
          </div>
        </div>

      </div>

      {/* Grid of Main Filters & Record Search */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        
        {/* Left Hand: Detailed Filters Column */}
        <div className="lg:col-span-1 bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase text-slate-500 border-b border-slate-100 pb-2.5">
            <Filter className="w-3.5 h-3.5 text-orange-500" />
            <span>Search & Filter Console</span>
          </div>

          <div className="space-y-3.5">
            {/* Search Term */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-mono font-bold text-slate-400 uppercase">Search Records</label>
              <div className="relative">
                <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="ID, Dept, desc, reporter..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full bg-white border border-slate-200 focus:border-orange-500 rounded-xl pl-8.5 pr-3 py-1.8 text-xs text-slate-800 placeholder:text-slate-400 outline-none transition-all"
                />
              </div>
            </div>

            {/* Record Type select */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-mono font-bold text-slate-400 uppercase">Record Type</label>
              <select
                value={selectedType}
                onChange={(e) => setSelectedType(e.target.value)}
                className="w-full bg-white border border-slate-200 text-xs text-slate-800 rounded-xl p-2.5 outline-none focus:border-orange-500"
              >
                <option value="All">All Types</option>
                <option value="Hazard">Hazard Reports</option>
                <option value="Near Miss">Near Miss Reports</option>
                <option value="Behavioral Observation">Behavioral Observations</option>
                <option value="Process Deviation">Process Deviations</option>
              </select>
            </div>

            {/* Department select */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-mono font-bold text-slate-400 uppercase">Department</label>
              <select
                value={selectedDept}
                onChange={(e) => setSelectedDept(e.target.value)}
                className="w-full bg-white border border-slate-200 text-xs text-slate-800 rounded-xl p-2.5 outline-none focus:border-orange-500"
              >
                <option value="All">All Departments</option>
                {DEPARTMENTS.map(dept => (
                  <option key={dept} value={dept}>{dept}</option>
                ))}
              </select>
            </div>

            {/* Severity select */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-mono font-bold text-slate-400 uppercase">Severity</label>
              <select
                value={selectedSeverity}
                onChange={(e) => setSelectedSeverity(e.target.value)}
                className="w-full bg-white border border-slate-200 text-xs text-slate-800 rounded-xl p-2.5 outline-none focus:border-orange-500"
              >
                <option value="All">All Severities</option>
                <option value="Critical">Critical</option>
                <option value="High">High / Major</option>
                <option value="Moderate">Moderate / Medium</option>
                <option value="Low">Low / Minor</option>
              </select>
            </div>

            {/* Status select */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-mono font-bold text-slate-400 uppercase">Status</label>
              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="w-full bg-white border border-slate-200 text-xs text-slate-800 rounded-xl p-2.5 outline-none focus:border-orange-500"
              >
                <option value="All">All Statuses</option>
                <option value="Open">Active / Open</option>
                <option value="In Progress">In Progress</option>
                <option value="Under Review">Under Review</option>
                <option value="Closed">Closed / Remedied</option>
              </select>
            </div>

            {/* Reporter name filter */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-mono font-bold text-slate-400 uppercase">Reporter Name</label>
              <div className="relative">
                <User className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Karan Mehra, Rajesh..."
                  value={searchReporter}
                  onChange={(e) => setSearchReporter(e.target.value)}
                  className="w-full bg-white border border-slate-200 focus:border-orange-500 rounded-xl pl-8.5 pr-3 py-1.8 text-xs text-slate-800 placeholder:text-slate-400 outline-none transition-all"
                />
              </div>
            </div>

            {/* Date Range select */}
            <div className="space-y-1.5 border-t border-slate-100 pt-3.5">
              <label className="text-[10px] font-mono font-bold text-slate-400 uppercase flex items-center gap-1">
                <Calendar className="w-3 h-3 text-orange-500" />
                <span>Date Boundaries</span>
              </label>
              <div className="space-y-2">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full bg-white border border-slate-200 text-xs text-slate-700 rounded-xl p-2 outline-none focus:border-orange-500"
                />
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full bg-white border border-slate-200 text-xs text-slate-700 rounded-xl p-2 outline-none focus:border-orange-500"
                />
              </div>
              {(startDate || endDate) && (
                <button
                  type="button"
                  onClick={() => { setStartDate(''); setEndDate(''); }}
                  className="text-[10px] font-mono text-orange-500 hover:underline cursor-pointer"
                >
                  Clear Date Filters
                </button>
              )}
            </div>
            
          </div>
        </div>

        {/* Right Hand: Unified Records Table & Excel exports */}
        <div className="lg:col-span-3 space-y-6">
          
          {/* Table container & Excel Exports Toolbar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-sm">
            
            <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-100 pb-3.5 gap-3">
              <div className="space-y-0.5">
                <h3 className="text-xs font-mono font-bold uppercase text-slate-800 flex items-center gap-2">
                  <Database className="w-3.5 h-3.5 text-orange-400" />
                  <span>Central Safety Logs Database ({filteredRecords.length})</span>
                </h3>
                <p className="text-[10px] text-slate-400 font-medium">Displaying matching safety, hazards, BBS, & incidents.</p>
              </div>

              {/* Excel/PDF Exports Grid */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() => triggerExport('XLSX', 'All')}
                  className="bg-orange-600/10 hover:bg-orange-600/20 text-orange-600 border border-orange-500/10 hover:border-orange-500/30 text-[10px] font-mono px-2.5 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer transition-all"
                >
                  <FileSpreadsheet className="w-3 h-3 text-orange-500" />
                  <span>Export All XLSX</span>
                </button>
                <button
                  onClick={() => triggerExport('CSV', 'Hazard')}
                  className="bg-amber-600/10 hover:bg-amber-600/20 text-amber-600 border border-amber-500/10 hover:border-amber-500/30 text-[10px] font-mono px-2.5 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer transition-all"
                >
                  <FileText className="w-3 h-3 text-amber-500" />
                  <span>Hazards CSV</span>
                </button>
                <button
                  onClick={() => triggerExport('CSV', 'Near Miss')}
                  className="bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-600 border border-indigo-500/10 hover:border-indigo-500/30 text-[10px] font-mono px-2.5 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer transition-all"
                >
                  <FileDown className="w-3 h-3 text-indigo-500" />
                  <span>Near Misses CSV</span>
                </button>
                <button
                  onClick={() => triggerExport('CSV', 'Behavioral Observation')}
                  className="bg-blue-600/10 hover:bg-blue-600/20 text-blue-600 border border-blue-500/10 hover:border-blue-500/30 text-[10px] font-mono px-2.5 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer transition-all"
                >
                  <Download className="w-3 h-3 text-blue-500" />
                  <span>Observations CSV</span>
                </button>
                <button
                  onClick={() => triggerExport('PDF', 'All')}
                  className="bg-slate-100 hover:bg-slate-200/80 text-slate-700 border border-slate-200 text-[10px] font-mono px-2.5 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer transition-all"
                >
                  <FileText className="w-3 h-3 text-slate-500" />
                  <span>PDF Document</span>
                </button>
              </div>
            </div>

            {/* Table Area */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-sans">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-400 font-mono text-[10px] uppercase text-left">
                    <th className="pb-2.5 font-bold">Record ID</th>
                    <th className="pb-2.5 font-bold">Record Type</th>
                    <th className="pb-2.5 font-bold">Department</th>
                    <th className="pb-2.5 font-bold">Description</th>
                    <th className="pb-2.5 font-bold">Severity</th>
                    <th className="pb-2.5 font-bold hidden sm:table-cell">Status</th>
                    <th className="pb-2.5 font-bold">Date</th>
                    <th className="pb-2.5 font-bold text-right pr-4">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {filteredRecords.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-400 text-xs font-mono">
                        No security and safety logging records match active search parameters.
                      </td>
                    </tr>
                  ) : (
                    filteredRecords.map((item, idx) => (
                      <tr 
                        key={`${item.id || 'record'}-${item.recordType || 'type'}-${idx}`} 
                        onClick={() => handleOpenRecordDetails(item)}
                        className="transition-all cursor-pointer hover:bg-orange-500/5 hover:-translate-y-0.5"
                      >
                        <td className="py-3 font-mono text-[11px] font-bold text-slate-900 uppercase">{item.id}</td>
                        <td className="py-3">
                          <span className={`inline-flex items-center gap-1 text-[10px] font-mono font-extrabold px-2 py-0.5 rounded uppercase ${
                            item.recordType === 'Hazard' ? 'bg-amber-500/10 text-amber-600' :
                            item.recordType === 'Near Miss' ? 'bg-orange-500/10 text-orange-600' :
                            item.recordType === 'Behavioral Observation' ? 'bg-blue-500/10 text-blue-600' :
                            'bg-purple-500/10 text-purple-600'
                          }`}>
                            {item.recordType}
                          </span>
                        </td>
                        <td className="py-3">
                          <span className="flex items-center gap-1 font-semibold text-slate-700">
                            <Building className="w-3 h-3 text-slate-400" />
                            {item.department}
                          </span>
                        </td>
                        <td className="py-3 max-w-[280px]">
                          <div className="flex flex-col gap-1">
                            <span className="font-semibold text-slate-800 text-[12px] block truncate" title={item.description}>
                              {item.description}
                            </span>
                            {item.recordType === 'Hazard' && item.rawRecord?.isRecurring && (
                              <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                {(() => {
                                  const count = item.rawRecord.recurrenceCount || 1;
                                  let bg = 'bg-emerald-50 text-emerald-700 border-emerald-100';
                                  let text = 'Single Item';
                                  if (count >= 10) {
                                    bg = 'bg-red-100 text-red-700 border-red-200 animate-pulse font-black';
                                    text = `Critical: ${count} Repetitions`;
                                  } else if (count >= 5) {
                                    bg = 'bg-rose-50 text-rose-700 border-rose-200';
                                    text = `Severe: ${count} Repetitions`;
                                  } else if (count >= 2) {
                                    bg = 'bg-amber-50 text-amber-700 border-amber-200';
                                    text = `Repeat: ${count} Repetitions`;
                                  } else {
                                    bg = 'bg-emerald-50 text-emerald-700 border-emerald-100';
                                    text = `First Record`;
                                  }
                                  return (
                                    <span className={`inline-flex items-center text-[9px] font-mono font-bold px-1.5 py-0.2 rounded-md border ${bg}`}>
                                      {text}
                                    </span>
                                  );
                                })()}
                                {(() => {
                                  const lastDateVal = item.rawRecord.lastOccurrenceDate ? new Date(item.rawRecord.lastOccurrenceDate).getTime() : 0;
                                  if (lastDateVal > 0) {
                                    const diffDays = Math.max(0, Math.floor((new Date().getTime() - lastDateVal) / (1000 * 3600 * 24)));
                                    return (
                                      <span className="text-[9.5px] font-mono font-medium text-slate-500">
                                        • {diffDays === 0 ? 'Today' : `${diffDays}d since last`}
                                      </span>
                                    );
                                  }
                                  return null;
                                })()}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="py-3">
                          <span className={`inline-flex items-center gap-1 text-[10px] font-mono font-black uppercase ${
                            (item.severity || '').toLowerCase() === 'critical' ? 'text-red-600 font-extrabold' :
                            (item.severity || '').toLowerCase() === 'high' || (item.severity || '').toLowerCase() === 'major' ? 'text-amber-600' :
                            (item.severity || '').toLowerCase() === 'moderate' || (item.severity || '').toLowerCase() === 'medium' ? 'text-orange-500' :
                            'text-slate-400'
                          }`}>
                            {item.severity}
                          </span>
                        </td>
                        <td className="py-3 hidden sm:table-cell">
                          <span className={`px-1.5 py-0.2 rounded text-[10px] font-mono font-bold uppercase transition-all ${
                            ['closed', 'completed'].includes((item.status || '').toLowerCase()) 
                            ? 'bg-emerald-555/15 bg-emerald-500/10 text-emerald-600 border border-emerald-500/20' 
                            : 'bg-orange-500/10 text-orange-600 border border-orange-500/10 animate-pulse'
                          }`}>
                            {item.status}
                          </span>
                        </td>
                        <td className="py-3 font-mono text-[10px] text-slate-400">
                          {new Date(item.date).toLocaleDateString()}
                        </td>
                        <td className="py-3 text-right pr-4">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenRecordDetails(item);
                            }}
                            className={`inline-flex items-center gap-1 text-white font-mono font-extrabold text-[10px] px-2.5 py-1.5 rounded-lg shadow-sm transition-all hover:scale-[1.03] cursor-pointer ${
                              item.recordType === 'Hazard' ? 'bg-orange-600 hover:bg-orange-700' :
                              item.recordType === 'Near Miss' ? 'bg-orange-600 hover:bg-orange-700' :
                              item.recordType === 'Behavioral Observation' ? 'bg-blue-600 hover:bg-blue-700' :
                              'bg-purple-600 hover:bg-purple-700'
                            }`}
                          >
                            <Info className="w-3 h-3" />
                            <span>
                              {item.recordType === 'Hazard' ? 'View Hazard Details' :
                               item.recordType === 'Near Miss' ? 'View Near Miss Details' :
                               item.recordType === 'Behavioral Observation' ? 'View Obs Details' :
                               'View Deviation Details'}
                            </span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

             {/* Pagination / Record count display footer */}
            <div className="border-t border-slate-100 pt-3 text-[10px] text-slate-400 font-mono flex items-center justify-between">
              <span>Showing {filteredRecords.length} of {totalRecords} records</span>
              <span>Filter configuration: Type:{selectedType} | Dept:{selectedDept}</span>
            </div>

          </div>

          {/* Department Analytics Panel */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-sm">
            <div className="space-y-0.5 border-b border-slate-100 pb-3">
              <h3 className="text-xs font-mono font-bold uppercase text-slate-800 flex items-center gap-2">
                <Building className="w-3.5 h-3.5 text-orange-400" />
                <span>Departmental Safety Consolidation Ledger</span>
              </h3>
              <p className="text-[10px] text-slate-400 font-medium">Cross-checking all consolidated risk dimensions across active departments.</p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left font-sans text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-400 font-mono text-[9px] uppercase">
                    <th className="pb-2">Department Name</th>
                    <th className="pb-2 text-center">Hazards Logs</th>
                    <th className="pb-2 text-center">Near Misses</th>
                    <th className="pb-2 text-center">BBS Observations</th>
                    <th className="pb-2 text-center">Critical Issues</th>
                    <th className="pb-2 text-right">Risk Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-750 text-slate-705 text-slate-700">
                  {departmentStats.map((dept) => (
                    <tr key={dept.name} className="hover:bg-slate-50/50 transition-colors">
                      <td className="py-2.5 font-bold text-slate-800">{dept.name}</td>
                      <td className="py-2.5 text-center font-mono text-amber-600">{dept.hazards}</td>
                      <td className="py-2.5 text-center font-mono text-orange-500">{dept.nearMisses}</td>
                      <td className="py-2.5 text-center font-mono text-blue-600">{dept.bbs}</td>
                      <td className="py-2.5 text-center font-mono text-red-653 text-red-600">{dept.criticalIssues}</td>
                      <td className="py-2.5 text-right font-mono font-bold">
                        <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] ${
                          dept.riskScore >= 75 ? 'bg-red-500/15 text-red-600 font-extrabold' :
                          dept.riskScore >= 45 ? 'bg-orange-500/15 text-orange-600 font-bold' :
                          dept.riskScore > 0 ? 'bg-emerald-500/10 text-emerald-600 animate-pulse' :
                          'text-slate-400 bg-slate-50'
                        }`}>
                          {dept.riskScore > 0 ? `${dept.riskScore}%` : 'N/A'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

          </div>

        </div>

      </div>

      {/* HAZARD DETAILS SIDE DRAWER / MODAL */}
      {selectedHazardId && (
        <>
          {/* Backdrop */}
          <div 
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-sm z-50 transition-opacity duration-300"
            onClick={() => {
              if (!isDetailLoading) {
                handleCloseDetailDrawer();
              }
            }}
          />

          {/* Drawer Panel */}
          <div className="fixed inset-y-0 right-0 w-full md:w-[680px] bg-slate-50 border-l border-slate-200 shadow-2xl z-50 flex flex-col h-full transform transition-transform duration-300 ease-out">
            
            {/* Header */}
            <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-mono font-black text-xs text-white ${
                  selectedRecordType === 'Near Miss' ? 'bg-orange-600' :
                  selectedRecordType === 'Behavioral Observation' ? 'bg-blue-600' :
                  selectedRecordType === 'Process Deviation' ? 'bg-purple-600' :
                  'bg-orange-600'
                }`}>
                  {selectedRecordType === 'Near Miss' ? 'NM' :
                   selectedRecordType === 'Behavioral Observation' ? 'BBS' :
                   selectedRecordType === 'Process Deviation' ? 'PD' : 'HZ'}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className={`text-[11px] font-mono font-bold uppercase tracking-wider ${
                      selectedRecordType === 'Near Miss' ? 'text-orange-400 font-extrabold' :
                      selectedRecordType === 'Behavioral Observation' ? 'text-blue-400 font-extrabold' :
                      selectedRecordType === 'Process Deviation' ? 'text-purple-400 font-extrabold' :
                      'text-orange-400'
                    }`}>
                      {selectedRecordType === 'Near Miss' ? 'Near Miss Case File' :
                       selectedRecordType === 'Behavioral Observation' ? 'BBS Observation Record' :
                       selectedRecordType === 'Process Deviation' ? 'Process Deviation Shortcut File' :
                       'Hazard Dossier'}
                    </span>
                    <span className="text-[10px] bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded font-mono font-bold">
                      {selectedHazardId}
                    </span>
                  </div>
                  <h3 className="font-sans font-bold text-sm tracking-tight text-slate-100 max-w-[340px] truncate" title={
                    selectedRecordType === 'Near Miss' ? (selectedNearMissData?.description || 'Loading case...') :
                    selectedRecordType === 'Behavioral Observation' ? (selectedObsData?.description || 'Loading observation...') :
                    selectedRecordType === 'Process Deviation' ? (selectedDevData?.processName || 'Loading deviation...') :
                    selectedHazardData?.title || 'Loading dossier...'
                  }>
                    {selectedRecordType === 'Near Miss' ? (selectedNearMissData?.description || 'Loading case...') :
                     selectedRecordType === 'Behavioral Observation' ? (selectedObsData?.description || 'Loading observation...') :
                     selectedRecordType === 'Process Deviation' ? (selectedDevData?.processName || 'Loading deviation...') :
                     selectedHazardData?.title || 'Loading dossier...'}
                  </h3>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {selectedRecordType === 'Hazard' && selectedHazardData && isAuthorized && !isDetailEditMode && (
                  <button
                    type="button"
                    onClick={() => setIsDetailEditMode(true)}
                    className="p-1 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-mono font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Edit2 className="w-3 h-3 text-orange-400" />
                    Edit Dossier
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCloseDetailDrawer}
                  className="p-1.5 rounded-xl bg-slate-800/60 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Main Content Area */}
            <div className="flex-1 overflow-y-auto min-h-0 bg-slate-50">
              {isDetailLoading ? (
                /* Beautiful Skeleton loader */
                <div className="p-6 space-y-6 animate-pulse">
                  <div className="space-y-2">
                    <div className="h-4 bg-slate-200 rounded w-1/3" />
                    <div className="h-6 bg-slate-200 rounded w-full" />
                    <div className="h-6 bg-slate-200 rounded w-5/6" />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="h-20 bg-slate-100 rounded-xl" />
                    <div className="h-20 bg-slate-100 rounded-xl" />
                  </div>
                  <div className="space-y-3">
                    <div className="h-4 bg-slate-200 rounded w-1/4" />
                    <div className="h-24 bg-slate-100 rounded-xl" />
                  </div>
                  <div className="space-y-4">
                    <div className="h-4 bg-slate-200 rounded w-1/3" />
                    <div className="space-y-2">
                      <div className="h-4 bg-slate-200 rounded w-full" />
                      <div className="h-4 bg-slate-200 rounded w-5/6" />
                      <div className="h-4 bg-slate-200 rounded w-2/3" />
                    </div>
                  </div>
                </div>
              ) : selectedRecordType && selectedRecordType !== 'Hazard' ? (
                // DYNAMIC VIEW FOR NEAR MISS, BBS OBSERVATION & PROCESS DEVIATION
                <div className="p-5 overflow-y-auto space-y-6">
                  
                  {/* Near Miss view */}
                  {selectedRecordType === 'Near Miss' && selectedNearMissData && (
                    <div className="space-y-6">
                      
                      {/* Fact sheet */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-sans">
                        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm hover:shadow-md transition-all">
                          <h4 className="text-[11px] font-mono font-bold uppercase text-slate-400 tracking-wider mb-2 flex items-center gap-1">
                            <Info className="w-3.5 h-3.5 text-orange-500" />
                            <span>Case Metadata</span>
                          </h4>
                          <div className="divide-y divide-slate-100 space-y-2">
                            <div className="flex justify-between py-1 pt-0">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Case ID:</span>
                              <span className="font-mono font-extrabold text-slate-800">{selectedNearMissData.id}</span>
                            </div>
                            <div className="flex justify-between py-1">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Reported By:</span>
                              <span className="font-semibold text-slate-800">{selectedNearMissData.reportedBy || 'HSE Observer'}</span>
                            </div>
                            <div className="flex justify-between py-1">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Department:</span>
                              <span className="font-bold text-slate-800 bg-slate-50 px-1.5 py-0.5 rounded">{selectedNearMissData.department}</span>
                            </div>
                            <div className="flex justify-between py-1">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Location:</span>
                              <span className="font-semibold text-slate-850">{selectedNearMissData.location || 'General floor'}</span>
                            </div>
                            <div className="flex justify-between py-1 pb-0">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Shift & Date:</span>
                              <span className="font-mono text-[11px] text-slate-600">
                                {selectedNearMissData.shift ? `${selectedNearMissData.shift} Shift` : 'Morning Shift'} | {new Date(selectedNearMissData.dateTime || '').toLocaleString()}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm hover:shadow-md transition-all">
                          <h4 className="text-[11px] font-mono font-bold uppercase text-slate-400 tracking-wider mb-2 flex items-center gap-1">
                            <TrendingUp className="w-3.5 h-3.5 text-amber-500" />
                            <span>Risk Dimension Matrix</span>
                          </h4>
                          <div className="divide-y divide-slate-100 space-y-2">
                            <div className="flex justify-between py-1 pt-0">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Severity level:</span>
                              <span className={`font-mono font-extrabold text-[11px] uppercase px-2 py-0.5 rounded ${
                                selectedNearMissData.severity === 'Critical' ? 'bg-red-50 text-red-600 border border-red-100' :
                                selectedNearMissData.severity === 'High' ? 'bg-amber-50 text-amber-600 border border-amber-100' :
                                (selectedNearMissData.severity as string) === 'Medium' || (selectedNearMissData.severity as string) === 'Moderate' ? 'bg-orange-50 text-orange-600 border border-orange-100' :
                                'bg-slate-50 text-slate-500'
                              }`}>
                                {selectedNearMissData.severity || 'Medium'}
                              </span>
                            </div>
                            <div className="flex justify-between py-1">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Probability Ratio:</span>
                              <span className="font-mono font-bold text-slate-700 bg-slate-50 px-2 py-0.5 rounded">
                                {selectedNearMissData.probability || 'Possible'}
                              </span>
                            </div>
                            <div className="flex justify-between py-1">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Case Status:</span>
                              <span className="inline-flex items-center gap-1 font-mono text-[10px] font-black uppercase text-emerald-600 bg-emerald-50 border border-emerald-100 px-1.5 py-0.5 rounded">
                                <Check className="w-3 h-3" />
                                {selectedNearMissData.status || 'Active Code'}
                              </span>
                            </div>
                            <div className="flex justify-between py-1 pb-0">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Cross reference:</span>
                              <span className="text-slate-500 font-mono text-[11px] font-bold">No linked assets</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Scenario Narrative */}
                      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
                        <h4 className="text-xs font-mono font-bold uppercase text-slate-800 tracking-wider flex items-center gap-1.5 border-b border-slate-50 pb-2">
                          <FileText className="w-4 h-4 text-orange-500" />
                          <span>Detailed Case Narratives & Root-Cause</span>
                        </h4>

                        <div className="space-y-4 text-xs font-sans">
                          <div>
                            <span className="block text-[10px] font-mono uppercase text-slate-400 font-bold mb-1">Scenario Narrative Description:</span>
                            <p className="p-3 bg-slate-50 border border-slate-100 rounded-xl font-semibold text-slate-800 leading-relaxed">
                              {selectedNearMissData.description}
                            </p>
                          </div>

                          {selectedNearMissData.potentialConsequence && (
                            <div>
                              <span className="block text-[10px] font-mono uppercase text-slate-400 font-bold mb-1">Potential Consequences:</span>
                              <p className="p-3 bg-red-50/40 border border-red-100/50 rounded-xl text-red-900 font-semibold leading-relaxed">
                                {selectedNearMissData.potentialConsequence}
                              </p>
                            </div>
                          )}

                          {selectedNearMissData.rootCause && (
                            <div>
                              <span className="block text-[10px] font-mono uppercase text-slate-400 font-bold mb-1">Root Cause Analysis (RCA):</span>
                              <p className="p-3 bg-amber-50/40 border border-amber-100/50 rounded-xl text-amber-900 font-semibold leading-relaxed">
                                {selectedNearMissData.rootCause}
                              </p>
                            </div>
                          )}

                          {selectedNearMissData.immediateAction && (
                            <div>
                              <span className="block text-[10px] font-mono uppercase text-slate-400 font-bold mb-1">Immediate Corrective Actions Taken:</span>
                              <p className="p-3 bg-emerald-50/40 border border-emerald-100/50 rounded-xl text-emerald-900 font-semibold leading-relaxed">
                                {selectedNearMissData.immediateAction}
                              </p>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* AI Predictive Intelligence Section */}
                      {selectedNearMissData.aiAnalysis && (
                        <div className="bg-slate-900 text-white rounded-2xl p-5 shadow-lg relative overflow-hidden border border-slate-800">
                          {/* Ambient glow decoration */}
                          <div className="absolute top-0 right-0 w-32 h-32 bg-orange-500/10 rounded-full blur-3xl -mr-10 -mt-10" />
                          
                          <div className="relative space-y-4">
                            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                              <div className="flex items-center gap-2">
                                <div className="w-6 h-6 rounded-lg bg-orange-500/20 text-orange-400 flex items-center justify-center">
                                  <TrendingUp className="w-3.5 h-3.5" />
                                </div>
                                <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-300">
                                  AI Predictive Hazard Intelligence analysis
                                </h4>
                              </div>
                              <span className="font-mono text-[10px] bg-sky-500/10 text-sky-400 border border-sky-500/20 px-2 py-0.5 rounded uppercase font-bold tracking-wider">
                                Model active
                              </span>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                              <div className="bg-slate-850/60 border border-slate-800/80 rounded-xl p-3 text-center">
                                <span className="block text-[9px] font-mono uppercase text-slate-400 tracking-wider">Predictive score</span>
                                <span className="font-mono text-xl font-black text-orange-400 mt-1 block">
                                  {selectedNearMissData.aiAnalysis.riskScore || 75}%
                                </span>
                                <div className="w-full bg-slate-850 h-1 rounded overflow-hidden mt-2">
                                  <div className="bg-orange-500 h-1 rounded" style={{ width: `${selectedNearMissData.aiAnalysis.riskScore || 75}%` }} />
                                </div>
                              </div>
                              <div className="bg-slate-850/60 border border-slate-800/80 rounded-xl p-3 text-center">
                                <span className="block text-[9px] font-mono uppercase text-slate-400 tracking-wider">Probability match</span>
                                <span className="font-mono text-xs font-bold text-slate-200 mt-2 block">
                                  {selectedNearMissData.aiAnalysis.probabilityScore ? `${Math.round(selectedNearMissData.aiAnalysis.probabilityScore * 100)}% Match` : 'HIGH'}
                                </span>
                              </div>
                              <div className="bg-slate-850/60 border border-slate-800/80 rounded-xl p-3 text-center">
                                <span className="block text-[9px] font-mono uppercase text-slate-400 tracking-wider">predicted category</span>
                                <span className="font-mono text-xs font-bold text-slate-200 mt-2 block uppercase text-sky-400 tracking-wide">
                                  {selectedNearMissData.aiAnalysis.predictedCategory || 'Operational'}
                                </span>
                              </div>
                            </div>

                            <div className="space-y-2.5 text-xs font-sans border-t border-slate-850 pt-3.5">
                              <div>
                                <span className="block text-[10px] font-mono uppercase text-slate-400 tracking-wider mb-0.5">Unsafe Condition Detected:</span>
                                <p className="font-medium text-slate-200 leading-normal bg-slate-850/30 p-2 rounded">
                                  {selectedNearMissData.aiAnalysis.unsafeConditionDetected}
                                </p>
                              </div>
                              <div>
                                <span className="block text-[10px] font-mono uppercase text-slate-400 tracking-wider mb-0.5">Potential Future Incident:</span>
                                <p className="font-medium text-slate-200 leading-normal bg-slate-850/30 p-2 rounded">
                                  {selectedNearMissData.aiAnalysis.potentialFutureIncident}
                                </p>
                              </div>
                              <div>
                                <span className="block text-[10px] font-mono uppercase text-slate-300 tracking-wider mb-1 text-sky-300 font-bold">Recommended Mitigation Action:</span>
                                <p className="font-semibold text-sky-200 leading-normal bg-sky-500/5 p-3 border border-sky-500/10 rounded-xl">
                                  {selectedNearMissData.aiAnalysis.recommendedAction}
                                </p>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* BBS Behavioral Observation View */}
                  {selectedRecordType === 'Behavioral Observation' && selectedObsData && (
                    <div className="space-y-6">
                      
                      {/* Observer Profile & Classification */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-sans">
                        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm hover:shadow-md transition-all">
                          <h4 className="text-[11px] font-mono font-bold uppercase text-slate-400 tracking-wider mb-2 flex items-center gap-1">
                            <User className="w-3.5 h-3.5 text-blue-500" />
                            <span>Observer Profile</span>
                          </h4>
                          <div className="divide-y divide-slate-100 space-y-2">
                            <div className="flex justify-between py-1 pt-0">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Audit ID:</span>
                              <span className="font-mono font-extrabold text-slate-800">{selectedObsData.id}</span>
                            </div>
                            <div className="flex justify-between py-1">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Observer Name:</span>
                              <span className="font-bold text-slate-800">{selectedObsData.observerName || 'Anonymous Staff'}</span>
                            </div>
                            <div className="flex justify-between py-1">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Observer Role:</span>
                              <span className="font-semibold text-slate-700 bg-slate-50 px-1.5 py-0.5 rounded">{selectedObsData.observerRole || 'Floor Marshal'}</span>
                            </div>
                            <div className="flex justify-between py-1">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Observed Floor:</span>
                              <span className="font-bold text-slate-800">{selectedObsData.department}</span>
                            </div>
                            <div className="flex justify-between py-1 pb-0">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Timestamp:</span>
                              <span className="font-mono text-[11px] text-slate-500">{new Date(selectedObsData.timestamp).toLocaleString()}</span>
                            </div>
                          </div>
                        </div>

                        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm hover:shadow-md transition-all">
                          <h4 className="text-[11px] font-mono font-bold uppercase text-slate-400 tracking-wider mb-2 flex items-center gap-1">
                            <CircleDot className="w-3.5 h-3.5 text-blue-500" />
                            <span>BBS Safety Category</span>
                          </h4>
                          <div className="divide-y divide-slate-100 space-y-2">
                            <div className="flex justify-between py-1 pt-0">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Observation Type:</span>
                              <span className={`inline-flex items-center gap-1 font-mono text-[10px] font-black uppercase px-2 py-0.5 rounded border ${
                                selectedObsData.type?.includes('Safe Act') || selectedObsData.type?.includes('Safe Condition')
                                  ? 'bg-emerald-50 text-emerald-600 border-emerald-100'
                                  : 'bg-rose-50 text-rose-600 border-rose-100'
                              }`}>
                                {selectedObsData.type || 'Safe Act'}
                              </span>
                            </div>
                            <div className="flex justify-between py-1">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Subject Category:</span>
                              <span className="font-bold text-blue-600 text-[11px] bg-blue-50 px-2 py-0.5 rounded">
                                {selectedObsData.category}
                              </span>
                            </div>
                            <div className="flex justify-between py-1">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Incident Severity:</span>
                              <span className={`font-mono text-[10px] font-extrabold px-1.5 py-0.5 rounded uppercase ${
                                selectedObsData.severity === 'Major' || selectedObsData.severity === 'Critical' || selectedObsData.severity === 'High'
                                  ? 'bg-red-50 text-red-600'
                                  : 'bg-slate-50 text-slate-500'
                              }`}>
                                {selectedObsData.severity || 'Medium'}
                              </span>
                            </div>
                            <div className="flex justify-between py-1 pb-0">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Associated score:</span>
                              <span className="text-slate-500 font-mono font-bold">100% Audit Tracked</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Comment description */}
                      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
                        <h4 className="text-xs font-mono font-bold uppercase text-slate-800 tracking-wider flex items-center gap-1.5 border-b border-slate-50 pb-2">
                          <FileText className="w-4 h-4 text-blue-500" />
                          <span>Behavioral Audit Narrative</span>
                        </h4>

                        <div className="space-y-4 text-xs font-sans">
                          <div>
                            <span className="block text-[10px] font-mono uppercase text-slate-400 font-bold mb-1">Observed Acts & Conditions:</span>
                            <p className="p-3.5 bg-slate-50 border border-slate-100 rounded-xl font-semibold text-slate-800 leading-relaxed">
                              {selectedObsData.description}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* HSE Coaching recommendation */}
                      <div className="bg-gradient-to-br from-slate-900 to-slate-950 border border-slate-800 shadow-xl rounded-2xl p-5 text-white">
                        <div className="flex items-center gap-2 border-b border-slate-800 pb-3 mb-4">
                          <BookOpen className="w-4 h-4 text-blue-400" />
                          <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-200">
                            HSE Coaching & System Corrective Guideline
                          </h4>
                        </div>

                        <div className="space-y-3.5 text-xs font-sans">
                          <div>
                            <span className="block text-[10px] font-mono uppercase text-sky-400 tracking-wider font-extrabold mb-1">
                              Live Safety Hazard Category Translation:
                            </span>
                            <p className="p-2.5 bg-slate-850 border border-slate-800 rounded-xl leading-relaxed text-slate-100">
                              Behavior-Based-Safety category <span className="font-extrabold text-blue-400 font-mono">[{selectedObsData.category}]</span> is mapped dynamically to safety hazard classification <span className="text-orange-400 font-bold">[{
                                selectedObsData.category === 'PPE Compliance' || selectedObsData.category === 'PPE' ? 'Personal Protective Equipment' :
                                selectedObsData.category === 'Ergonomics' ? 'Ergonomic Risk' :
                                selectedObsData.category === 'Machine operation' || selectedObsData.category === 'Machine Guarding' ? 'Machinery Safety' :
                                selectedObsData.category === 'Housekeeping' ? 'Slips, Trips and Falls' : 'General HSE Risk Factor'
                              }]</span>.
                            </p>
                          </div>

                          <div>
                            <span className="block text-[10px] font-mono uppercase text-emerald-400 tracking-wider font-extrabold mb-1">
                              Prescribed HSE Action Plan:
                            </span>
                            <p className="p-3 bg-emerald-500/5 hover:bg-emerald-500/10 transition-colors border border-emerald-500/10 rounded-xl leading-relaxed text-emerald-300 font-semibold">
                              {
                                selectedObsData.category === 'PPE' || selectedObsData.category === 'PPE Compliance' ? 'Verify proper glove and eyewear wear rates. Issue corrective warnings to skipped line operators.' :
                                selectedObsData.category === 'Ergonomics' ? 'Adjust task heights. Standardize mandatory 5-minute microstretch protocols per shift cycle.' :
                                selectedObsData.category === 'Machine operation' || selectedObsData.category === 'Machine Guarding' ? 'Enjoin emergency brake test protocol before next production run. Reinforce operating manuals.' :
                                selectedObsData.category === 'Housekeeping' ? 'Re-route transit cables. Scrub wet spots on assembly tile. Install caution indicators.' :
                                'Conduct task safety brief for related area operators. Perform checklist review before shift resumes.'
                              }
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Process Deviation details layout */}
                  {selectedRecordType === 'Process Deviation' && selectedDevData && (
                    <div className="space-y-6">
                      
                      {/* Grid 1: Basic Facts */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-sans">
                        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm hover:shadow-md transition-all">
                          <h4 className="text-[11px] font-mono font-bold uppercase text-slate-400 tracking-wider mb-2 flex items-center gap-1">
                            <Info className="w-3.5 h-3.5 text-purple-500" />
                            <span>Audit Metadata</span>
                          </h4>
                          <div className="divide-y divide-slate-100 space-y-2">
                            <div className="flex justify-between py-1 pt-0">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Deviation ID:</span>
                              <span className="font-mono font-extrabold text-slate-800">{selectedDevData.id}</span>
                            </div>
                            <div className="flex justify-between py-1">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Reported By:</span>
                              <span className="font-bold text-slate-800">{selectedDevData.reportedBy || 'Staff Auditor'}</span>
                            </div>
                            <div className="flex justify-between py-1">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Department:</span>
                              <span className="font-semibold text-slate-700 bg-slate-50 px-1.5 py-0.5 rounded">{selectedDevData.department}</span>
                            </div>
                            <div className="flex justify-between py-1">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Location:</span>
                              <span className="font-bold text-slate-800">{selectedDevData.location || 'General floor'}</span>
                            </div>
                            <div className="flex justify-between py-1 pb-0">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Logged Date & Time:</span>
                              <span className="font-mono text-[11px] text-slate-500">{new Date(selectedDevData.dateTime || selectedDevData.createdAt || '').toLocaleString()}</span>
                            </div>
                          </div>
                        </div>

                        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm hover:shadow-md transition-all">
                          <h4 className="text-[11px] font-mono font-bold uppercase text-slate-400 tracking-wider mb-2 flex items-center gap-1">
                            <TrendingUp className="w-3.5 h-3.5 text-purple-500" />
                            <span>Incident Classification & SLA</span>
                          </h4>
                          <div className="divide-y divide-slate-100 space-y-2">
                            <div className="flex justify-between py-1 pt-0">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Violation Type:</span>
                              <span className="font-bold text-purple-600 bg-purple-50 px-2 py-0.5 rounded font-mono text-[10px] uppercase border border-purple-100">
                                {selectedDevData.violationType || 'Shortcut Deviation'}
                              </span>
                            </div>
                            <div className="flex justify-between py-1">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Process Name:</span>
                              <span className="font-bold text-slate-800 text-[11px]">
                                {selectedDevData.processName || 'Standard SOP'}
                              </span>
                            </div>
                            <div className="flex justify-between py-1">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Case Severity:</span>
                              <span className={`font-mono text-[10px] font-extrabold px-1.5 py-0.5 rounded uppercase ${
                                (selectedDevData.severity || '').toLowerCase() === 'critical' ? 'bg-red-50 text-red-650' :
                                (selectedDevData.severity || '').toLowerCase() === 'high' ? 'bg-amber-50 text-amber-600' :
                                'bg-slate-50 text-slate-500'
                              }`}>
                                {selectedDevData.severity || 'Medium'}
                              </span>
                            </div>
                            <div className="flex justify-between py-1 pb-0">
                              <span className="text-slate-400 font-medium font-mono uppercase text-[10px]">Workflow Status:</span>
                              <span className="inline-flex items-center gap-1 font-mono text-[10px] font-black uppercase text-amber-600 bg-amber-50 border border-amber-100 px-1.5 py-0.5 rounded animate-pulse">
                                {selectedDevData.status || 'Under Review'}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Segment description */}
                      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-4">
                        <h4 className="text-xs font-mono font-bold uppercase text-slate-800 tracking-wider flex items-center gap-1.5 border-b border-slate-50 pb-2">
                          <FileText className="w-4 h-4 text-purple-500" />
                          <span>Detailed Process Deviation Narrative</span>
                        </h4>

                        <div className="space-y-4 text-xs font-sans">
                          <div>
                            <span className="block text-[10px] font-mono uppercase text-slate-400 font-bold mb-1">Shortcut Deviation Description:</span>
                            <p className="p-3 bg-slate-50 border border-slate-100 rounded-xl font-semibold text-slate-800 leading-relaxed">
                              {selectedDevData.description}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Root Cause section */}
                      {selectedDevData.rootCauseSection && (
                        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3.5">
                          <h4 className="text-xs font-mono font-bold uppercase text-slate-800 tracking-wider flex items-center gap-1.5 border-b border-slate-50 pb-2">
                            <X className="w-4 h-4 text-red-500" />
                            <span>SOP Root Cause Analyzer</span>
                          </h4>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-sans">
                            <div className="space-y-1">
                              <span className="text-[10px] font-mono text-slate-400 font-bold uppercase block">Skipped Process step:</span>
                              <div className="p-2.5 bg-red-50/50 text-red-950 font-bold rounded-lg border border-red-100 leading-relaxed">
                                {selectedDevData.rootCauseSection.skippedProcess}
                              </div>
                            </div>
                            <div className="space-y-1">
                              <span className="text-[10px] font-mono text-slate-400 font-bold uppercase block">Why was process skipped:</span>
                              <div className="p-2.5 bg-amber-50/50 text-amber-950 font-bold rounded-lg border border-amber-100 leading-relaxed">
                                {selectedDevData.rootCauseSection.whySkipped}
                              </div>
                            </div>
                            <div className="space-y-1">
                              <span className="text-[10px] font-mono text-slate-400 font-bold uppercase block">Resulting safety hazard risk:</span>
                              <div className="p-2.5 bg-slate-50 text-slate-800 font-medium rounded-lg border border-slate-100 leading-relaxed">
                                {selectedDevData.rootCauseSection.resultingHazard}
                              </div>
                            </div>
                            <div className="space-y-1">
                              <span className="text-[10px] font-mono text-slate-400 font-bold uppercase block">Responsible Operator / Person:</span>
                              <div className="p-2.5 bg-slate-50 text-slate-800 font-medium rounded-lg border border-slate-100 leading-relaxed">
                                {selectedDevData.rootCauseSection.responsiblePerson}
                              </div>
                            </div>
                          </div>
                          
                          <div className="border-t border-slate-100 pt-3 text-xs flex justify-between items-center text-slate-500 font-sans">
                            <span>Could this bypass have been easily prevented?</span>
                            <span className="font-extrabold text-rose-600 font-mono uppercase bg-rose-50 px-2 py-0.5 rounded border border-rose-100">
                              {selectedDevData.rootCauseSection.preventable || 'YES'}
                            </span>
                          </div>
                        </div>
                      )}

                      {/* AI recommendations */}
                      {selectedDevData.aiAnalysis && (
                        <div className="bg-gradient-to-br from-slate-900 to-slate-950 border border-slate-800 shadow-xl rounded-2xl p-5 text-white">
                          <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
                            <div className="flex items-center gap-2">
                              <div className="w-6 h-6 rounded-lg bg-purple-500/20 text-purple-400 flex items-center justify-center">
                                <TrendingUp className="w-3.5 h-3.5" />
                              </div>
                              <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-200">
                                AI Risk & Recurrence Prediction Analysis
                              </h4>
                            </div>
                            <span className="text-[10px] bg-purple-500/10 border border-purple-500/20 px-2 py-0.5 rounded uppercase font-bold tracking-wider">
                              Model Active
                            </span>
                          </div>

                          <div className="space-y-4 text-xs font-sans">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-850/50 p-3 rounded-xl border border-slate-800">
                              <div>
                                <span className="block text-[9px] font-mono uppercase text-slate-400 mb-0.5">Likelihood of Recurrence:</span>
                                <span className="font-bold text-slate-100 font-mono text-[11px] uppercase tracking-wide">
                                  {selectedDevData.aiAnalysis.likelihoodOfRecurrence || 'High'}
                                </span>
                              </div>
                              <div>
                                <span className="block text-[9px] font-mono uppercase text-slate-400 mb-0.5">Analyst Severity Score:</span>
                                <span className="font-bold text-red-400 font-mono text-[11px] uppercase tracking-wider">
                                  {selectedDevData.aiAnalysis.riskSeverity || 'Critical'}
                                </span>
                              </div>
                            </div>

                            <div>
                              <span className="block text-[10px] font-mono uppercase text-slate-400 tracking-wider mb-1">Potential Consequences:</span>
                              <p className="p-2.5 bg-slate-850 border border-slate-850 rounded-xl leading-normal text-slate-200 font-medium">
                                {selectedDevData.aiAnalysis.potentialConsequences}
                              </p>
                            </div>

                            <div>
                              <span className="block text-[10px] font-mono uppercase text-purple-400 tracking-wider font-extrabold mb-1">
                                Recommended Corrective Action Plan:
                              </span>
                              <p className="p-3 bg-purple-500/5 hover:bg-purple-500/10 border border-purple-500/15 rounded-xl leading-relaxed text-purple-200 font-semibold">
                                {selectedDevData.aiAnalysis.recommendedCorrectiveAction}
                              </p>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                </div>
              ) : selectedHazardData ? (
                <div className="flex flex-col h-full">
                  {/* Dynamic Tabs Nav */}
                  <div className="bg-white border-b border-slate-200 px-4 flex items-center shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveDetailTab('overview')}
                      className={`py-3 px-3 text-xs font-bold font-mono tracking-wider transition-all border-b-2 flex items-center gap-1.5 cursor-pointer ${
                        activeDetailTab === 'overview' 
                        ? 'border-orange-500 text-orange-600' 
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      Dossier Info
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveDetailTab('actions')}
                      className={`py-3 px-3 text-xs font-bold font-mono tracking-wider transition-all border-b-2 flex items-center gap-1.5 cursor-pointer ${
                        activeDetailTab === 'actions' 
                        ? 'border-orange-500 text-orange-600' 
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Corrective Plan
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveDetailTab('workflow')}
                      className={`py-3 px-3 text-xs font-bold font-mono tracking-wider transition-all border-b-2 flex items-center gap-1.5 cursor-pointer ${
                        activeDetailTab === 'workflow' 
                        ? 'border-orange-500 text-orange-600' 
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      Sign-Off Status
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveDetailTab('comments')}
                      className={`py-3 px-3 text-xs font-bold font-mono tracking-wider transition-all border-b-2 flex items-center gap-1.5 cursor-pointer ${
                        activeDetailTab === 'comments' 
                        ? 'border-orange-500 text-orange-600' 
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5" />
                      History & Notes
                    </button>
                  </div>

                  {/* Tab Body */}
                  <div className="p-5 overflow-y-auto space-y-6">
                    
                    {/* OVERVIEW TAB */}
                    {activeDetailTab === 'overview' && (
                      <div className="space-y-5">
                        
                        {/* GENERAL INFORMATION */}
                        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3.5">
                          <h4 className="text-xs font-mono font-bold uppercase text-slate-800 tracking-wider flex items-center gap-1.5 border-b border-slate-100 pb-2">
                            <Shield className="w-4 h-4 text-orange-500" />
                            <span>General Specifications</span>
                          </h4>

                          {isDetailEditMode ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
                              <div className="space-y-1">
                                <label className="text-[10px] font-mono font-bold uppercase text-slate-400">Hazard Title</label>
                                <input
                                  type="text"
                                  value={editForm.title}
                                  onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 font-semibold text-slate-800 focus:bg-white"
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-[10px] font-mono font-bold uppercase text-slate-400">Location</label>
                                <input
                                  type="text"
                                  value={editForm.location}
                                  onChange={(e) => setEditForm({...editForm, location: e.target.value})}
                                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 font-semibold text-slate-800 focus:bg-white"
                                />
                              </div>
                              <div className="space-y-1 md:col-span-2">
                                <label className="text-[10px] font-mono font-bold uppercase text-slate-400">Hazard Description</label>
                                <textarea
                                  value={editForm.description}
                                  onChange={(e) => setEditForm({...editForm, description: e.target.value})}
                                  rows={2}
                                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 font-semibold text-slate-800 focus:bg-white"
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-[10px] font-mono font-bold uppercase text-slate-400">Department</label>
                                <select
                                  value={editForm.responsibleDept}
                                  onChange={(e) => setEditForm({...editForm, responsibleDept: e.target.value})}
                                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 font-semibold text-slate-800 focus:bg-white cursor-pointer"
                                >
                                  {DEPARTMENTS.map(d => (
                                    <option key={d} value={d}>{d}</option>
                                  ))}
                                </select>
                              </div>
                              <div className="space-y-1">
                                <label className="text-[10px] font-mono font-bold uppercase text-slate-400">Risk Level</label>
                                <select
                                  value={editForm.riskLevel}
                                  onChange={(e) => setEditForm({...editForm, riskLevel: e.target.value})}
                                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 font-semibold text-slate-800 focus:bg-white cursor-pointer"
                                >
                                  <option value="Low">Low</option>
                                  <option value="Moderate">Moderate</option>
                                  <option value="High">High</option>
                                  <option value="Critical">Critical</option>
                                </select>
                              </div>
                              <div className="space-y-1">
                                <label className="text-[10px] font-mono font-bold uppercase text-slate-400">Dossier Status</label>
                                <select
                                  value={editForm.status}
                                  onChange={(e) => setEditForm({...editForm, status: e.target.value})}
                                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 font-semibold text-slate-800 focus:bg-white cursor-pointer"
                                >
                                  <option value="Open">Open</option>
                                  <option value="Under Review">Under Review</option>
                                  <option value="In Progress">In Progress</option>
                                  <option value="Awaiting Verification">Awaiting Verification</option>
                                  <option value="Closed">Closed</option>
                                </select>
                              </div>
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 md:grid-cols-3 gap-y-4 gap-x-3 text-xs">
                              <div>
                                <span className="block text-[10px] font-mono uppercase text-slate-400">Hazard ID</span>
                                <span className="font-mono font-black text-slate-800 uppercase">{selectedHazardData.id}</span>
                              </div>
                              <div>
                                <span className="block text-[10px] font-mono uppercase text-slate-400">Hazard Category</span>
                                <span className="font-semibold text-slate-700">{selectedHazardData.category || 'Safety Hazards'}</span>
                              </div>
                              <div>
                                <span className="block text-[10px] font-mono uppercase text-slate-400">Hazard Type</span>
                                <span className="font-semibold text-slate-700">{selectedHazardData.type || 'Operational Vulnerability'}</span>
                              </div>
                              <div>
                                <span className="block text-[10px] font-mono uppercase text-slate-400">Risk Level</span>
                                <span className={`inline-flex items-center gap-1 font-mono font-extrabold uppercase text-[10px] ${
                                  selectedHazardData.riskLevel === 'Critical' ? 'text-red-650 text-red-600 bg-red-100/50 px-2 py-0.5 rounded' : 'text-amber-600'
                                }`}>
                                  {selectedHazardData.riskLevel || 'Moderate'}
                                </span>
                              </div>
                              <div>
                                <span className="block text-[10px] font-mono uppercase text-slate-400">Severity</span>
                                <span className="font-semibold text-slate-700">{selectedHazardData.severity || 'Medium'}</span>
                              </div>
                              <div>
                                <span className="block text-[10px] font-mono uppercase text-slate-400">Location</span>
                                <span className="font-bold text-slate-800">{selectedHazardData.location || 'CNC Shop C'}</span>
                              </div>
                              <div>
                                <span className="block text-[10px] font-mono uppercase text-slate-400">Department</span>
                                <span className="font-semibold text-slate-700">{selectedHazardData.responsibleDept || selectedHazardData.reportingDept || 'Production'}</span>
                              </div>
                              <div>
                                <span className="block text-[10px] font-mono uppercase text-slate-400">Status</span>
                                <span className={`inline-block px-1.5 py-0.5 rounded font-mono font-black uppercase text-[9px] ${
                                  selectedHazardData.status === 'Closed' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                                }`}>
                                  {selectedHazardData.status || 'Open'}
                                </span>
                              </div>
                              <div>
                                <span className="block text-[10px] font-mono uppercase text-slate-400">Reported Time</span>
                                <span className="font-semibold text-slate-600 block truncate">
                                  {selectedHazardData.createdAt ? new Date(selectedHazardData.createdAt).toLocaleString() : 'N/A'}
                                </span>
                              </div>
                              <div className="col-span-2 md:col-span-3 pt-2">
                                <span className="block text-[10px] font-mono uppercase text-slate-400">Details Brief</span>
                                <p className="text-slate-800 font-medium leading-relaxed bg-slate-50 border border-slate-100 rounded-lg p-2.5 mt-1 whitespace-pre-wrap">
                                  {selectedHazardData.description || 'No descriptive statement provided.'}
                                </p>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* REPORTER INFORMATION */}
                        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3.5">
                          <h4 className="text-xs font-mono font-bold uppercase text-slate-850 tracking-wider flex items-center gap-1.5 border-b border-slate-100 pb-2 text-slate-800">
                            <User className="w-4 h-4 text-orange-500" />
                            <span>Reporter & Whistleblower Dossier</span>
                          </h4>
                          <div className="grid grid-cols-2 gap-4 text-xs font-sans">
                            <div>
                              <span className="block text-[10px] font-mono uppercase text-slate-400 font-bold">Reported By</span>
                              <span className="font-bold text-slate-800">{selectedHazardData.uploadedBy || 'Whistleblower Operator'}</span>
                            </div>
                            <div>
                              <span className="block text-[10px] font-mono uppercase text-slate-400 font-bold">Employee ID</span>
                              <span className="font-mono font-bold text-slate-750">EMP-{selectedHazardId?.split('-')[1] || '88392'}</span>
                            </div>
                            <div>
                              <span className="block text-[10px] font-mono uppercase text-slate-400 font-bold">Reporting Dept</span>
                              <span className="font-semibold text-slate-700">{selectedHazardData.reportingDept || 'Quality & Standard'}</span>
                            </div>
                            <div>
                              <span className="block text-[10px] font-mono uppercase text-slate-400 font-bold">Designation</span>
                              <span className="font-semibold text-slate-750">Factory Safety Rep</span>
                            </div>
                          </div>
                        </div>

                        {/* ASSIGNMENT INFORMATION */}
                        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3.5">
                          <h4 className="text-xs font-mono font-bold uppercase text-slate-850 tracking-wider flex items-center gap-1.5 border-b border-slate-100 pb-2 text-slate-800">
                            <Building className="w-4 h-4 text-orange-500" />
                            <span>In-House Investigator Allocation</span>
                          </h4>
                          {isDetailEditMode ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
                              <div className="space-y-1">
                                <label className="text-[10px] font-mono font-bold uppercase text-slate-400">Assigned Investigator</label>
                                <input
                                  type="text"
                                  value={editForm.assignedTo}
                                  onChange={(e) => setEditForm({...editForm, assignedTo: e.target.value})}
                                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 font-semibold text-slate-800 focus:bg-white"
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-[10px] font-mono font-bold uppercase text-slate-400">Escalation Handler Name</label>
                                <input
                                  type="text"
                                  value={editForm.currentEscalationOwnerName}
                                  onChange={(e) => setEditForm({...editForm, currentEscalationOwnerName: e.target.value})}
                                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 font-semibold text-slate-800 focus:bg-white"
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-[10px] font-mono font-bold uppercase text-slate-400">Escalation Handler Role</label>
                                <input
                                  type="text"
                                  value={editForm.currentEscalationRole}
                                  onChange={(e) => setEditForm({...editForm, currentEscalationRole: e.target.value})}
                                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 font-semibold text-slate-800 focus:bg-white"
                                />
                              </div>
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 text-xs font-sans">
                              <div>
                                <span className="block text-[10px] font-mono uppercase text-slate-400">Assigned To</span>
                                <span className="font-bold text-slate-800">{selectedHazardData.assignedTo || 'Unassigned Duty Officer'}</span>
                              </div>
                              <div>
                                <span className="block text-[10px] font-mono uppercase text-slate-400">Duty Department</span>
                                <span className="font-semibold text-slate-700">{selectedHazardData.responsibleDept || 'HSE Board'}</span>
                              </div>
                              <div>
                                <span className="block text-[10px] font-mono uppercase text-slate-400 font-bold">Escalation Level</span>
                                <span className="font-extrabold text-orange-600 font-mono">Level {selectedHazardData.currentEscalationLevel || 1}</span>
                              </div>
                              <div>
                                <span className="block text-[10px] font-mono uppercase text-slate-400 font-bold">Responsible Person</span>
                                <span className="font-semibold text-slate-700">{selectedHazardData.currentEscalationOwnerName || selectedHazardData.assignedTo || 'Senior Inspector'}</span>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* ATTACHMENTS (Before Images, Supporting documents) */}
                        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3.5">
                          <h4 className="text-xs font-mono font-bold uppercase text-slate-850 tracking-wider flex items-center gap-1.5 border-b border-slate-100 pb-2 text-slate-800">
                            <Paperclip className="w-4 h-4 text-orange-500" />
                            <span>Dossier Attachment Vault</span>
                          </h4>

                          <div className="space-y-3.5">
                            {/* Images */}
                            {selectedHazardData.image && (
                              <div className="space-y-1">
                                <span className="block text-[10px] font-mono uppercase text-slate-400 font-bold">Before Image Asset</span>
                                <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-900 max-h-[190px] flex items-center justify-center">
                                  <img 
                                    src={selectedHazardData.image} 
                                    alt="Before state" 
                                    className="object-contain max-h-[185px] hover:scale-105 transition-all cursor-zoom-in"
                                    referrerPolicy="no-referrer"
                                  />
                                </div>
                              </div>
                            )}

                            {/* Standard document indicators */}
                            <div className="space-y-2">
                              <span className="block text-[10px] font-mono uppercase text-slate-400 font-bold">Evidence & Manual Papers</span>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                                <a
                                  href="#download"
                                  onClick={(e) => {
                                    e.preventDefault();
                                    alert(`Initiating download for LOTO_Field_Safety_Audits_${selectedHazardId}.pdf (450 KB)`);
                                  }}
                                  className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100/60 flex items-center gap-2.5 font-mono text-[11px] text-slate-700 cursor-pointer select-none transition-colors"
                                >
                                  <FileText className="w-4 h-4 text-red-500" />
                                  <div className="truncate flex-1">
                                    <div className="font-bold text-slate-800 truncate">LOTO_Field_Safety_Audit.pdf</div>
                                    <div className="text-[9px] text-slate-400 uppercase font-bold">450 KB | Signed PDF</div>
                                  </div>
                                </a>
                                <a
                                  href="#download"
                                  onClick={(e) => {
                                    e.preventDefault();
                                    alert(`Downloading HSE_Operational_Brief_${selectedHazardId}.docx (1.2 MB)`);
                                  }}
                                  className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100/60 flex items-center gap-2.5 font-mono text-[11px] text-slate-700 cursor-pointer select-none transition-colors"
                                >
                                  <File className="w-4 h-4 text-blue-500" />
                                  <div className="truncate flex-1">
                                    <div className="font-bold text-slate-800 truncate">HSE_Operational_Brief.docx</div>
                                    <div className="text-[9px] text-slate-400 uppercase font-bold">1.2 MB | Office Word</div>
                                  </div>
                                </a>
                              </div>
                            </div>
                          </div>
                        </div>

                      </div>
                    )}

                    {/* CORRECTIVE ACTIONS TAB */}
                    {activeDetailTab === 'actions' && (
                      <div className="space-y-5">
                        
                        {/* CORRECTIVE ACTION & PLAN WORKFLOW */}
                        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-4">
                          <h4 className="text-xs font-mono font-bold uppercase text-slate-800 tracking-wider flex items-center gap-1.5 border-b border-slate-100 pb-2">
                            <CheckCircle2 className="w-4 h-4 text-orange-500" />
                            <span>Incident Corrective Action Specifications</span>
                          </h4>

                          {isDetailEditMode ? (
                            <div className="space-y-3.5 text-xs text-sans">
                              <div className="space-y-1">
                                <label className="text-[10px] font-mono font-bold uppercase text-slate-400">Corrective Action Plan</label>
                                <textarea
                                  value={editForm.correctiveAction}
                                  onChange={(e) => setEditForm({...editForm, correctiveAction: e.target.value})}
                                  rows={3}
                                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 font-semibold text-slate-800 focus:bg-white"
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-[10px] font-mono font-bold uppercase text-slate-400">Preventive HSE Instructions</label>
                                <textarea
                                  value={editForm.preventiveAction}
                                  onChange={(e) => setEditForm({...editForm, preventiveAction: e.target.value})}
                                  rows={2}
                                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 font-semibold text-slate-800 focus:bg-white"
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-[10px] font-mono font-bold uppercase text-slate-400">Target Resolution Date</label>
                                <input
                                  type="date"
                                  value={editForm.targetCompletionDate}
                                  onChange={(e) => setEditForm({...editForm, targetCompletionDate: e.target.value})}
                                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 font-semibold text-slate-800 focus:bg-white cursor-pointer"
                                />
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-4 text-xs font-sans">
                              <div>
                                <span className="block text-[10px] font-mono uppercase text-slate-400 font-bold">Planned Action Description</span>
                                <div className="p-3 bg-slate-50 border border-slate-100 rounded-xl mt-1 text-slate-800 font-semibold leading-relaxed">
                                  {selectedHazardData.correctiveAction || 'No prescriptive corrective action statement logged.'}
                                </div>
                              </div>
                              <div>
                                <span className="block text-[10px] font-mono uppercase text-slate-400 font-bold">HSE Preventive Mandates</span>
                                <p className="text-slate-705 text-slate-700 italic font-semibold mt-1">
                                  {selectedHazardData.preventiveAction || 'Preventive directives pending review.'}
                                </p>
                              </div>
                              <div className="grid grid-cols-2 gap-4">
                                <div>
                                  <span className="block text-[10px] font-mono uppercase text-slate-400 font-bold">Action Owner</span>
                                  <span className="font-bold text-slate-800">{selectedHazardData.assignedTo || 'duty_operator_field_chief'}</span>
                                </div>
                                <div>
                                  <span className="block text-[10px] font-mono uppercase text-slate-400 font-bold">Target Completion Date</span>
                                  <span className="font-semibold text-slate-700">
                                    {selectedHazardData.targetCompletionDate ? new Date(selectedHazardData.targetCompletionDate).toLocaleDateString() : 'Immediate'}
                                  </span>
                                </div>
                                <div>
                                  <span className="block text-[10px] font-mono uppercase text-slate-400 font-bold">Actual Completion Date</span>
                                  <span className="font-semibold text-slate-700">
                                    {selectedHazardData.status === 'Closed' ? new Date(selectedHazardData.closureDate || selectedHazardData.createdAt || '').toLocaleDateString() : 'Pending Closure Verification'}
                                  </span>
                                </div>
                                <div>
                                  <span className="block text-[10px] font-mono uppercase text-slate-400 font-bold">AI HSE Agent Verification Status</span>
                                  <span className={`inline-flex items-center gap-1 font-mono text-[9px] font-bold uppercase ${
                                    selectedHazardData.aiVerificationResult ? 'text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded' : 'text-slate-400 tracking-wider'
                                  }`}>
                                    {typeof selectedHazardData.aiVerificationResult === 'string'
                                      ? selectedHazardData.aiVerificationResult
                                      : (selectedHazardData.aiVerificationResult && typeof selectedHazardData.aiVerificationResult === 'object'
                                          ? `${(selectedHazardData.aiVerificationResult as any).hazardRemoved} (Conf: ${Math.round((selectedHazardData.aiVerificationResult as any).confidence * 100)}%)`
                                          : 'PENDING FIELD PROOF'
                                        )}
                                  </span>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* ================================================== */}
                        {/* RECURRING HAZARD INTELLIGENCE & MANAGEMENT (FULL PANEL) */}
                        {/* ================================================== */}
                        <div className="bg-slate-50 border border-slate-200 rounded-3xl p-5 space-y-5 shadow-sm">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-3">
                            <div className="flex items-center gap-2">
                              <div className="w-8 h-8 rounded-xl bg-orange-500/10 flex items-center justify-center">
                                <Activity className="w-4 h-4 text-orange-600" />
                              </div>
                              <div>
                                <h4 className="text-xs font-bold font-sans text-slate-800 uppercase tracking-wide">
                                  HSE Recurring Hazard Intelligence
                                </h4>
                                <p className="text-[10px] font-mono text-slate-550 text-slate-500 uppercase">
                                  Automated Cluster Analysis & Management
                                </p>
                              </div>
                            </div>
                            <span className={`inline-flex px-2 py-0.5 rounded-full text-[9px] font-mono font-bold uppercase border ${
                              selectedHazardData.isRecurring
                                ? 'bg-orange-50 text-orange-700 border-orange-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}>
                              {selectedHazardData.isRecurring ? '⚠️ RECURRING CLUSTER ACTIVE' : 'SINGLE EVENT RISK'}
                            </span>
                          </div>

                          {/* Recurrence Hazard Family Dashboard Widgets */}
                          {selectedHazardData.isRecurring ? (
                            <div className="space-y-4">
                              <div className="grid grid-cols-2 gap-3.5 text-xs">
                                <div className="bg-white border border-slate-200 p-3 rounded-2xl">
                                  <span className="block text-[10px] font-mono uppercase text-slate-400">Total Cluster Reports</span>
                                  <span className="text-lg font-black text-slate-800">{selectedHazardData.recurrenceCount || 1} Occurrences</span>
                                </div>
                                <div className="bg-white border border-slate-200 p-3 rounded-2xl">
                                  <span className="block text-[10px] font-mono uppercase text-slate-400">Master Family ID</span>
                                  <span className="text-sm font-mono font-extrabold text-slate-800 block truncate" title={selectedHazardData.masterHazardId}>
                                    {selectedHazardData.masterHazardId || selectedHazardData.id}
                                  </span>
                                </div>
                                <div className="bg-white border border-slate-200 p-3 rounded-2xl">
                                  <span className="block text-[10px] font-mono uppercase text-slate-400 font-bold">First Observed</span>
                                  <span className="font-semibold text-slate-600 block truncate">
                                    {selectedHazardData.firstOccurrenceDate ? new Date(selectedHazardData.firstOccurrenceDate).toLocaleDateString() : 'N/A'}
                                  </span>
                                </div>
                                <div className="bg-white border border-slate-200 p-3 rounded-2xl">
                                  <span className="block text-[10px] font-mono uppercase text-slate-400 font-bold">Last Observed</span>
                                  <span className="font-semibold text-slate-600 block truncate">
                                    {selectedHazardData.lastOccurrenceDate ? new Date(selectedHazardData.lastOccurrenceDate).toLocaleDateString() : 'N/A'}
                                  </span>
                                </div>
                              </div>

                              {/* AI Risk Score Slider Gauge & Prediction Panel */}
                              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3.5">
                                <div className="flex justify-between items-center text-xs">
                                  <span className="font-mono text-[10px] uppercase text-slate-400 font-bold">Heuristic Recurrence Risk Score</span>
                                  <span className={`px-2 py-0.5 rounded font-mono font-black border ${
                                    (selectedHazardData.recurrenceRiskScore || 0) >= 80 ? 'bg-red-50 text-red-700 border-red-200 animate-pulse' :
                                    (selectedHazardData.recurrenceRiskScore || 0) >= 60 ? 'bg-rose-50 text-rose-600 border-rose-100' :
                                    (selectedHazardData.recurrenceRiskScore || 0) >= 40 ? 'bg-amber-50 text-amber-700 border-amber-200' :
                                    'bg-emerald-50 text-emerald-700 border-emerald-100'
                                  }`}>
                                    {selectedHazardData.recurrenceRiskScore || 0}% RISK
                                  </span>
                                </div>
                                
                                <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden border border-slate-200 relative">
                                  <div 
                                    className={`h-full rounded-full transition-all duration-500 ${
                                      (selectedHazardData.recurrenceRiskScore || 0) >= 80 ? 'bg-red-600' :
                                      (selectedHazardData.recurrenceRiskScore || 0) >= 60 ? 'bg-rose-500' :
                                      (selectedHazardData.recurrenceRiskScore || 0) >= 40 ? 'bg-amber-500' :
                                      'bg-emerald-500'
                                    }`}
                                    style={{ width: `${selectedHazardData.recurrenceRiskScore || 0}%` }}
                                  />
                                </div>

                                <div className="bg-slate-50 border border-slate-150 rounded-xl p-3 text-xs space-y-1.5 font-sans">
                                  <div className="flex items-center gap-1.5 text-[10px] font-mono font-extrabold uppercase text-slate-500">
                                    <Sparkles className="w-3.5 h-3.5 text-orange-500" />
                                    <span>AI Predictive Threat Analytics</span>
                                  </div>
                                  <p className="font-bold text-slate-800">
                                    {(() => {
                                      const score = selectedHazardData.recurrenceRiskScore || 0;
                                      if (score >= 80) return `⚠️ Prediction: Highly likely to reoccur within 7-10 days. Immediate systemic review needed.`;
                                      if (score >= 60) return `🚨 Prediction: High Risk. Active reoccurrence expected within 14-20 days.`;
                                      if (score >= 40) return `⚠️ Prediction: Moderate Risk. Recurrence potential registered within 30-45 days.`;
                                      return `✓ Prediction: Controlled. Low recurrence potential in current quarter.`;
                                    })()}
                                  </p>
                                  <p className="text-slate-500 text-[11px] leading-relaxed">
                                    This hazard cluster spans {selectedHazardData.recurrenceCount || 1} distinct events. 
                                    {selectedHazardData.firstOccurrenceDate && selectedHazardData.lastOccurrenceDate ? (
                                      ` The frequency rate clusters across ${Math.max(1, Math.round(Math.abs(new Date(selectedHazardData.lastOccurrenceDate).getTime() - new Date(selectedHazardData.firstOccurrenceDate).getTime()) / (1000 * 3600 * 24)))} absolute days.`
                                    ) : ''} Previous closures have been bypassed due to continuous wear or failing controls.
                                  </p>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <p className="text-xs text-slate-500 leading-relaxed font-sans bg-white border border-slate-200 p-3 rounded-2xl">
                              ✓ System scan confirms this is currently registered as a singular risk event. No departmental or location-based recurrence clusters have bypassed safe operational bounds.
                            </p>
                          )}

                          {/* ----------------- ROOT CAUSE ANALYSIS SECTION (5-WHY) ----------------- */}
                          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-slate-100 pb-2">
                              <span className="text-xs font-bold font-sans text-slate-800 uppercase tracking-wide">
                                Root Cause Analysis (5-Why Protocol)
                              </span>
                              <span className={`inline-flex items-center gap-1 px-2 py-0.2 rounded font-mono text-[9px] font-black uppercase border ${
                                selectedHazardData.rootCauseStatus === 'Root Cause Completed'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-250'
                                  : 'bg-amber-50 text-amber-700 border-amber-250'
                              }`}>
                                {selectedHazardData.rootCauseStatus || 'Root Cause Pending'}
                              </span>
                            </div>

                            <p className="text-[11px] font-sans text-slate-500 leading-relaxed">
                              {selectedHazardData.recurrenceCount && selectedHazardData.recurrenceCount >= 5 ? (
                                <strong className="text-red-600 block mb-1">
                                  🚨 CRITICAL MULTIPLE LIMIT REACHED: 5-Why RCA Workflow is strictly mandatory for compliance.
                                </strong>
                              ) : (
                                "5-Why analyses assist in tracking structural failures to prevent repeat issues."
                              )}
                            </p>

                            {/* 5-Why form inputs */}
                            <div className="space-y-2 text-xs">
                              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                <span className="font-mono font-bold text-slate-400 w-12 shrink-0">Why 1:</span>
                                <input
                                  type="text"
                                  placeholder="Why did this hazard conditions manifest?"
                                  value={why1}
                                  onChange={(e) => setWhy1(e.target.value)}
                                  className="flex-1 bg-slate-50 border border-slate-200 rounded-lg p-2 font-medium text-slate-800 outline-none focus:border-orange-400 text-[11.5px]"
                                />
                              </div>
                              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                <span className="font-mono font-bold text-slate-400 w-12 shrink-0">Why 2:</span>
                                <input
                                  type="text"
                                  placeholder="Why was this condition not captured/prevented earlier?"
                                  value={why2}
                                  onChange={(e) => setWhy2(e.target.value)}
                                  className="flex-1 bg-slate-50 border border-slate-200 rounded-lg p-2 font-medium text-slate-800 outline-none focus:border-orange-400 text-[11.5px]"
                                />
                              </div>
                              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                <span className="font-mono font-bold text-slate-400 w-12 shrink-0">Why 3:</span>
                                <input
                                  type="text"
                                  placeholder="Why did current equipment/auditing safeguards fail?"
                                  value={why3}
                                  onChange={(e) => setWhy3(e.target.value)}
                                  className="flex-1 bg-slate-50 border border-slate-200 rounded-lg p-2 font-medium text-slate-800 outline-none focus:border-orange-400 text-[11.5px]"
                                />
                              </div>
                              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                <span className="font-mono font-bold text-slate-400 w-12 shrink-0">Why 4:</span>
                                <input
                                  type="text"
                                  placeholder="Why did check/maintenance intervals fail to flag this?"
                                  value={why4}
                                  onChange={(e) => setWhy4(e.target.value)}
                                  className="flex-1 bg-slate-50 border border-slate-200 rounded-lg p-2 font-medium text-slate-800 outline-none focus:border-orange-400 text-[11.5px]"
                                />
                              </div>
                              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                <span className="font-mono font-bold text-slate-400 w-12 shrink-0">Why 5:</span>
                                <input
                                  type="text"
                                  placeholder="Identify the fundamental system-level Root Cause"
                                  value={why5}
                                  onChange={(e) => setWhy5(e.target.value)}
                                  className="flex-1 bg-slate-50 border border-slate-200 rounded-lg p-2 font-medium text-slate-800 outline-none focus:border-orange-400 text-[11.5px]"
                                />
                              </div>
                            </div>

                            {/* 5-Why actions */}
                            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
                              <button
                                type="button"
                                onClick={() => {
                                  const desc = (selectedHazardData?.description || selectedHazardData?.title || '').toLowerCase();
                                  let answers = {
                                    why1: "Excess hydraulic oil accumulated in a pool on the main sewing floor.",
                                    why2: "Workstation machine reservoir seals degraded and started slowly dripping.",
                                    why3: "Thermal cycling wore down older gaskets faster than standard 90-day checklists count for.",
                                    why4: "The gaskets were low-grade materials and had not been tested for continuous double-shifts.",
                                    why5: "HSE and procurement standards lack durability checks for active continuous shift workstations."
                                  };
                                  if (desc.includes('cable') || desc.includes('wire') || desc.includes('trip') || desc.includes('exposed')) {
                                    answers = {
                                      why1: "Unshielded live power adapters laid exposed across the main heavy transit corridor.",
                                      why2: "An aux electrical motor was rigged up without structural frame trunking.",
                                      why3: "No underground utility trenches or cable-ramps are implemented in transit zones.",
                                      why4: "The safety-check procedures omit physical check-offs for newly added electrical equipment.",
                                      why5: "The change-management process does not require active safety walkthroughs prior to machine boot-up."
                                    };
                                  } else if (desc.includes('chemical') || desc.includes('ventilation') || desc.includes('smoke') || desc.includes('fume') || desc.includes('dust')) {
                                    answers = {
                                      why1: "Chemical solvents and vapors exceeded the exposure limits in sewing bay 2.",
                                      why2: "The fan filter system was choked with particulate fabric dust, sinking suction power.",
                                      why3: "Supervisors omitted to verify pressure readings on local exhaust ventilation gauges.",
                                      why4: "Maintenance schedules missed checking localized exhaust extractors due to a missing spreadsheet entry.",
                                      why5: "We lack an integrated enterprise asset management system for scheduling physical ventilation audits."
                                    };
                                  }
                                  setWhy1(answers.why1);
                                  setWhy2(answers.why2);
                                  setWhy3(answers.why3);
                                  setWhy4(answers.why4);
                                  setWhy5(answers.why5);
                                }}
                                className="bg-slate-150 hover:bg-slate-200 text-slate-700 font-mono text-[10px] font-bold px-3 py-1.8 rounded-xl border border-slate-200/60 cursor-pointer flex items-center gap-1 transition-all"
                              >
                                <Sparkles className="w-3.5 h-3.5 text-orange-500 animate-bounce" />
                                <span>AI-Assisted Template (RCA)</span>
                              </button>
                              <button
                                type="button"
                                onClick={handleSaveRca}
                                className="bg-orange-600 hover:bg-orange-700 text-white font-mono text-[10px] font-bold px-4 py-1.8 rounded-xl shrink-0 cursor-pointer flex items-center gap-1 shadow-sm hover:shadow active:scale-98 transition-all"
                              >
                                <CheckSquare className="w-3.5 h-3.5 text-white" />
                                <span>Save 5-Why RCA</span>
                              </button>
                            </div>
                          </div>

                          {/* ----------------- PERMANENT CORRECTIVE DESIGN (CAPA) ----------------- */}
                          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
                            <h4 className="text-xs font-bold font-sans text-slate-800 uppercase tracking-wide border-b border-slate-100 pb-2">
                              Permanent Action Tracking & Effectiveness Review
                            </h4>

                            <div className="space-y-3.5 text-xs">
                              <div className="space-y-1">
                                <label className="text-[10px] font-mono font-bold uppercase text-slate-400">
                                  Temporary Containment Action (First Patch Action)
                                </label>
                                <textarea
                                  placeholder="What immediate patch actions were executed to isolate the hazard?"
                                  value={temporaryFix}
                                  onChange={(e) => setTemporaryFix(e.target.value)}
                                  rows={1}
                                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 font-medium text-slate-800 focus:bg-white outline-none focus:border-orange-400 text-[11.5px]"
                                />
                              </div>

                              <div className="space-y-1">
                                <label className="text-[10px] font-mono font-bold uppercase text-slate-400">
                                  Permanent Corrective Safeguard (Systemic Lock)
                                </label>
                                <textarea
                                  placeholder="What Permanent Corrective / Preventive actions are implemented?"
                                  value={permanentFix}
                                  onChange={(e) => setPermanentFix(e.target.value)}
                                  rows={1.5}
                                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 font-medium text-slate-800 focus:bg-white outline-none focus:border-orange-400 text-[11.5px]"
                                />
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                <div className="space-y-1">
                                  <label className="text-[10px] font-mono font-bold uppercase text-slate-400">
                                    Verification & Execution Audit Date
                                  </label>
                                  <input
                                    type="date"
                                    value={verificationDate}
                                    onChange={(e) => setVerificationDate(e.target.value)}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 font-semibold text-slate-800 focus:bg-white cursor-pointer outline-none focus:border-orange-400"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <label className="text-[10px] font-mono font-bold uppercase text-slate-400">
                                    Safeguard Effectiveness Level Status
                                  </label>
                                  <select
                                    value={effectivenessStatus}
                                    onChange={(e: any) => setEffectivenessStatus(e.target.value)}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 font-bold text-slate-800 focus:bg-white cursor-pointer outline-none focus:border-orange-400"
                                  >
                                    <option value="Awaiting Observation">Awaiting Field Observation</option>
                                    <option value="Pending Review">Pending Audit Review</option>
                                    <option value="Effective">Effective (Systemic Resolved)</option>
                                    <option value="Ineffective">Ineffective (Re-appeared)</option>
                                  </select>
                                </div>
                              </div>

                              <div className="space-y-1">
                                <label className="text-[10px] font-mono font-bold uppercase text-slate-400">
                                  Audit Testing & Effectiveness Comments
                                </label>
                                <textarea
                                  placeholder="What parameters or shifts were observed to confirm the hazard was 100% neutralized?"
                                  value={effectivenessReview}
                                  onChange={(e) => setEffectivenessReview(e.target.value)}
                                  rows={1.5}
                                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 font-medium text-slate-800 focus:bg-white outline-none focus:border-orange-400 text-[11.5px]"
                                />
                              </div>
                            </div>

                            <div className="flex justify-end pt-2 border-t border-slate-100">
                              <button
                                type="button"
                                onClick={handleSaveCapa}
                                className="bg-slate-800 hover:bg-slate-900 text-white font-mono text-[10px] font-bold px-4 py-2 rounded-xl cursor-pointer flex items-center gap-1 hover:shadow active:scale-98 transition-all"
                              >
                                <CheckSquare className="w-3.5 h-3.5 text-white" />
                                <span>Save CAPA Audit Trackers</span>
                              </button>
                            </div>
                          </div>

                          {/* Action feedbacks */}
                          {rcSubmitSuccess && (
                            <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10.5px] p-2.5 rounded-lg font-mono font-bold text-center">
                              ✓ {rcSubmitSuccess}
                            </div>
                          )}
                          {rcSubmitError && (
                            <div className="bg-red-50 border border-red-200 text-red-700 text-[10.5px] p-2.5 rounded-lg font-mono font-bold text-center">
                              ⚠ {rcSubmitError}
                            </div>
                          )}
                        </div>

                        {/* PROGRESS AND VERIFICATION TRACK - WITH VISUAL FILL */}
                        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-4">
                          <h4 className="text-xs font-mono font-bold uppercase text-slate-850 tracking-wider flex items-center gap-1.5 border-b border-slate-100 pb-2 text-slate-800">
                            <TrendingUp className="w-4 h-4 text-orange-500" />
                            <span>Action Advancement Tracker</span>
                          </h4>

                          <div className="space-y-2 text-xs font-sans">
                            <span className="block text-[10px] font-mono uppercase text-slate-400 font-bold">Advancement Progress</span>
                            <div className="flex items-center gap-3.5">
                              <div className="flex-1 bg-slate-100 rounded-full h-3 overflow-hidden relative border border-slate-200">
                                <div 
                                  className="bg-orange-500 h-full rounded-full transition-all duration-300"
                                  style={{ width: `${selectedHazardData.status === 'Closed' ? 100 : 55}%` }}
                                />
                              </div>
                              <span className="font-mono font-bold text-xs text-orange-600">
                                {selectedHazardData.status === 'Closed' ? '100%' : '55%'}
                              </span>
                            </div>
                          </div>
                        </div>

                      </div>
                    )}

                    {/* WORKFLOW TAB (APPROVALS) */}
                    {activeDetailTab === 'workflow' && (
                      <div className="space-y-4">
                        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-4">
                          <div className="border-b border-slate-100 pb-3">
                            <h4 className="text-xs font-mono font-bold uppercase text-slate-800 tracking-wider flex items-center gap-1.5">
                              <UserCheck className="w-4 h-4 text-orange-500" />
                              <span>HSE Stage Gates & Approvals</span>
                            </h4>
                            <p className="text-[10px] text-slate-400 font-medium font-sans mt-0.5">Authorized Level 3+ personnel can toggle clearance validation nodes.</p>
                          </div>

                          <div className="space-y-3">
                            {/* Gate 1 */}
                            <div className="flex items-start justify-between p-3 rounded-xl border border-slate-150 bg-slate-50/60 text-xs">
                              <div className="space-y-1">
                                <span className="font-bold text-xs text-slate-800 block">Supervisor Review Node</span>
                                <span className="text-[10px] text-slate-400 block font-mono">
                                  {approvals.supervisorReview ? `Approved on ${new Date(approvals.supervisorDate || Date.now()).toLocaleDateString()}` : 'Gate Awaiting Supervisor Sign-Off'}
                                </span>
                              </div>
                              <button
                                type="button"
                                disabled={!isAuthorized}
                                onClick={() => handleToggleSpecificApproval('supervisorReview')}
                                className={`px-2.5 py-1 text-[10px] font-mono font-extrabold tracking-wider rounded-lg uppercase cursor-pointer select-none transition-all ${
                                  approvals.supervisorReview 
                                  ? 'bg-emerald-100 text-emerald-800 font-bold' 
                                  : 'bg-slate-200 hover:bg-slate-300 text-slate-700 disabled:opacity-40'
                                }`}
                              >
                                {approvals.supervisorReview ? '● Approved' : 'Sign Off Gate'}
                              </button>
                            </div>

                            {/* Gate 2 */}
                            <div className="flex items-start justify-between p-3 rounded-xl border border-slate-150 bg-slate-50/60 text-xs">
                              <div className="space-y-1">
                                <span className="font-bold text-xs text-slate-800 block">HOD Validation Sign-Off</span>
                                <span className="text-[10px] text-slate-400 block font-mono">
                                  {approvals.hodApproval ? `Checked on ${new Date(approvals.hodDate || Date.now()).toLocaleDateString()}` : 'Gate Pending Department Head Check'}
                                </span>
                              </div>
                              <button
                                type="button"
                                disabled={!isAuthorized}
                                onClick={() => handleToggleSpecificApproval('hodApproval')}
                                className={`px-2.5 py-1 text-[10px] font-mono font-extrabold tracking-wider rounded-lg uppercase cursor-pointer select-none transition-all ${
                                  approvals.hodApproval 
                                  ? 'bg-emerald-100 text-emerald-800 font-bold' 
                                  : 'bg-slate-200 hover:bg-slate-300 text-slate-700 disabled:opacity-40'
                                }`}
                              >
                                {approvals.hodApproval ? '● Approved' : 'Sign Off Gate'}
                              </button>
                            </div>

                            {/* Gate 3 */}
                            <div className="flex items-start justify-between p-3 rounded-xl border border-slate-150 bg-slate-50/60 text-xs text-slate-800">
                              <div className="space-y-1 font-sans">
                                <span className="font-bold text-xs text-slate-800 block">Safety Team Verification</span>
                                <span className="text-[10px] text-slate-400 block font-mono">
                                  {approvals.safetyVerification ? `Verified on ${new Date(approvals.safetyDate || Date.now()).toLocaleDateString()}` : 'Requires Safety Director verification audit'}
                                </span>
                              </div>
                              <button
                                type="button"
                                disabled={!isAuthorized}
                                onClick={() => handleToggleSpecificApproval('safetyVerification')}
                                className={`px-2.5 py-1 text-[10px] font-mono font-extrabold tracking-wider rounded-lg uppercase cursor-pointer select-none transition-all ${
                                  approvals.safetyVerification 
                                  ? 'bg-emerald-100 text-emerald-800 font-bold' 
                                  : 'bg-slate-200 hover:bg-slate-300 text-slate-700 disabled:opacity-40'
                                }`}
                              >
                                {approvals.safetyVerification ? '● Verified' : 'Verify Gate'}
                              </button>
                            </div>

                            {/* Gate 4 */}
                            <div className="flex items-start justify-between p-3 rounded-xl border border-slate-150 bg-slate-50/60 text-xs">
                              <div className="space-y-1">
                                <span className="font-bold text-xs text-slate-800 block font-sans">Closure Approval Authorization</span>
                                <span className="text-[10px] text-slate-400 block font-mono">
                                  {approvals.closureApproval ? `Authorised on ${new Date(approvals.closureDate || Date.now()).toLocaleDateString()}` : 'Requires final System Administrator sign off'}
                                </span>
                              </div>
                              <button
                                type="button"
                                disabled={!isAuthorized}
                                onClick={() => handleToggleSpecificApproval('closureApproval')}
                                className={`px-2.5 py-1 text-[10px] font-mono font-extrabold tracking-wider rounded-lg uppercase cursor-pointer select-none transition-all ${
                                  approvals.closureApproval 
                                  ? 'bg-emerald-100 text-emerald-800 font-bold' 
                                  : 'bg-slate-200 hover:bg-slate-300 text-slate-700 disabled:opacity-40'
                                }`}
                              >
                                {approvals.closureApproval ? '● Closed' : 'Close Ticket'}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* COMMENTS AND REPLACEMENT (HISTORY TIMELINE WITH MULTI COMMENTS FEED) */}
                    {activeDetailTab === 'comments' && (
                      <div className="space-y-5">
                        
                        {/* COMMENTS WRITING WORK AREA */}
                        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-4">
                          <h4 className="text-xs font-mono font-bold uppercase text-slate-850 tracking-wider flex items-center gap-1.5 border-b border-slate-100 pb-2 text-slate-800">
                            <Clock className="w-4 h-4 text-orange-500" />
                            <span>Executive Board Discussion Panels</span>
                          </h4>

                          <div className="space-y-4 text-xs font-sans">
                            {/* Comment Section 1: Internal Comments */}
                            <div className="space-y-1">
                              <label className="text-[10px] font-mono uppercase text-slate-400 font-bold block">Internal Technical Comments</label>
                              <div className="flex gap-2">
                                <input
                                  type="text"
                                  placeholder="Type internal technical observations..."
                                  value={internalCommentInput}
                                  onChange={(e) => setInternalCommentInput(e.target.value)}
                                  className="flex-1 bg-slate-50 border border-slate-200 rounded-lg p-2 font-semibold text-slate-800 focus:bg-white text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleCommentInputSubmit('internal')}
                                  className="px-3 bg-slate-900 text-white hover:bg-slate-800 hover:shadow font-mono text-[10px] font-bold uppercase rounded-lg transition-all cursor-pointer"
                                >
                                  Post Note
                                </button>
                              </div>
                            </div>

                            {/* Comment Section 2: Safety Team Notes */}
                            <div className="space-y-1">
                              <label className="text-[10px] font-mono uppercase text-slate-400 font-bold block">Safety Board Directives</label>
                              <div className="flex gap-2">
                                <input
                                  type="text"
                                  placeholder="Type safety directors notes..."
                                  value={safetyNotesInput}
                                  onChange={(e) => setSafetyNotesInput(e.target.value)}
                                  className="flex-1 bg-slate-50 border border-slate-200 rounded-lg p-2 font-semibold text-slate-850 focus:bg-white text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleCommentInputSubmit('safety')}
                                  className="px-3 bg-slate-900 text-white hover:bg-slate-800 hover:shadow font-mono text-[10px] font-bold uppercase rounded-lg transition-all cursor-pointer"
                                >
                                  Post Note
                                </button>
                              </div>
                            </div>

                            {/* Comment Section 3: Management Remarks */}
                            <div className="space-y-1">
                              <label className="text-[10px] font-mono uppercase text-slate-400 font-bold block">Management Remarks & Sign-offs</label>
                              <div className="flex gap-2">
                                <input
                                  type="text"
                                  placeholder="Type executive clearance remarks..."
                                  value={managementRemarksInput}
                                  onChange={(e) => setManagementRemarksInput(e.target.value)}
                                  className="flex-1 bg-slate-50 border border-slate-200 rounded-lg p-2 font-semibold text-slate-850 focus:bg-white text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleCommentInputSubmit('management')}
                                  className="px-3 bg-slate-900 text-white hover:bg-slate-800 hover:shadow font-mono text-[10px] font-bold uppercase rounded-lg transition-all cursor-pointer"
                                >
                                  Post Note
                                </button>
                              </div>
                            </div>

                            {/* Comment Section 4: Closure Remarks */}
                            <div className="space-y-1">
                              <label className="text-[10px] font-mono uppercase text-slate-400 font-bold block">Closure Review & Verification Notes</label>
                              <div className="flex gap-2">
                                <input
                                  type="text"
                                  placeholder="Type closure assessment remarks..."
                                  value={closureRemarksInput}
                                  onChange={(e) => setClosureRemarksInput(e.target.value)}
                                  className="flex-1 bg-slate-50 border border-slate-200 rounded-lg p-2 font-semibold text-slate-850 focus:bg-white text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleCommentInputSubmit('closure')}
                                  className="px-3 bg-slate-900 text-white hover:bg-slate-800 hover:shadow font-mono text-[10px] font-bold uppercase rounded-lg transition-all cursor-pointer"
                                >
                                  Post Note
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* ACTIVITY TIMELINE CHRONOLOGY */}
                        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-4">
                          <h4 className="text-xs font-mono font-bold uppercase text-slate-850 tracking-wider flex items-center gap-1.5 border-b border-slate-100 pb-2 text-slate-800">
                            <Clock className="w-4 h-4 text-orange-500" />
                            <span>Audit Chronology & Activity Timeline</span>
                          </h4>

                          <div className="space-y-4">
                            {!selectedHazardData.history || selectedHazardData.history.length === 0 ? (
                              <p className="text-xs text-slate-400 font-mono italic">No transaction audits logged on this ticket dossier.</p>
                            ) : (
                              <div className="relative border-l border-slate-150 pl-4 space-y-4 ml-2">
                                {selectedHazardData.history.map((event, idx) => (
                                  <div key={idx} className="relative text-xs">
                                    <div className="absolute -left-[22px] top-1.5 w-2 w-2 h-2 h-2 rounded-full bg-orange-500 ring-4 ring-white" />
                                    <div className="space-y-1 bg-slate-50 border border-slate-100 p-2.5 rounded-xl">
                                      <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                                        <span className="font-extrabold uppercase text-slate-800 tracking-wider">
                                          {event.user} ({event.role})
                                        </span>
                                        <span>
                                          {new Date(event.timestamp).toLocaleString()}
                                        </span>
                                      </div>
                                      <span className="font-bold text-slate-800 tracking-tight block text-[11px] font-sans">
                                        Action executed: {event.action}
                                      </span>
                                      <p className="text-slate-650 leading-relaxed font-semibold text-[11px] mt-0.5 font-sans">
                                        {event.details}
                                      </p>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                      </div>
                    )}

                  </div>
                </div>
              ) : (
                <div className="p-6 text-center text-slate-500 font-mono text-xs">
                  An error occurred loading dossier content. Please refresh or check connection.
                </div>
              )}
            </div>

            {/* Footer containing save/cancel buttons if edit mode */}
            {isDetailEditMode && (
              <div className="bg-slate-100 px-5 py-3.5 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsDetailEditMode(false)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 font-mono hover:bg-slate-200 text-xs font-semibold text-slate-750 cursor-pointer select-none"
                >
                  Cancel Edits
                </button>
                <button
                  type="button"
                  onClick={handleSaveHazardEdits}
                  className="px-4 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-mono text-xs font-bold transition-all hover:scale-[1.02] hover:shadow cursor-pointer flex items-center gap-1"
                >
                  <Save className="w-4 h-4 text-white" />
                  Save Changes
                </button>
              </div>
            )}
          </div>
        </>
      )}

    </div>
  );
}
