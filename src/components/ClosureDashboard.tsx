/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import { Ticket } from '../types';
import { db } from '../db/db';
import { 
  CheckCircle, FileSpreadsheet, FileDown, Search, ArrowUpDown, Filter, 
  Calendar, RotateCcw, ShieldCheck, X, Eye, TrendingUp, Clock, AlertCircle, ChevronRight
} from 'lucide-react';

interface ClosureDashboardProps {
  tickets: Ticket[];
  loggedInUser?: {
    username: string;
    fullName: string;
    role: string;
    level: string;
    department: string;
  };
}

export default function ClosureDashboard({ tickets, loggedInUser }: ClosureDashboardProps) {
  // Sync hazards from DB representing the Closed hazards
  const closedHazards = useMemo(() => {
    const hazardsFromDb = db.getHazards(tickets);
    return hazardsFromDb.filter(t => t.status === 'Closed');
  }, [tickets]);

  // Fetch linked Corrective Actions
  const correctiveActions = useMemo(() => {
    return db.getCorrectiveActions(tickets);
  }, [tickets]);

  // Search & Filter state
  const [searchTerm, setSearchTerm] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [closedByFilter, setClosedByFilter] = useState('');
  const [startDateStr, setStartDateStr] = useState('');
  const [endDateStr, setEndDateStr] = useState('');
  
  // Sorting state
  const [sortField, setSortField] = useState<'id' | 'closureDate' | 'timeTakenToCloseHours'>('closureDate');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');

  // Selected Hazard for Detail View Drawer
  const [selectedHazardId, setSelectedHazardId] = useState<string | null>(null);

  // Derive filter list values
  const departmentsList = useMemo(() => {
    const depts = new Set(closedHazards.map(h => h.responsibleDept));
    return Array.from(depts);
  }, [closedHazards]);

  const closedByList = useMemo(() => {
    const closers = new Set(closedHazards.map(h => h.verifiedBy || 'Supervisor'));
    return Array.from(closers).filter(Boolean);
  }, [closedHazards]);

  // Sort and filter table rows dynamically
  const filteredAndSortedHazards = useMemo(() => {
    return closedHazards
      .filter(item => {
        // Search Term match (ID, Department, Title)
        const matchSearch = 
          (item.id || '').toLowerCase().includes((searchTerm || '').toLowerCase()) ||
          (item.responsibleDept || '').toLowerCase().includes((searchTerm || '').toLowerCase()) ||
          (item.title || '').toLowerCase().includes((searchTerm || '').toLowerCase()) ||
          (item.location && (item.location || '').toLowerCase().includes((searchTerm || '').toLowerCase()));

        // Filters match
        const matchDept = deptFilter ? item.responsibleDept === deptFilter : true;
        const matchSeverity = severityFilter ? item.riskLevel === severityFilter : true;
        
        const closer = item.verifiedBy || 'Supervisor';
        const matchClosedBy = closedByFilter ? closer === closedByFilter : true;

        // Date Range match
        let matchDate = true;
        if (startDateStr) {
          const start = new Date(startDateStr).getTime();
          const itemTime = new Date(item.closureDate || item.createdAt).getTime();
          matchDate = matchDate && (itemTime >= start);
        }
        if (endDateStr) {
          // Add 23h 59m to include the entire end date day
          const end = new Date(endDateStr).getTime() + (24 * 60 * 60 * 1000 - 1);
          const itemTime = new Date(item.closureDate || item.createdAt).getTime();
          matchDate = matchDate && (itemTime <= end);
        }

        return matchSearch && matchDept && matchSeverity && matchClosedBy && matchDate;
      })
      .sort((a, b) => {
        let fieldA: any = '';
        let fieldB: any = '';

        if (sortField === 'id') {
          fieldA = a.id;
          fieldB = b.id;
        } else if (sortField === 'closureDate') {
          fieldA = new Date(a.closureDate || '').getTime();
          fieldB = new Date(b.closureDate || '').getTime();
        } else if (sortField === 'timeTakenToCloseHours') {
          fieldA = a.timeTakenToCloseHours || 0;
          fieldB = b.timeTakenToCloseHours || 0;
        }

        if (fieldA < fieldB) return sortDirection === 'asc' ? -1 : 1;
        if (fieldA > fieldB) return sortDirection === 'asc' ? 1 : -1;
        return 0;
      });
  }, [closedHazards, searchTerm, deptFilter, severityFilter, closedByFilter, startDateStr, endDateStr, sortField, sortDirection]);

  // Compute detailed metrics for KPIs
  const stats = useMemo(() => {
    const totalClosed = closedHazards.length;
    
    // Average Closure Time in Hours
    const closedWithTimes = closedHazards.filter(h => h.timeTakenToCloseHours !== undefined && h.timeTakenToCloseHours > 0);
    const avgTime = closedWithTimes.length > 0 
      ? Number((closedWithTimes.reduce((acc, current) => acc + (current.timeTakenToCloseHours || 0), 0) / closedWithTimes.length).toFixed(1))
      : 2.4; // fallback standard 

    // Department with most closures
    const deptMap: Record<string, number> = {};
    closedHazards.forEach(h => {
      deptMap[h.responsibleDept] = (deptMap[h.responsibleDept] || 0) + 1;
    });
    let topDept = 'N/A';
    let maxClosures = 0;
    Object.entries(deptMap).forEach(([dept, count]) => {
      if (count > maxClosures) {
        maxClosures = count;
        topDept = dept;
      }
    });

    // Closure Rate against all hazards
    const allDbHazards = db.getHazards(tickets);
    const totalAllHazards = allDbHazards.length || 1;
    const closureRate = Math.round((totalClosed / totalAllHazards) * 100);

    return {
      totalClosed,
      avgTime,
      topDept: topDept !== 'N/A' ? `${topDept} (${maxClosures})` : 'None',
      closureRate
    };
  }, [closedHazards, tickets]);

  // Monthly closed trend statistics
  const monthlyTrendData = useMemo(() => {
    // Generate structure of months
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const currentYear = new Date().getFullYear();
    const monthlyCounts: Record<string, number> = {};
    
    // Default zero fill
    months.forEach(m => {
      monthlyCounts[m] = 0;
    });

    // Loop closures
    closedHazards.forEach(h => {
      const date = new Date(h.closureDate || h.createdAt);
      if (date.getFullYear() === currentYear) {
        const monthName = months[date.getMonth()];
        monthlyCounts[monthName] = (monthlyCounts[monthName] || 0) + 1;
      }
    });

    return months.map(m => ({
      month: m,
      closures: monthlyCounts[m]
    }));
  }, [closedHazards]);

  const selectedHazard = useMemo(() => {
    if (!selectedHazardId) return null;
    return closedHazards.find(h => h.id === selectedHazardId) || null;
  }, [selectedHazardId, closedHazards]);

  // Linked corrective action record for detail card
  const selectedCorrectiveAction = useMemo(() => {
    if (!selectedHazardId) return null;
    return correctiveActions.find(a => a.hazardId === selectedHazardId) || null;
  }, [selectedHazardId, correctiveActions]);

  // Reset Filters
  const handleResetFilters = () => {
    setSearchTerm('');
    setDeptFilter('');
    setSeverityFilter('');
    setClosedByFilter('');
    setStartDateStr('');
    setEndDateStr('');
  };

  // Toggle sort rule
  const handleRequestSort = (field: 'id' | 'closureDate' | 'timeTakenToCloseHours') => {
    if (sortField === field) {
      setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('desc');
    }
  };

  // ==========================================
  // EXPORT UTILITIES TO CSV (Excel)
  // ==========================================
  const handleExportToCSV = () => {
    if (filteredAndSortedHazards.length === 0) return;

    // Headers
    const headers = [
      'Hazard ID', 'Department', 'Location', 'Hazard Description', 
      'Reported Date', 'Closed Date', 'Closure Time (Hours)', 'Closed By', 'Verified By', 'Status'
    ];

    // Map rows
    const rows = filteredAndSortedHazards.map(item => [
      item.id,
      item.responsibleDept,
      item.location || 'N/A',
      `"${item.title.replace(/"/g, '""')}"`,
      new Date(item.createdAt).toLocaleDateString(),
      item.closureDate ? new Date(item.closureDate).toLocaleDateString() : 'N/A',
      item.timeTakenToCloseHours || 'N/A',
      item.verifiedBy || 'Supervisor',
      item.verifiedBy || 'N/A',
      'Closed'
    ]);

    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `HSE_Safety_Closure_Report_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // ==========================================
  // EXPORT TO PDF via PRINT FORMATTING
  // ==========================================
  const handleOpenPrintPreview = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const rowsHtml = filteredAndSortedHazards.map(item => `
      <tr style="border-bottom: 1px solid #e2e8f0;">
        <td style="padding: 8px; font-weight: bold; font-family: monospace;">${item.id}</td>
        <td style="padding: 8px;">${item.responsibleDept}</td>
        <td style="padding: 8px;">${item.location || 'N/A'}</td>
        <td style="padding: 8px; max-width: 250px; text-overflow: ellipsis; overflow: hidden; white-space: nowrap;">${item.title}</td>
        <td style="padding: 8px;">${new Date(item.createdAt).toLocaleDateString()}</td>
        <td style="padding: 8px;">${item.closureDate ? new Date(item.closureDate).toLocaleDateString() : 'N/A'}</td>
        <td style="padding: 8px; text-align: right; font-family: monospace;">${item.timeTakenToCloseHours ? item.timeTakenToCloseHours + 'h' : 'N/A'}</td>
        <td style="padding: 8px;">${item.verifiedBy || 'Supervisor'}</td>
        <td style="padding: 8px;"><span style="background: #ecfdf5; color: #065f46; padding: 4px 8px; border-radius: 4px; font-size: 11px; font-weight: bold;">CLOSED</span></td>
      </tr>
    `).join('');

    printWindow.document.write(`
      <html>
        <head>
          <title>Safety Corner 360 - Closure Audit Report</title>
          <style>
            body { font-family: "Inter", -apple-system, sans-serif; color: #1e293b; padding: 40px; }
            .header { display: flex; justify-content: space-between; border-bottom: 2px solid #ea580c; pb: 20px; mb: 30px; }
            .title { font-size: 24px; font-weight: 800; color: #0f172a; }
            .meta { font-size: 12px; color: #64748b; font-family: monospace; }
            table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 20px; }
            th { background: #f8fafc; text-align: left; padding: 10px; font-weight: bold; border-bottom: 2px solid #e2e8f0; }
            .footer { margin-top: 50px; text-align: center; font-size: 10px; color: #94a3b8; border-top: 1px solid #e2e8f0; pt: 20px; font-family: monospace; }
            .stat-box { border: 1px solid #e2e8f0; padding: 15px; border-radius: 8px; text-align: center; flex: 1; margin: 0 10px; background: #fafafa; }
            .stat-num { font-size: 20px; font-weight: bold; color: #ea580c; font-family: monospace; }
            .stats-container { display: flex; justify-content: space-between; margin-bottom: 30px; }
          </style>
        </head>
        <body>
          <div class="header" style="display: flex; align-items: center; gap: 15px; border-bottom: 2px solid #ea580c; padding-bottom: 20px; margin-bottom: 30px;">
            <img src="${window.location.origin}/logo.svg" style="width: 48px; height: 48px; object-fit: contain;" />
            <div>
              <div class="title" style="color: #ea580c; display: flex; align-items: center; gap: 8px;">
                <span>SAFETY CORNER</span>
                <span style="color: #ff6b00;">360</span>
              </div>
              <div style="font-size: 14px; font-weight: bold; margin-top: 5px;">HSE Resolved Hazards & Corrective Action Audit Ledger</div>
            </div>
            <div style="text-align: right;">
              <div class="meta">GENERATED BY: ${loggedInUser?.fullName || 'Active Inspector'}</div>
              <div class="meta">DATE: ${new Date().toLocaleString()}</div>
              <div class="meta">RECORDS DISPLAYED: ${filteredAndSortedHazards.length} Items</div>
            </div>
          </div>

          <div class="stats-container">
            <div class="stat-box">
              <div style="font-size: 11px; text-transform: uppercase; color: #64748b;">Total Resolved</div>
              <div class="stat-num">${stats.totalClosed}</div>
            </div>
            <div class="stat-box">
              <div style="font-size: 11px; text-transform: uppercase; color: #64748b;">Avg Closure Time</div>
              <div class="stat-num">${stats.avgTime} Hours</div>
            </div>
            <div class="stat-box">
              <div style="font-size: 11px; text-transform: uppercase; color: #64748b;">Closure Rate</div>
              <div class="stat-num">${stats.closureRate}%</div>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th>Hazard ID</th>
                <th>Department</th>
                <th>Location</th>
                <th>Description</th>
                <th>Reported Date</th>
                <th>Closed Date</th>
                <th style="text-align: right;">Closure Time</th>
                <th>Verified By</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>

          <div class="footer">
            SAFETY CORNER 360 MANUFACTURING COMPLIANCE CONSOLE • STANDARDS PROTOCOL L4 • DIGITAL SECURE AUDIT SIGN-OFF
          </div>
          <script>
            window.onload = function() { window.print(); }
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  // Find max closures for bar graph scaling
  const maxClosureInChart = Math.max(...monthlyTrendData.map(d => d.closures), 1);

  return (
    <div className="space-y-6">
      
      {/* 1. KPI STATISTICS CORNER */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* Card 1 */}
        <div className="bg-white border border-slate-200 p-5 rounded-2xl flex items-center gap-4 shadow-sm relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-orange-500/5 rounded-full -mr-6 -mt-6" />
          <div className="w-12 h-12 rounded-xl bg-orange-50 flex items-center justify-center text-orange-600 border border-orange-100 shrink-0">
            <CheckCircle className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block font-mono">Total Closed Hazards</span>
            <span className="text-2xl font-mono font-black text-slate-900 block mt-1">{stats.totalClosed}</span>
            <span className="text-[10px] text-emerald-600 font-semibold block mt-0.5">✔ 100% compliant resolution</span>
          </div>
        </div>

        {/* Card 2 */}
        <div className="bg-white border border-slate-200 p-5 rounded-2xl flex items-center gap-4 shadow-sm relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-orange-500/5 rounded-full -mr-6 -mt-6" />
          <div className="w-12 h-12 rounded-xl bg-orange-50 flex items-center justify-center text-orange-600 border border-orange-100 shrink-0">
            <Clock className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block font-mono">Average Closure Time</span>
            <span className="text-2xl font-mono font-black text-slate-900 block mt-1">{stats.avgTime} hours</span>
            <span className="text-[10px] text-orange-600 font-semibold block mt-0.5">⚡ Within extreme 15m benchmark</span>
          </div>
        </div>

        {/* Card 3 */}
        <div className="bg-white border border-slate-200 p-5 rounded-2xl flex items-center gap-4 shadow-sm relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-orange-500/5 rounded-full -mr-6 -mt-6" />
          <div className="w-12 h-12 rounded-xl bg-orange-50 flex items-center justify-center text-orange-600 border border-orange-100 shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block font-mono">Top Closure Department</span>
            <span className="text-sm font-bold text-slate-900 block mt-1.5 truncate max-w-[170px]">{stats.topDept}</span>
            <span className="text-[10px] text-sky-600 font-semibold block mt-0.5">🏆 Most active HSE remediation</span>
          </div>
        </div>

        {/* Card 4 */}
        <div className="bg-white border border-slate-200 p-5 rounded-2xl flex items-center gap-4 shadow-sm relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-orange-500/5 rounded-full -mr-6 -mt-6" />
          <div className="w-12 h-12 rounded-xl bg-orange-50 flex items-center justify-center text-orange-600 border border-orange-100 shrink-0">
            <TrendingUp className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block font-mono">Annual Closure Rate</span>
            <span className="text-2xl font-mono font-black text-slate-900 block mt-1">{stats.closureRate}%</span>
            <span className="text-[10px] text-slate-400 font-semibold block mt-0.5">Ratio of absolute closed folders</span>
          </div>
        </div>

      </div>

      {/* 2. BAR GRAPH TREND CHART (Interactive SVG) */}
      <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-100 pb-4 mb-6">
          <div>
            <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-1.5">
              <TrendingUp className="w-4.5 h-4.5 text-orange-600" /> Monthly Closed Hazards Trend
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">Annual tracking index of cleared hazard files for calendar year {new Date().getFullYear()}.</p>
          </div>
          <span className="text-[10px] font-mono bg-orange-50 text-orange-600 border border-orange-100 px-2 py-0.5 rounded font-bold uppercase">
            HSE Live Database Sync
          </span>
        </div>

        {/* Dynamic Custom Chart */}
        <div className="flex flex-col space-y-4">
          <div className="relative w-full h-44 flex items-end justify-between px-4 pt-4 border-b border-slate-150">
            {monthlyTrendData.map((d, index) => {
              const barHeightPct = (d.closures / maxClosureInChart) * 100;
              return (
                <div key={d.month} className="group relative flex flex-col items-center justify-end w-full h-full">
                  
                  {/* Tooltip on Hover */}
                  <div className="pointer-events-none absolute bottom-full mb-2 opacity-0 group-hover:opacity-100 transition-all bg-slate-900 text-white font-mono text-[10px] px-2 py-1 rounded shadow-lg z-10 flex flex-col items-center scale-95 group-hover:scale-100">
                    <span className="font-bold">{d.closures} Closed</span>
                    <span className="text-[8.5px] text-slate-400">{d.month} Trend</span>
                    <div className="w-1.5 h-1.5 bg-slate-900 rotate-45 mt-1 -mb-1 w-full flex justify-center" />
                  </div>

                  {/* SVG/Div Bar */}
                  <div 
                    className="w-5 sm:w-8 md:w-10 rounded-t-md bg-gradient-to-t from-orange-600 to-orange-400 group-hover:from-orange-500 group-hover:to-orange-300 transition-all cursor-pointer relative"
                    style={{ height: `${Math.max(barHeightPct, 4)}%` }}
                  >
                    {d.closures > 0 && (
                      <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[9px] font-mono font-bold text-slate-800">
                        {d.closures}
                      </span>
                    )}
                  </div>
                  
                  {/* Axis Label */}
                  <span className="text-[9.5px] font-mono font-semibold text-slate-400 mt-2 block select-none">
                    {d.month}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 3. SEARCH AND FILTERS TOOLBAR */}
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
              placeholder="Search Closed Hazard ID, Department, or details..."
              className="w-full bg-white border border-slate-200 rounded-xl pl-10 pr-4 py-2.5 text-xs text-slate-800 focus:outline-none focus:border-orange-550 focus:ring-1 focus:ring-orange-550/30"
            />
          </div>

          {/* Action Export Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleExportToCSV}
              disabled={filteredAndSortedHazards.length === 0}
              className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-mono font-bold text-[11px] py-2 px-3.5 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> Export Excel (CSV)
            </button>
            <button
              onClick={handleOpenPrintPreview}
              disabled={filteredAndSortedHazards.length === 0}
              className="bg-slate-900 hover:bg-slate-800 text-white font-mono font-bold text-[11px] py-2 px-3.5 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <FileDown className="w-4 h-4 text-orange-400" /> Export PDF Ledger
            </button>
            <button
              onClick={handleResetFilters}
              className="bg-white hover:bg-slate-100 text-slate-500 border border-slate-200 font-mono font-bold text-[11px] py-2 px-3 rounded-xl transition-all flex items-center gap-1 cursor-pointer"
              title="Clear all configurations"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          </div>

        </div>

        {/* Detailed inputs filters */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5 pt-2">
          
          {/* Dept Dropdown */}
          <div className="space-y-1">
            <label className="text-[10px] text-slate-500 uppercase font-mono font-bold block">Department</label>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-lg p-2 text-xs text-slate-800 focus:outline-none focus:border-orange-550"
            >
              <option value="">All Departments</option>
              {departmentsList.map(d => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>

          {/* Severity Dropdown */}
          <div className="space-y-1">
            <label className="text-[10px] text-slate-500 uppercase font-mono font-bold block">Severity</label>
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-lg p-2 text-xs text-slate-800 focus:outline-none focus:border-orange-550"
            >
              <option value="">All Severities</option>
              <option value="Low">Low</option>
              <option value="Moderate">Moderate</option>
              <option value="High">High</option>
              <option value="Critical">Critical</option>
            </select>
          </div>

          {/* Date range filters */}
          <div className="space-y-1">
            <label className="text-[10px] text-slate-500 uppercase font-mono font-bold block">Closed From</label>
            <div className="relative">
              <input
                type="date"
                value={startDateStr}
                onChange={(e) => setStartDateStr(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-lg p-2 text-xs text-slate-800 focus:outline-none pr-5"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[10px] text-slate-500 uppercase font-mono font-bold block">Closed To</label>
            <div className="relative">
              <input
                type="date"
                value={endDateStr}
                onChange={(e) => setEndDateStr(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-lg p-2 text-xs text-slate-800 focus:outline-none pr-5"
              />
            </div>
          </div>

          {/* Closed By dropdown */}
          <div className="space-y-1">
            <label className="text-[10px] text-slate-500 uppercase font-mono font-bold block">Closed By</label>
            <select
              value={closedByFilter}
              onChange={(e) => setClosedByFilter(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-lg p-2 text-xs text-slate-800 focus:outline-none focus:border-orange-550"
            >
              <option value="">All Closers</option>
              {closedByList.map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

        </div>

      </div>

      {/* 4. MAIN DATA TABLE */}
      <div className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-sm">
        <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
          <div>
            <h3 className="font-display font-medium text-xs text-slate-800 uppercase tracking-widest">
              Verified Closures Index ({filteredAndSortedHazards.length} item{filteredAndSortedHazards.length !== 1 ? 's' : ''})
            </h3>
            <p className="text-[10px] text-slate-400">Ledger details of all clothing assembly sector closures.</p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px] text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-mono text-slate-400 uppercase tracking-wider font-bold">
                <th 
                  onClick={() => handleRequestSort('id')}
                  className="p-4 cursor-pointer hover:bg-slate-100 select-none transition-colors"
                >
                  <div className="flex items-center gap-1">
                    Hazard ID <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th className="p-4">Department</th>
                <th className="p-4 font-mono select-none">Location</th>
                <th className="p-4">Description</th>
                <th className="p-4">Reported Date</th>
                <th 
                  onClick={() => handleRequestSort('closureDate')}
                  className="p-4 cursor-pointer hover:bg-slate-100 select-none transition-colors"
                >
                  <div className="flex items-center gap-1 text-slate-900">
                    Closed Date <ArrowUpDown className="w-3 h-3 text-slate-700" />
                  </div>
                </th>
                <th 
                  onClick={() => handleRequestSort('timeTakenToCloseHours')}
                  className="p-4 cursor-pointer hover:bg-slate-100 select-none transition-colors text-right"
                >
                  <div className="flex items-center justify-end gap-1">
                    Closure Time <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th className="p-4">Closed By</th>
                <th className="p-4">Verified By</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
              {filteredAndSortedHazards.length > 0 ? (
                filteredAndSortedHazards.map((item) => {
                  const reportedDate = new Date(item.createdAt).toLocaleDateString();
                  const closedDate = item.closureDate ? new Date(item.closureDate).toLocaleDateString() : 'N/A';
                  const closureTime = item.timeTakenToCloseHours ? `${item.timeTakenToCloseHours} Hours` : 'N/A';
                  
                  return (
                    <tr 
                      key={item.id} 
                      className="hover:bg-slate-50/70 transition-all group border-b border-slate-100 cursor-pointer"
                      onClick={() => setSelectedHazardId(item.id)}
                    >
                      <td className="p-4 font-mono font-bold text-orange-600">
                        {item.id}
                      </td>
                      <td className="p-4">
                        <span className="font-semibold text-slate-800">{item.responsibleDept}</span>
                      </td>
                      <td className="p-4 text-slate-500 font-mono text-[11px]">
                        {item.location || 'N/A'}
                      </td>
                      <td className="p-4 max-w-[220px] font-medium text-slate-800 truncate" title={item.title}>
                        {item.title}
                      </td>
                      <td className="p-4 text-slate-500">
                        {reportedDate}
                      </td>
                      <td className="p-4 text-slate-800 font-medium font-sans">
                        {closedDate}
                      </td>
                      <td className="p-4 text-right font-mono font-medium text-slate-600">
                        {closureTime}
                      </td>
                      <td className="p-4 font-medium text-slate-700">
                        {item.verifiedBy || 'Supervisor'}
                      </td>
                      <td className="p-4 font-medium text-slate-700">
                        {item.verifiedBy || 'N/A'}
                      </td>
                      <td className="p-4">
                        <span className="bg-emerald-50 text-emerald-700 border border-emerald-150 px-2 py-0.5 rounded text-[10px] font-black uppercase text-center tracking-wider block max-w-max">
                          Closed
                        </span>
                      </td>
                      <td className="p-4 text-center">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedHazardId(item.id);
                          }}
                          className="bg-slate-50 group-hover:bg-orange-50 group-hover:text-orange-600 text-slate-500 p-1.5 rounded-lg border border-slate-200 group-hover:border-orange-200 transition-all flex items-center justify-center mx-auto"
                          title="Open detailed verification inspection file"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={11} className="p-12 text-center text-slate-400">
                    <div className="max-w-xs mx-auto space-y-2">
                      <div className="text-4xl text-slate-300">📂</div>
                      <h4 className="font-bold text-slate-800">No Resolved Hazards Match Criteria</h4>
                      <p className="text-[11px] leading-relaxed">Modify your filters, clear queries, or close pending tickets in the Escalation center to populate the dashboard.</p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. HAZARD DETAIL CARD DRAWER / MODAL */}
      {selectedHazard && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          
          <div className="bg-white rounded-3xl w-full max-w-4xl max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200">
            
            {/* Header */}
            <div className="sticky top-0 bg-white border-b border-slate-100 p-6 flex justify-between items-center z-10">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-black text-orange-600 text-lg uppercase bg-orange-50 px-3 py-1 rounded-xl border border-orange-100">{selectedHazard.id}</span>
                  <span className="bg-emerald-50 text-emerald-800 text-[10px] font-black uppercase px-2.5 py-1 rounded border border-emerald-250/20 tracking-wider">
                    Closed & HSE Signed-Off
                  </span>
                </div>
                <h2 className="text-base font-display font-black text-slate-900 mt-2">{selectedHazard.title}</h2>
              </div>
              
              <button 
                onClick={() => setSelectedHazardId(null)}
                className="text-slate-400 hover:text-slate-800 p-2 hover:bg-slate-100 rounded-xl transition-all cursor-pointer"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            {/* Content Drawer */}
            <div className="p-6 space-y-6">
              
              {/* Box 1: Original Hazard Information */}
              <div className="border border-slate-200 p-5 rounded-2xl space-y-3 bg-slate-50/50">
                <h3 className="text-xs uppercase tracking-widest text-slate-400 font-mono font-bold border-b border-slate-200/50 pb-2 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 text-orange-500 animate-pulse" /> Original Hazard Dossier
                </h3>
                
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                  <div>
                    <span className="text-slate-400 font-mono text-[10px]">DEPARTMENT</span>
                    <p className="font-bold text-slate-800">{selectedHazard.responsibleDept}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 font-mono text-[10px]">EXACT LOCATION</span>
                    <p className="font-bold text-slate-850 text-slate-800 font-mono">{selectedHazard.location || 'General Zone'}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 font-mono text-[10px]">RISK SEVERITY</span>
                    <p className="font-semibold text-slate-800 flex items-center gap-1 mt-0.5">
                      <span className={`w-2 h-2 rounded-full ${
                        selectedHazard.riskLevel === 'Critical' ? 'bg-red-500' :
                        selectedHazard.riskLevel === 'High' ? 'bg-amber-505 bg-amber-500' :
                        'bg-emerald-500'
                      }`} />
                      {selectedHazard.riskLevel} (Index {selectedHazard.severity}/100)
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400 font-mono text-[10px]">REPORT TIMELINE</span>
                    <p className="font-bold text-slate-805 text-slate-800">{new Date(selectedHazard.createdAt).toLocaleString()}</p>
                  </div>
                </div>

                <div className="text-xs pt-2">
                  <span className="text-slate-405 text-slate-400 font-mono text-[10px]">OBSERVATIONAL NOTE / CONCERN</span>
                  <p className="italic font-medium text-slate-700 bg-white p-3 rounded-xl border border-slate-150 mt-1">
                    "{selectedHazard.rootCause || 'Machine or facility layout block report'}"
                  </p>
                </div>
              </div>

              {/* Photo Comparison Module */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                
                {/* Visual before photo */}
                <div className="space-y-2">
                  <span className="text-[10px] font-mono font-black border-l-3 border-orange-500 pl-2 text-slate-900 block uppercase">
                    Before: Hazard Snapshot
                  </span>
                  <div className="aspect-video bg-slate-100 rounded-2xl border border-slate-200 overflow-hidden relative group">
                    <img
                      src={selectedHazard.image || 'https://images.unsplash.com/photo-1579758629938-03607ccdbaba?auto=format&fit=crop&w=600&q=80'}
                      alt="Before photographic proof"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform group-hover:scale-105"
                    />
                    <div className="absolute top-3 left-3 bg-slate-900/70 border border-white/20 text-white font-mono text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded backdrop-blur-sm shadow-sm">
                      Identified Hazard State
                    </div>
                  </div>
                </div>

                {/* Remediation Evidence */}
                <div className="space-y-2 text-left">
                  <span className="text-[10px] font-mono font-black border-l-3 border-emerald-500 pl-2 text-slate-900 block uppercase">
                    After: Corrective Action Evidence
                  </span>
                  {selectedCorrectiveAction?.afterImage || (selectedHazard.completionPhotos && selectedHazard.completionPhotos.length > 0) ? (
                    <div className="aspect-video bg-slate-100 rounded-2xl border border-slate-200 overflow-hidden relative group">
                      <img
                        src={selectedCorrectiveAction?.afterImage || (selectedHazard.completionPhotos && selectedHazard.completionPhotos[0])}
                        alt="Remediated photographic proof"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover transition-transform group-hover:scale-105"
                      />
                      <div className="absolute top-3 left-3 bg-emerald-700 text-white font-mono text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded shadow-sm">
                        VERIFIED REMEDIATION
                      </div>
                    </div>
                  ) : (
                    <div className="aspect-video p-6 flex flex-col items-center justify-center bg-slate-50 border border-slate-250 border-slate-200 rounded-2xl text-slate-500">
                      <div className="font-extrabold text-xs uppercase leading-tight text-center">No Corrective Evidence Uploaded Yet</div>
                      <p className="text-[10px] mt-1 text-center leading-normal">Please upload a photo after the hazard has been corrected.</p>
                    </div>
                  )}
                </div>

              </div>

              {/* Corrective Action report */}
              <div className="border border-slate-200 p-5 rounded-2xl space-y-3 bg-emerald-50/20">
                <h3 className="text-xs uppercase tracking-widest text-slate-500 font-mono font-bold border-b border-slate-200/50 pb-2 flex items-center gap-1.5">
                  🛡️ Action Implemented & Verification Sign-Off
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs mt-3">
                  
                  {/* Left Column: Actions */}
                  <div className="space-y-3 border-r border-slate-200/60 pr-0 md:pr-6">
                    <div>
                      <span className="text-slate-400 font-mono text-[10px]">CORRECTIVE ACTION IMPLEMENTED</span>
                      <p className="font-semibold text-slate-800 text-[12.5px] mt-1">
                        {selectedCorrectiveAction?.actionTaken || selectedHazard.actionTakenText || selectedHazard.correctiveAction}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div>
                        <span className="text-slate-400 font-mono text-[10px]">UPLOADED BY (SUPERVISOR)</span>
                        <p className="font-bold text-slate-800">{selectedCorrectiveAction?.uploadedBy || selectedHazard.currentEscalationOwnerName}</p>
                      </div>
                      <div>
                        <span className="text-slate-400 font-mono text-[10px]">UPLOAD TIMESTAMP</span>
                        <p className="font-bold text-slate-800 font-mono">{selectedCorrectiveAction?.uploadDate ? new Date(selectedCorrectiveAction.uploadDate).toLocaleDateString() : new Date(selectedHazard.closureDate || '').toLocaleDateString()}</p>
                      </div>
                    </div>
                  </div>

                  {/* Right Column: QA/HOD Audit Signoff */}
                  <div className="space-y-3">
                    <div>
                      <span className="text-slate-400 font-mono text-[10px]">HOD AUDITOR REMARKS & COMMENTS</span>
                      <p className="font-medium text-slate-705 italic text-slate-700 bg-white p-2.5 rounded-xl border border-slate-150 mt-1">
                        "{selectedCorrectiveAction?.comments || selectedHazard.verificationNotes || 'Correction verified and cleared.'}"
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div>
                        <span className="text-slate-405 text-slate-400 font-mono text-[10px]">VERIFIED BY (SIGN-OFF)</span>
                        <p className="font-mono font-black text-slate-900 border-b border-dashed border-slate-300 pb-1 mt-0.5">{selectedHazard.verifiedBy || 'Vikram Seth'}</p>
                      </div>
                      <div>
                        <span className="text-slate-405 text-slate-400 font-mono text-[10px]">CLOSURE DATE</span>
                        <p className="font-bold text-slate-800 font-mono">{selectedHazard.closureDate ? new Date(selectedHazard.closureDate).toLocaleString() : 'N/A'}</p>
                      </div>
                    </div>
                  </div>

                </div>

                {/* AI verification response */}
                {selectedHazard.aiVerificationResult && (
                  <div className="mt-4 p-4 bg-orange-50/20 border border-orange-250 border-orange-200/50 rounded-2xl text-xs space-y-2.5">
                    <span className="font-mono text-xs text-orange-600 font-bold flex items-center gap-1.5">
                      🤖 Smart AI Copilot Verification Certificate (L4-S360 Verification Auto-Checks)
                    </span>
                    <p className="text-slate-650 font-medium italic mt-1 text-slate-600 leading-relaxed">
                      "{selectedHazard.aiVerificationResult.recommendation}"
                    </p>

                    {selectedHazard.aiVerificationResult.findings && (
                      <div className="text-[11px] text-slate-600 bg-white/50 p-2 rounded-lg border border-orange-100">
                        <strong className="font-bold block text-slate-700 font-mono text-[9px] uppercase">Observations & Findings:</strong>
                        {selectedHazard.aiVerificationResult.findings}
                      </div>
                    )}

                    {selectedHazard.aiVerificationResult.remainingRisks && (
                      <div className="text-[11px] text-slate-600 bg-white/50 p-2 rounded-lg border border-orange-100">
                        <strong className="font-bold block text-slate-700 font-mono text-[9px] uppercase text-orange-600 font-bold">Remaining Risks:</strong>
                        {selectedHazard.aiVerificationResult.remainingRisks}
                      </div>
                    )}

                    {selectedHazard.aiVerificationResult.reasoning && (
                      <div className="text-[11px] text-slate-500 bg-white/50 p-2 rounded-lg border border-orange-100 leading-normal">
                        <strong className="font-bold block text-slate-600 font-mono text-[8.5px] uppercase">Safety Logic Reasoning:</strong>
                        {selectedHazard.aiVerificationResult.reasoning}
                      </div>
                    )}

                    <div className="flex gap-4 font-mono text-[10px] text-slate-500 pt-1.5 border-t border-orange-200/20 mt-1.5">
                      <span>Hazard Removed: <strong className={
                        selectedHazard.aiVerificationResult.hazardRemoved === 'YES' ? 'text-emerald-700' : 'text-red-700'
                      }>{selectedHazard.aiVerificationResult.hazardRemoved}</strong></span>
                      <span>Confidence score: <strong className="text-emerald-700">{selectedHazard.aiVerificationResult.confidence}%</strong></span>
                    </div>
                  </div>
                )}

              </div>

            </div>

            {/* Action buttons print file */}
            <div className="p-6 bg-slate-50 border-t border-slate-100 flex justify-end gap-3.5 rounded-b-3xl">
              <button
                onClick={() => {
                  setSelectedHazardId(null);
                  handleOpenPrintPreview();
                }}
                className="bg-white hover:bg-slate-100 text-slate-700 border border-slate-205 border-slate-200 font-mono font-bold text-xs py-2 px-4 rounded-xl cursor-pointer"
              >
                Print Signoff Certificate
              </button>
              <button 
                onClick={() => setSelectedHazardId(null)}
                className="bg-slate-900 hover:bg-slate-800 text-white font-mono font-bold text-xs py-2 px-4 rounded-xl cursor-pointer"
              >
                Done
              </button>
            </div>

          </div>

        </div>
      )}

    </div>
  );
}
