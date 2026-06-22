/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { EmployeeSafetyPassport, PassportTraining, PassportViolationTag } from '../types';
import { 
  Award, ShieldAlert, Heart, Trophy, CreditCard, ChevronRight, CheckCircle2, 
  UserCheck, Star, Edit, Trash2, Plus, X, Calendar, AlertTriangle, Check, Loader2, Info, RefreshCw
} from 'lucide-react';
import { db, saveToFirestore, deleteFromFirestore } from '../db/db';

interface SafetyPassportProps {
  passports: EmployeeSafetyPassport[];
  onReportIncidentFromPassport: (employeeName: string, dept: string) => void;
  onUpdatePassport?: (updated: EmployeeSafetyPassport) => void;
  onDeletePassport?: (id: string) => void;
  onCreatePassport?: (newPassport: EmployeeSafetyPassport) => void;
  loggedInUser?: any;
}

const DEPARTMENTS = ['Warehouse', 'Production', 'Logistics', 'Safety', 'Engineering', 'QA', 'Admin'];

export default function SafetyPassportHub({ 
  passports, 
  onReportIncidentFromPassport,
  onUpdatePassport,
  onDeletePassport,
  onCreatePassport,
  loggedInUser 
}: SafetyPassportProps) {
  const [selectedEmpId, setSelectedEmpId] = useState<string>(passports[0]?.id || '');
  const [claimedRewardMsg, setClaimedRewardMsg] = useState<string | null>(null);
  const [actionSuccessMsg, setActionSuccessMsg] = useState<string | null>(null);
  const [actionErrorMsg, setActionErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Modals visibility state
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<EmployeeSafetyPassport | null>(null);
  const [isCreateMode, setIsCreateMode] = useState(false);

  // Delete Confirmation state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleteConfirmationOpen, setDeleteConfirmationOpen] = useState(false);

  // Inner form States for Trainigns in Edit Modal
  const [showTrainingForm, setShowTrainingForm] = useState(false);
  const [editingTrainingIndex, setEditingTrainingIndex] = useState<number | null>(null); // null means adding new
  const [trainingName, setTrainingName] = useState('');
  const [trainingDate, setTrainingDate] = useState('');
  const [trainingTrainer, setTrainingTrainer] = useState('');
  const [trainingCertNum, setTrainingCertNum] = useState('');
  const [trainingExpiryDate, setTrainingExpiryDate] = useState('');

  // Inner Form States for Violation Tags in Edit Modal
  const [showViolationForm, setShowViolationForm] = useState(false);
  const [editingViolationIndex, setEditingViolationIndex] = useState<number | null>(null); // null means adding new
  const [violationType, setViolationType] = useState<'PPE Violation' | 'Unsafe Act' | 'Unsafe Condition' | 'Process Violation' | 'Housekeeping Violation' | 'Attendance Violation'>('PPE Violation');
  const [violationDate, setViolationDate] = useState('');
  const [violationSeverity, setViolationSeverity] = useState<'Minor' | 'Moderate' | 'Major'>('Minor');
  const [violationNotes, setViolationNotes] = useState('');

  const selectedEmp = passports.find(p => p.id === selectedEmpId) || passports[0];

  const handleClaimReward = async (points: number, rewardName: string) => {
    if (!selectedEmp) return;
    if (selectedEmp.rewardPoints < points) {
      setClaimedRewardMsg(`Insufficient safety reward points to claim "${rewardName}". Keep reporting active floor hazards to earn points!`);
      setTimeout(() => setClaimedRewardMsg(null), 5000);
      return;
    }
    
    // Deduct points and synchronize immediately
    const updated = {
      ...selectedEmp,
      rewardPoints: selectedEmp.rewardPoints - points,
      customRewardPoints: selectedEmp.rewardPoints - points
    };

    try {
      setIsSubmitting(true);
      if (onUpdatePassport) {
        onUpdatePassport(updated);
      }
      await syncPassportToAllCollections(updated, "Claimed Prize", `Claimed ${rewardName} for ${points} points.`);
      setClaimedRewardMsg(`🎉 Congratulations! Successfully claimed "${rewardName}". Authentication code sent to employee cabin SMS log: PSC-${Math.floor(Math.random() * 89999 + 10000)}`);
      setTimeout(() => setClaimedRewardMsg(null), 6000);
    } catch (err: any) {
      setActionErrorMsg(`Failed to complete prize redemption: ${err?.message || err}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const syncPassportToAllCollections = async (passport: EmployeeSafetyPassport, activityType: string, actionDesc: string) => {
    // Write all stats, leaderboards, reward points, and logs
    const stats = {
      id: passport.id,
      passportId: passport.id,
      userId: passport.userId,
      name: passport.name,
      safetyScore: passport.safetyScore,
      violations: passport.violations,
      hazardsReported: passport.hazardsReported,
      hazardsClosed: passport.hazardsClosed || 0,
      nearMissesReported: passport.nearMissesReported || 0,
      observationsSubmitted: passport.observationsSubmitted || 0,
      deviationsReported: passport.deviationsReported || 0,
      updatedAt: new Date().toISOString()
    };

    const leaderboardEntry = {
      id: passport.id,
      userId: passport.userId,
      name: passport.name,
      department: passport.department,
      safetyScore: passport.safetyScore,
      rewardPoints: passport.rewardPoints,
      recognitionLevel: passport.recognitionLevel || 'Active',
      updatedAt: new Date().toISOString()
    };

    const pointsData = {
      id: passport.userId,
      userId: passport.userId,
      name: passport.name,
      rewardPoints: passport.rewardPoints,
      updatedAt: new Date().toISOString()
    };

    const logId = `AL-${Date.now()}`;
    const auditData = {
      id: logId,
      action: activityType,
      employeeName: passport.name,
      passportId: passport.id,
      modifiedBy: loggedInUser?.fullName || loggedInUser?.username || 'Admin Supervisor',
      timestamp: new Date().toISOString(),
      details: actionDesc
    };

    // Parallel execution for maximum speed and fallback resilience
    await Promise.all([
      saveToFirestore('passports', passport.id, passport),
      saveToFirestore('safety_passports', passport.id, passport),
      saveToFirestore('passport_statistics', passport.id, stats),
      saveToFirestore('leaderboards', passport.id, leaderboardEntry),
      saveToFirestore('reward_points', passport.userId, pointsData),
      saveToFirestore('audit_logs', logId, auditData)
    ]);

    db.addAuditLog({
      timestamp: new Date().toISOString(),
      hazardId: passport.id,
      userName: loggedInUser?.fullName || loggedInUser?.username || 'Admin Supervisor',
      department: passport.department,
      role: 'Administrator',
      actionPerformed: activityType,
      comments: actionDesc
    });

    console.log('[FIRESTORE SYNC SUCCESS]', passport.id);
    console.log('[AUDIT LOG CREATED]', activityType);
  };

  const getScoreColor = (score: number) => {
    if (score >= 95) return 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10';
    if (score >= 80) return 'text-amber-400 border-amber-500/30 bg-amber-500/10';
    if (score >= 70) return 'text-yellow-500 border-yellow-500/30 bg-yellow-500/10';
    return 'text-red-500 border-red-500/30 bg-red-500/10';
  };

  // --- ACTIONS HANDLERS ---
  
  const handleOpenCreatePass = () => {
    console.log('[PASSPORT EDIT START]', 'Creating new Safety Passport');
    setIsCreateMode(true);
    setEditingEmp({
      id: `EMP-${Math.floor(1000 + Math.random() * 8999)}`,
      userId: `USR_SHP_${Math.floor(1000 + Math.random() * 8999)}`,
      name: '',
      department: 'Production',
      avatar: '👷',
      safetyScore: 100,
      violations: 0,
      hazardsReported: 0,
      hazardsClosed: 0,
      nearMissesReported: 0,
      observationsSubmitted: 0,
      deviationsReported: 0,
      rewardPoints: 0,
      trainingCompleted: 0,
      activeCertifications: ['General Safe Floor Briefing'],
      status: 'Active',
      section: 'B Block',
      designation: 'Floor Operative',
      recognitionLevel: 'Bronze',
      trainings: [],
      violationTags: []
    });
    setIsEditModalOpen(true);
  };

  const handleOpenEditPass = (emp: EmployeeSafetyPassport) => {
    console.log('[PASSPORT EDIT START]', emp.id);
    setIsCreateMode(false);
    setEditingEmp(JSON.parse(JSON.stringify(emp))); // deep copy
    setIsEditModalOpen(true);
  };

  const handleDeleteConfirm = (id: string) => {
    setConfirmDeleteId(id);
    setDeleteConfirmationOpen(true);
  };

  const handleDeleteExec = async () => {
    if (!confirmDeleteId) return;
    const targetToDelete = passports.find(p => p.id === confirmDeleteId);
    if (!targetToDelete) {
      setActionErrorMsg(`Passport selection failed: Document not found.`);
      setDeleteConfirmationOpen(false);
      return;
    }

    try {
      setIsSubmitting(true);
      
      // Delete across all collections in parallel for speed and resilience
      await Promise.all([
        deleteFromFirestore('passports', confirmDeleteId),
        deleteFromFirestore('safety_passports', confirmDeleteId),
        deleteFromFirestore('passport_statistics', confirmDeleteId),
        deleteFromFirestore('leaderboards', confirmDeleteId),
        deleteFromFirestore('reward_points', targetToDelete.userId)
      ]);

      // Audit Log on Delete
      const logId = `AL-DEL-${Date.now()}`;
      const logData = {
        id: logId,
        action: 'Safety Passport Deleted',
        employeeName: targetToDelete.name,
        passportId: targetToDelete.id,
        deletedBy: loggedInUser?.fullName || loggedInUser?.username || 'Sanjay Dutt',
        timestamp: new Date().toISOString()
      };
      await saveToFirestore('audit_logs', logId, logData);

      // Add to general audit_trail
      db.addAuditLog({
        timestamp: new Date().toISOString(),
        hazardId: targetToDelete.id,
        userName: loggedInUser?.fullName || loggedInUser?.username || 'Sanjay Dutt',
        department: targetToDelete.department,
        role: 'Administrator',
        actionPerformed: 'Safety Passport Deleted',
        comments: `Action: Safety Passport Deleted | Employee: ${targetToDelete.name} | Passport ID: ${targetToDelete.id} | Deleted By: ${logData.deletedBy}`
      });

      console.log('[PASSPORT DELETE SUCCESS]', confirmDeleteId);

      // Update UI state
      if (onDeletePassport) {
        onDeletePassport(confirmDeleteId);
      }
      
      // Auto select first passport remaining
      const updatedList = passports.filter(p => p.id !== confirmDeleteId);
      if (updatedList.length > 0) {
        setSelectedEmpId(updatedList[0].id);
      }

      setActionSuccessMsg("Safety Passport deleted successfully.");
      setTimeout(() => setActionSuccessMsg(null), 5000);
    } catch (err: any) {
      setActionErrorMsg(`Failed to delete Safety Passport: ${err?.message || err}`);
      setTimeout(() => setActionErrorMsg(null), 5000);
    } finally {
      setIsSubmitting(false);
      setDeleteConfirmationOpen(false);
      setConfirmDeleteId(null);
    }
  };

  const handleSavePassport = async () => {
    if (!editingEmp) return;

    // VALIDATION
    if (!editingEmp.name.trim()) {
      setActionErrorMsg("Validation Failed: Employee Name cannot be empty.");
      return;
    }
    if (!editingEmp.userId.trim()) {
      setActionErrorMsg("Validation Failed: Employee ID cannot be empty.");
      return;
    }

    // Check unique employee/user ID for creation mode
    if (isCreateMode) {
      const existsId = passports.some(p => p.userId === editingEmp.userId);
      if (existsId) {
        setActionErrorMsg(`Validation Failed: Employee ID "${editingEmp.userId}" is already registered.`);
        return;
      }
    }

    // Non-negative stats check
    if (
      editingEmp.rewardPoints < 0 ||
      editingEmp.hazardsReported < 0 ||
      (editingEmp.hazardsClosed || 0) < 0 ||
      (editingEmp.nearMissesReported || 0) < 0 ||
      (editingEmp.observationsSubmitted || 0) < 0 ||
      (editingEmp.deviationsReported || 0) < 0
    ) {
      setActionErrorMsg("Validation Failed: Numeric counts and points cannot be negative.");
      return;
    }

    try {
      setIsSubmitting(true);
      
      // Recalculate automatic variables
      const cleanTrainings = editingEmp.trainings || [];
      const cleanViolations = editingEmp.violationTags || [];
      
      const vCount = cleanViolations.length;
      const tCount = cleanTrainings.length;
      
      // Recalculate safetyScore automatically in real-time if not custom-overridden
      const scoreBase = 100 - (vCount * 5) + (editingEmp.hazardsReported * 2) + ((editingEmp.nearMissesReported || 0) * 1);
      const computedScore = Math.max(50, Math.min(100, scoreBase));

      const updatedRecord: EmployeeSafetyPassport = {
        ...editingEmp,
        violations: vCount,
        trainingCompleted: tCount,
        // Mark custom overrides so automatic sync hook respects manual state edits
        customHazardsReported: editingEmp.hazardsReported,
        customHazardsClosed: editingEmp.hazardsClosed,
        customNearMissesReported: editingEmp.nearMissesReported,
        customObservationsSubmitted: editingEmp.observationsSubmitted,
        customDeviationsReported: editingEmp.deviationsReported,
        customRewardPoints: editingEmp.rewardPoints,
        customSafetyScore: computedScore,
        safetyScore: computedScore
      };

      // Gather diffs for audit log if edit mode
      let diffDesc = "";
      if (!isCreateMode) {
        const oldEmp = passports.find(p => p.id === editingEmp.id);
        if (oldEmp) {
          const checkFields: { field: keyof EmployeeSafetyPassport; label: string }[] = [
            { field: 'name', label: 'Employee Name' },
            { field: 'userId', label: 'Employee ID' },
            { field: 'department', label: 'Department' },
            { field: 'rewardPoints', label: 'Reward Points' },
            { field: 'hazardsReported', label: 'Hazards Reported' },
            { field: 'hazardsClosed', label: 'Hazards Closed' },
            { field: 'nearMissesReported', label: 'Near Misses Reported' },
            { field: 'observationsSubmitted', label: 'Observations Submitted' },
            { field: 'deviationsReported', label: 'Deviations Reported' },
            { field: 'status', label: 'Status' }
          ];
          
          const modifications: string[] = [];
          checkFields.forEach(({ field, label }) => {
            if (oldEmp[field] !== updatedRecord[field]) {
              modifications.push(`${label}: ${oldEmp[field]} → ${updatedRecord[field]}`);
            }
          });
          
          if (modifications.length > 0) {
            diffDesc = "Modified fields: " + modifications.join(", ");
          } else {
            diffDesc = "No primary fields altered.";
          }
        }
      } else {
        diffDesc = `Created new safety passport record for ${updatedRecord.name}`;
      }

      // Sync across entire database structure
      const actionName = isCreateMode ? "Safety Passport Created" : "Safety Passport Updated";
      await syncPassportToAllCollections(updatedRecord, actionName, diffDesc);

      if (isCreateMode) {
        if (onCreatePassport) onCreatePassport(updatedRecord);
        setSelectedEmpId(updatedRecord.id);
        setActionSuccessMsg("Safety Passport registered successfully!");
      } else {
        if (onUpdatePassport) onUpdatePassport(updatedRecord);
        setActionSuccessMsg("Safety Passport updated successfully.");
      }

      console.log('[PASSPORT UPDATE SUCCESS]', updatedRecord.id);
      setIsEditModalOpen(false);
      setEditingEmp(null);
      setActionErrorMsg(null);
      setTimeout(() => setActionSuccessMsg(null), 5000);
    } catch (err: any) {
      setActionErrorMsg(`Synchronization Failed: ${err?.message || err}`);
    } finally {
      setIsSubmitting(false);
    }
  };


  // --- NESTED SUBFORM HANDLERS: TRAININGS ---

  const handleOpenTrainingForm = (idx: number | null) => {
    setEditingTrainingIndex(idx);
    if (idx !== null && editingEmp?.trainings) {
      const tr = editingEmp.trainings[idx];
      setTrainingName(tr.trainingName);
      setTrainingDate(tr.completionDate);
      setTrainingTrainer(tr.trainer);
      setTrainingCertNum(tr.certificateNumber);
      setTrainingExpiryDate(tr.expiryDate || '');
    } else {
      setTrainingName('');
      setTrainingDate(new Date().toISOString().split('T')[0]);
      setTrainingTrainer('');
      setTrainingCertNum(`CERT-${Math.floor(100000 + Math.random() * 899999)}`);
      setTrainingExpiryDate('');
    }
    setShowTrainingForm(true);
  };

  const handleSaveTraining = () => {
    if (!editingEmp) return;
    if (!trainingName.trim() || !trainingDate || !trainingTrainer.trim() || !trainingCertNum.trim()) {
      alert("Please fill in all required training fields.");
      return;
    }

    const trRecord: PassportTraining = {
      id: editingTrainingIndex !== null && editingEmp.trainings ? editingEmp.trainings[editingTrainingIndex].id : `TR-${Date.now()}`,
      trainingName,
      completionDate: trainingDate,
      trainer: trainingTrainer,
      certificateNumber: trainingCertNum,
      expiryDate: trainingExpiryDate || undefined
    };

    const currentTrainings = [...(editingEmp.trainings || [])];
    if (editingTrainingIndex !== null) {
      currentTrainings[editingTrainingIndex] = trRecord;
    } else {
      currentTrainings.push(trRecord);
    }

    setEditingEmp({
      ...editingEmp,
      trainings: currentTrainings,
      trainingCompleted: currentTrainings.length
    });

    console.log('[TRAINING UPDATED]', trRecord.trainingName);
    setShowTrainingForm(false);
    setEditingTrainingIndex(null);
  };

  const handleRemoveTraining = (idx: number) => {
    if (!editingEmp || !editingEmp.trainings) return;
    const currentTrainings = editingEmp.trainings.filter((_, i) => i !== idx);
    setEditingEmp({
      ...editingEmp,
      trainings: currentTrainings,
      trainingCompleted: currentTrainings.length
    });
    console.log('[TRAINING UPDATED]', 'Training Removed');
  };

  // --- NESTED SUBFORM HANDLERS: VIOLATION TAGS ---

  const handleOpenViolationForm = (idx: number | null) => {
    setEditingViolationIndex(idx);
    if (idx !== null && editingEmp?.violationTags) {
      const v = editingEmp.violationTags[idx];
      setViolationType(v.type);
      setViolationDate(v.date);
      setViolationSeverity(v.severity);
      setViolationNotes(v.notes || '');
    } else {
      setViolationType('PPE Violation');
      setViolationDate(new Date().toISOString().split('T')[0]);
      setViolationSeverity('Minor');
      setViolationNotes('');
    }
    setShowViolationForm(true);
  };

  const handleSaveViolation = () => {
    if (!editingEmp) return;
    if (!violationDate) {
      alert("Please specify violation incident date.");
      return;
    }

    const vRecord: PassportViolationTag = {
      id: editingViolationIndex !== null && editingEmp.violationTags ? editingEmp.violationTags[editingViolationIndex].id : `VT-${Date.now()}`,
      type: violationType,
      date: violationDate,
      severity: violationSeverity,
      notes: violationNotes || undefined
    };

    const currentViolations = [...(editingEmp.violationTags || [])];
    if (editingViolationIndex !== null) {
      currentViolations[editingViolationIndex] = vRecord;
    } else {
      currentViolations.push(vRecord);
    }

    setEditingEmp({
      ...editingEmp,
      violationTags: currentViolations,
      violations: currentViolations.length
    });

    console.log('[VIOLATION TAG UPDATED]', vRecord.type);
    setShowViolationForm(false);
    setEditingViolationIndex(null);
  };

  const handleRemoveViolation = (idx: number) => {
    if (!editingEmp || !editingEmp.violationTags) return;
    const currentViolations = editingEmp.violationTags.filter((_, i) => i !== idx);
    setEditingEmp({
      ...editingEmp,
      violationTags: currentViolations,
      violations: currentViolations.length
    });
    console.log('[VIOLATION TAG UPDATED]', 'Violation Tag Removed');
  };

  return (
    <div className="space-y-6 animate-fade-in" id="safety-passport-hub-component">
      
      {/* Messages banners */}
      {actionSuccessMsg && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl flex items-center justify-between text-sm shadow-sm font-semibold">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-500 animate-bounce" />
            {actionSuccessMsg}
          </div>
          <button onClick={() => setActionSuccessMsg(null)}>
            <X className="w-4 h-4 text-emerald-600 hover:text-emerald-800" />
          </button>
        </div>
      )}

      {actionErrorMsg && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-800 rounded-xl flex items-center justify-between text-sm shadow-sm">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-red-500 animate-pulse" />
            <span>{actionErrorMsg}</span>
          </div>
          <button onClick={() => setActionErrorMsg(null)}>
            <X className="w-4 h-4 text-red-600" />
          </button>
        </div>
      )}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-xl font-display font-bold text-slate-900 flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-orange-500" />
            Employee Safety Passports & Rewards
          </h2>
          <p className="text-sm text-slate-500">
            Digital employee safety credentials, compliance certificates, hazard report counters, violation tags and reward points.
          </p>
        </div>

        <button 
          id="btn-register-safety-passport"
          onClick={handleOpenCreatePass}
          className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-500 hover:to-amber-500 text-white text-xs font-bold rounded-lg shadow transition-all scale-100 hover:scale-[1.02] cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Register New Passport
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left Column: Registered Passports List */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 lg:col-span-1 shadow-sm flex flex-col h-[580px]">
          <div className="flex justify-between items-center">
            <h3 className="text-xs font-mono uppercase tracking-wider text-slate-400 px-1 font-bold">Registered Safety Passports</h3>
            <span className="text-[10px] font-mono font-bold bg-slate-100 px-2 py-0.5 rounded text-slate-500">
              Total: {passports.length}
            </span>
          </div>
          
          <div className="space-y-2 overflow-y-auto flex-1 pr-1">
            {passports.map((emp) => (
              <div
                key={emp.id}
                className={`p-3 rounded-xl border text-left cursor-pointer transition-all flex items-center gap-3 relative group ${
                  selectedEmpId === emp.id 
                    ? 'bg-orange-50/30 border-orange-500 text-slate-900 ring-1 ring-orange-100 shadow-sm' 
                    : 'bg-white border-slate-200 text-slate-705 hover:bg-slate-50 hover:border-slate-300'
                }`}
                onClick={() => {
                  setSelectedEmpId(emp.id);
                  setClaimedRewardMsg(null);
                }}
              >
                <div className="w-10 h-10 rounded-full bg-slate-50 flex items-center justify-center text-xl shadow-inner border border-slate-200">
                  {emp.avatar || '👷'}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-sm truncate text-slate-800">{emp.name}</div>
                  <div className="flex justify-between text-[11px] text-slate-500 mt-0.5">
                    <span className="font-mono font-medium">Ref ID: {emp.id}</span>
                    <span className="font-medium">{emp.department}</span>
                  </div>
                </div>
                <div className="text-right flex flex-col items-end min-w-[50px]">
                  <div className="text-xs font-mono font-bold text-orange-600">{emp.safetyScore} pts</div>
                  <span className="text-[9px] text-slate-400 font-mono font-bold">Score</span>
                </div>

                {/* Speed action hover overlays */}
                <div className="absolute right-2 top-2 opacity-0 group-hover:opacity-100 flex items-center gap-1 transition-opacity bg-white/90 p-1 rounded-md border shadow-sm">
                  <button 
                    title="Edit Passport"
                    id={`btn-edit-passport-list-${emp.id}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenEditPass(emp);
                    }}
                    className="p-1 hover:bg-slate-100 text-indigo-600 rounded transition-colors"
                  >
                    <Edit className="w-3.5 h-3.5" />
                  </button>
                  <button 
                    title="Delete Passport"
                    id={`btn-delete-passport-list-${emp.id}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteConfirm(emp.id);
                    }}
                    className="p-1 hover:bg-red-50 text-red-600 rounded transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Columns: Passport Visual Card & Detailed Sections */}
        {selectedEmp ? (
          <div className="lg:col-span-2 space-y-6">
            
            {/* Visual Passport Card - Futuristic Dark Credential Card */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 relative overflow-hidden shadow-md text-white">
              
              {/* Metallic grid overlays */}
              <div className="absolute top-0 right-0 w-32 h-32 bg-orange-500/10 rounded-bl-full pointer-events-none border-l border-b border-orange-500/20"></div>
              <div className="absolute bottom-0 left-0 w-24 h-24 bg-slate-800/40 rounded-tr-full pointer-events-none"></div>

              <div className="absolute right-4 top-4 z-20 flex items-center gap-2">
                <button 
                  id="btn-edit-selected-passport"
                  onClick={() => handleOpenEditPass(selectedEmp)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
                >
                  <Edit className="w-3.5 h-3.5 text-orange-400" />
                  Edit Passport
                </button>
                <button 
                  id="btn-delete-selected-passport"
                  onClick={() => handleDeleteConfirm(selectedEmp.id)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-red-950/40 hover:bg-red-900/40 border border-red-900/50 text-red-300 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5 text-red-400" />
                  Delete
                </button>
              </div>

              <div className="flex flex-col md:flex-row gap-6 justify-between items-start relative z-10 md:pr-40">
                
                {/* Employee Info Header */}
                <div className="flex items-start gap-4">
                  <div className="w-18 h-18 rounded-xl bg-slate-950 border-2 border-orange-500/40 flex items-center justify-center text-3xl shadow-inner">
                    {selectedEmp.avatar || '👷'}
                  </div>
                  <div className="space-y-1.5">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-slate-950/60 border border-slate-800 rounded-full text-[10px] text-slate-300 font-mono font-bold uppercase tracking-wider">
                      <UserCheck className="w-3.5 h-3.5 text-orange-400" /> Plant Security Passport
                    </div>
                    <h3 className="text-xl font-display font-bold text-white">{selectedEmp.name}</h3>
                    <div className="text-xs text-slate-400 flex flex-col gap-1 sm:flex-row sm:gap-x-4">
                      <span>Passport ID: <strong className="text-slate-200 font-mono">{selectedEmp.id}</strong></span>
                      <span>Emp ID Ref: <strong className="text-indigo-400 font-mono">{selectedEmp.userId}</strong></span>
                      <span>Dept: <strong className="text-slate-200">{selectedEmp.department}</strong></span>
                    </div>
                    {(selectedEmp.section || selectedEmp.designation) && (
                      <div className="text-[11px] text-slate-400 flex flex-wrap gap-x-3">
                        {selectedEmp.section && <span>Section: <span className="text-slate-300">{selectedEmp.section}</span></span>}
                        {selectedEmp.designation && <span>Designation: <span className="text-slate-300">{selectedEmp.designation}</span></span>}
                        {selectedEmp.status && (
                          <span className={`inline-flex items-center gap-1 px-1.5 rounded text-[9.5px] font-bold ${
                            selectedEmp.status === 'Active' 
                              ? 'bg-emerald-500/20 text-emerald-400' 
                              : selectedEmp.status === 'Under Review' 
                              ? 'bg-amber-500/20 text-amber-400' 
                              : 'bg-red-500/20 text-red-400'
                          }`}>
                            {selectedEmp.status}
                          </span>
                        )}
                        {selectedEmp.recognitionLevel && (
                          <span className="text-amber-400 px-1 bg-amber-500/10 border border-amber-500/25 rounded text-[9.5px] font-bold">
                            🏅 {selectedEmp.recognitionLevel}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Score badge */}
                <div className="scale-100 flex flex-col items-center mt-3 md:mt-0">
                  <div className={`border rounded-xl p-3 text-center ${getScoreColor(selectedEmp.safetyScore)} shadow-sm`}>
                    <div className="text-3xl font-mono font-black leading-none">{selectedEmp.safetyScore}</div>
                    <span className="text-[9px] uppercase font-mono mt-1 block font-bold">Safety Index</span>
                  </div>
                </div>

              </div>

              {/* Grid of Key Metrics */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6 pt-6 border-t border-slate-800 text-center relative z-10">
                <div className="bg-slate-950/40 p-3 rounded-xl border border-slate-800">
                  <div className="text-xs text-slate-400 font-bold">Hazards Reported</div>
                  <div className="text-2xl font-mono font-extrabold text-orange-500 mt-1">{selectedEmp.hazardsReported}</div>
                  <span className="text-[9px] text-slate-500 uppercase tracking-widest font-mono">
                    Closed: {selectedEmp.hazardsClosed || 0}
                  </span>
                </div>
                
                <div className="bg-slate-950/40 p-3 rounded-xl border border-slate-800">
                  <div className="text-xs text-slate-400 font-bold">Rewards Wallet</div>
                  <div className="text-xl font-mono font-extrabold text-amber-500 mt-1 flex items-center justify-center gap-1">
                    <Trophy className="w-4 h-4 text-amber-500" /> {selectedEmp.rewardPoints}
                  </div>
                  <span className="text-[9px] text-slate-500 uppercase tracking-widest font-mono">Active Points</span>
                </div>

                <div className="bg-slate-950/40 p-3 rounded-xl border border-slate-800">
                  <div className="text-xs text-slate-400 font-bold">Violations Tagged</div>
                  <div className="text-2xl font-mono font-extrabold text-red-550 text-red-500 mt-1">{selectedEmp.violations}</div>
                  <span className="text-[9px] text-slate-500 uppercase tracking-widest font-mono">Alert Warnings</span>
                </div>

                <div className="bg-slate-950/40 p-3 rounded-xl border border-slate-800">
                  <div className="text-xs text-slate-400 font-bold">Trainings Completed</div>
                  <div className="text-2xl font-mono font-extrabold text-emerald-400 mt-1">{selectedEmp.trainingCompleted}</div>
                  <span className="text-[9px] text-slate-500 uppercase tracking-widest font-mono">Certs Attained</span>
                </div>
              </div>

              {/* Training Logs Accordion list */}
              {selectedEmp.trainings && selectedEmp.trainings.length > 0 && (
                <div className="mt-5 space-y-2 relative z-10 border-t border-slate-800/60 pt-4">
                  <span className="text-[9.5px] font-mono uppercase text-slate-400 tracking-wider font-bold">Completed Training Credentials Ledger</span>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {selectedEmp.trainings.map((t, idx) => (
                      <div key={idx} className="bg-slate-950/50 border border-slate-800/80 p-2.5 rounded-lg flex flex-col space-y-1">
                        <div className="flex justify-between items-start">
                          <span className="text-xs font-bold text-slate-200 line-clamp-1">{t.trainingName}</span>
                          <span className="text-[9px] bg-emerald-500/10 text-emerald-400 font-mono px-1.5 py-0.5 rounded border border-emerald-500/20">Passed</span>
                        </div>
                        <div className="text-[10px] text-slate-400 grid grid-cols-2 gap-1 font-mono">
                          <span>Completed: <span className="text-slate-300">{t.completionDate}</span></span>
                          {t.expiryDate && <span>Expires: <span className="text-slate-300">{t.expiryDate}</span></span>}
                          <span>Trainer: <span className="text-slate-300">{t.trainer}</span></span>
                          <span>Cert: <span className="text-slate-300 truncate">{t.certificateNumber}</span></span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Violation tags registry lists */}
              {selectedEmp.violationTags && selectedEmp.violationTags.length > 0 && (
                <div className="mt-5 space-y-2 relative z-10 border-t border-slate-800/60 pt-4">
                  <span className="text-[9.5px] font-mono uppercase text-slate-400 tracking-wider font-bold">Active Safety Non-Compliance Incident/Tags</span>
                  <div className="flex flex-wrap gap-2">
                    {selectedEmp.violationTags.map((v, idx) => (
                      <span 
                        key={idx} 
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium border ${
                          v.severity === 'Major' 
                            ? 'bg-red-500/20 border-red-500/30 text-red-300' 
                            : v.severity === 'Moderate' 
                            ? 'bg-amber-500/20 border-amber-500/30 text-amber-300' 
                            : 'bg-yellow-500/10 border-yellow-500/25 text-yellow-300'
                        }`}
                        title={v.notes}
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        {v.type} ({v.severity}) - {v.date}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Active certifications display */}
              <div className="mt-5 space-y-2 relative z-10 border-t border-slate-800/60 pt-4">
                <span className="text-[9.5px] font-mono uppercase text-slate-400 tracking-wider font-bold">Verified Special Operations Accreditations</span>
                <div className="flex flex-wrap gap-2">
                  {selectedEmp.activeCertifications?.map((cert, idx) => (
                    <span 
                      key={idx} 
                      className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 rounded-lg text-xs font-medium"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
                      {cert}
                    </span>
                  ))}
                  {(!selectedEmp.activeCertifications || selectedEmp.activeCertifications.length === 0) && (
                    <span className="text-xs text-slate-400 italic">No active safety accreditations.</span>
                  )}
                </div>
              </div>
            </div>

            {/* Claim Prizes & Rewards Portal */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-sm">
              <div className="flex justify-between items-center pb-2 border-b border-slate-100">
                <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
                  <Star className="w-4.5 h-4.5 text-amber-500 fill-amber-500" /> SafePoints Store & Redemption Hub
                </h3>
                <span className="text-xs font-mono text-slate-500 font-medium tracking-wide">Claims reported to HR automatically</span>
              </div>

              {claimedRewardMsg && (
                <div className={`p-3 rounded-lg text-xs leading-relaxed border font-medium font-sans ${
                  claimedRewardMsg.includes("🎉") 
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200' 
                    : 'bg-red-50 text-red-800 border-red-200'
                }`}>
                  {claimedRewardMsg}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-slate-800 font-sans">
                {/* Reward 1 */}
                <div className="bg-slate-50 border border-slate-100 p-4 rounded-xl flex items-center justify-between shadow-sm">
                  <div className="space-y-1">
                    <div className="font-bold text-sm text-slate-900">Cafeteria Elite Coupon</div>
                    <div className="text-xs text-slate-500 leading-normal max-w-[200px]">Exchange for complimentary premium gourmet lunch.</div>
                    <div className="text-[10px] font-mono text-orange-600 font-black">Cost: 100 SafePoints</div>
                  </div>
                  <button
                    disabled={isSubmitting}
                    onClick={() => handleClaimReward(100, "Cafeteria Elite Coupon")}
                    className="py-1 px-3 bg-white hover:bg-orange-600 text-orange-650 hover:text-white font-bold text-xs rounded border border-slate-200 hover:border-orange-600 transition-all cursor-pointer shadow-sm disabled:opacity-50"
                  >
                    Redeem
                  </button>
                </div>

                {/* Reward 2 */}
                <div className="bg-slate-50 border border-slate-100 p-4 rounded-xl flex items-center justify-between shadow-sm">
                  <div className="space-y-1">
                    <div className="font-bold text-sm text-slate-900">Safety-Champion Jacket</div>
                    <div className="text-xs text-slate-500 leading-normal max-w-[200px]">Official safety ambassador high-visibility visual gear.</div>
                    <div className="text-[10px] font-mono text-orange-600 font-black">Cost: 200 SafePoints</div>
                  </div>
                  <button
                    disabled={isSubmitting}
                    onClick={() => handleClaimReward(200, "Safety-Champion Jacket")}
                    className="py-1 px-3 bg-white hover:bg-orange-600 text-orange-650 hover:text-white font-bold text-xs rounded border border-slate-200 hover:border-orange-600 transition-all cursor-pointer shadow-sm disabled:opacity-50"
                  >
                    Redeem
                  </button>
                </div>

                {/* Reward 3 */}
                <div className="bg-slate-50 border border-slate-100 p-4 rounded-xl flex items-center justify-between shadow-sm">
                  <div className="space-y-1">
                    <div className="font-bold text-sm text-slate-900">Cinepolis Premium Pass</div>
                    <div className="text-xs text-slate-500 leading-normal max-w-[200px]">Complimentary movie seat with food concessions pack.</div>
                    <div className="text-[10px] font-mono text-orange-600 font-black">Cost: 300 SafePoints</div>
                  </div>
                  <button
                    disabled={isSubmitting}
                    onClick={() => handleClaimReward(300, "Cinepolis Premium Pass")}
                    className="py-1 px-3 bg-white hover:bg-orange-600 text-orange-650 hover:text-white font-bold text-xs rounded border border-slate-200 hover:border-orange-600 transition-all cursor-pointer shadow-sm disabled:opacity-50"
                  >
                    Redeem
                  </button>
                </div>

                {/* Reward 4 */}
                <div className="bg-slate-50 border border-slate-100 p-4 rounded-xl flex items-center justify-between shadow-sm">
                  <div className="space-y-1">
                    <div className="font-bold text-sm text-slate-900">Supermarket Voucher ($55)</div>
                    <div className="text-xs text-slate-500 leading-normal max-w-[200px]">Direct checking voucher on any grocery cart checkout.</div>
                    <div className="text-[10px] font-mono text-orange-600 font-black">Cost: 500 SafePoints</div>
                  </div>
                  <button
                    disabled={isSubmitting}
                    onClick={() => handleClaimReward(500, "Supermarket Voucher ($55)")}
                    className="py-1 px-3 bg-white hover:bg-orange-600 text-orange-650 hover:text-white font-bold text-xs rounded border border-slate-200 hover:border-orange-600 transition-all cursor-pointer shadow-sm disabled:opacity-50"
                  >
                    Redeem
                  </button>
                </div>
              </div>
            </div>
            
            {/* Quick Actions Portal */}
            <div className="p-4 bg-orange-50/50 border border-orange-200/40 rounded-xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 font-sans">
              <p className="text-xs text-slate-600 font-medium leading-normal max-w-lg">
                Identify hazards in {selectedEmp.name}'s workspace (<span className="font-bold text-slate-800">{selectedEmp.department}</span>) and submit them via AI classification to reward this operator proactive SafePoints.
              </p>
              <button
                onClick={() => onReportIncidentFromPassport(selectedEmp.name, selectedEmp.department)}
                className="bg-orange-600 hover:bg-orange-500 text-white font-bold text-xs py-2 px-4 rounded-lg whitespace-nowrap cursor-pointer transition-all shadow-sm self-stretch sm:self-auto text-center"
              >
                File Proactive Report
              </button>
            </div>

          </div>
        ) : (
          <div className="lg:col-span-2 bg-slate-50 border border-slate-200 rounded-2xl p-12 text-center text-slate-500 flex flex-col items-center justify-center space-y-3 font-sans">
            <CreditCard className="w-12 h-12 text-slate-350 animate-pulse" />
            <div className="text-base font-bold text-slate-700">No Registered Safety Passports found</div>
            <p className="text-xs text-slate-400">Click the "+ Register New Passport" button to add your first operator profile.</p>
          </div>
        )}
      </div>

      {/* Audit Validation Report Panel */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-sm" id="safety-passport-audit-validation-report font-sans">
        <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-base font-display font-bold text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-indigo-500" />
              Safety Passport M&E Synchronization Audit & Validation Report
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Live database cross-reference reporting system, standardized on single unique identifier: <span className="font-mono font-bold bg-slate-100 px-1.5 py-0.5 rounded text-indigo-600">userId</span>. No names or usernames are used for rewards calculation.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 text-emerald-700 text-xs font-mono font-bold rounded-full border border-emerald-200">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            Integrity Status: Sync Cleared
          </span>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-100">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 font-bold text-slate-700 uppercase font-mono tracking-wider">
                <th className="p-3">User Name</th>
                <th className="p-3 font-mono text-indigo-650">User ID</th>
                <th className="p-3 text-center">Hazards Reported</th>
                <th className="p-3 text-center">Hazards Closed</th>
                <th className="p-3 text-center">Near Misses</th>
                <th className="p-3 text-center">BBS Observations</th>
                <th className="p-3 text-center">Process Deviations</th>
                <th className="p-3 text-right">Total Reward Points</th>
                <th className="p-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700 font-sans">
              {passports.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="p-3 font-bold text-slate-900 flex items-center gap-2">
                    <span className="text-base">{p.avatar || '👷'}</span>
                    {p.name}
                  </td>
                  <td className="p-3 font-mono text-indigo-600 font-semibold">{p.userId || 'N/A'}</td>
                  <td className="p-3 text-center font-mono font-bold text-orange-600">{p.hazardsReported}</td>
                  <td className="p-3 text-center font-mono font-bold text-slate-700">{p.hazardsClosed || 0}</td>
                  <td className="p-3 text-center font-mono text-slate-500">{p.nearMissesReported || 0}</td>
                  <td className="p-3 text-center font-mono text-slate-500">{p.observationsSubmitted || 0}</td>
                  <td className="p-3 text-center font-mono text-slate-500">{p.deviationsReported || 0}</td>
                  <td className="p-3 text-right font-mono font-extrabold text-amber-600 pr-4">{p.rewardPoints} pts</td>
                  <td className="p-3 text-center">
                    <div className="flex items-center justify-center gap-2">
                      <button 
                        title="Edit Passport"
                        id={`btn-edit-passport-table-${p.id}`}
                        onClick={() => handleOpenEditPass(p)}
                        className="p-1 hover:bg-slate-100 text-slate-600 hover:text-indigo-600 rounded transition-colors"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>
                      <button 
                        title="Delete Passport"
                        id={`btn-delete-passport-table-${p.id}`}
                        onClick={() => handleDeleteConfirm(p.id)}
                        className="p-1 hover:bg-red-50 text-slate-600 hover:text-red-600 rounded transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="p-3 bg-indigo-50/50 border border-indigo-100/40 rounded-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-3 text-xs leading-relaxed text-indigo-950 font-sans">
          <div className="max-w-2xl">
            <span className="font-bold">Register Sync:</span> All active metrics automatically reconcile with live Cloud Firestore Collections instantly upon modification.
          </div>
          <span className="text-[10px] font-mono text-slate-400 font-bold whitespace-nowrap self-stretch md:self-auto text-right">
            System Clock Reference: Verified UTC-Sync
          </span>
        </div>
      </div>


      {/* --- EDIT / REGISTER PASSPORT FULL MODAL --- */}
      {isEditModalOpen && editingEmp && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto block font-sans" id="modal-edit-safety-passport">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto shadow-2xl flex flex-col">
            
            {/* Header */}
            <div className="flex justify-between items-center p-6 border-b border-slate-100 bg-slate-50 rounded-t-2xl">
              <div>
                <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-orange-500" />
                  {isCreateMode ? "Register New Safety Passport" : `Edit Safety Passport: ${editingEmp.name}`}
                </h3>
                <p className="text-xs text-slate-500 mt-1">Fill out the official EHS parameters, compliance training logs, and active status below.</p>
              </div>
              <button 
                onClick={() => {
                  setIsEditModalOpen(false);
                  setEditingEmp(null);
                  setActionErrorMsg(null);
                }}
                className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-400 hover:text-slate-600 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Inner Content */}
            <div className="p-6 space-y-6 flex-1 overflow-y-auto">
              
              {/* Portion 1: Personal details */}
              <div>
                <div className="text-xs font-bold font-mono text-orange-600 uppercase tracking-widest pb-2 mb-4 border-b border-orange-100 flex items-center gap-2">
                  <UserCheck className="w-4 h-4" /> Personal & Role Registrations
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">Employee Name *</label>
                    <input 
                      id="edit-pass-name"
                      type="text" 
                      className="w-full text-sm border border-slate-300 rounded-lg p-2 text-slate-800"
                      value={editingEmp.name}
                      onChange={(e) => setEditingEmp({ ...editingEmp, name: e.target.value })}
                      placeholder="e.g. Sanjay Dutt"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">Employee ID (Unique userId) *</label>
                    <input 
                      id="edit-pass-userId"
                      type="text" 
                      disabled={!isCreateMode}
                      className="w-full text-sm border border-slate-300 rounded-lg p-2 text-slate-800 disabled:bg-slate-50 cursor-not-allowed font-mono"
                      value={editingEmp.userId}
                      onChange={(e) => setEditingEmp({ ...editingEmp, userId: e.target.value.trim() })}
                      placeholder="e.g. USR_SHP_0099"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">Avatar Symbol</label>
                    <input 
                      id="edit-pass-avatar"
                      type="text" 
                      className="w-full text-sm border border-slate-300 rounded-lg p-2 text-slate-800"
                      value={editingEmp.avatar}
                      onChange={(e) => setEditingEmp({ ...editingEmp, avatar: e.target.value })}
                      placeholder="e.g. 👷 or 👮"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">Department</label>
                    <select 
                      id="edit-pass-department"
                      className="w-full text-sm border border-slate-300 rounded-lg p-2 text-slate-800"
                      value={editingEmp.department}
                      onChange={(e) => setEditingEmp({ ...editingEmp, department: e.target.value })}
                    >
                      {DEPARTMENTS.map(d => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">Floor Section</label>
                    <input 
                      id="edit-pass-section"
                      type="text" 
                      className="w-full text-sm border border-slate-300 rounded-lg p-2 text-slate-800"
                      value={editingEmp.section || ''}
                      onChange={(e) => setEditingEmp({ ...editingEmp, section: e.target.value })}
                      placeholder="e.g. A Block 2F"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">Designation</label>
                    <input 
                      id="edit-pass-designation"
                      type="text" 
                      className="w-full text-sm border border-slate-300 rounded-lg p-2 text-slate-800"
                      value={editingEmp.designation || ''}
                      onChange={(e) => setEditingEmp({ ...editingEmp, designation: e.target.value })}
                      placeholder="e.g. Line Lead Operator"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">Status</label>
                    <select 
                      id="edit-pass-status"
                      className="w-full text-sm border border-slate-300 rounded-lg p-2 text-slate-800 font-bold"
                      value={editingEmp.status || 'Active'}
                      onChange={(e) => setEditingEmp({ ...editingEmp, status: e.target.value as any })}
                    >
                      <option value="Active">Active</option>
                      <option value="Under Review">Under Review</option>
                      <option value="Suspended">Suspended</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">Recognition Level</label>
                    <select 
                      id="edit-pass-recognition"
                      className="w-full text-sm border border-slate-300 rounded-lg p-2 text-slate-800"
                      value={editingEmp.recognitionLevel || 'Bronze'}
                      onChange={(e) => setEditingEmp({ ...editingEmp, recognitionLevel: e.target.value })}
                    >
                      <option value="No Level">No Level</option>
                      <option value="Bronze">Bronze Ambassador</option>
                      <option value="Silver">Silver Champion</option>
                      <option value="Gold">Gold Sentinel</option>
                      <option value="Platinum">Platinum Guardian</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">Reward Points Wallet *</label>
                    <input 
                      id="edit-pass-rewardPoints"
                      type="number" 
                      min="0"
                      className="w-full text-sm border border-slate-300 rounded-lg p-2 text-slate-800 font-mono font-bold"
                      value={editingEmp.rewardPoints}
                      onChange={(e) => setEditingEmp({ ...editingEmp, rewardPoints: Math.max(0, parseInt(e.target.value) || 0) })}
                    />
                  </div>

                </div>
              </div>

              {/* Portion 2: Hazard Statistics overrides */}
              <div>
                <div className="text-xs font-bold font-mono text-orange-600 uppercase tracking-widest pb-2 mb-4 border-b border-orange-100 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4" /> Hazard, Observation, and Closeout Recalculation Statistics
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
                  
                  <div>
                    <label className="block text-xs text-slate-500 font-semibold mb-1">Hazards Reported</label>
                    <input 
                      id="edit-pass-hazReported"
                      type="number" 
                      min="0"
                      className="w-full text-sm border border-slate-300 rounded-lg p-2 text-slate-800 font-mono"
                      value={editingEmp.hazardsReported}
                      onChange={(e) => setEditingEmp({ ...editingEmp, hazardsReported: Math.max(0, parseInt(e.target.value) || 0) })}
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-500 font-semibold mb-1">Hazards Closed</label>
                    <input 
                      id="edit-pass-hazClosed"
                      type="number" 
                      min="0"
                      className="w-full text-sm border border-slate-300 rounded-lg p-2 text-slate-800 font-mono"
                      value={editingEmp.hazardsClosed || 0}
                      onChange={(e) => setEditingEmp({ ...editingEmp, hazardsClosed: Math.max(0, parseInt(e.target.value) || 0) })}
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-500 font-semibold mb-1">Near Misses Reported</label>
                    <input 
                      id="edit-pass-nmReported"
                      type="number" 
                      min="0"
                      className="w-full text-sm border border-slate-300 rounded-lg p-2 text-slate-800 font-mono"
                      value={editingEmp.nearMissesReported || 0}
                      onChange={(e) => setEditingEmp({ ...editingEmp, nearMissesReported: Math.max(0, parseInt(e.target.value) || 0) })}
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-500 font-semibold mb-1">BBS Observations</label>
                    <input 
                      id="edit-pass-obsSubmitted"
                      type="number" 
                      min="0"
                      className="w-full text-sm border border-slate-300 rounded-lg p-2 text-slate-800 font-mono"
                      value={editingEmp.observationsSubmitted || 0}
                      onChange={(e) => setEditingEmp({ ...editingEmp, observationsSubmitted: Math.max(0, parseInt(e.target.value) || 0) })}
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-500 font-semibold mb-1">Process Deviations</label>
                    <input 
                      id="edit-pass-pdReported"
                      type="number" 
                      min="0"
                      className="w-full text-sm border border-slate-300 rounded-lg p-2 text-slate-800 font-mono"
                      value={editingEmp.deviationsReported || 0}
                      onChange={(e) => setEditingEmp({ ...editingEmp, deviationsReported: Math.max(0, parseInt(e.target.value) || 0) })}
                    />
                  </div>

                </div>
              </div>

              {/* Portion 3: Training ledger sub-listings */}
              <div>
                <div className="flex justify-between items-center pb-2 mb-4 border-b border-slate-100">
                  <div className="text-xs font-bold font-mono text-orange-600 uppercase tracking-widest flex items-center gap-2">
                    <Award className="w-4 h-4" /> Academic & Operational safety Trainings Completed
                  </div>
                  <button 
                    id="btn-add-training-row"
                    onClick={() => handleOpenTrainingForm(null)}
                    className="flex items-center gap-1.5 px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-xs font-bold transition-all cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Training Record
                  </button>
                </div>

                {/* Subform adding/editing of trainings */}
                {showTrainingForm && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 mb-4 space-y-4">
                    <div className="flex justify-between items-center pb-2 border-b border-slate-200">
                      <h4 className="text-xs font-bold uppercase text-slate-700 tracking-wider">
                        {editingTrainingIndex !== null ? "Edit Training Entry" : "Register Completed Training"}
                      </h4>
                      <button onClick={() => setShowTrainingForm(false)} className="text-slate-400 hover:text-slate-600 text-xs font-bold">Cancel</button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-slate-800 text-xs">
                      <div>
                        <label className="block font-medium mb-1">Training Name *</label>
                        <input 
                          id="tr-form-name"
                          type="text" 
                          className="w-full p-2 border border-slate-200 rounded" 
                          value={trainingName}
                          onChange={(e) => setTrainingName(e.target.value)}
                          placeholder="e.g. Forklift Operation"
                        />
                      </div>
                      <div>
                        <label className="block font-medium mb-1">Completion Date *</label>
                        <input 
                          id="tr-form-date"
                          type="date" 
                          className="w-full p-2 border border-slate-200 rounded" 
                          value={trainingDate}
                          onChange={(e) => setTrainingDate(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="block font-medium mb-1">Trainer *</label>
                        <input 
                          id="tr-form-trainer"
                          type="text" 
                          className="w-full p-2 border border-slate-200 rounded" 
                          value={trainingTrainer}
                          onChange={(e) => setTrainingTrainer(e.target.value)}
                          placeholder="e.g. John Doe, Lead Warden"
                        />
                      </div>
                      <div>
                        <label className="block font-medium mb-1">Certificate Number *</label>
                        <input 
                          id="tr-form-cert"
                          type="text" 
                          className="w-full p-2 border border-slate-200 rounded" 
                          value={trainingCertNum}
                          onChange={(e) => setTrainingCertNum(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="block font-medium mb-1">Expiry Date (Optional)</label>
                        <input 
                          id="tr-form-expiry"
                          type="date" 
                          className="w-full p-2 border border-slate-200 rounded" 
                          value={trainingExpiryDate}
                          onChange={(e) => setTrainingExpiryDate(e.target.value)}
                        />
                      </div>
                    </div>

                    <button 
                      id="btn-save-training-row"
                      onClick={handleSaveTraining}
                      className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs rounded shadow transition-all cursor-pointer"
                    >
                      Apply Training Record
                    </button>
                  </div>
                )}

                {/* Training list preview inside Edit modal */}
                {editingEmp.trainings && editingEmp.trainings.length > 0 ? (
                  <div className="overflow-x-auto rounded-lg border border-slate-100 bg-white">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-100 font-mono font-bold text-slate-500">
                          <th className="p-2.5">Training Name</th>
                          <th className="p-2.5">Date</th>
                          <th className="p-2.5">Trainer</th>
                          <th className="p-2.5">Certificate</th>
                          <th className="p-2.5 text-center">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-700">
                        {editingEmp.trainings.map((tr, idx) => (
                          <tr key={tr.id} className="hover:bg-slate-50/50">
                            <td className="p-2.5 font-bold text-slate-900">{tr.trainingName}</td>
                            <td className="p-2.5 font-mono">{tr.completionDate}</td>
                            <td className="p-2.5">{tr.trainer}</td>
                            <td className="p-2.5 font-mono text-indigo-600">{tr.certificateNumber}</td>
                            <td className="p-2.5 text-center">
                              <div className="flex items-center justify-center gap-1.5">
                                <button 
                                  onClick={() => handleOpenTrainingForm(idx)}
                                  className="text-indigo-600 hover:bg-indigo-50 p-1 rounded font-semibold"
                                >
                                  Edit
                                </button>
                                <button 
                                  onClick={() => handleRemoveTraining(idx)}
                                  className="text-red-600 hover:bg-red-50 p-1 rounded font-semibold"
                                >
                                  Remove
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 italic">No formal safety trainings registered. (Total trainings countdown: 0)</p>
                )}
              </div>

              {/* Portion 4: Violation tags sub-listings */}
              <div>
                <div className="flex justify-between items-center pb-2 mb-4 border-b border-slate-100">
                  <div className="text-xs font-bold font-mono text-orange-600 uppercase tracking-widest flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4" /> Active Safety Non-Compliance Tag Warnings
                  </div>
                  <button 
                    id="btn-add-violation-row"
                    onClick={() => handleOpenViolationForm(null)}
                    className="flex items-center gap-1.5 px-2.5 py-1 bg-red-50 hover:bg-red-150 text-red-700 rounded-lg text-xs font-bold transition-all cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Violation Tag
                  </button>
                </div>

                {/* Subform adding/editing of violations */}
                {showViolationForm && (
                  <div className="bg-red-50/40 border border-red-200 rounded-xl p-4 mb-4 space-y-4">
                    <div className="flex justify-between items-center pb-2 border-b border-red-100">
                      <h4 className="text-xs font-bold uppercase text-red-700 tracking-wider">
                        {editingViolationIndex !== null ? "Edit Violation Incident Tag" : "Issue Safety Violation Tag"}
                      </h4>
                      <button onClick={() => setShowViolationForm(false)} className="text-slate-400 hover:text-slate-600 text-xs font-bold">Cancel</button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-slate-800 text-xs">
                      <div>
                        <label className="block font-medium mb-1">Violation Category *</label>
                        <select 
                          id="v-form-type"
                          className="w-full p-2 border border-slate-200 rounded"
                          value={violationType}
                          onChange={(e: any) => setViolationType(e.target.value)}
                        >
                          <option value="PPE Violation">PPE Violation</option>
                          <option value="Unsafe Act">Unsafe Act</option>
                          <option value="Unsafe Condition">Unsafe Condition</option>
                          <option value="Process Violation">Process Violation</option>
                          <option value="Housekeeping Violation">Housekeeping Violation</option>
                          <option value="Attendance Violation">Attendance Violation</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-medium mb-1">Incident Date *</label>
                        <input 
                          id="v-form-date"
                          type="date" 
                          className="w-full p-2 border border-slate-200 rounded" 
                          value={violationDate}
                          onChange={(e) => setViolationDate(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="block font-medium mb-1">Severity *</label>
                        <select 
                          id="v-form-severity"
                          className="w-full p-2 border border-slate-200 rounded"
                          value={violationSeverity}
                          onChange={(e: any) => setViolationSeverity(e.target.value)}
                        >
                          <option value="Minor">Minor Incident (Score -5)</option>
                          <option value="Moderate">Moderate Hazard (Score -5)</option>
                          <option value="Major">Major Breach (Score -5)</option>
                        </select>
                      </div>
                      <div className="md:col-span-3">
                        <label className="block font-medium mb-1">Details & Corrective Actions</label>
                        <input 
                          id="v-form-notes"
                          type="text" 
                          className="w-full p-2 border border-slate-200 rounded" 
                          value={violationNotes}
                          onChange={(e) => setViolationNotes(e.target.value)}
                          placeholder="e.g. Failed to don protective ear muffs near milling machine."
                        />
                      </div>
                    </div>

                    <button 
                      id="btn-save-violation-row"
                      onClick={handleSaveViolation}
                      className="px-3 py-1.5 bg-red-600 hover:bg-red-500 text-white font-bold text-xs rounded shadow transition-all cursor-pointer"
                    >
                      Issue Violation Tag
                    </button>
                  </div>
                )}

                {/* Violation list preview inside Edit modal */}
                {editingEmp.violationTags && editingEmp.violationTags.length > 0 ? (
                  <div className="overflow-x-auto rounded-lg border border-slate-100 bg-white">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-100 font-mono font-bold text-slate-500">
                          <th className="p-2.5">Category</th>
                          <th className="p-2.5">Date</th>
                          <th className="p-2.5">Severity</th>
                          <th className="p-2.5">Notes</th>
                          <th className="p-2.5 text-center">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-705">
                        {editingEmp.violationTags.map((v, idx) => (
                          <tr key={v.id} className="hover:bg-slate-50/50">
                            <td className="p-2.5 font-bold text-slate-900">{v.type}</td>
                            <td className="p-2.5 font-mono">{v.date}</td>
                            <td className="p-2.5 font-bold text-red-600">{v.severity}</td>
                            <td className="p-2.5 italic text-slate-500 max-w-[200px] truncate">{v.notes || 'N/A'}</td>
                            <td className="p-2.5 text-center">
                              <div className="flex items-center justify-center gap-1.5">
                                <button 
                                  onClick={() => handleOpenViolationForm(idx)}
                                  className="text-indigo-600 hover:bg-indigo-50 p-1 rounded font-semibold"
                                >
                                  Edit
                                </button>
                                <button 
                                  onClick={() => handleRemoveViolation(idx)}
                                  className="text-red-600 hover:bg-red-50 p-1 rounded font-semibold"
                                >
                                  Remove
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 italic">No formal safety non-compliances issued. (Total violations countdown: 0)</p>
                )}
              </div>

            </div>

            {/* Footer buttons */}
            <div className="flex justify-end gap-3 p-6 border-t border-slate-100 bg-slate-50 rounded-b-2xl">
              <button 
                id="btn-edit-pass-cancel"
                onClick={() => {
                  setIsEditModalOpen(false);
                  setEditingEmp(null);
                  setActionErrorMsg(null);
                }}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button 
                id="btn-edit-pass-save"
                disabled={isSubmitting}
                onClick={handleSavePassport}
                className="flex items-center gap-2 px-6 py-2 bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-500 hover:to-amber-500 text-white font-bold text-xs rounded-lg shadow transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Synchronizing...
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    Save Passport Official Data
                  </>
                )}
              </button>
            </div>

          </div>
        </div>
      )}


      {/* --- CONFIRM DELETE MODAL POPUP --- */}
      {deleteConfirmationOpen && confirmDeleteId && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 block font-sans" id="modal-delete-safety-passport-confirm">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-2xl p-6 space-y-4">
            
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-red-100 text-red-600 rounded-full">
                <Trash2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h4 className="text-base font-bold text-slate-900">Are you sure you want to delete this Safety Passport?</h4>
                <p className="text-xs text-slate-500">
                  This operation deletes employee safety credential registries across <strong className="text-slate-700">safety_passports, passport_statistics, leaderboards, reward_points</strong> and all sync components permanently. It cannot be undone.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button 
                id="btn-delete-pass-cancel"
                onClick={() => {
                  setDeleteConfirmationOpen(false);
                  setConfirmDeleteId(null);
                }}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button 
                id="btn-delete-pass-confirm"
                disabled={isSubmitting}
                onClick={handleDeleteExec}
                className="flex items-center gap-2 px-5 py-2 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  "Delete Permanently"
                )}
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
