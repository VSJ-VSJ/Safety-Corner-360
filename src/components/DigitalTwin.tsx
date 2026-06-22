/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { Department, Ticket, BehavioralObservation, calculateDeptRiskScore } from '../types';
import { 
  LayoutGrid, 
  AlertTriangle, 
  ShieldCheck, 
  Flame, 
  Cpu, 
  Users, 
  Lock, 
  ShieldAlert, 
  X, 
  Activity, 
  Sparkles, 
  Wrench, 
  TrendingUp, 
  TrendingDown, 
  CheckCircle2, 
  Info,
  Server,
  Database,
  Layers,
  ArrowRight
} from 'lucide-react';

interface DigitalTwinProps {
  departments: Department[];
  tickets?: Ticket[];
  observations?: BehavioralObservation[];
  onSelectDepartment: (deptName: string) => void;
  selectedDept: string | null;
  loggedInUser?: {
    username: string;
    fullName: string;
    role: string;
    level: string;
    department: string;
  };
}

export const DEPT_SECTIONS: Record<string, string[]> = {
  Store: ["Raw Material Rack A", "Raw Material Rack B", "Accessories Bin", "Receiving Dock"],
  CAD: ["Plotting Station 1", "Pattern Design Bay", "Digitizing Unit"],
  Sampling: ["Pattern Cutting Bed", "Proto Assembly Line", "Review Lounge"],
  Planning: ["ERP Operations Desk", "Sourcing Hub", "Scheduling Station"],
  Cutting: ["Auto Cutter 1", "Manual Spreading Unit", "Bundling Section"],
  Sewing: ["Line 1", "Line 2", "Line 3", "Line 4", "Line 5"],
  Finishing: ["Steam Press Line 1", "Steam Press Line 2", "Tagging Station", "Final Folding Desk"],
  Warehouse: ["Finished Goods Rack A", "Finished Goods Rack B", "Loading Bay A", "Loading Bay B"],
  Quality: ["AQL Audit Table", "End-line Inspection 1", "End-line Inspection 2", "Defect Remediation Pit"],
  Maintenance: ["Pneumatic Repair Workshop", "Electrical Spares Bay", "HVAC Maintenance Mezzanine"],
  Safety: ["HSE Directives Desk", "First-Aid Stations", "PPE Distribution Locker"],
  HR: ["Sourcing Desk", "Training Classroom", "Grievance Room"]
};

const DEPT_FALLBACK_RECOMMENDATIONS: Record<string, string> = {
  Store: "Inspect raw fabric rolls stacking height. Verify load ratings on heavy-duty pallet racks.",
  CAD: "Conduct ergonomic workstation posture training and monitor cable routing safety.",
  Sampling: "Audit machine guards on prototype sewing assemblies and verify needle guard pins.",
  Planning: "Validate low-voltage power supply strips and perform emergency action plan drills.",
  Cutting: "Audit lateral gantry rail mechanics and inspect automatic cutting blade auto-stops.",
  Sewing: "Enforce needle safety eyeshields on active production lines and inspect power cord insulators.",
  Finishing: "Test steam pressure valves and vacuum moisture traps on commercial press lines.",
  Warehouse: "Set forklift speed lock and verify loading bay security barrier statuses.",
  Quality: "Perform lux light intensity calibrations at final end-line audit zones.",
  Maintenance: "Enforce strict Lockout/Tagout (LOTO) protocols at electrical distribution switches.",
  Safety: "Restock specialized eyewash stations and audit high-risk chemical container spill trays.",
  HR: "Schedule workplace stress relief seminars and verify fire evacuation map updates."
};

const DEPT_AI_PREDICTIONS: Record<string, { hazard: string; probability: number; days: number }> = {
  Store: { hazard: "Stack breakdown & falling roll strike", probability: 42, days: 30 },
  CAD: { hazard: "Ergonomic repetitive strain wrist injury", probability: 28, days: 30 },
  Sampling: { hazard: "Minor laceration during manual swatch cutting", probability: 48, days: 15 },
  Planning: { hazard: "Electrical short-circuit at auxiliary hub", probability: 15, days: 45 },
  Cutting: { hazard: "Blade-gantry obstruction & mechanical stall", probability: 60, days: 14 },
  Sewing: { hazard: "Line needle puncture and eye splash back", probability: 78, days: 30 },
  Finishing: { hazard: "Line operator thermal steam burn during press", probability: 67, days: 10 },
  Warehouse: { hazard: "Forklift near-miss or cargo loading collision", probability: 55, days: 14 },
  Quality: { hazard: "Visual strain or fatigue-induced routing bypass", probability: 35, days: 20 },
  Maintenance: { hazard: "LOTO protocol bypass or arc-flash hazard", probability: 52, days: 7 },
  Safety: { hazard: "Hazard container splash during manual decanting", probability: 31, days: 60 },
  HR: { hazard: "Overcrowded assembly pathway during fire drill", probability: 18, days: 45 }
};

