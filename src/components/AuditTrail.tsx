/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import { Ticket } from '../types';
import { db, DbAuditTrailEntry } from '../db/db';
import { 
  History, Search, Filter, Calendar, RotateCcw, 
  FileSpreadsheet, FileDown, X, Info, ShieldAlert,
  ArrowRight, User, AlertCircle, Camera, CheckSquare
} from 'lucide-react';

interface AuditTrailProps {
  tickets: Ticket[];
  loggedInUser?: {
    username: string;
    fullName: string;
    role: string;
    level: string;
    department: string;
  };
}

export default function AuditTrail({ tickets, loggedInUser }: AuditTrailProps) {
  // Sync live audit logs from DB
  const auditLogs = useMemo(() => {
    return db.getAuditTrail(tickets);
  }, [tickets]);

  // Search & Filter state
  const [searchTerm, setSearchTerm] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [userFilter, setUserFilter] = useState('');
  const [startDateStr, setStartDateStr] = useState('');
  const [endDateStr, setEndDateStr] = useState('');

  // Selected audit entry for detailed modal
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);

  // Derive unique lists of filters based on real database records
  const uniqueDeptsList = useMemo(() => {
    const depts = new Set(auditLogs.map(l => l.department));
    return Array.from(depts).filter(Boolean).sort();
  }, [auditLogs]);

  const uniqueActionsList = useMemo(() => {
    const actions = new Set(auditLogs.map(l => l.actionPerformed));
    return Array.from(actions).filter(Boolean).sort();
  }, [auditLogs]);

  const uniqueUsersList = useMemo(() => {
    const users = new Set(auditLogs.map(l => l.userName));
    return Array.from(users).filter(Boolean).sort();
  }, [auditLogs]);

  // Filter and sort the table rows dynamically
  const filteredLogs = useMemo(() => {
    return auditLogs
      .filter(item => {
        // Search matches: Hazard ID, User Name, Department, Role
        const matchSearch = 
          (item.hazardId || '').toLowerCase().includes((searchTerm || '').toLowerCase()) ||
          (item.userName || '').toLowerCase().includes((searchTerm || '').toLowerCase()) ||
          (item.department && item.department.toLowerCase().includes((searchTerm || '').toLowerCase())) ||
          (item.role && item.role.toLowerCase().includes((searchTerm || '').toLowerCase())) ||
          (item.comments && item.comments.toLowerCase().includes((searchTerm || '').toLowerCase())) ||
          (item.actionPerformed || '').toLowerCase().includes((searchTerm || '').toLowerCase());

        // Filters match
        const matchDept = deptFilter ? item.department === deptFilter : true;
        const matchAction = actionFilter ? item.actionPerformed === actionFilter : true;
        const matchUser = userFilter ? item.userName === userFilter : true;

        // Date range match
        let matchDate = true;
        if (startDateStr) {
          const start = new Date(startDateStr).getTime();
          const itemTime = new Date(item.timestamp).getTime();
          matchDate = matchDate && (itemTime >= start);
        }
        if (endDateStr) {
          const end = new Date(endDateStr).getTime() + (24 * 60 * 60 * 1000 - 1);
          const itemTime = new Date(item.timestamp).getTime();
          matchDate = matchDate && (itemTime <= end);
        }

        return matchSearch && matchDept && matchAction && matchUser && matchDate;
      })
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()); // descending by default (newest first)
  }, [auditLogs, searchTerm, deptFilter, actionFilter, userFilter, startDateStr, endDateStr]);

  const selectedEntry = useMemo(() => {
    if (!selectedEntryId) return null;
    return auditLogs.find(l => l.id === selectedEntryId) || null;
  }, [selectedEntryId, auditLogs]);

  // Associated ticket (hazard record) to retrieve images if available
  const associatedTicket = useMemo(() => {
    if (!selectedEntry) return null;
    return db.getHazards(tickets).find(t => t.id === selectedEntry.hazardId) || null;
  }, [selectedEntry, tickets]);

  const handleResetFilters = () => {
    setSearchTerm('');
    setDeptFilter('');
    setActionFilter('');
    setUserFilter('');
    setStartDateStr('');
    setEndDateStr('');
  };

  // ==========================================
  // EXPORT UTILITIES TO CSV (Excel)
  // ==========================================
  const handleExportToCSV = () => {
    if (filteredLogs.length === 0) return;

    // Headers
    const headers = [
      'Timestamp', 'Audit Entry ID', 'Hazard ID', 'User Name', 'Role', 'Department', 'Action Performed', 'Comments'
    ];

    // Map rows
    const rows = filteredLogs.map(item => [
      new Date(item.timestamp).toLocaleString(),
      item.id,
      item.hazardId,
      item.userName,
      item.role,
      item.department || 'System',
      item.actionPerformed,
      `"${(item.comments || '').replace(/"/g, '""')}"`
    ]);

    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `S360_HSE_Audit_Trail_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // ==========================================
  // EXPORT TO PDF VIA PRINT FORMATTING
  // ==========================================
  const handleOpenPrintPreview = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const rowsHtml = filteredLogs.map(item => `
      <tr style="border-bottom: 1px solid #e2e8f0;">
        <td style="padding: 8px; font-family: monospace;">${new Date(item.timestamp).toLocaleString()}</td>
        <td style="padding: 8px; font-weight: bold; font-family: monospace; color: #ea580c;">${item.hazardId}</td>
        <td style="padding: 8px;">${item.userName}</td>
        <td style="padding: 8px; font-size: 11px; color: #475569;">${item.role}</td>
        <td style="padding: 8px;">${item.department || 'System'}</td>
        <td style="padding: 8px; font-weight: bold;">${item.actionPerformed}</td>
        <td style="padding: 8px; max-width: 300px; text-overflow: ellipsis; overflow: hidden; white-space: nowrap;">${item.comments}</td>
      </tr>
    `).join('');

    printWindow.document.write(`
      <html>
        <head>
          <title>Safety Corner 360 - HSE Audit Trail Ledger</title>
          <style>
            body { font-family: "Inter", -apple-system, sans-serif; color: #1e293b; padding: 40px; }
            .header { display: flex; justify-content: space-between; border-bottom: 2px solid #0f172a; pb: 20px; mb: 35px; }
            .title { font-size: 24px; font-weight: 800; color: #0f172a; }
            .meta { font-size: 12px; color: #64748b; font-family: monospace; }
            table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 20px; }
            th { background: #f8fafc; text-align: left; padding: 10px; font-weight: bold; border-bottom: 2px solid #e2e8f0; }
            .footer { margin-top: 50px; text-align: center; font-size: 10px; color: #94a3b8; border-top: 1px solid #e2e8f0; pt: 20px; font-family: monospace; }
          </style>
        </head>
        <body>
          <div class="header" style="display: flex; align-items: center; gap: 15px; border-bottom: 2px solid #0f172a; padding-bottom: 20px; margin-bottom: 35px;">
            <img src="${window.location.origin}/logo.svg" style="width: 48px; height: 48px; object-fit: contain;" />
            <div>
              <div class="title">HSE AUDIT RECORD LEDGER</div>
              <div style="font-size: 13px; font-weight: bold; margin-top: 5px; color: #475569;">Safety Corner 360 Factory Operations Integrity Log</div>
            </div>
            <div style="text-align: right;">
              <div class="meta">AUDITOR: ${loggedInUser?.fullName || 'Active HOD'}</div>
              <div class="meta">PRINTED AT: ${new Date().toLocaleString()}</div>
              <div class="meta">RECORD INDEX COUNT: ${filteredLogs.length} Entres</div>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Hazard ID</th>
                <th>User Name</th>
                <th>Role</th>
                <th>Department</th>
                <th>Action Performed</th>
                <th>Comments</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>

          <div class="footer">
            CONFIDENTIAL SECURITY LEDGER • GOOGLE AI STUDIO SAFETY CORNER 360 PLI COMPLIANCE CORRIDORS
          </div>
          <script>
            window.onload = function() { window.print(); }
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div className="space-y-6">
      
      {/* 1. SECTION BRAND HEADER */}
      <div className="bg-slate-900 text-white rounded-3xl p-6 shadow-md relative overflow-hidden flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="absolute inset-0 bg-gradient-to-r from-orange-600/10 to-transparent pointer-events-none" />
        
        <div className="space-y-1.5 z-10">
          <span className="bg-orange-500/20 text-orange-400 border border-orange-500/20 px-2 py-0.5 rounded text-[10px] uppercase font-mono font-bold">
            Factory Compliance Ledger
          </span>
          <h2 className="text-xl font-display font-black tracking-tight flex items-center gap-2">
            <History className="w-5.5 h-5.5 text-orange-500 animate-pulse" /> HSE System-Wide Audit Trail Module
          </h2>
          <p className="text-slate-400 text-xs">
            Tracking every single administrative transition, evidence upload, supervisor closure, and SLA escalation in immutable real-time.
          </p>
        </div>

        {/* Action Export Buttons */}
        <div className="flex flex-wrap items-center gap-2 shrink-0 z-10 w-full md:w-auto">
          <button
            onClick={handleExportToCSV}
            className="flex-1 md:flex-none justify-center bg-slate-950/80 hover:bg-slate-950 border border-slate-800 text-slate-300 font-mono font-bold text-[11px] py-2 px-3.5 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-550 text-emerald-500" /> Export CSV
          </button>
          <button
            onClick={handleOpenPrintPreview}
            className="flex-1 md:flex-none justify-center bg-orange-600 hover:bg-orange-500 text-white font-mono font-bold text-[11px] py-2 px-3.5 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <FileDown className="w-4 h-4 text-white" /> Print PDF Ledger
          </button>
        </div>
      </div>

      {/* 2. SEARCH & FILTER CORE BAR */}
      <div className="bg-slate-100/70 border border-slate-200/80 p-5 rounded-2xl shadow-sm space-y-4">
        
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
          
          {/* Main search bar */}
          <div className="relative w-full lg:max-w-md">
            <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none text-slate-400">
              <Search className="w-4 h-4" />
            </span>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by Hazard ID, User Name, Role, or Department..."
              className="w-full bg-white border border-slate-200 rounded-xl pl-10 pr-4 py-2.5 text-xs text-slate-800 focus:outline-none focus:border-orange-550 focus:ring-1 focus:ring-orange-550/30"
            />
          </div>

          {/* Clean filters reset */}
          <button
            onClick={handleResetFilters}
            className="bg-white hover:bg-slate-100 text-slate-500 border border-slate-200 font-mono font-bold text-[11px] py-2 px-3 rounded-xl transition-all flex items-center gap-1 cursor-pointer self-end lg:self-auto"
            title="Wipe search parameters"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Wipe Parameters
          </button>

        </div>

        {/* Core Dropdowns row */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5 pt-1">
          
          {/* Dept */}
          <div className="space-y-1">
            <label className="text-[10px] text-slate-500 uppercase font-mono font-bold block">Department Filter</label>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-lg p-2 text-xs text-slate-800 focus:outline-none focus:border-orange-550"
            >
              <option value="">All Departments</option>
              {uniqueDeptsList.map(d => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>

          {/* Action performed */}
          <div className="space-y-1">
            <label className="text-[10px] text-slate-500 uppercase font-mono font-bold block">Action Type</label>
            <select
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-lg p-2 text-xs text-slate-800 focus:outline-none focus:border-orange-550"
            >
              <option value="">All Action Types</option>
              {uniqueActionsList.map(a => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </div>

          {/* User filter */}
          <div className="space-y-1">
            <label className="text-[10px] text-slate-500 uppercase font-mono font-bold block">User Performed</label>
            <select
              value={userFilter}
              onChange={(e) => setUserFilter(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-lg p-2 text-xs text-slate-800 focus:outline-none focus:border-orange-550"
            >
              <option value="">All Operator Users</option>
              {uniqueUsersList.map(u => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
          </div>

          {/* Created date from */}
          <div className="space-y-1">
            <label className="text-[10px] text-slate-500 uppercase font-mono font-bold block">Logged From</label>
            <input
              type="date"
              value={startDateStr}
              onChange={(e) => setStartDateStr(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-lg p-2 text-xs text-slate-800 focus:outline-none"
            />
          </div>

          {/* Created date to */}
          <div className="space-y-1">
            <label className="text-[10px] text-slate-500 uppercase font-mono font-bold block">Logged To</label>
            <input
              type="date"
              value={endDateStr}
              onChange={(e) => setEndDateStr(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-lg p-2 text-xs text-slate-800 focus:outline-none"
            />
          </div>

        </div>

      </div>

      {/* 3. MAIN TABLE VIEW */}
      <div className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-sm">
        <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
          <div>
            <h3 className="font-display font-medium text-xs text-slate-800 uppercase tracking-widest">
              Live Audit Trails Index ({filteredLogs.length} log entry{filteredLogs.length !== 1 ? 's' : ''})
            </h3>
            <p className="text-[10px] text-slate-400">Showing comprehensive chronologically nested systems logs matching configurations.</p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[950px] text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-mono text-slate-400 uppercase tracking-wider font-bold">
                <th className="p-4">Timestamp</th>
                <th className="p-4">Hazard ID</th>
                <th className="p-4">User Name</th>
                <th className="p-4">Department</th>
                <th className="p-4">Role</th>
                <th className="p-4">Action Performed</th>
                <th className="p-4">Comments / Remarks Summary</th>
                <th className="p-4 text-center">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs text-slate-705 text-slate-700">
              {filteredLogs.length > 0 ? (
                filteredLogs.map((item) => {
                  const loggedTime = new Date(item.timestamp).toLocaleString();
                  
                  return (
                    <tr 
                      key={item.id} 
                      className="hover:bg-slate-50/70 transition-all cursor-pointer border-b border-slate-100 group"
                      onClick={() => setSelectedEntryId(item.id)}
                    >
                      <td className="p-4 font-mono text-slate-500 whitespace-nowrap">
                        {loggedTime}
                      </td>
                      <td className="p-4 font-mono font-bold text-orange-600 whitespace-nowrap">
                        {item.hazardId}
                      </td>
                      <td className="p-4 font-bold text-slate-900 whitespace-nowrap">
                        {item.userName}
                      </td>
                      <td className="p-4 font-mono text-slate-500 whitespace-nowrap">
                        {item.department || 'System'}
                      </td>
                      <td className="p-4 text-slate-500 whitespace-nowrap">
                        {item.role}
                      </td>
                      <td className="p-4 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          item.actionPerformed === 'Created Hazard' ? 'bg-orange-50 text-orange-700 border border-orange-100' :
                          item.actionPerformed.includes('Escalated') ? 'bg-red-50 text-red-700 border border-red-150 animate-pulse' :
                          item.actionPerformed === 'Uploaded Completion Evidence' ? 'bg-amber-50 text-amber-800 border border-amber-200' :
                          item.actionPerformed.includes('Verified') || item.actionPerformed.includes('Closed') ? 'bg-emerald-50 text-emerald-800 border border-emerald-150' :
                          'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}>
                          {item.actionPerformed}
                        </span>
                      </td>
                      <td className="p-4 font-medium text-slate-800 max-w-[280px] truncate" title={item.comments}>
                        {item.comments}
                      </td>
                      <td className="p-4 text-center">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedEntryId(item.id);
                          }}
                          className="bg-slate-50 group-hover:bg-orange-50 group-hover:text-orange-600 text-slate-500 hover:text-slate-800 p-1.5 rounded-lg border border-slate-200 group-hover:border-orange-200 transition-all flex items-center justify-center mx-auto"
                        >
                          <Info className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={8} className="p-12 text-center text-slate-400">
                    <div className="max-w-xs mx-auto space-y-2">
                      <div className="text-4xl text-slate-350">📝</div>
                      <h4 className="font-bold text-slate-800">No Audit Records Located</h4>
                      <p className="text-[11px] leading-relaxed">Modify search characters, select alternative Departments, or clear date ranges to retrieve audit logs.</p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. AUDIT DETAIL POPUP WINDOW */}
      {selectedEntry && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          
          <div className="bg-white rounded-3xl w-full max-w-2xl overflow-hidden shadow-2xl border border-slate-200 flex flex-col max-h-[90vh]">
            
            {/* Header */}
            <div className="bg-slate-950 text-white p-6 flex justify-between items-center shrink-0">
              <div className="space-y-1">
                <span className="bg-orange-500 text-[10px] font-mono font-black uppercase tracking-wider px-2 py-0.5 rounded shadow-sm">
                  System Audit Tracker
                </span>
                <h3 className="text-sm font-display font-black flex items-center gap-2">
                  SECURE FILE ARCHIVE INDEX ID: {selectedEntry.id}
                </h3>
              </div>
              <button 
                onClick={() => setSelectedEntryId(null)}
                className="text-slate-405 text-slate-400 hover:text-white p-2 hover:bg-white/10 rounded-xl transition-all cursor-pointer"
              >
                <X className="w-5.5 h-5.5" />
              </button>
            </div>

            {/* Core details scroll block */}
            <div className="p-6 space-y-5 overflow-y-auto flex-1 text-xs">
              
              {/* Box 1: Action specs */}
              <div className="bg-slate-50 border border-slate-200 p-4.5 rounded-xl space-y-3 p-4">
                <div className="flex justify-between items-center border-b border-slate-200/50 pb-2.5">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block font-mono">Action Performed</span>
                  <span className="font-bold text-slate-900 font-sans text-sm">{selectedEntry.actionPerformed}</span>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <span className="text-slate-405 text-slate-400 text-[9.5px] font-mono">OPERATIONAL INITIATOR</span>
                    <p className="font-bold text-slate-800 mt-0.5">{selectedEntry.userName}</p>
                    <span className="text-slate-400 font-mono text-[9px] uppercase leading-tight">{selectedEntry.role}</span>
                  </div>
                  <div>
                    <span className="text-slate-450 text-slate-400 text-[9.5px] font-mono">DEPARTMENT / SECTOR</span>
                    <p className="font-bold text-slate-850 text-slate-800 mt-0.5">{selectedEntry.department || 'Core Automated Router'}</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-200/40">
                  <div>
                    <span className="text-slate-405 text-slate-400 text-[9.5px] font-mono font-sans font-bold uppercase">Associated Hazard File</span>
                    <p className="font-bold text-orange-600 font-mono mt-0.5">{selectedEntry.hazardId}</p>
                  </div>
                  <div>
                    <span className="text-slate-405 text-slate-400 text-[9.5px] font-mono font-bold uppercase text-slate-400">Timestamp</span>
                    <p className="font-mono text-slate-700 font-semibold mt-0.5">{new Date(selectedEntry.timestamp).toLocaleString()}</p>
                  </div>
                </div>
              </div>

              {/* Status changes node progress */}
              {(selectedEntry.previousStatus || selectedEntry.newStatus) && (
                <div className="border border-slate-200 p-4.5 rounded-xl space-y-2.5 p-4 bg-orange-50/10">
                  <span className="text-[9.5px] font-mono uppercase font-bold tracking-wider text-slate-450 text-slate-400 block">Workflow State Shift</span>
                  <div className="flex items-center gap-3">
                    <div className="bg-slate-100 border border-slate-200 px-3 py-1 rounded-lg font-mono text-xs font-semibold text-slate-600 text-center">
                      {selectedEntry.previousStatus || 'Open'}
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400" />
                    <div className="bg-orange-600 text-white px-3 py-1 rounded-lg font-mono text-xs font-bold text-center shadow-sm">
                      {selectedEntry.newStatus || 'Assigned'}
                    </div>
                  </div>
                </div>
              )}

              {/* Remarks comments block */}
              <div className="space-y-1 border-l-2 border-orange-500 pl-3">
                <span className="text-[10px] font-black uppercase text-slate-400 font-mono">Comments & Details Logged</span>
                <p className="text-slate-750 font-medium italic text-slate-800 mt-1 pl-1 text-[12.5px] leading-relaxed">
                  "{selectedEntry.comments}"
                </p>
              </div>

              {/* Photomapping reference */}
              {associatedTicket && (
                <div className="border border-slate-200 p-4 rounded-xl space-y-2.5 bg-slate-50/30">
                  <span className="text-[10px] font-bold tracking-wider text-slate-450 uppercase font-mono text-slate-405 flex items-center gap-1">
                    <Camera className="w-3.5 h-3.5 text-slate-500" /> Linked Visual Records
                  </span>
                  
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div className="space-y-1">
                      <span className="text-[9px] font-sans text-slate-400 block font-semibold text-slate-400">Hazard Snapshot</span>
                      <div className="w-full h-24 bg-slate-100 border border-slate-150 rounded-lg overflow-hidden">
                        <img 
                          src={associatedTicket.image} 
                          alt="Hazard before photo"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover" 
                        />
                      </div>
                    </div>

                    {associatedTicket.status === 'Closed' && associatedTicket.completionPhotos && associatedTicket.completionPhotos.length > 0 && (
                      <div className="space-y-1">
                        <span className="text-[9px] font-sans text-slate-400 block font-semibold text-slate-405">Evidence Snapshot</span>
                        <div className="w-full h-24 bg-slate-100 border border-slate-150 rounded-lg overflow-hidden">
                          <img 
                            src={associatedTicket.completionPhotos[0]} 
                            alt="Correction evidence photo"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover" 
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

            </div>

            {/* Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2 shrink-0">
              <button 
                onClick={() => setSelectedEntryId(null)}
                className="bg-slate-900 hover:bg-slate-800 text-white font-mono font-bold text-xs py-2 px-4.5 px-4 rounded-lg cursor-pointer"
              >
                Close Audit Dossier
              </button>
            </div>

          </div>

        </div>
      )}

    </div>
  );
}
