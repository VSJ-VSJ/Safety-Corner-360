import React, { useState, useRef } from 'react';
import { Upload, Download, FileSpreadsheet, CheckCircle, AlertTriangle, ShieldCheck, Lock, Eye, EyeOff } from 'lucide-react';
import * as XLSX from 'xlsx';
import { BehavioralObservation, DEPARTMENTS } from '../types';

interface BbsImporterProps {
  existingObservations: BehavioralObservation[];
  onImportConfirm: (
    importedList: BehavioralObservation[], 
    stats: { totalImported: number; duplicatesSkipped: number; totalAdded: number }
  ) => void;
  loggedInUser: any;
}

export default function BbsImporter({ existingObservations, onImportConfirm, loggedInUser }: BbsImporterProps) {
  const [file, setFile] = useState<File | null>(null);
  const [isDragActive, setIsDragActive] = useState<boolean>(false);
  const [parsedRows, setParsedRows] = useState<any[]>([]);
  const [previewData, setPreviewData] = useState<BehavioralObservation[]>([]);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [isImportedSuccess, setIsImportedSuccess] = useState<boolean>(false);
  const [importStats, setImportStats] = useState<{
    totalImported: number;
    duplicatesSkipped: number;
    totalAdded: number;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Check permissions:
  // Safety Department, Admin, HODs, Authorized Supervisors
  const isAuthorized = () => {
    if (!loggedInUser) return false;
    const dept = (loggedInUser.department || '').toLowerCase();
    const role = (loggedInUser.role || '').toLowerCase();
    const level = loggedInUser.level || '';

    const isSafety = dept === 'safety';
    const isAdmin = role.includes('admin') || role.includes('plant') || role.includes('general manager') || role.includes('gm') || role.includes('md') || level === 'L5' || level === 'L5+';
    const isHod = role.includes('hod') || role.includes('manager') || level === 'L3' || level === 'L4';
    const isSupervisor = role.includes('supervisor') || level === 'L2';

    return isSafety || isAdmin || isHod || isSupervisor;
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setIsDragActive(true);
    } else if (e.type === "dragleave") {
      setIsDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const selectedFile = e.dataTransfer.files[0];
      const name = selectedFile.name.toLowerCase();
      if (name.endsWith('.xlsx') || name.endsWith('.xls') || name.endsWith('.csv')) {
        setFile(selectedFile);
        setErrorMessage(null);
        resetStateAndParse(selectedFile);
      } else {
        setErrorMessage("Unsupported format. Please choose an .xlsx, .xls, or .csv file.");
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      setFile(selectedFile);
      setErrorMessage(null);
      resetStateAndParse(selectedFile);
    }
  };

  const resetStateAndParse = (selectedFile: File) => {
    setParsedRows([]);
    setPreviewData([]);
    setValidationErrors([]);
    setImportStats(null);
    setIsImportedSuccess(false);
    setErrorMessage(null);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = evt.target?.result;
        const workbook = XLSX.read(data, { type: 'binary' });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        
        // Convert to JSON objects with raw header matching
        const rows = XLSX.utils.sheet_to_json(sheet) as any[];
        
        if (!rows || rows.length === 0) {
          setErrorMessage("The uploaded file is empty or formatted incorrectly.");
          return;
        }

        validateAndProcessData(rows);
      } catch (err) {
        console.error("Error reading file:", err);
        setErrorMessage("Import Failed\n\nPlease check the file format and required columns.");
      }
    };
    reader.onerror = () => {
      setErrorMessage("Import Failed\n\nPlease check the file format and required columns.");
    };
    reader.readAsBinaryString(selectedFile);
  };

  const validateAndProcessData = (rows: any[]) => {
    const requiredColumns = [
      "Observer Officer Name",
      "Target Department",
      "Behavior Type",
      "Risk Severity",
      "BBS Category",
      "Detailed Observation Notes"
    ];

    // Read first row keys to verify required columns exist
    const firstRow = rows[0];
    const presentKeys = Object.keys(firstRow).map(k => k.trim());
    
    // Find missing keys
    const missing = requiredColumns.filter(col => !presentKeys.includes(col));
    if (missing.length > 0) {
      setErrorMessage(`Import Failed\n\nPlease check the file format and required columns.\nMissing columns: ${missing.join(', ')}`);
      return;
    }

    const errors: string[] = [];
    const processedObservations: BehavioralObservation[] = [];

    const ALLOWED_BEHAVIORS = ["Safe Act", "Unsafe Act", "Safe Condition", "Unsafe Condition"];
    const ALLOWED_RISKS = ["Low", "Medium", "High", "Critical"];
    const ALLOWED_CATEGORIES = [
      "PPE Compliance",
      "Housekeeping",
      "Material Handling",
      "Machine Safety",
      "Electrical Safety",
      "Fire Safety",
      "Ergonomics",
      "Workplace Discipline",
      "Chemical Safety",
      "Working at Height",
      "Tool Safety",
      "Traffic & Vehicle Safety",
      "Equipment Safety"
    ];

    rows.forEach((row, index) => {
      const rowIndex = index + 2; // spreadsheet index friendly
      const observerName = String(row["Observer Officer Name"] || "").trim();
      const departmentCell = String(row["Target Department"] || "").trim();
      const behaviorTypeCell = String(row["Behavior Type"] || "").trim();
      const riskSeverityCell = String(row["Risk Severity"] || "").trim();
      const bbsCategoryCell = String(row["BBS Category"] || "").trim();
      const notesCell = String(row["Detailed Observation Notes"] || "").trim();

      // Check Observer Officer Name
      if (!observerName) {
        errors.push(`Row ${rowIndex}: "Observer Officer Name" is empty.`);
        return;
      }

      // Validate Target Department
      const matchedDept = DEPARTMENTS.find(
        d => d.toLowerCase() === departmentCell.toLowerCase()
      );
      if (!matchedDept) {
        errors.push(`Row ${rowIndex}: Invalid department name "${departmentCell}". Must be one of the 16 official sectors.`);
        return;
      }

      // Validate Behavior Type
      const matchedBehaviorType = ALLOWED_BEHAVIORS.find(
        b => b.toLowerCase() === behaviorTypeCell.toLowerCase()
      );
      if (!matchedBehaviorType) {
        errors.push(`Row ${rowIndex}: Invalid Behavior Type "${behaviorTypeCell}". Allowed: ${ALLOWED_BEHAVIORS.join(', ')}`);
        return;
      }

      // Validate Risk Severity
      const matchedRisk = ALLOWED_RISKS.find(
        r => r.toLowerCase() === riskSeverityCell.toLowerCase()
      );
      if (!matchedRisk) {
        errors.push(`Row ${rowIndex}: Invalid Risk Severity "${riskSeverityCell}". Allowed: ${ALLOWED_RISKS.join(', ')}`);
        return;
      }

      // Validate BBS Category
      const matchedCategory = ALLOWED_CATEGORIES.find(
        c => c.toLowerCase() === bbsCategoryCell.toLowerCase()
      );
      if (!matchedCategory) {
        errors.push(`Row ${rowIndex}: Invalid BBS Category "${bbsCategoryCell}". Allowed: ${ALLOWED_CATEGORIES.join(', ')}`);
        return;
      }

      // Validate Detailed Observation Notes
      if (!notesCell) {
        errors.push(`Row ${rowIndex}: "Detailed Observation Notes" is empty.`);
        return;
      }
      if (notesCell.length < 10) {
        errors.push(`Row ${rowIndex}: "Detailed Observation Notes" must be at least 10 characters (currently ${notesCell.length} characters).`);
        return;
      }

      // Generate a unique ID
      const randomIDSuffix = Math.floor(1000 + Math.random() * 9000);
      const generatedID = `BO-IMP-${Date.now().toString().slice(-6)}-${rowIndex}-${randomIDSuffix}`;

      // Create BehavioralObservation item structure
      const obsItem: BehavioralObservation = {
        id: generatedID,
        observerName: observerName,
        observerRole: (observerName || '').toLowerCase().includes('officer') ? 'Safety Officer' : 'Supervisor',
        department: matchedDept,
        timestamp: new Date().toISOString(),
        type: matchedBehaviorType as any,
        category: matchedCategory,
        description: notesCell,
        severity: matchedRisk as any,
        location: "Floor Area",
        immediateActionTaken: "Logged via bulk import",
        status: "Closed",
        isImported: true
      } as any;

      processedObservations.push(obsItem);
    });

    if (errors.length > 0) {
      setValidationErrors(errors);
      setErrorMessage("Import Failed\n\nPlease check the file format and required columns.");
      return;
    }

    setParsedRows(rows);
    setPreviewData(processedObservations);
    setErrorMessage(null);
    setValidationErrors([]);
  };

  const handleConfirmImport = () => {
    if (previewData.length === 0) return;

    // Filter out duplicates against existing database observations
    const existingIds = new Set(existingObservations.map(o => o.id));
    const toAdd: BehavioralObservation[] = [];
    let duplicatesSkippedCount = 0;

    previewData.forEach(item => {
      if (existingIds.has(item.id)) {
        duplicatesSkippedCount++;
      } else {
        toAdd.push(item);
      }
    });

    const stats = {
      totalImported: previewData.length,
      duplicatesSkipped: duplicatesSkippedCount,
      totalAdded: toAdd.length
    };

    onImportConfirm(toAdd, stats);

    setImportStats(stats);
    setIsImportedSuccess(true);
    setFile(null);
    setParsedRows([]);
    setPreviewData([]);
  };

  const handleDownloadTemplate = () => {
    const headers = [
      "Observer Officer Name",
      "Target Department",
      "Behavior Type",
      "Risk Severity",
      "BBS Category",
      "Detailed Observation Notes"
    ];
    const sampleData = [
      [
        "Safety Officer A", "Warehouse", "Unsafe Act", "High", "Housekeeping", 
        "Materials stored outside yellow line creating trip hazard."
      ],
      [
        "Safety Officer B", "Maintenance", "Unsafe Condition", "Critical", "Equipment Safety", 
        "Oil leakage observed near compressor causing slip risk."
      ],
      [
        "Safety Officer C", "Sewing", "Unsafe Act", "Medium", "PPE Compliance", 
        "Operator not wearing required PPE during operation."
      ]
    ];
    
    const ws = XLSX.utils.aoa_to_sheet([headers, ...sampleData]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "BBS_Template");
    XLSX.writeFile(wb, "BBS_Observation_Template.xlsx");
  };

  if (!isAuthorized()) {
    return (
      <div className="bg-white border border-slate-200 p-6 rounded-2xl shadow-sm text-left relative overflow-hidden" id="bbs-import-unauthorized-panel">
        <div className="absolute top-0 left-0 w-2 h-full bg-slate-300" />
        <div className="flex items-center gap-2 mb-2 p-1 text-slate-500 font-mono text-[10px] font-black uppercase tracking-widest border-b border-dashed border-slate-250">
          ----------------------------------
          BEHAVIORAL OBSERVATION DATA IMPORT
          ----------------------------------
        </div>
        <div className="flex items-start gap-4 py-3">
          <div className="bg-slate-100 p-3 rounded-full text-slate-400">
            <Lock className="w-8 h-8" />
          </div>
          <div className="space-y-1.5 flex-1">
            <h3 className="text-sm font-display font-black text-slate-800 uppercase">Access Denied</h3>
            <p className="text-xs text-slate-500 leading-normal font-sans">
              Behavioral Observation Data Import is strictly restricted to the <strong>Safety Department, Admin, HODs,</strong> and <strong>Authorized Supervisors</strong>.
            </p>
            <p className="text-[11px] text-slate-405 text-slate-400 italic">
              Current user: {loggedInUser?.fullName || 'Anonymous'} ({loggedInUser?.role || 'Guest'} - {loggedInUser?.department || 'Visitor'})
            </p>
          </div>
        </div>
        <div className="p-1 text-slate-500 font-mono text-[10px] font-black uppercase tracking-widest border-t border-dashed border-slate-250 mt-4 text-right">
          ----------------------------------
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 p-6 rounded-2xl shadow-sm text-left" id="bbs-data-import-container">
      {/* Required Text Border Frames literal to prompt rules */}
      <div className="text-slate-500 font-mono text-[10px] font-black uppercase tracking-widest border-b border-dashed border-slate-250 pb-2 mb-4 select-none">
        ----------------------------------<br />
        BEHAVIORAL OBSERVATION DATA IMPORT<br />
        ----------------------------------
      </div>

      <div className="space-y-4">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-display font-black text-slate-900 uppercase tracking-tight flex items-center gap-2">
              <FileSpreadsheet className="w-4.5 h-4.5 text-orange-600" /> Upload Observation Data
            </h3>
            <p className="text-[11px] text-slate-500 font-sans leading-snug">
              Import bulk behavioral observations from safety walks and floor observations.
            </p>
          </div>
          
          <button
            onClick={handleDownloadTemplate}
            className="flex items-center gap-1.5 bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200/50 py-2 px-3.5 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-sm font-sans"
            id="btn-download-bbs-template"
          >
            <Download className="w-4 h-4" /> Download Template
          </button>
        </div>

        {/* Drag & Drop File Selector area */}
        <div 
          onDragEnter={handleDrag}
          onDragOver={handleDrag}
          onDragLeave={handleDrag}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all ${
            isDragActive 
              ? 'border-orange-550 bg-orange-50/20' 
              : 'border-slate-200 hover:border-orange-200 hover:bg-slate-50/50'
          }`}
          id="bbs-file-upload-dragzone"
        >
          <input 
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept=".xlsx, .xls, .csv"
            className="hidden"
          />
          <div className="flex flex-col items-center gap-2">
            <div className="p-3 bg-orange-50 rounded-full text-orange-600">
              <Upload className="w-6 h-6 animate-pulse" />
            </div>
            
            <div className="space-y-1">
              <p className="text-xs font-bold text-slate-800">
                {file ? `Selected file: ${file.name}` : "Drag & drop your file here, or click to browse files"}
              </p>
              <p className="text-[10px] text-slate-500 font-mono">
                Supported Formats: .xlsx, .xls, .csv
              </p>
            </div>
          </div>
        </div>

        {/* Import Error Banner */}
        {errorMessage && (
          <div className="p-4 bg-rose-50 border border-rose-250 text-rose-800 rounded-xl space-y-2 text-xs font-medium" id="bbs-import-error-banner">
            <div className="flex items-center gap-2 font-bold text-rose-900 uppercase">
              <AlertTriangle className="w-4.5 h-4.5 text-rose-600 animate-bounce" />
              Import Failed
            </div>
            <p className="whitespace-pre-line leading-relaxed text-[11px] font-mono">
              Please check the file format and required columns.
            </p>
            {validationErrors.length > 0 && (
              <div className="border-t border-rose-200/50 pt-2 mt-2 space-y-1.5 max-h-[160px] overflow-y-auto font-mono text-[10px] text-rose-700 leading-snug">
                <span className="font-bold text-rose-900 uppercase block">Validation Failures list:</span>
                {validationErrors.slice(0, 5).map((err, i) => (
                  <div key={i}>• {err}</div>
                ))}
                {validationErrors.length > 5 && (
                  <div className="italic text-slate-500 font-semibold">• and {validationErrors.length - 5} more issues...</div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Import success Banner */}
        {isImportedSuccess && importStats && (
          <div className="p-5 bg-emerald-50 border border-emerald-250 text-emerald-800 rounded-xl space-y-3 text-xs" id="bbs-import-success-banner">
            <div className="flex items-center gap-2 font-bold text-emerald-900 uppercase tracking-wide">
              <CheckCircle className="w-5 h-5 text-emerald-600" />
              Import Successful
            </div>
            <div className="font-mono text-xs space-y-1 py-1 text-emerald-850">
              <div>Behavioral Observations Imported: <span className="font-black text-emerald-900">{importStats.totalImported}</span></div>
              <div>Duplicate Records Skipped: <span className="font-black text-amber-900">{importStats.duplicatesSkipped}</span></div>
              <div className="border-t border-emerald-200/60 pt-1.5 mt-1.5 font-bold">Total Records Added: <span className="font-black text-xl text-emerald-900">{importStats.totalAdded}</span></div>
            </div>
            <p className="text-[11.5px] leading-relaxed text-slate-600 font-sans font-medium">
              Database successfully synchronized. Factory metrics, KPI dashboard safe acts, department threat matrices, and predictive machine matrices will adapt dynamically.
            </p>
          </div>
        )}

        {/* Preview Data Panel */}
        {previewData.length > 0 && (
          <div className="border border-slate-200 rounded-xl overflow-hidden space-y-3 bg-slate-50/50 p-4" id="bbs-data-preview-panel">
            <div className="flex justify-between items-center bg-slate-50 -m-4 mb-2 p-3 font-semibold border-b border-slate-150">
              <span className="text-xs text-slate-800 font-bold uppercase tracking-tight flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" /> Behavioral Data Preview ({previewData.length} records parsed)
              </span>
              <button 
                onClick={() => setShowPreview(!showPreview)} 
                className="text-[10.5px] font-bold text-slate-500 hover:text-slate-800 flex items-center gap-1 transition-colors cursor-pointer"
              >
                {showPreview ? (
                  <>Hide Full Preview <EyeOff className="w-3.5 h-3.5" /></>
                ) : (
                  <>Show Full Preview <Eye className="w-3.5 h-3.5" /></>
                )}
              </button>
            </div>

            {showPreview && (
              <div className="overflow-x-auto border border-slate-150 rounded-lg max-h-[220px]">
                <table className="w-full text-left border-collapse text-[11px] bg-white">
                  <thead>
                    <tr className="bg-slate-100 font-mono font-bold text-slate-600 border-b border-slate-150 select-none">
                      <th className="p-2">ID</th>
                      <th className="p-2">Date</th>
                      <th className="p-2">Observer</th>
                      <th className="p-2">Dept</th>
                      <th className="p-2">Type</th>
                      <th className="p-2">Category</th>
                      <th className="p-2">Description</th>
                      <th className="p-2">Risk</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewData.map((item) => (
                      <tr key={item.id} className="border-b border-slate-100 hover:bg-slate-50 font-medium">
                        <td className="p-2 font-mono text-[10px] text-slate-800 font-bold">{item.id}</td>
                        <td className="p-2 whitespace-nowrap font-mono text-[10px] text-slate-500">{new Date(item.timestamp).toLocaleDateString()}</td>
                        <td className="p-2 font-sans truncate max-w-[100px] text-slate-650">{item.observerName}</td>
                        <td className="p-2 font-sans text-slate-800 font-semibold">{item.department}</td>
                        <td className="p-2 text-center">
                          <span className={`px-1.5 py-0.5 rounded-[4px] text-[9px] font-black uppercase ${
                            item.type === 'Safe Act' ? 'bg-emerald-100 text-emerald-800' :
                            item.type === 'PPE Violation' ? 'bg-amber-100 text-amber-805 text-amber-800' :
                            'bg-rose-100 text-rose-800'
                          }`}>{item.type}</span>
                        </td>
                        <td className="p-2 font-sans text-slate-550 truncate max-w-[110px]">{item.category}</td>
                        <td className="p-2 italic text-slate-600 truncate max-w-[150px] font-sans" title={item.description}>"{item.description}"</td>
                        <td className="p-2 text-center">
                          <span className={`px-1 rounded-[4px] text-[9.5px] font-mono font-bold ${
                            item.severity === 'Minor' ? 'text-slate-600' :
                            item.severity === 'Moderate' ? 'text-amber-700' :
                            'text-rose-600 font-black'
                          }`}>{item.severity}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <button
              onClick={handleConfirmImport}
              className="w-full bg-emerald-600 hover:bg-emerald-550 text-white font-bold py-2.5 rounded-lg text-xs tracking-wide transition-all cursor-pointer shadow-sm font-sans uppercase"
              id="btn-confirm-bbs-import"
            >
              Confirm Import ({previewData.length} Records Verified)
            </button>
          </div>
        )}
      </div>

      <div className="text-slate-500 font-mono text-[10px] font-black uppercase tracking-widest border-t border-dashed border-slate-250 pt-2 mt-4 text-right select-none">
        ----------------------------------
      </div>
    </div>
  );
}