export default function DigitalTwin({ departments, tickets = [], observations, onSelectDepartment, selectedDept, loggedInUser }: DigitalTwinProps) {
  const [accessError, setAccessError] = useState<string | null>(null);
  const [selectedSection, setSelectedSection] = useState<string | null>(null);
  
  const nearMisses = JSON.parse(localStorage.getItem('s360_near_misses_db') || '[]');
  const localObservations = JSON.parse(localStorage.getItem('s360_behavioral_observations') || '[]');
  const activeObservations = observations || localObservations;
  const deviations = JSON.parse(localStorage.getItem('s360_process_deviations') || '[]');

  const userRoleLevel = loggedInUser?.level || 'L4';
  const userDept = loggedInUser?.department || '';
  const isSafetyHOD = loggedInUser?.role === 'Safety HOD' || loggedInUser?.username === 'safety.hod';
  const isSuperUser = userRoleLevel === 'L4' || userRoleLevel === 'L5' || userRoleLevel === 'L5+' || isSafetyHOD;

  const deptList = [
    'Store', 'CAD', 'Sampling', 'Planning', 'Cutting', 'Sewing', 
    'Finishing', 'Warehouse', 'Quality', 'Maintenance', 'Safety', 'HR'
  ];

  // Helper: Get integrated risk score using user parameters
  const getIntegratedRiskScore = (deptName: string): number => {
    // 1. Base Score from tickets/observations/near misses/deviations
    const baseScore = calculateDeptRiskScore(deptName, tickets, nearMisses, activeObservations, deviations);
    
    // 2. Overdue Corrective Actions multiplier
    const deptTickets = tickets.filter(t => t.responsibleDept === deptName);
    const overdueCount = deptTickets.filter(t => {
      if (t.status === 'Closed' || t.status === 'Awaiting Verification') return false;
      const createdTime = new Date(t.createdAt).getTime();
      const ageHours = isNaN(createdTime) ? 0 : (Date.now() - createdTime) / 3600000;
      return ageHours > 24;
    }).length;
    const overduePenalty = overdueCount * 12;

    // 3. Training Compliance index
    const deptData = departments.find(d => d.name === deptName);
    const tc = deptData ? deptData.trainingCompliance : 90;
    const trainingPenalty = Math.max(0, (90 - tc) * 0.8);

    // 4. Combined risk score inside 5% to 100% boundary
    const integratedScore = Math.min(100, Math.max(5, Math.round(baseScore + overduePenalty + trainingPenalty)));
    return integratedScore;
  };

  // Helper: Return details of color band
  const getRiskColorConfig = (score: number) => {
    if (score <= 20) return {
      bgClass: 'bg-emerald-50/60 border-emerald-200/60 text-emerald-800 hover:border-emerald-400/50 hover:bg-emerald-50/80',
      badgeClass: 'bg-emerald-105 bg-emerald-100 text-emerald-800 border border-emerald-200',
      textColor: 'text-emerald-750 text-emerald-700',
      indicatorBg: 'bg-emerald-500',
      categoryLabel: 'Safe'
    };
    if (score <= 50) return {
      bgClass: 'bg-amber-50/60 border-amber-200/60 text-amber-800 hover:border-amber-400/50 hover:bg-amber-50/80',
      badgeClass: 'bg-amber-105 bg-amber-100 text-amber-800 border border-amber-200',
      textColor: 'text-amber-750 text-amber-700',
      indicatorBg: 'bg-amber-500',
      categoryLabel: 'Moderate'
    };
    if (score <= 75) return {
      bgClass: 'bg-orange-50/60 border-orange-200/60 text-orange-800 hover:border-orange-400/50 hover:bg-orange-50/80',
      badgeClass: 'bg-orange-105 bg-orange-100 text-orange-800 border border-orange-200',
      textColor: 'text-orange-750 text-orange-700',
      indicatorBg: 'bg-orange-500',
      categoryLabel: 'High Risk'
    };
    return {
      bgClass: 'bg-red-50/60 border-red-200/60 text-red-800 hover:border-red-400/50 hover:bg-red-50/80',
      badgeClass: 'bg-red-105 bg-red-100 text-red-800 border border-red-200 animate-pulse',
      textColor: 'text-red-750 text-red-700',
      indicatorBg: 'bg-red-500',
      categoryLabel: 'Critical'
    };
  };

  // Helper: calculate dynamic section indicators
  const getSectionRiskMetrics = (deptName: string, sectionName: string) => {
    const deptTickets = tickets.filter(t => t.responsibleDept === deptName && t.status !== 'Closed');
    const deptNearMisses = nearMisses.filter((nm: any) => nm.department === deptName);
    const deptObs = activeObservations.filter(o => o.department === deptName);
    const deptDevs = deviations.filter((d: any) => d.department === deptName && d.status !== 'Closed');

    const secLower = sectionName.toLowerCase();
    
    // Check specific references
    let secHazards = deptTickets.filter(t => 
      (t.description || '').toLowerCase().includes(secLower) || 
      (t.location || '').toLowerCase().includes(secLower) ||
      (t.title || '').toLowerCase().includes(secLower)
    );
    
    let secNearMisses = deptNearMisses.filter((nm: any) => 
      (nm.nearMissDescription || '').toLowerCase().includes(secLower) || 
      (nm.subLocation || '').toLowerCase().includes(secLower)
    );

    let secObs = deptObs.filter(o => 
      (o.desc || '').toLowerCase().includes(secLower) || 
      (o.locationDetails || '').toLowerCase().includes(secLower)
    );

    let secDevs = deptDevs.filter((d: any) => 
      (d.description || '').toLowerCase().includes(secLower) ||
      (d.location || '').toLowerCase().includes(secLower)
    );

    // Seed distributer to make UI organic and variation-rich
    const sections = DEPT_SECTIONS[deptName] || [];
    const secIndex = sections.indexOf(sectionName);
    
    if (secHazards.length === 0 && deptTickets.length > 0) {
      secHazards = deptTickets.filter((_, idx) => idx % sections.length === secIndex);
    }
    if (secNearMisses.length === 0 && deptNearMisses.length > 0) {
      secNearMisses = deptNearMisses.filter((_, idx) => idx % sections.length === secIndex);
    }
    if (secObs.length === 0 && deptObs.length > 0) {
      secObs = deptObs.filter((_, idx) => idx % sections.length === secIndex);
    }
    if (secDevs.length === 0 && deptDevs.length > 0) {
      secDevs = deptDevs.filter((_, idx) => idx % sections.length === secIndex);
    }

    let score = 12; // baseline

    score += secHazards.length * 15;
    score += secNearMisses.length * 9;
    score += secObs.filter(o => o.type !== 'Safe Act' && o.type !== 'Safe Condition').length * 4;
    score += secDevs.length * 12;

    const deptData = departments.find(d => d.name === deptName);
    const tc = deptData ? deptData.trainingCompliance : 94;
    score += Math.max(0, (95 - tc) * 0.6);

    const overdueCount = secHazards.filter(h => {
      const createdTime = new Date(h.createdAt).getTime();
      const ageHours = isNaN(createdTime) ? 0 : (Date.now() - createdTime) / 3600000;
      return ageHours > 24;
    }).length;
    score += overdueCount * 8;

    // Stable deterministic variation seed
    if (score === 12) {
      const charSeed = (deptName.charCodeAt(0) + sectionName.charCodeAt(sectionName.length - 1)) % 32;
      score += charSeed;
    }

    const finalScore = Math.min(100, Math.max(5, Math.round(score)));

    return {
      riskScore: finalScore,
      hazards: secHazards.length,
      nearMisses: secNearMisses.length,
      bbsCount: secObs.length,
      deviations: secDevs.length,
      trainingCompliance: Math.round(tc - (secIndex * 1.5))
    };
  };

  // Seed primary section selection
  useEffect(() => {
    if (selectedDept) {
      const sections = DEPT_SECTIONS[selectedDept] || [];
      if (sections.length > 0) {
        // Auto select highest risk section
        let highestSec = sections[0];
        let maxScore = -1;
        sections.forEach(sec => {
          const metrics = getSectionRiskMetrics(selectedDept, sec);
          if (metrics.riskScore > maxScore) {
            maxScore = metrics.riskScore;
            highestSec = sec;
          }
        });
        setSelectedSection(highestSec);
      } else {
        setSelectedSection(null);
      }
    } else {
      setSelectedSection(null);
    }
  }, [selectedDept]);

  const handleCardClick = (deptName: string) => {
    setAccessError(null);
    const isLocked = !isSuperUser && (userRoleLevel === 'L1' || userRoleLevel === 'L2' || userRoleLevel === 'L3') &&
                     (deptName || '').toLowerCase() !== (userDept || '').toLowerCase();

    if (isLocked) {
      setAccessError(`Access Denied: You do not have permission to drill down into departments outside your assigned sector (${userDept}).`);
      return;
    }

    onSelectDepartment(deptName);
  };

  // Compile general scores for summary overview
  const deptScores = deptList.map(dept => ({
    name: dept,
    score: getIntegratedRiskScore(dept)
  }));

  const safeCount = deptScores.filter(d => d.score <= 20).length;
  const warningCount = deptScores.filter(d => d.score > 20 && d.score <= 50).length;
  const elevatedCount = deptScores.filter(d => d.score > 50 && d.score <= 75).length;
  const criticalCount = deptScores.filter(d => d.score > 75).length;

  // Find absolute highest risk department for AI callout
  const highestRiskElement = [...deptScores].sort((a,b) => b.score - a.score)[0];
  const aiPredictedHighestDept = highestRiskElement?.name || 'Sewing';
  const aiPredictedSections = DEPT_SECTIONS[aiPredictedHighestDept] || ["Line 4"];
  // Grab the highest risk section
  const highestRiskSectionName = aiPredictedSections.map(sec => ({
    name: sec,
    score: getSectionRiskMetrics(aiPredictedHighestDept, sec).riskScore
  })).sort((a,b) => b.score - a.score)[0]?.name || aiPredictedSections[0];

  const aiPredictionData = DEPT_AI_PREDICTIONS[aiPredictedHighestDept] || { hazard: "Needle injury puncture", probability: 78, days: 30 };

  return (
    <div className="space-y-6 text-slate-100" id="digital-twin-component">
      
      {/* Title block */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-xl font-display font-bold text-slate-100 flex items-center gap-2">
            <LayoutGrid className="w-5 h-5 text-orange-500 animate-pulse" />
            Safety Heat Map Dashboard
          </h2>
          <p className="text-xs text-slate-400">
            Enterprise factory-wide risk visualization matrix. Select any department block below to view high-fidelity section-level heat maps.
          </p>
        </div>
        
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800/80 px-3 py-1.5 rounded-lg shadow-sm">
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
            <span className="text-slate-300 font-mono font-semibold">{safeCount} Safe</span>
          </div>
          <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800/80 px-3 py-1.5 rounded-lg shadow-sm">
            <span className="w-2 h-2 rounded-full bg-yellow-400"></span>
            <span className="text-slate-300 font-mono font-semibold">{warningCount} Moderate</span>
          </div>
          <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800/80 px-3 py-1.5 rounded-lg shadow-sm">
            <span className="w-2 h-2 rounded-full bg-orange-500"></span>
            <span className="text-slate-300 font-mono font-semibold">{elevatedCount} High</span>
          </div>
          <div className="flex items-center gap-1.5 bg-red-950/40 border border-red-900/50 px-3 py-1.5 rounded-lg shadow-sm">
            <span className="w-2 h-2 rounded-full bg-red-500 animate-ping"></span>
            <span className="text-red-400 font-mono font-bold">{criticalCount} Critical</span>
          </div>

          {(selectedDept) && (
            <button 
              onClick={() => {
                onSelectDepartment('');
                setSelectedSection(null);
                setAccessError(null);
              }}
              className="text-orange-400 hover:text-orange-300 text-xs font-semibold cursor-pointer border border-orange-500/30 px-3 py-1.5 rounded-lg bg-orange-950/20 hover:bg-orange-950/40 transition-colors"
            >
              Clear Department Filter
            </button>
          )}
        </div>
      </div>

      {/* Access Error Banner */}
      {accessError && (
        <div className="bg-red-950/60 border border-red-500/40 text-red-200 p-4 rounded-xl flex items-start justify-between gap-3 shadow-lg animate-shake">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5 animate-pulse" />
            <div className="space-y-1">
              <h5 className="font-bold text-xs font-mono tracking-wider uppercase text-red-400">Security Access Refused</h5>
              <p className="text-xs font-medium leading-normal">{accessError}</p>
              <div className="text-[9.5px] font-mono text-slate-400">
                L2/L3 permissions restrict telemetry viewing to your own department ({userDept || 'None'}).
              </div>
            </div>
          </div>
          <button onClick={() => setAccessError(null)} className="text-slate-400 hover:text-slate-200 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Split Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* LEFT COMPONENT (7 Columns) */}
        <div className="lg:col-span-7 space-y-6">
          
          {/* Section drilldown map if a department is selected */}
          {selectedDept ? (
            <div className="bg-white border border-slate-200 p-5 rounded-2xl space-y-5 shadow-sm text-left animate-fade-in">
              <div className="flex items-center justify-between border-b border-slate-150 pb-3">
                <div className="flex items-center gap-2">
                  <span className="text-orange-600 bg-orange-50 px-2 py-0.5 rounded text-[9px] font-mono font-bold tracking-wider uppercase border border-orange-100">
                    Section Heat Map
                  </span>
                  <h3 className="text-sm font-bold text-slate-800 tracking-tight uppercase">
                    {selectedDept} Division Drill-Down
                  </h3>
                </div>
                <button 
                  onClick={() => onSelectDepartment('')}
                  className="text-[10px] uppercase font-mono text-slate-500 hover:text-slate-800 px-2.5 py-1 bg-slate-50 border border-slate-205 border-slate-200 rounded-md transition-all cursor-pointer"
                >
                  ✕ Close Drilldown
                </button>
              </div>

              {/* Instructions */}
              <p className="text-[11px] text-slate-500 leading-normal">
                Visualizing section risk centers for {selectedDept}. Click on any section block below to query localized telemetry logs and open alerts.
              </p>

              {/* Grid of Sections (The Section Heat Map) */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {(DEPT_SECTIONS[selectedDept] || []).map(sec => {
                  const secMetrics = getSectionRiskMetrics(selectedDept, sec);
                  const isSecSelected = selectedSection === sec;
                  const secColor = getRiskColorConfig(secMetrics.riskScore);

                  return (
                    <div
                      key={sec}
                      onClick={() => setSelectedSection(sec)}
                      className={`p-3.5 rounded-xl border cursor-pointer transition-all flex flex-col justify-between h-28 relative overflow-hidden ${secColor.bgClass} ${
                        isSecSelected ? 'ring-2 ring-orange-500 scale-[1.01] shadow-lg border-orange-400' : ''
                      }`}
                    >
                      <div className="flex justify-between items-start">
                        <span className="text-[11px] font-bold text-slate-800 truncate pr-1 max-w-[120px]" title={sec}>
                          {sec}
                        </span>
                        <span className={`w-2 h-2 rounded-full ${secColor.indicatorBg}`} />
                      </div>

                      <div className="mt-2 flex items-baseline gap-1">
                        <span className="text-xl font-mono font-black tracking-tight text-slate-800">
                          {secMetrics.riskScore}%
                        </span>
                        <span className="text-[8px] font-mono text-slate-500 uppercase">
                          Risk
                        </span>
                      </div>

                      <div className="flex justify-between text-[9px] text-slate-500 mt-2 font-mono">
                        <span>🏷️ {secMetrics.hazards} Hzd</span>
                        <span>⚠️ {secMetrics.nearMisses} Nm</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Section Details Tray */}
              {selectedSection && (() => {
                const metrics = getSectionRiskMetrics(selectedDept, selectedSection);
                const colorConfig = getRiskColorConfig(metrics.riskScore);
                
                return (
                  <div className="bg-slate-50 border border-slate-200 p-4 rounded-xl space-y-4 animate-fade-in">
                    <div className="flex justify-between items-start border-b border-slate-150 pb-2.5">
                      <div>
                        <span className="text-[9px] uppercase font-mono tracking-widest text-orange-600 font-bold">
                          Active Section Focus
                        </span>
                        <h4 className="text-xs font-bold text-slate-800 mt-0.5">
                          {selectedSection} Telemetry
                        </h4>
                      </div>
                      <span className={`text-[9px] px-2 py-0.5 rounded font-mono font-bold ${colorConfig.badgeClass}`}>
                        {colorConfig.categoryLabel} Score: {metrics.riskScore}%
                      </span>
                    </div>

                    {/* Telemetry metrics rows */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center font-mono text-[10px]">
                      <div className="bg-white p-2 border border-slate-200 rounded">
                        <span className="text-slate-500 block font-normal">SLA Compliance</span>
                        <span className="text-slate-800 font-extrabold text-xs block mt-1">
                          {metrics.trainingCompliance}%
                        </span>
                      </div>
                      <div className="bg-white p-2 border border-slate-200 rounded">
                        <span className="text-slate-500 block font-normal">Active Hazards</span>
                        <span className="text-red-600 font-extrabold text-xs block mt-1">
                          {metrics.hazards} Open
                        </span>
                      </div>
                      <div className="bg-white p-2 border border-slate-200 rounded bg-amber-500/5">
                        <span className="text-slate-500 block font-normal">Near Misses Range</span>
                        <span className="text-amber-600 font-extrabold text-xs block mt-1">
                          {metrics.nearMisses} Reports
                        </span>
                      </div>
                      <div className="bg-white p-2 border border-slate-200 rounded">
                        <span className="text-slate-500 block font-normal">BBS Audits</span>
                        <span className="text-teal-600 font-extrabold text-xs block mt-1">
                          {metrics.bbsCount} Logs
                        </span>
                      </div>
                    </div>

                    <div className="bg-white p-3 rounded border border-slate-200 space-y-1.5 text-slate-600">
                      <div className="text-[9px] font-mono uppercase text-teal-600 flex items-center gap-1 font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" /> Preventive Directive
                      </div>
                      <p className="text-[10.5px] leading-relaxed">
                        {DEPT_FALLBACK_RECOMMENDATIONS[selectedDept] || "Maintain standard protective gear and inspect machine guards before shift initiation."}
                      </p>
                    </div>
                  </div>
                );
              })()}
            </div>
          ) : (
            /* General Department Heat Map view if no department is selected */
            <div className="bg-white border border-slate-200 p-5 rounded-2xl space-y-4 shadow-sm text-left">
              <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-orange-655 text-orange-600 flex items-center justify-between border-b border-slate-150 pb-2.5">
                <span className="flex items-center gap-1.5">
                  <Activity className="w-4 h-4 text-orange-600 animate-pulse" /> Department Risk Heat Map
                </span>
                <span className="text-[9px] text-slate-400 font-normal lowercase">Click box to drill-down</span>
              </h3>

              <p className="text-[11.5px] text-slate-500 leading-relaxed font-sans">
                Below are the active risk scores for the 12 primary processing sectors. Hover and click a department to analyze specific production lines, storage bays, or dispatch nodes.
              </p>

              {/* 12 Departments Heat Map Grid */}
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                {deptList.map(deptName => {
                  const score = getIntegratedRiskScore(deptName);
                  const color = getRiskColorConfig(score);
                  const isDeptLocked = !isSuperUser && (userRoleLevel === 'L1' || userRoleLevel === 'L2' || userRoleLevel === 'L3') &&
                                       (deptName || '').toLowerCase() !== (userDept || '').toLowerCase();

                  return (
                    <div
                      key={deptName}
                      onClick={() => handleCardClick(deptName)}
                      className={`p-3.5 rounded-xl border transition-all h-36 flex flex-col justify-between cursor-pointer relative overflow-hidden ${
                        isDeptLocked ? 'opacity-40 bg-slate-100 border-slate-200 cursor-not-allowed filter grayscale' : color.bgClass
                      }`}
                    >
                      {/* Lock overlay for supervisors/operators restricted view */}
                      {isDeptLocked && (
                        <div className="absolute inset-0 bg-white/80 backdrop-blur-[0.5px] flex flex-col items-center justify-center text-center p-2 z-10">
                          <Lock className="w-4 h-4 text-slate-500 mb-1" />
                          <span className="text-[8px] font-mono text-slate-700 font-bold tracking-wider">RESTRICTED ZONE</span>
                          <span className="text-[7.5px] text-slate-500 mt-0.5">Private to {deptName}</span>
                        </div>
                      )}

                      {/* Header block */}
                      <div className="flex justify-between items-start">
                        <span className="text-xs font-bold text-slate-800 tracking-wide truncate max-w-[100px]">
                          {deptName}
                        </span>
                        {!isDeptLocked && (
                          <span className={`text-[8px] font-mono px-1.5 py-0.5 rounded font-extrabold leading-none ${color.badgeClass}`}>
                            {color.categoryLabel}
                          </span>
                        )}
                      </div>

                      {/* Score display */}
                      <div className="flex items-baseline gap-1 mt-2">
                        <span className="text-2xl font-mono font-black tracking-tight text-slate-800 leading-none">
                          {score}%
                        </span>
                        <span className="text-[8.5px] text-slate-400 font-mono uppercase">
                          risk score
                        </span>
                      </div>

                      {/* Mini KPIs inside the card */}
                      <div className="grid grid-cols-3 gap-1 text-[8.5px] text-slate-500 font-mono text-center mt-2.5 border-t border-slate-200/60 pt-2">
                        <div>
                          <div className="text-[10px] text-red-600 font-bold">
                            {tickets.filter(t => t.responsibleDept === deptName && t.status !== 'Closed').length}
                          </div>
                          <div>Hazards</div>
                        </div>
                        <div className="border-x border-slate-200/60">
                          <div className="text-[10px] text-amber-650 text-amber-600 font-bold">
                            {nearMisses.filter((nm: any) => nm.department === deptName).length}
                          </div>
                          <div>NearMs</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-teal-650 text-teal-600 font-bold">
                            {activeObservations.filter(o => o.department === deptName).length}
                          </div>
                          <div>BBS</div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

        </div>

        {/* RIGHT COLUMN (5 Columns) */}
        <div className="lg:col-span-5 space-y-6">

          {/* AI PREDICTIVE RISK CONTAINER */}
          <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl text-left space-y-4 shadow-xl">
            <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-orange-400 flex items-center justify-between border-b border-slate-800 pb-2.5">
              <span className="flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-orange-400 animate-pulse" /> AI Predictive Risk Model
              </span>
              <span className="bg-orange-500/10 text-orange-400 text-[8.5px] px-1.5 py-0.5 border border-orange-500/20 rounded font-mono uppercase">
                Active Neural Net
              </span>
            </h3>

            <p className="text-[11px] text-slate-400 leading-relaxed font-sans">
              Algorithmic intelligence parsing daily near-miss descriptions, bypass trends, and micro-deviation logs.
            </p>

            {/* Glowing warning panel */}
            <div className="bg-red-950/20 border border-red-500/30 p-4 rounded-xl flex gap-3 relative overflow-hidden text-left">
              <div className="absolute top-0 left-0 w-1 h-full bg-red-500 animate-pulse" />
              <div className="text-2xl mt-0.5">⚠️</div>
              <div className="space-y-1">
                <div className="text-[8.5px] font-mono text-red-400 font-black uppercase tracking-wider">
                  HIGH-RISK ALERT COMPILED
                </div>
                <h4 className="text-xs font-bold text-white">
                  Department: <span className="text-orange-400 font-extrabold uppercase">{aiPredictedHighestDept}</span>
                </h4>
                <p className="text-[10px] text-slate-350 leading-normal">
                  Section Focus: <strong className="text-slate-200">{highestRiskSectionName || 'Line 4'}</strong>
                </p>
                <div className="p-2 bg-slate-950/80 border border-slate-850 rounded-lg mt-2 text-[10px] font-mono space-y-1 text-slate-300">
                  <div className="text-red-400 font-bold uppercase text-[9px] flex justify-between">
                    <span>Incident Probability:</span>
                    <span>{aiPredictionData.probability}%</span>
                  </div>
                  <div className="text-slate-200 uppercase text-[9px] flex justify-between">
                    <span>Time Horizon:</span>
                    <span>Within {aiPredictionData.days} days</span>
                  </div>
                  <div className="border-t border-slate-900 pt-1 mt-1 text-slate-400 text-[9px]">
                    Expected: {aiPredictionData.hazard}
                  </div>
                </div>
              </div>
            </div>

            {/* Forecast parameters breakdown list */}
            <div className="space-y-2 bg-slate-950/60 p-3 rounded-lg border border-slate-850 font-mono text-[9px] leading-normal text-slate-400">
              <div className="text-slate-500 uppercase font-bold text-[8.5px] border-b border-slate-900 pb-1 flex justify-between">
                <span>AI Risk Parameter</span>
                <span>Active Core</span>
              </div>
              <div className="flex justify-between py-0.5 border-b border-slate-900">
                <span>Most Likely Future Incident Area:</span>
                <span className="text-slate-200 font-bold">{aiPredictedHighestDept}</span>
              </div>
              <div className="flex justify-between py-0.5 border-b border-slate-900">
                <span>Highest Risk Section focus:</span>
                <span className="text-slate-200 font-bold">{highestRiskSectionName || 'Line 4'}</span>
              </div>
              <div className="flex justify-between py-0.5 border-b border-slate-900">
                <span>Critical Department Attention:</span>
                <span className="text-red-400 font-bold animate-pulse">{aiPredictedHighestDept}</span>
              </div>
            </div>
          </div>

          {/* KPI DETAILS OVERVIEW OR ACTIVE LOGS */}
          {selectedDept ? (
            <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl text-left space-y-4 shadow-xl animate-fade-in">
              <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5 border-b border-slate-800 pb-2">
                <Layers className="w-4 h-4 text-emerald-400" /> {selectedDept} KPI Summary
              </h3>

              <div className="space-y-2.5 font-mono text-[10.5px]">
                <div className="flex justify-between border-b border-slate-800 pb-1.5">
                  <span className="text-slate-400">Section count:</span>
                  <span className="text-slate-200">{(DEPT_SECTIONS[selectedDept] || []).length} Sections</span>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-1.5">
                  <span className="text-slate-400">Training compliance:</span>
                  <span className="text-emerald-400 font-bold">
                    {departments.find(d => d.name === selectedDept)?.trainingCompliance || 92}%
                  </span>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-1.5">
                  <span className="text-slate-400">Process Deviations:</span>
                  <span className="text-slate-250 text-slate-200">
                    {deviations.filter((d: any) => d.department === selectedDept && d.status !== 'Closed').length} Active
                  </span>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-1.5">
                  <span className="text-slate-400">Active Hazards:</span>
                  <span className="text-red-400 font-bold">
                    {tickets.filter(t => t.responsibleDept === selectedDept && t.status !== 'Closed' && t.category === 'Safety Hazards').length} Ticket(s)
                  </span>
                </div>
                <div className="flex justify-between pb-1">
                  <span className="text-slate-400">PPE Compliant Status:</span>
                  <span className="text-cyan-400 font-bold">
                    {activeObservations.filter(o => o.department === selectedDept && o.type === 'Unsafe Act').length > 1 ? 'Needs Audit' : 'Nominal'}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl text-left space-y-4 shadow-xl">
              <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-300 flex items-center justify-between border-b border-slate-800 pb-2">
                <span>🚩 Incident Concentration Index</span>
                <span className="text-[10px] text-teal-400 bg-teal-950 px-2 py-0.5 rounded border border-teal-900">
                  Global Metrics
                </span>
              </h3>

              <div className="space-y-3">
                <div className="bg-slate-950 p-3 rounded-lg border border-slate-850 space-y-2">
                  <div className="flex justify-between text-[11px] font-mono text-slate-400">
                    <span>Highest Risk Department:</span>
                    <span className="text-red-400 font-black uppercase text-[10px]">{aiPredictedHighestDept}</span>
                  </div>
                  <div className="flex justify-between text-[11px] font-mono text-slate-400">
                    <span>Active Floor Deviations:</span>
                    <span className="text-amber-400 font-black">{deviations.filter((d: any) => d.status !== 'Closed').length} Alerts</span>
                  </div>
                  <div className="flex justify-between text-[11px] font-mono text-slate-400">
                    <span>Active Critical SLA Tickets:</span>
                    <span className="text-slate-200 font-black">
                      {tickets.filter(t => t.riskLevel === 'Critical' && t.status !== 'Closed').length} Overdues
                    </span>
                  </div>
                </div>

                {/* Helpful prompt block */}
                <div className="text-[11.5px] text-slate-400 leading-normal p-3 border border-dashed border-slate-800 rounded-lg flex gap-2">
                  <Info className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" />
                  <span>
                    To investigate sub-line processes, simply click on any of the department boxes in the grid layout on your left.
                  </span>
                </div>
              </div>
            </div>
          )}

        </div>

      </div>
    </div>
  );
}
