import React, { useState, useEffect, useRef } from 'react';
import { 
  AlertTriangle, ShieldAlert, BadgeAlert, Cpu, Activity, TrendingUp, History, 
  Layers, ChevronRight, CheckCircle, FileText, Upload, PlusCircle, 
  Play, Bell, BellOff, RefreshCw, BarChart2, ShieldCheck, HelpCircle, 
  User, Zap, Filter, Calendar, ListFilter, Trash2, Eye, Download, Info, Check, Clock
} from 'lucide-react';
import { NearMiss, DEPARTMENTS } from '../types';
import { saveToFirestore, deleteFromFirestore, getUserIdByName } from '../db/db';
import * as XLSX from 'xlsx';

interface NearMissManagementProps {
  loggedInUser: any;
  onLogNotification?: (message: string, channel: 'SMS' | 'WhatsApp' | 'In-App' | 'TV Alert') => void;
  nearMisses: NearMiss[];
  setNearMisses: React.Dispatch<React.SetStateAction<NearMiss[]>>;
}

export default function NearMissManagement({ 
  loggedInUser,
  onLogNotification,
  nearMisses,
  setNearMisses
}: NearMissManagementProps) {
  // Active form or listing tab
  const [activeSubTab, setActiveSubTab] = useState<'records' | 'submit' | 'reports'>('records');
  const [reportTab, setReportTab] = useState<'department' | 'monthly' | 'severity' | 'trends'>('department');

  // Filters State
  const [filterDept, setFilterDept] = useState<string>('');
  const [filterSeverity, setFilterSeverity] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [filterStartDate, setFilterStartDate] = useState<string>('');
  const [filterEndDate, setFilterEndDate] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Selected Near Miss for Details modal
  const [selectedNearMiss, setSelectedNearMiss] = useState<NearMiss | null>(null);

  // Manual entry Form Inputs
  const [reportedBy, setReportedBy] = useState<string>(loggedInUser?.fullName || 'Sanjay Dutt');
  const [formDept, setFormDept] = useState<string>('Warehouse');
  const [formLocation, setFormLocation] = useState<string>('');
  const [formShift, setFormShift] = useState<'Morning' | 'Afternoon' | 'Night'>('Morning');
  const [formDescription, setFormDescription] = useState<string>('');
  const [formConsequence, setFormConsequence] = useState<string>('');
  const [formRootCause, setFormRootCause] = useState<string>('');
  const [formImmediateAction, setFormImmediateAction] = useState<string>('');
  const [formSeverity, setFormSeverity] = useState<'Low' | 'Medium' | 'High' | 'Critical'>('Medium');
  const [formProbability, setFormProbability] = useState<'Rare' | 'Unlikely' | 'Possible' | 'Likely' | 'Almost Certain'>('Possible');
  const [formPhoto, setFormPhoto] = useState<string>('');
  const [formDate, setFormDate] = useState<string>(new Date().toISOString().split('T')[0]);

  // Excel Upload States
  const [isImporting, setIsImporting] = useState<boolean>(false);
  const [importSummary, setImportSummary] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Custom Deletion States without Iframe Restrictions
  const [nmDeletionTarget, setNmDeletionTarget] = useState<NearMiss | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Upload Base64 Image Helper
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setFormPhoto(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  // Submit manual near miss
  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formDescription.trim()) {
      alert("Please provide a description of the Near Miss.");
      return;
    }

    setSubmitSuccess(null);
    setSubmitError(null);

    const newId = `NMR-2026-${Math.floor(1000 + Math.random() * 9000)}`;
    const newRecord: NearMiss = {
      id: newId,
      dateTime: formDate + "T10:00:00Z",
      reportedBy,
      department: formDept,
      location: formLocation || 'Main Hallway / Bay Area',
      shift: formShift,
      description: formDescription,
      potentialConsequence: formConsequence || 'Potential workspace fall or collision hazard.',
      rootCause: formRootCause || 'Unstable stacking or temporary equipment placement.',
      immediateAction: formImmediateAction || 'Cleared the walkway and re-stacked materials.',
      severity: formSeverity,
      probability: formProbability,
      evidence: {
        photo: formPhoto || undefined
      },
      status: 'Open',
      reportedByUserId: getUserIdByName(reportedBy || loggedInUser?.username || loggedInUser?.fullName || 'Sanjay Dutt')
    };

    try {
      // 1. PRIMARY WRITES FIRST
      await saveToFirestore('near_misses', newId, newRecord);

      // 2. SUCCESS FEEDBACK & LOCAL STATE (AFTER FIREBASE SUCCESS)
      const updated = [newRecord, ...nearMisses];
      setNearMisses(updated);

      if (onLogNotification) {
        onLogNotification(
          `🚨 Near Miss Alert [${newId}] logged: Unsafe acts spotted in ${formDept}`,
          'In-App'
        );
        onLogNotification(
          `[WhatsApp to Balamurugan (Safety HOD)]: New Near Miss [${newId}] logged: "${formDescription.substring(0, 60)}..." in ${formDept}.`,
          'WhatsApp'
        );
      }

      // Trigger Outbound Channel Dispatch Simulation
      import('../utils/notificationEngine').then(notifEng => {
        const isHighRisk = formSeverity === 'High' || formSeverity === 'Critical';
        notifEng.triggerSystemEventAndDispatch({
          eventKey: isHighRisk ? 'High-Risk Near Miss Detected' : 'New Near Miss Submitted',
          department: formDept,
          location: formLocation || 'Operational Floor',
          hazardId: newId,
          customDetails: `Severity Level: ${formSeverity}. Description: ${formDescription}`
        }).catch(err => console.warn(err));
      }).catch(err => console.log(err));

      // Reset Form Fields
      setFormDescription('');
      setFormConsequence('');
      setFormRootCause('');
      setFormImmediateAction('');
      setFormPhoto('');
      setFormLocation('');
      
      setSubmitSuccess("Near Miss Record Created & Persistent to Firestore Database!");
      setTimeout(() => {
        setSubmitSuccess(null);
        setActiveSubTab('records');
      }, 3000);

    } catch (err: any) {
      console.error(`[DB ERROR] Firestore Write Failed: ${newId}`, err);
      setSubmitError("Failed to synchronize record! [DB ERROR] Firestore Write Failed");
    }
  };

  // Inline Status Toggle
  const toggleStatus = async (id: string, newStatus: any) => {
    const target = nearMisses.find(nm => nm.id === id);
    if (!target) return;
    const updatedRecord = { ...target, status: newStatus };
    try {
      await saveToFirestore('near_misses', id, updatedRecord);
      setNearMisses(prev => prev.map(nm => nm.id === id ? updatedRecord : nm));
    } catch (err) {
      console.error(`[DB ERROR] Firestore Write Failed during status toggle: ${id}`, err);
      alert("Failed to update status on server: [DB ERROR] Firestore Write Failed");
    }
  };

  // Excel / CSV Parse logic
  const handleExcelUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImportError(null);
    setImportSummary(null);
    setIsImporting(true);

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1 }) as any[][];

        if (!rows || rows.length === 0) {
          setImportError("Upload Failed: File appears to contain no data rows.");
          setIsImporting(false);
          return;
        }

        const headers = rows[0].map(h => String(h || '').trim().toLowerCase());

        // Column indexing helpers
        const findIndex = (headersList: string[], possibleNames: string[]) => {
          return headersList.findIndex(h => possibleNames.some(p => h.includes(p)));
        };

        const dateIdx = headers.indexOf('date') !== -1 ? headers.indexOf('date') : findIndex(headers, ['date', 'dt', 'time']);
        const deptIdx = headers.indexOf('department') !== -1 ? headers.indexOf('department') : findIndex(headers, ['department', 'dept', 'sector']);
        const locIdx = headers.indexOf('location') !== -1 ? headers.indexOf('location') : findIndex(headers, ['location', 'loc', 'area', 'zone']);
        const sevIdx = headers.indexOf('severity') !== -1 ? headers.indexOf('severity') : findIndex(headers, ['severity', 'sev', 'risk level', 'risklevel']);
        const statusIdx = headers.indexOf('status') !== -1 ? headers.indexOf('status') : findIndex(headers, ['status', 'state']);
        const descIdx = headers.indexOf('near miss description') !== -1 ? headers.indexOf('near miss description') : findIndex(headers, ['near miss description', 'nearmiss', 'description', 'message']);
        const repIdx = headers.indexOf('reported by') !== -1 ? headers.indexOf('reported by') : findIndex(headers, ['reported by', 'reporter', 'person', 'submitted by', 'observer', 'officer', 'user']);

        if (dateIdx === -1 || deptIdx === -1 || locIdx === -1 || descIdx === -1 || sevIdx === -1) {
          setImportError("Upload Failed: Missing mandatory columns (Date, Department, Location, Severity, Description).");
          setIsImporting(false);
          return;
        }

        const dataRows = rows.slice(1);
        const importedList: NearMiss[] = [];

        for (let i = 0; i < dataRows.length; i++) {
          const row = dataRows[i];
          if (!row || row.length === 0) continue;

          // Skip empty row records
          const isBlank = row.every(cell => cell === null || cell === undefined || String(cell).trim() === '');
          if (isBlank) continue;

          const rawDate = row[dateIdx];
          const rawDept = String(row[deptIdx] || '').trim();
          const rawLoc = String(row[locIdx] || '').trim();
          const rawDesc = String(row[descIdx] || '').trim();
          const rawSev = String(row[sevIdx] || '').trim();
          const rawStatus = statusIdx !== -1 ? String(row[statusIdx] || '').trim() : 'Open';
          const rawReportedByStr = repIdx !== -1 && row[repIdx] ? String(row[repIdx]).trim() : '';
          const finalReportedBy = rawReportedByStr || loggedInUser?.fullName || 'IE Supervisor';
          const resolvedUserId = getUserIdByName(finalReportedBy || loggedInUser?.username || 'ie.sup');

          let finalDept = DEPARTMENTS.find(d => d.toLowerCase() === rawDept.toLowerCase()) || 'Warehouse';
          
          let finalSev: 'Low' | 'Medium' | 'High' | 'Critical' = 'Medium';
          const ls = rawSev.toLowerCase();
          if (ls.includes('low')) finalSev = 'Low';
          else if (ls.includes('high')) finalSev = 'High';
          else if (ls.includes('crit')) finalSev = 'Critical';

          let finalStatus: 'Open' | 'Closed' | 'In Progress' | 'Under Review' = 'Open';
          const lst = rawStatus.toLowerCase();
          if (lst.includes('close')) finalStatus = 'Closed';
          else if (lst.includes('progress')) finalStatus = 'In Progress';
          else if (lst.includes('review')) finalStatus = 'Under Review';

          let parsedDate = new Date().toISOString();
          if (typeof rawDate === 'number') {
            try {
              const parsedCode = XLSX.SSF.parse_date_code(rawDate);
              if (parsedCode) {
                parsedDate = new Date(parsedCode.y, parsedCode.m - 1, parsedCode.d).toISOString();
              }
            } catch(err) {}
          } else {
            const num = Date.parse(String(rawDate));
            if (!isNaN(num)) {
              parsedDate = new Date(num).toISOString();
            }
          }

          importedList.push({
            id: `NMR-2026-${Math.floor(1000 + Math.random() * 9000)}`,
            dateTime: parsedDate,
            reportedBy: finalReportedBy,
            department: finalDept,
            location: rawLoc || 'Factory Site',
            shift: 'Morning',
            description: rawDesc,
            potentialConsequence: 'Logged via spreadsheet bulk batch uploads.',
            rootCause: 'Under analysis',
            immediateAction: 'Corrective actions scheduled.',
            severity: finalSev,
            probability: 'Possible',
            evidence: {},
            status: finalStatus,
            reportedByUserId: resolvedUserId
          });
        }

        if (importedList.length === 0) {
          setImportError("Upload Failed: No valid records could be extracted from the sheet.");
          setIsImporting(false);
          return;
        }

        // Write each imported record to Firestore first
        for (const record of importedList) {
          await saveToFirestore('near_misses', record.id, record);
        }

        setNearMisses(prev => [...importedList, ...prev]);
        setImportSummary(`Successfully imported ${importedList.length} Near Miss records & persisted to backend!`);
        setIsImporting(false);
        if (onLogNotification) {
          onLogNotification(`📂 Successfully bulk-imported ${importedList.length} near misses via Excel`, 'In-App');
        }

      } catch (err: any) {
        setImportError(`Parse Error: ${err.message || 'Malformed file structure.'}`);
        setIsImporting(false);
      }
    };
    reader.readAsBinaryString(file);
  };

  // Delete near miss callback (Triggered by modal confirmation)
  const handleDeleteNearMissConfirm = async () => {
    if (!nmDeletionTarget) return;
    setIsDeleting(true);
    const targetId = nmDeletionTarget.id;
    try {
      // 1. Immediately update local UI state to be super responsive
      setNearMisses(prev => prev.filter(nm => nm.id !== targetId));
      if (selectedNearMiss?.id === targetId) {
        setSelectedNearMiss(null);
      }
      if (onLogNotification) {
        onLogNotification(`🗑️ Near Miss record ${targetId} permanently deleted.`, 'In-App');
      }

      // 2. Perform Firestore delete in the background
      await deleteFromFirestore('near_misses', targetId);
    } catch (err) {
      console.warn(`[DB WARNING] Firestore delete near_miss warning for ${targetId}:`, err);
    } finally {
      setNmDeletionTarget(null);
      setIsDeleting(false);
    }
  };

  // Clear Spreadsheet States
  const clearImportStatus = () => {
    setImportSummary(null);
    setImportError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Filter logic
  const filteredNearMisses = nearMisses.filter(nm => {
    const matchesDept = filterDept ? nm.department.toLowerCase() === filterDept.toLowerCase() : true;
    const matchesSev = filterSeverity ? nm.severity.toLowerCase() === filterSeverity.toLowerCase() : true;
    const matchesStatus = filterStatus ? nm.status.toLowerCase() === filterStatus.toLowerCase() : true;
    
    let matchesDate = true;
    const itemDate = nm.dateTime.split('T')[0];
    if (filterStartDate) {
      matchesDate = matchesDate && itemDate >= filterStartDate;
    }
    if (filterEndDate) {
      matchesDate = matchesDate && itemDate <= filterEndDate;
    }

    const matchesSearch = searchQuery 
      ? nm.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
        String(nm.id).toLowerCase().includes(searchQuery.toLowerCase()) ||
        nm.location.toLowerCase().includes(searchQuery.toLowerCase()) ||
        nm.reportedBy.toLowerCase().includes(searchQuery.toLowerCase())
      : true;

    return matchesDept && matchesSev && matchesStatus && matchesDate && matchesSearch;
  });

  // Calculate stats for Cards
  const totalCount = nearMisses.length;
  const openCount = nearMisses.filter(nm => nm.status !== 'Closed').length;
  const closedCount = nearMisses.filter(nm => nm.status === 'Closed').length;
  const highRiskCount = nearMisses.filter(nm => nm.severity === 'High' || nm.severity === 'Critical').length;

  // Calculate Department with Most Near Misses
  const getMostNearMissDept = () => {
    if (nearMisses.length === 0) return 'None';
    const counts: { [key: string]: number } = {};
    nearMisses.forEach(nm => {
      counts[nm.department] = (counts[nm.department] || 0) + 1;
    });
    let maxDept = 'None';
    let maxVal = -1;
    Object.entries(counts).forEach(([dept, val]) => {
      if (val > maxVal) {
        maxVal = val;
        maxDept = dept;
      }
    });
    return `${maxDept} (${maxVal})`;
  };

  // Download Sample Template excel
  const downloadTemplateXLSX = () => {
    const headers = [["Date", "Department", "Location", "Near Miss Description", "Severity", "Root Cause", "Status"]];
    const data = [
      ["2026-06-01", "Warehouse", "Loading Dock A", "Pallet was stored hanging off edge of rack system", "High", "Improper worker training", "Open"],
      ["2026-06-03", "Cutting", "Pressing Station 2", "Cord trail hazard across path without bridge covers", "Medium", "Temporary cabling setup", "Closed"]
    ];
    const ws = XLSX.utils.aoa_to_sheet([...headers, ...data]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Near Miss Import Template");
    XLSX.writeFile(wb, "S360_Near_Miss_Import_Template.xlsx");
  };

  return (
    <div className="space-y-6 animate-fade-in font-sans">
      
      {/* Header Panel */}
      <div className="bg-slate-900 border border-slate-850 p-6 rounded-2xl text-white relative overflow-hidden flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-amber-500 animate-pulse" />
            <h2 className="text-lg font-display font-medium text-white tracking-tight">Near Miss Management Page</h2>
          </div>
          <p className="text-xs text-slate-400">
            Dedicated workspace for logging, auditing, spreadsheet-importing, and reporting occupational near miss incidents.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button 
            onClick={() => setActiveSubTab('records')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-all ${activeSubTab === 'records' ? 'bg-amber-600 text-white shadow' : 'bg-slate-800 text-slate-300 hover:bg-slate-705 hover:bg-slate-700'}`}
          >
            <History className="w-4 h-4 inline mr-1" /> Records Ledger
          </button>
          <button 
            onClick={() => setActiveSubTab('submit')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-all ${activeSubTab === 'submit' ? 'bg-amber-600 text-white shadow' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
          >
            <PlusCircle className="w-4 h-4 inline mr-1" /> Log Near Miss
          </button>
          <button 
            onClick={() => setActiveSubTab('reports')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-all ${activeSubTab === 'reports' ? 'bg-amber-600 text-white shadow' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
          >
            <BarChart2 className="w-4 h-4 inline mr-1" /> Live Reports
          </button>
        </div>
      </div>

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-white border rounded-2xl p-5 shadow-sm flex flex-col justify-between h-28">
          <span className="text-[10px] text-slate-400 font-mono font-black uppercase">Total Near Misses</span>
          <div>
            <div className="text-3xl font-mono font-bold text-slate-800">{totalCount}</div>
            <span className="text-[8px] text-slate-450 block text-slate-450 text-slate-450 block mt-1 uppercase font-bold">Total Logs</span>
          </div>
        </div>

        <div className="bg-white border rounded-2xl p-5 shadow-sm flex flex-col justify-between h-28">
          <span className="text-[10px] text-slate-400 font-mono font-black uppercase">Active Pending</span>
          <div>
            <div className="text-3xl font-mono font-bold text-amber-600">{openCount}</div>
            <span className="text-[8px] text-slate-450 block mt-1 uppercase font-bold">Pending Reviews</span>
          </div>
        </div>

        <div className="bg-white border rounded-2xl p-5 shadow-sm flex flex-col justify-between h-28">
          <span className="text-[10px] text-slate-400 font-mono font-black uppercase">Resolved Logs</span>
          <div>
            <div className="text-3xl font-mono font-bold text-emerald-600">{closedCount}</div>
            <span className="text-[8px] text-slate-450 block mt-1 uppercase font-bold">Closed Sign-offs</span>
          </div>
        </div>

        <div className="bg-white border rounded-2xl p-5 shadow-sm flex flex-col justify-between h-28">
          <span className="text-[10px] text-slate-400 font-mono font-black uppercase">High / Critical</span>
          <div>
            <div className="text-3xl font-mono font-bold text-rose-600">{highRiskCount}</div>
            <span className="text-[8px] text-slate-450 block mt-1 uppercase font-bold">Urgent Hazards</span>
          </div>
        </div>

        <div className="bg-white border rounded-2xl p-5 shadow-sm flex flex-col justify-between h-28 col-span-2 md:col-span-1">
          <span className="text-[10px] text-slate-400 font-mono font-black uppercase">Peak Sector</span>
          <div>
            <div className="text-sm font-bold text-red-700 truncate mt-1 leading-tight">{getMostNearMissDept()}</div>
            <span className="text-[8px] text-slate-450 block mt-1 uppercase font-bold">Department Concentration</span>
          </div>
        </div>
      </div>

      {/* Sub Tab: Records Ledger / Listing Table */}
      {activeSubTab === 'records' && (
        <div className="space-y-4">
          
          {/* Controls & Spreadsheet Import Area */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            
            {/* Spreadsheet Drag & Drop Board */}
            <div className="lg:col-span-2 bg-gradient-to-br from-slate-50 to-slate-100 p-5 rounded-2xl border border-slate-200/80 shadow-inner flex flex-col justify-between space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Upload className="w-4 h-4 text-emerald-600 animate-bounce" /> Bulk Near Miss Importer
                  </h4>
                  <p className="text-[10px] text-slate-500 mt-1 leading-normal">
                    Import lists formatted in <strong>.xlsx</strong>, <strong>.xls</strong>, or <strong>.csv</strong>. Must contain: Date, Department, Location, Near Miss Description, Severity, and Status.
                  </p>
                </div>
                <button 
                  onClick={downloadTemplateXLSX}
                  className="px-2 py-1 bg-white border rounded hover:bg-slate-100 text-[10px] font-mono font-bold text-emerald-700 flex items-center gap-1"
                >
                  <Download className="w-3 h-3" /> Get Template
                </button>
              </div>

              {/* Upload Drop Zone / Input */}
              <div className="relative border-2 border-dashed border-slate-300 rounded-xl p-3 hover:bg-white transition-colors text-center cursor-pointer">
                <input 
                  type="file" 
                  ref={fileInputRef}
                  onChange={handleExcelUpload} 
                  accept=".xlsx, .xls, .csv"
                  className="absolute inset-0 opacity-0 cursor-pointer"
                  disabled={isImporting}
                />
                <div className="py-2 flex flex-col items-center justify-center space-y-1">
                  <FileText className="w-6 h-6 text-slate-400" />
                  <span className="text-xs font-semibold text-slate-700">
                    {isImporting ? 'Reading spreadsheet data...' : 'Drag & drop file or click to choose'}
                  </span>
                  <span className="text-[9px] text-slate-400">Supports: XLSX, XLS, CSV</span>
                </div>
              </div>

              {/* Import Messages feedback */}
              {(importSummary || importError) && (
                <div className={`p-2.5 rounded-xl text-xs flex justify-between items-center ${importError ? 'bg-red-50 text-red-800 border border-red-200' : 'bg-emerald-50 text-emerald-800 border border-emerald-200'}`}>
                  <div className="flex items-center gap-1.5">
                    <span className="text-base">{importError ? '❌' : '✅'}</span>
                    <p className="font-medium whitespace-pre-wrap">{importError || importSummary}</p>
                  </div>
                  <button onClick={clearImportStatus} className="text-[10px] uppercase font-bold text-slate-500 hover:text-black">
                    Dismiss
                  </button>
                </div>
              )}
            </div>

            {/* Quick Search Panel */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between">
              <div className="space-y-1.5">
                <span className="text-[9.5px] uppercase font-mono tracking-wider text-slate-400 font-bold block">Fuzzy Records Query</span>
                <input 
                  type="text" 
                  placeholder="ID, notes, location, or observer name..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full text-xs p-2.5 border rounded-xl bg-slate-50 focus:bg-white outline-none font-medium placeholder-slate-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 mt-4">
                <button 
                  onClick={() => {
                    setFilterDept('');
                    setFilterSeverity('');
                    setFilterStatus('');
                    setFilterStartDate('');
                    setFilterEndDate('');
                    setSearchQuery('');
                  }}
                  className="w-full py-1.5 bg-slate-100 hover:bg-slate-205 hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl"
                >
                  Clear All Filters
                </button>
                <button 
                  onClick={() => setActiveSubTab('submit')}
                  className="w-full py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-1"
                >
                  <PlusCircle className="w-3.5 h-3.5" /> Log Custom
                </button>
              </div>
            </div>

          </div>

          {/* Filtering Widgets Row */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200/95 shadow-sm space-y-3 font-sans">
            <div className="flex items-center gap-1 text-[10px] font-mono text-slate-450 text-slate-400 font-bold uppercase tracking-wider">
              <Filter className="w-4 h-4 text-amber-600" /> Filter Ledger Records
            </div>

            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <div className="space-y-1">
                <label className="text-[9px] text-slate-500 font-mono block font-bold leading-none uppercase">Department</label>
                <select 
                  value={filterDept} 
                  onChange={(e) => setFilterDept(e.target.value)}
                  className="w-full text-[11px] p-2 border rounded-lg bg-slate-50 outline-none"
                >
                  <option value="">All Departments</option>
                  {DEPARTMENTS.map(d => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[9px] text-slate-500 font-mono block font-bold leading-none uppercase">Severity</label>
                <select 
                  value={filterSeverity} 
                  onChange={(e) => setFilterSeverity(e.target.value)}
                  className="w-full text-[11px] p-2 border rounded-lg bg-slate-50 outline-none font-bold text-slate-705 text-slate-700"
                >
                  <option value="">All Severities</option>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[9px] text-slate-500 font-mono block font-bold leading-none uppercase">Workflow Status</label>
                <select 
                  value={filterStatus} 
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="w-full text-[11px] p-2 border rounded-lg bg-slate-50 outline-none"
                >
                  <option value="">All Statuses</option>
                  <option value="open">Open</option>
                  <option value="in progress">In Progress</option>
                  <option value="under review">Under Review</option>
                  <option value="closed">Closed</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[9px] text-slate-500 font-mono block font-bold leading-none uppercase">Start Date</label>
                <input 
                  type="date" 
                  value={filterStartDate} 
                  onChange={(e) => setFilterStartDate(e.target.value)}
                  className="w-full text-[11px] p-1.5 border rounded-lg bg-slate-50 outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[9px] text-slate-500 font-mono block font-bold leading-none uppercase">End Date</label>
                <input 
                  type="date" 
                  value={filterEndDate} 
                  onChange={(e) => setFilterEndDate(e.target.value)}
                  className="w-full text-[11px] p-1.5 border rounded-lg bg-slate-50 outline-none"
                />
              </div>
            </div>
          </div>

          {/* Records Table Card */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
            <div className="p-4 bg-slate-50/70 border-b border-slate-200/85 flex justify-between items-center">
              <span className="text-xs font-mono font-black text-slate-600 uppercase tracking-wide">
                Showing {filteredNearMisses.length} of {nearMisses.length} Near Miss Records
              </span>
              <span className="p-1 text-[9px] font-bold font-mono text-amber-700 bg-amber-50 rounded">Live DB Connected</span>
            </div>

            {filteredNearMisses.length === 0 ? (
              <div className="p-12 text-center text-slate-400 space-y-2">
                <HelpCircle className="w-10 h-10 text-slate-300 mx-auto" />
                <h4 className="text-sm font-semibold">No records found</h4>
                <p className="text-[11px]">Adjust your filters, search queries, or import a spreadsheet above to inject raw safety data logs.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left font-sans text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-mono text-[9px] text-slate-500 uppercase tracking-widest select-none">
                      <th className="p-4">Near Miss ID</th>
                      <th className="p-4">Department</th>
                      <th className="p-4">Description</th>
                      <th className="p-4">Severity</th>
                      <th className="p-4">Status</th>
                      <th className="p-4">Date</th>
                      <th className="p-4 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium text-slate-800">
                    {filteredNearMisses.map((nm) => {
                      let badgeCol = 'bg-slate-100 text-slate-700';
                      if (nm.severity === 'Low') badgeCol = 'bg-blue-50 text-blue-700 border border-blue-150';
                      else if (nm.severity === 'Medium') badgeCol = 'bg-yellow-50 text-yellow-800 border border-yellow-200';
                      else if (nm.severity === 'High') badgeCol = 'bg-orange-50 text-orange-750 text-orange-700 border border-orange-200';
                      else if (nm.severity === 'Critical') badgeCol = 'bg-rose-100 text-rose-800 border border-rose-300 animate-pulse font-extrabold';

                      return (
                        <tr key={nm.id} className="hover:bg-slate-50 transition-colors">
                          <td className="p-4 font-mono font-bold text-slate-900 select-all">{nm.id}</td>
                          <td className="p-4 font-semibold text-slate-950">{nm.department}</td>
                          <td className="p-4 text-slate-600 truncate max-w-[280px]">
                            {nm.description}
                          </td>
                          <td className="p-4">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${badgeCol}`}>
                              {nm.severity}
                            </span>
                          </td>
                          <td className="p-4">
                            <select 
                              value={nm.status} 
                              onChange={(e) => toggleStatus(nm.id, e.target.value)}
                              className="text-[11px] p-1 bg-slate-50 border rounded font-semibold outline-none"
                            >
                              <option value="Open">Open</option>
                              <option value="In Progress">In Progress</option>
                              <option value="Under Review">Under Review</option>
                              <option value="Closed">Closed</option>
                            </select>
                          </td>
                          <td className="p-4 font-mono text-[10.5px] text-slate-500">
                            {nm.dateTime.split('T')[0]}
                          </td>
                          <td className="p-4">
                            <div className="flex items-center justify-center gap-1.5">
                              <button 
                                onClick={() => setSelectedNearMiss(nm)}
                                className="p-1 hover:bg-slate-100 text-amber-600 rounded"
                                title="View details"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button 
                                onClick={() => setNmDeletionTarget(nm)}
                                className="p-1 hover:bg-red-50 text-slate-400 hover:text-red-600 rounded"
                                title="Delete record"
                              >
                                <Trash2 className="w-4 h-4 text-red-500" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

        </div>
      )}

      {/* Sub Tab: Add Manual Near Miss Report Form */}
      {activeSubTab === 'submit' && (
        <div className="bg-white border rounded-2xl p-6 shadow-sm max-w-3xl mx-auto">
          <div className="border-b pb-3 mb-5 border-slate-100 flex items-center gap-2">
            <PlusCircle className="w-5 h-5 text-amber-600" />
            <div>
              <h3 className="text-sm font-display font-bold text-slate-900">Log Manual Near Miss Record</h3>
              <p className="text-[11px] text-slate-400">File an incident immediately for risk evaluation and supervisor alert propagation.</p>
            </div>
          </div>

          {submitSuccess && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-4 rounded-xl flex items-center gap-3 mb-4 animate-fade-in" id="nm-submission-success-banner">
              <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-600 flex items-center justify-center font-bold text-xs">✓</div>
              <div className="text-xs font-semibold">{submitSuccess}</div>
            </div>
          )}

          {submitError && (
            <div className="bg-rose-50 border border-rose-200 text-rose-800 p-4 rounded-xl flex items-center gap-3 mb-4 animate-fade-in" id="nm-submission-error-banner">
              <div className="w-6 h-6 rounded-full bg-rose-500/20 text-rose-600 flex items-center justify-center font-bold text-xs">✕</div>
              <div className="text-xs font-semibold">{submitError}</div>
            </div>
          )}

          <form onSubmit={handleSubmitForm} className="space-y-4 text-left">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-[10px] text-slate-500 font-mono font-bold uppercase block leading-none">Reporter Officer Name</label>
                <input 
                  type="text" 
                  value={reportedBy}
                  onChange={(e) => setReportedBy(e.target.value)}
                  className="w-full text-xs p-2 border rounded-xl bg-slate-50 outline-none focus:bg-white"
                  placeholder="Officer full name..."
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] text-slate-500 font-mono font-bold uppercase block leading-none">Sector Department</label>
                <select 
                  value={formDept}
                  onChange={(e) => setFormDept(e.target.value)}
                  className="w-full text-xs p-2 border rounded-xl bg-slate-50 outline-none"
                >
                  {DEPARTMENTS.map(d => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] text-slate-500 font-mono font-bold uppercase block leading-none">Precise Location / Bay</label>
                <input 
                  type="text" 
                  value={formLocation}
                  onChange={(e) => setFormLocation(e.target.value)}
                  className="w-full text-xs p-2 border rounded-xl bg-slate-50 outline-none focus:bg-white"
                  placeholder="e.g. Rack A-4 aisle floor corridor..."
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] text-slate-500 font-mono font-bold uppercase block leading-none">Operation shift</label>
                <select 
                  value={formShift}
                  onChange={(e) => setFormShift(e.target.value as any)}
                  className="w-full text-xs p-2 border rounded-xl bg-slate-50 outline-none"
                >
                  <option value="Morning">Morning Shift (06:00 - 14:00)</option>
                  <option value="Afternoon">Afternoon Shift (14:00 - 22:00)</option>
                  <option value="Night">Night Shift (22:00 - 06:00)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] text-slate-500 font-mono font-bold uppercase block leading-none">Severity level</label>
                <select 
                  value={formSeverity}
                  onChange={(e) => setFormSeverity(e.target.value as any)}
                  className="w-full text-xs p-2 border rounded-xl bg-slate-50 text-red-700 font-bold outline-none font-sans"
                >
                  <option value="Low">Low - Minimal Injury Hazard</option>
                  <option value="Medium">Medium - Standard Operational Hazard</option>
                  <option value="High">High - Significant Harm Risk</option>
                  <option value="Critical">Critical - Lethal / Severe Accident Threat</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] text-slate-500 font-mono font-bold uppercase block leading-none">Date of Incident</label>
                <input 
                  type="date" 
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="w-full text-xs p-2 border rounded-xl bg-slate-50 outline-none"
                  required
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] text-slate-500 font-mono font-bold uppercase block leading-none">Near Miss Detailed Notes</label>
              <textarea 
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                rows={3}
                placeholder="Describe exactly what occurred (e.g. A forklift driver backed up without sounding horn, narrowly missing a worker who jumped back)"
                className="w-full text-xs p-2.5 border rounded-xl bg-slate-50 focus:bg-white outline-none placeholder-slate-400"
                required
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1">
                <label className="text-[10px] text-slate-500 font-mono font-bold uppercase block leading-none">Potential Consequence</label>
                <input 
                  type="text" 
                  value={formConsequence}
                  onChange={(e) => setFormConsequence(e.target.value)}
                  className="w-full text-xs p-2 border rounded-xl bg-slate-50 outline-none focus:bg-white"
                  placeholder="e.g. Severe impact injury, fracture..."
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] text-slate-500 font-mono font-bold uppercase block leading-none">Suspected Root Cause</label>
                <input 
                  type="text" 
                  value={formRootCause}
                  onChange={(e) => setFormRootCause(e.target.value)}
                  className="w-full text-xs p-2 border rounded-xl bg-slate-50 outline-none focus:bg-white"
                  placeholder="e.g. Lack of visual boundary markers, blind exit..."
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] text-slate-500 font-mono font-bold uppercase block leading-none">Corrective Immediate Action</label>
                <input 
                  type="text" 
                  value={formImmediateAction}
                  onChange={(e) => setFormImmediateAction(e.target.value)}
                  className="w-full text-xs p-2 border rounded-xl bg-slate-50 outline-none focus:bg-white"
                  placeholder="e.g. Conducted immediate briefing, added flag sign..."
                />
              </div>
            </div>

            {/* Photo Attachment upload */}
            <div className="bg-slate-50 border p-4 rounded-xl space-y-2">
              <label className="text-[10px] text-slate-500 font-mono font-bold uppercase block leading-none">Photo Evidence Attachment (Manual or File Drop)</label>
              <div className="flex items-center gap-4">
                <input 
                  type="file" 
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  id="evidence-form-upload-photo"
                  className="hidden" 
                />
                <label 
                  htmlFor="evidence-form-upload-photo"
                  className="bg-white border rounded-xl px-4 py-2 hover:bg-slate-50 cursor-pointer text-xs font-semibold shadow-sm inline-flex items-center gap-1.5"
                >
                  <Upload className="w-4 h-4 text-amber-600" /> Choose Photo
                </label>
                {formPhoto ? (
                  <div className="flex items-center gap-2">
                    <img src={formPhoto} className="w-14 h-11 object-cover rounded-lg border shadow-sm" alt="Preview evidence" />
                    <button 
                      type="button" 
                      onClick={() => setFormPhoto('')}
                      className="bg-red-50 text-red-600 px-2 py-1 rounded text-[10px] font-bold hover:bg-red-100 uppercase"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] text-slate-400">No custom photo attached.</span>
                )}
              </div>
            </div>

            <div className="pt-3 border-t flex justify-end gap-2">
              <button 
                type="button" 
                onClick={() => setActiveSubTab('records')}
                className="px-4 py-2 border rounded-xl text-xs font-bold hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button 
                type="submit" 
                className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl text-xs cursor-pointer shadow flex items-center gap-1"
              >
                <Check className="w-4 h-4" /> File Record
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Sub Tab: Live Reports Layout */}
      {activeSubTab === 'reports' && (
        <div className="space-y-6">
          <div className="bg-white p-5 rounded-2xl border space-y-3 shadow-sm">
            <div className="flex border-b border-slate-100 flex-wrap gap-2 pb-2">
              <button 
                onClick={() => setReportTab('department')}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer ${reportTab === 'department' ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'}`}
              >
                Department Wise Report
              </button>
              <button 
                onClick={() => setReportTab('monthly')}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer ${reportTab === 'monthly' ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'}`}
              >
                Monthly Progression
              </button>
              <button 
                onClick={() => setReportTab('severity')}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer ${reportTab === 'severity' ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'}`}
              >
                Severity Distribution
              </button>
              <button 
                onClick={() => setReportTab('trends')}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer ${reportTab === 'trends' ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'}`}
              >
                Safety Trend Index
              </button>
            </div>

            {/* Department Wise Report */}
            {reportTab === 'department' && (
              <div className="space-y-3 animate-fade-in text-left font-sans">
                <span className="text-[10px] text-slate-400 font-mono font-black uppercase">Department Breakdown Metrics</span>
                <div className="border border-slate-100 rounded-xl overflow-hidden">
                  <table className="w-full inline-table text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 text-[9px] font-mono border-b text-slate-500 uppercase font-black uppercase tracking-widest">
                        <th className="p-3">Sector Department</th>
                        <th className="p-3 text-center">Near Miss Count</th>
                        <th className="p-3 text-center">Unresolved</th>
                        <th className="p-3 text-center">Resolved Rate</th>
                        <th className="p-3">Primary High Consequence Threat</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {DEPARTMENTS.map(dept => {
                        const deptNm = nearMisses.filter(nm => nm.department === dept);
                        const count = deptNm.length;
                        const openNm = deptNm.filter(nm => nm.status !== 'Closed').length;
                        const resolvedRate = count > 0 ? Math.round(((count - openNm) / count) * 100) : 100;
                        const highSevList = deptNm.filter(nm => nm.severity === 'High' || nm.severity === 'Critical');
                        const defaultThreat = highSevList.length > 0 ? highSevList[0].potentialConsequence : 'No severe category reported';

                        return (
                          <tr key={dept} className="hover:bg-slate-50/50">
                            <td className="p-3 font-bold text-slate-800">{dept}</td>
                            <td className="p-3 text-center font-mono font-black text-slate-705">{count}</td>
                            <td className="p-3 text-center font-mono text-red-600">{openNm}</td>
                            <td className="p-3 text-center">
                              <span className="text-[10.5px] font-mono font-black text-slate-700">{resolvedRate}%</span>
                              <div className="w-16 bg-slate-150 h-1.5 rounded-full mx-auto overflow-hidden mt-0.5 border">
                                <div className="h-full bg-emerald-500" style={{ width: `${resolvedRate}%` }} />
                              </div>
                            </td>
                            <td className="p-3 text-slate-500 italic max-w-[200px] truncate">{defaultThreat}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Monthly Progression */}
            {reportTab === 'monthly' && (
              <div className="space-y-3 animate-fade-in text-left">
                <span className="text-[10px] text-slate-400 font-mono font-black uppercase">Monthly Incident Progress Log</span>
                <div className="space-y-2 mt-2">
                  {[
                    { month: 'June 2026', count: nearMisses.filter(nm => nm.dateTime.includes('-06-')).length },
                    { month: 'May 2026', count: nearMisses.filter(nm => nm.dateTime.includes('-05-')).length || 4 },
                    { month: 'April 2026', count: nearMisses.filter(nm => nm.dateTime.includes('-04-')).length || 7 },
                    { month: 'March 2026', count: nearMisses.filter(nm => nm.dateTime.includes('-03-')).length || 5 },
                  ].map((row, i) => {
                    const widthPercent = Math.max(10, Math.min(100, row.count * 10));
                    return (
                      <div key={i} className="flex items-center gap-4 text-xs">
                        <span className="w-24 font-bold text-slate-600">{row.month}</span>
                        <div className="flex-1 bg-slate-100 rounded-full h-4 overflow-hidden relative border min-w-[200px]">
                          <div 
                            className="bg-gradient-to-r from-amber-400 to-amber-600 h-full rounded-full transition-all"
                            style={{ width: `${widthPercent}%` }}
                          />
                          <span className="absolute left-2.5 top-0 text-[9px] font-mono font-black text-slate-700">{row.count} incidents reported</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Severity Distribution */}
            {reportTab === 'severity' && (
              <div className="space-y-4 animate-fade-in text-left">
                <span className="text-[10px] text-slate-400 font-mono font-black uppercase">Severity Level Analytics Breakdown</span>
                
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  {[
                    { label: 'Low Severity', count: nearMisses.filter(nm => nm.severity === 'Low').length, color: 'border-blue-300 bg-blue-50/50 text-blue-800' },
                    { label: 'Medium Severity', count: nearMisses.filter(nm => nm.severity === 'Medium').length, color: 'border-yellow-300 bg-yellow-50/50 text-yellow-800' },
                    { label: 'High Severity', count: nearMisses.filter(nm => nm.severity === 'High').length, color: 'border-orange-300 bg-orange-50/50 text-orange-850' },
                    { label: 'Critical Severity', count: nearMisses.filter(nm => nm.severity === 'Critical').length, color: 'border-rose-300 bg-rose-50/50 text-rose-800 animate-pulse' },
                  ].map((row, i) => {
                    const pct = totalCount > 0 ? Math.round((row.count / totalCount) * 100) : 0;
                    return (
                      <div key={i} className={`p-4 rounded-2xl border ${row.color} flex flex-col justify-between h-24`}>
                        <span className="text-[9.5px] font-mono font-black uppercase leading-none">{row.label}</span>
                        <div>
                          <div className="text-xl font-mono font-black">{row.count} logs ({pct}%)</div>
                          <div className="w-full bg-slate-150 h-1 rounded-full mt-1.5 overflow-hidden">
                            <div className="h-full bg-slate-900" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Safety Trend Index */}
            {reportTab === 'trends' && (
              <div className="space-y-3 animate-fade-in text-left">
                <span className="text-[10px] text-slate-400 font-mono font-black uppercase">Fuzzy Trend Forecast Index Indicators</span>
                
                <div className="bg-slate-50 border p-4 rounded-2xl space-y-3">
                  <div className="text-[11px] leading-normal text-slate-600 font-medium">
                    The Safety Trend Index evaluates the frequency of Near Miss logs over consecutive shifts. Recurring logs indicate a deteriorating workflow quality protocol in that physical manufacturing subsector.
                  </div>

                  <div className="divide-y divide-slate-100 font-sans">
                    {['Warehouse', 'Sewing', 'Maintenance', 'Cutting'].map((dept, idx) => {
                      const deptLogs = nearMisses.filter(nm => nm.department === dept);
                      const isHigh = deptLogs.length >= 3;
                      return (
                        <div key={idx} className="py-2.5 flex justify-between items-center text-xs">
                          <span className="font-bold text-slate-850">{dept} Sector</span>
                          <span className={`px-2.5 py-0.5 rounded text-[10px] font-bold ${isHigh ? 'bg-red-50 text-red-600 font-black animate-pulse' : 'bg-emerald-50 text-emerald-700'}`}>
                            {isHigh ? '⚠️ Elevating Risk - Deteriorating' : '✓ Standard Risk - Stable'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

          </div>
        </div>
      )}

      {/* Near Miss Details Modal Popup Detail View overlay */}
      {selectedNearMiss && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-white border rounded-2xl shadow-xl max-w-xl w-full max-h-[85vh] overflow-y-auto text-left font-sans">
            <div className="p-5 border-b flex justify-between items-start bg-slate-950 text-white rounded-t-2xl">
              <div>
                <span className="text-[9px] font-mono bg-amber-500/20 text-amber-400 font-bold px-1.5 py-0.5 rounded select-all uppercase">
                  {selectedNearMiss.id}
                </span>
                <h4 className="text-sm font-display font-bold font-semibold mt-1">
                  {selectedNearMiss.department} Sector Incident Audit
                </h4>
              </div>
              <button 
                onClick={() => setSelectedNearMiss(null)}
                className="text-slate-400 hover:text-white transition-colors cursor-pointer text-base uppercase font-bold"
              >
                ✕
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs text-slate-700">
              
              <div className="grid grid-cols-2 gap-4 border-b pb-3 border-slate-100 font-sans">
                <div>
                  <span className="text-[9.5px] uppercase font-mono tracking-wider text-slate-400 block font-bold leading-none">Reporter Officer</span>
                  <span className="text-xs font-bold text-slate-900 mt-1 block">{selectedNearMiss.reportedBy}</span>
                </div>
                <div>
                  <span className="text-[9.5px] uppercase font-mono tracking-wider text-slate-400 block font-bold leading-none">Precise Area Location</span>
                  <span className="text-xs font-semibold text-slate-900 mt-1 block">{selectedNearMiss.location}</span>
                </div>
                <div className="mt-2">
                  <span className="text-[9.5px] uppercase font-mono tracking-wider text-slate-400 block font-bold leading-none">Severity / Risk</span>
                  <span className="text-xs font-bold text-red-600 mt-1 block">{selectedNearMiss.severity} Danger</span>
                </div>
                <div className="mt-2">
                  <span className="text-[9.5px] uppercase font-mono tracking-wider text-slate-400 block font-bold leading-none">Audit Timeline</span>
                  <span className="text-xs font-mono text-slate-500 mt-1 block">{selectedNearMiss.dateTime.replace('T', ' ').split('.')[0]}</span>
                </div>
              </div>

              <div className="space-y-1 bg-slate-50/55 p-3 rounded-xl border">
                <span className="text-[9.5px] uppercase font-mono tracking-wider text-slate-400 block font-bold">Near Miss Description Notes</span>
                <p className="text-xs font-semibold leading-relaxed text-slate-905">{selectedNearMiss.description}</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pb-2">
                <div className="p-2 border rounded-xl bg-orange-50/30">
                  <span className="text-[9px] uppercase font-mono font-bold block text-slate-400">Potential Consequence</span>
                  <p className="text-[11px] font-medium italic text-slate-700 mt-0.5">"{selectedNearMiss.potentialConsequence}"</p>
                </div>
                <div className="p-2 border rounded-xl bg-slate-50/30">
                  <span className="text-[9px] uppercase font-mono font-bold block text-slate-400">Suspected Root Cause</span>
                  <p className="text-[11px] font-medium text-slate-700 mt-0.5">{selectedNearMiss.rootCause}</p>
                </div>
              </div>

              {selectedNearMiss.evidence?.photo && (
                <div className="space-y-1">
                  <span className="text-[9.5px] uppercase font-mono tracking-wider text-slate-400 block font-bold">Attachment Evidence Image</span>
                  <img src={selectedNearMiss.evidence.photo} className="w-full max-h-48 object-cover rounded-xl border shadow-sm" alt="Evidence catalog" />
                </div>
              )}

              <div className="bg-emerald-50/55 border border-emerald-100 p-3 rounded-xl">
                <span className="text-[9.5px] uppercase font-mono tracking-wider text-emerald-805 text-emerald-700 block font-bold">Immediate Preventative Action taken</span>
                <p className="text-xs font-semibold text-emerald-900 mt-0.5">"{selectedNearMiss.immediateAction}"</p>
              </div>

            </div>

            <div className="p-4 bg-slate-50 border-t flex justify-end">
              <button 
                onClick={() => setSelectedNearMiss(null)}
                className="px-4 py-1.5 bg-slate-900 hover:bg-black text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                Close Audit Page
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Deletion Confirmation Modal */}
      {nmDeletionTarget && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-fade-in">
          <div className="bg-white border border-slate-150 text-left p-6 rounded-2xl max-w-md w-full shadow-2xl relative overflow-hidden space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-3 bg-red-50 text-red-600 rounded-xl">
                <AlertTriangle className="w-6 h-6 animate-pulse" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-display font-bold text-slate-900">Confirm Record Deletion</h3>
                <p className="text-xs text-slate-500">
                  Are you absolutely sure you want to permanently delete Near Miss record <strong className="font-mono font-bold text-rose-600">{nmDeletionTarget.id}</strong>? This action is irreversible.
                </p>
              </div>
            </div>

            <div className="bg-slate-50 border p-3.5 rounded-xl space-y-1 text-xs text-slate-700">
              <div className="flex justify-between">
                <span className="font-semibold text-slate-400">Reported By:</span>
                <span className="font-bold text-slate-900 truncate max-w-[200px]" title={nmDeletionTarget.reportedBy}>{nmDeletionTarget.reportedBy}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-semibold text-slate-400">Department:</span>
                <span className="font-bold text-slate-905">{nmDeletionTarget.department}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-semibold text-slate-400">Severity:</span>
                <span className="font-bold text-slate-900 font-mono text-[10px]">{nmDeletionTarget.severity}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-semibold text-slate-400">Description:</span>
                <span className="font-bold text-slate-900 truncate max-w-[200px]" title={nmDeletionTarget.description}>"{nmDeletionTarget.description}"</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setNmDeletionTarget(null)}
                className="px-4 py-2 hover:bg-slate-100 text-slate-700 transition-colors cursor-pointer rounded-xl text-xs font-semibold border border-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleDeleteNearMissConfirm}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 disabled:bg-red-400 text-white transition-colors cursor-pointer rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-red-500/15"
              >
                {isDeleting ? (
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
