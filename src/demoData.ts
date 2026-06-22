/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Department, Ticket, EmployeeSafetyPassport, BehavioralObservation, TrainingCourse, PredictiveTrend } from './types';

export const INITIAL_DEPARTMENTS_DATA: Department[] = [
  { name: 'Store', status: 'Green', openTickets: 0, openHazards: 0, openMaintenance: 0, riskScore: 12, trainingCompliance: 94, ppeViolations: 0 },
  { name: 'CAD', status: 'Green', openTickets: 0, openHazards: 0, openMaintenance: 0, riskScore: 8, trainingCompliance: 100, ppeViolations: 0 },
  { name: 'Sampling', status: 'Green', openTickets: 1, openHazards: 1, openMaintenance: 0, riskScore: 18, trainingCompliance: 92, ppeViolations: 1 },
  { name: 'Cutting', status: 'Yellow', openTickets: 2, openHazards: 1, openMaintenance: 1, riskScore: 35, trainingCompliance: 88, ppeViolations: 2 },
  { name: 'Sewing', status: 'Red', openTickets: 5, openHazards: 2, openMaintenance: 3, riskScore: 84, trainingCompliance: 76, ppeViolations: 8 },
  { name: 'Embroidery', status: 'Green', openTickets: 1, openHazards: 0, openMaintenance: 1, riskScore: 15, trainingCompliance: 90, ppeViolations: 0 },
  { name: 'Finishing', status: 'Orange', openTickets: 3, openHazards: 1, openMaintenance: 2, riskScore: 58, trainingCompliance: 82, ppeViolations: 3 },
  { name: 'Refinishing', status: 'Yellow', openTickets: 1, openHazards: 0, openMaintenance: 1, riskScore: 28, trainingCompliance: 85, ppeViolations: 1 },
  { name: 'Warehouse', status: 'Orange', openTickets: 3, openHazards: 2, openMaintenance: 1, riskScore: 62, trainingCompliance: 80, ppeViolations: 4 },
  { name: 'Industrial Engineering (IE)', status: 'Green', openTickets: 0, openHazards: 0, openMaintenance: 0, riskScore: 5, trainingCompliance: 96, ppeViolations: 0 },
  { name: 'Quality', status: 'Yellow', openTickets: 2, openHazards: 0, openMaintenance: 1, riskScore: 22, trainingCompliance: 90, ppeViolations: 1 },
  { name: 'Operational Excellence', status: 'Green', openTickets: 0, openHazards: 0, openMaintenance: 0, riskScore: 10, trainingCompliance: 95, ppeViolations: 0 },
  { name: 'Safety', status: 'Green', openTickets: 0, openHazards: 0, openMaintenance: 0, riskScore: 4, trainingCompliance: 100, ppeViolations: 0 },
  { name: 'Maintenance', status: 'Green', openTickets: 1, openHazards: 0, openMaintenance: 1, riskScore: 15, trainingCompliance: 98, ppeViolations: 1 },
  { name: 'HR', status: 'Green', openTickets: 0, openHazards: 0, openMaintenance: 0, riskScore: 5, trainingCompliance: 95, ppeViolations: 0 },
  { name: 'Planning', status: 'Green', openTickets: 0, openHazards: 0, openMaintenance: 0, riskScore: 10, trainingCompliance: 92, ppeViolations: 0 }
];

export interface DemoHazardItem {
  id: string;
  name: string;
  category: 'Safety Hazards' | 'Maintenance Requests' | 'Quality Issues' | 'Facility Issues';
  type: string;
  imageUrl: string; 
  description: string;
  preAnalyzed: {
    title: string;
    level: 'Low' | 'Moderate' | 'High' | 'Critical';
    score: number;
    responsible: string;
    rootCause: string;
    corrective: string;
    preventive: string;
    sla: number;
    owner: string;
  };
}

export const DEMO_HAZARD_LIBRARY: DemoHazardItem[] = [
  {
    id: 'demo-0',
    name: 'Boxes outside yellow line',
    category: 'Safety Hazards',
    type: 'Unsafe Stacking',
    imageUrl: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=600&q=80',
    description: 'Boxes placed outside yellow marking line in Sewing Department.',
    preAnalyzed: {
      title: 'Housekeeping and safety violation detected. Materials stored beyond designated yellow boundary.',
      level: 'Moderate',
      score: 35,
      responsible: 'Sewing',
      rootCause: 'Lack of active floor inspection during peak operations resulting in fabric material boxes overflowing yellow walkway markings.',
      corrective: 'Immediately move and stack the material boxes behind the designated yellow lines to secure walkway clearance.',
      preventive: 'Re-train sewing staff on yellow boundary markings and implement daily supervisor aisle audits.',
      sla: 24,
      owner: 'Sewing Supervisor'
    }
  },
  {
    id: 'demo-1',
    name: 'Items Beyond Yellow Line',
    category: 'Safety Hazards',
    type: 'Unsafe Stacking',
    imageUrl: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=600&q=80',
    description: 'Cartons and fabric rolls left protruding past the safety walkway markers into primary transit lanes.',
    preAnalyzed: {
      title: ' walkway obstruction - cargo beyond safety line boundary',
      level: 'Moderate',
      score: 35,
      responsible: 'Warehouse',
      rootCause: 'Lack of designated holding zones during high-throughput logistics shifts and neglect of walkway clearance rules.',
      corrective: 'Immediately relocate all cartons and pallets back within the yellow storage markers.',
      preventive: 'Implement floor-manager daily zoning sweeps and floor painting refresh every 6 months.',
      sla: 24,
      owner: 'Warehouse Supervisor'
    }
  },
  {
    id: 'demo-2',
    name: 'Oil Spill',
    category: 'Safety Hazards',
    type: 'Oil Spill',
    imageUrl: 'https://images.unsplash.com/photo-1616401784845-180882ba9ba8?auto=format&fit=crop&w=600&q=80',
    description: 'Puddle of hydraulic machine lubricating oil gathered under a sewing line station, raising slip risks.',
    preAnalyzed: {
      title: 'Machinery lubricating oil leakage on high-traffic floor',
      level: 'High',
      score: 68,
      responsible: 'Maintenance',
      rootCause: 'Failed gasket seal on lockstitch head motor leaking pressure fluid onto structural flooring.',
      corrective: 'Deploy dry-absorption granules, clean area with industrial degreaser, and cordon off area.',
      preventive: 'Fit catch-pans underneath high-speed sewing machines and include oil seals in PM checks.',
      sla: 8,
      owner: 'Maintenance Supervisor'
    }
  },
  {
    id: 'demo-3',
    name: 'Blocked Fire Exit',
    category: 'Safety Hazards',
    type: 'Blocked Fire Exit',
    imageUrl: 'https://images.unsplash.com/photo-1506012787146-f92b2d7d6d96?auto=format&fit=crop&w=600&q=80',
    description: 'Scrap bins, discarded cardboard, and sorting carts blocking the main emergency exit door in finishing area.',
    preAnalyzed: {
      title: 'Disposal bins blocking major critical assembly exit route',
      level: 'Critical',
      score: 95,
      responsible: 'Finishing',
      rootCause: 'Failure to enforce exit corridor boundaries, letting cleaning crews dump bins inappropriately.',
      corrective: 'Immediately clear all dumpsters, bins, and physical materials from the emergency exit pathway.',
      preventive: 'Install mechanical fire alarm floor bars on exit pathways and implement shift-wise physical block audits.',
      sla: 1, // immediate
      owner: 'Finishing Supervisor'
    }
  },
  {
    id: 'demo-4',
    name: 'Missing Machine Guard',
    category: 'Safety Hazards',
    type: 'Machine Guard Missing',
    imageUrl: 'https://images.unsplash.com/photo-1504917595217-d4dc5ebe6122?auto=format&fit=crop&w=600&q=80',
    description: 'Belt drive safety enclosure on manual cutting band knife left detached after recent needle belt replacement.',
    preAnalyzed: {
      title: 'Cutting band knife fly-pulley operating without protective housing',
      level: 'High',
      score: 75,
      responsible: 'Cutting',
      rootCause: 'Operator forgot to screw back the protective shield after emergency blade adjustment.',
      corrective: 'Tag-out the cutting platform, place warning note, and remount the safety composite shield cover.',
      preventive: 'Install safety magnetic interlock switches that inhibit machine motor start if shield is open.',
      sla: 8,
      owner: 'Cutting Supervisor'
    }
  },
  {
    id: 'demo-5',
    name: 'Machine Breakdown',
    category: 'Maintenance Requests',
    type: 'Machine Breakdown',
    imageUrl: 'https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=600&q=80',
    description: 'Automatic bar-tacking computer sewing unit showing servo controller fault and failing to engage lock-cycle.',
    preAnalyzed: {
      title: 'Automated lockstitch bar-tack servo board signal error',
      level: 'Moderate',
      score: 42,
      responsible: 'Maintenance',
      rootCause: 'Sudden voltage fluctuation damaging the secondary power transistor of the inverter module.',
      corrective: 'Check circuit breakers, swap active controller mainboard unit with clean spares.',
      preventive: 'Install central electronic line stabilizer and fit surge protector units to high-tech digital machinery.',
      sla: 24,
      owner: 'Maintenance HOD'
    }
  },
  {
    id: 'demo-6',
    name: 'Air Leakage',
    category: 'Maintenance Requests',
    type: 'Air Leakage',
    imageUrl: 'https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=600&q=80',
    description: 'Audible high-pressure pneumatic air escaping from loose quick-connect coupler in sewing line pneumatic lines.',
    preAnalyzed: {
      title: 'Pneumatic manifold pressure release from broken quick coupler',
      level: 'Low',
      score: 18,
      responsible: 'Maintenance',
      rootCause: 'Wear and tear degradation of internal nitrile sealing O-ring due to frequent tooling detachment.',
      corrective: 'Depressurize the local line valve, unscrew leaking coupler, and screw in a fresh brass quick-fitting.',
      preventive: 'Introduce soapy bubble leak audits every weekend shift and standardize heavy-duty steel couplings.',
      sla: 48,
      owner: 'Maintenance Supervisor'
    }
  },
  {
    id: 'demo-7',
    name: 'Exposed Electrical Wire',
    category: 'Safety Hazards',
    type: 'Exposed Electrical Wire',
    imageUrl: 'https://images.unsplash.com/photo-1473341304170-971dccb5ac1e?auto=format&fit=crop&w=600&q=80',
    description: 'Frayed primary insulation coating on main iron heater steam unit electrical umbilical cord, copper core bare.',
    preAnalyzed: {
      title: 'Frayed heater power cord exposing double phase high amp wiring',
      level: 'Critical',
      score: 90,
      responsible: 'Maintenance',
      rootCause: 'Repetitive mechanical dragging of heavy industrial irons over metal board railings leading to insulation failure.',
      corrective: 'Lockout-Tagout (LOTO) steam board instantly, cut power, and install professional heavy-jacket replacement cord.',
      preventive: 'Install overhead spring-tension wire counterweights to suspend heavy electrical cords above workspace plates.',
      sla: 1, // immediate
      owner: 'Safety Officer'
    }
  },
  {
    id: 'demo-8',
    name: 'Missing PPE',
    category: 'Safety Hazards',
    type: 'Missing PPE',
    imageUrl: 'https://images.unsplash.com/photo-1495539406879-3832013e894b?auto=format&fit=crop&w=600&q=80',
    description: 'Cutting room operator utilizing high-speed metal ribbon band knives without mounting the protective steel-mesh glove.',
    preAnalyzed: {
      title: 'Operators working metal band knives with unprotected fingers',
      level: 'High',
      score: 72,
      responsible: 'Cutting',
      rootCause: 'Lack of active safety training and supervisor override, claiming glove decreases cutting speed hand response.',
      corrective: 'Halt cutting block, supply premium-grade titanium-steel protective mesh gloves immediately.',
      preventive: 'Establish daily tool-box talks and mandatory peer PPE check-ins before blade ignition.',
      sla: 8,
      owner: 'Safety Team'
    }
  },
  {
    id: 'demo-9',
    name: 'Chemical Container Open',
    category: 'Safety Hazards',
    type: 'Chemical Leak',
    imageUrl: 'https://images.unsplash.com/photo-1579758629938-03607ccdbaba?auto=format&fit=crop&w=600&q=80',
    description: 'Solvent cleaner drum left unsealed in Refinishing washroom bay, releasing strong harmful VOC vapor.',
    preAnalyzed: {
      title: 'Open methyl ethyl ketone stain remover drum in washing bay',
      level: 'High',
      score: 60,
      responsible: 'Refinishing',
      rootCause: 'Operator used chemical stain remover and left bay in a hurry without locking chemical storage drum clasp.',
      corrective: 'Put on safety respirator, seal chemical drum with proper locking ring, and activate exhaust extraction fans.',
      preventive: 'Fit containers with self-sealing vacuum caps and establish secondary containment spills berms.',
      sla: 8,
      owner: 'Safety Officer'
    }
  },
  {
    id: 'demo-10',
    name: 'Unsafe Material Stacking',
    category: 'Safety Hazards',
    type: 'Unsafe Stacking',
    imageUrl: 'https://images.unsplash.com/photo-1587293852726-70cdb56c2866?auto=format&fit=crop&w=600&q=80',
    description: 'Cartons stacked over 4 meters high without structural pallets or support racking, leaning dangerously.',
    preAnalyzed: {
      title: 'Fabric cartons stacked beyond max overhead safety height threshold',
      level: 'High',
      score: 64,
      responsible: 'Warehouse',
      rootCause: 'Surge of seasonal grey-goods supply overload filling normal warehouse floor racks entirely.',
      corrective: 'Cordon off sector, use forklift to carefully downstack excess cartons and split stack weight safely.',
      preventive: 'Enforce a rigid rule of max 2.5 meters stack heights without rack barriers and purchase heavy duty racking frames.',
      sla: 8,
      owner: 'Warehouse HOD'
    }
  }
];

export const INITIAL_TICKETS: Ticket[] = [
  {
    id: 'TCK-2026-0001',
    title: 'Needle Cooling Motor Failure on Sewing Line B',
    category: 'Maintenance Requests',
    type: 'Machine Breakdown',
    image: 'https://images.unsplash.com/photo-1504917595217-d4dc5ebe6122?auto=format&fit=crop&w=600&q=80',
    severity: 72,
    riskLevel: 'High',
    reportingDept: 'Sewing',
    responsibleDept: 'Maintenance',
    location: 'Sewing Line B',
    verificationDept: 'Safety',
    rootCause: 'The coolant feed micro-motor locked up due to lint buildup inside casing.',
    correctiveAction: 'Replace secondary lock motor and blow clear lint filters across localized high-friction needles.',
    preventiveAction: 'Incorporate motorized coolants cleaning checklist in active bi-weekly sewing maintenance.',
    slaHours: 8,
    createdAt: new Date(Date.now() - 5 * 3600 * 1000).toISOString(), // 5 hours ago
    targetCompletionDate: new Date(Date.now() + 3 * 3600 * 1000).toISOString(), // 3 hours left
    status: 'In Progress',
    currentEscalationLevel: 1, // At 75% it goes L2, at 100% L3
    currentEscalationRole: 'Maintenance Supervisor',
    currentEscalationOwnerName: 'Aslam Khan',
    history: [
      {
        timestamp: new Date(Date.now() - 5 * 3600 * 1000).toISOString(),
        action: 'Ticket Created',
        user: 'Rajesh Kumar',
        role: 'Sewing Supervisor',
        details: 'Submitted high needle cooling motor overload issues. Sewing station halted.'
      },
      {
        timestamp: new Date(Date.now() - 4.5 * 3600 * 1000).toISOString(),
        action: 'Responsible Department Notified',
        user: 'System Routing Engine',
        role: 'Core Router',
        details: 'Routed ticket to Maintenance Department. Sent SMS, In-App notice to Supervisor Aslam Khan.'
      },
      {
        timestamp: new Date(Date.now() - 4 * 3600 * 1000).toISOString(),
        action: 'In Progress',
        user: 'Aslam Khan',
        role: 'Maintenance Supervisor',
        details: 'Claimed and assigned to mechanic Prem for inspection.'
      }
    ]
  },
  {
    id: 'TCK-2026-0002',
    title: 'Water Leakage from Roof near CAD Plotters',
    category: 'Facility Issues',
    type: 'Water Leakage',
    image: 'https://images.unsplash.com/photo-1584622650111-993a426fbf0a?auto=format&fit=crop&w=600&q=80',
    severity: 38,
    riskLevel: 'Moderate',
    reportingDept: 'CAD',
    responsibleDept: 'Maintenance',
    location: 'CAD Plotter Area',
    verificationDept: 'Safety',
    rootCause: 'AC condenser drain pipe blocks on the CAD server roof joint.',
    correctiveAction: 'Clear AC residue buildup and seal connection wrap.',
    preventiveAction: 'Install quarterly condenser cleaning routines prior to monsoon season.',
    slaHours: 24,
    createdAt: new Date(Date.now() - 20 * 3600 * 1000).toISOString(), // 20 hours ago (83% SLA!)
    targetCompletionDate: new Date(Date.now() + 4 * 3600 * 1000).toISOString(),
    status: 'In Progress',
    currentEscalationLevel: 2, // escalated!
    currentEscalationRole: 'Maintenance HOD',
    currentEscalationOwnerName: 'Vikram Seth',
    history: [
      {
        timestamp: new Date(Date.now() - 20 * 3600 * 1000).toISOString(),
        action: 'Ticket Created',
        user: 'Dinesh Selvan',
        role: 'CAD Supervisor',
        details: 'Reported ceiling dampness right above high-resolution plotters.'
      },
      {
        timestamp: new Date(Date.now() - 20 * 3600 * 1000).toISOString(),
        action: 'Responsible Department Notified',
        user: 'System Routing Engine',
        role: 'Core Router',
        details: 'Sent alerts to Maintenance Supervisor.'
      },
      {
        timestamp: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
        action: 'SLA Warning Triggered (75%)',
        user: 'System SLA Matrix',
        role: 'Escalation Engine',
        details: 'SLA benchmark has hit 18 hours. Sent urgent safety alert to Maintenance HOD.'
      }
    ]
  },
  {
    id: 'TCK-2026-0003',
    title: 'Double-Stack Blocked Fire Exit Corridor',
    category: 'Safety Hazards',
    type: 'Blocked Fire Exit',
    image: 'https://images.unsplash.com/photo-1506012787146-f92b2d7d6d96?auto=format&fit=crop&w=600&q=80',
    severity: 92,
    riskLevel: 'Critical',
    reportingDept: 'Warehouse',
    responsibleDept: 'Warehouse',
    location: 'Warehouse Exit Corridor',
    verificationDept: 'Safety',
    rootCause: 'Raw storage bins block critical access flow due to grey-fabric stacking overflow.',
    correctiveAction: 'Cleared path totally and locked trash units in specific sorting yards.',
    preventiveAction: 'Audit exit boundary guidelines with line floor decals.',
    slaHours: 1, // immediate
    createdAt: new Date(Date.now() - 0.5 * 3600 * 1000).toISOString(),
    targetCompletionDate: new Date(Date.now() + 0.5 * 3600 * 1000).toISOString(),
    status: 'Awaiting Verification',
    currentEscalationLevel: 1,
    currentEscalationRole: 'Warehouse Supervisor',
    currentEscalationOwnerName: 'Mohit Sharma',
    history: [
      {
        timestamp: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
        action: 'Blocked route reported',
        user: 'Mohit Sharma',
        role: 'Warehouse Supervisor',
        details: 'Identified emergency door exit block.'
      },
      {
        timestamp: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
        action: 'Actions Implemented',
        user: 'Warehouse Crew',
        role: 'L1 operator',
        details: 'Halt work, completely cleared pathway and stacked bins properly.'
      },
      {
        timestamp: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
        action: 'Verification Requested',
        user: 'Mohit Sharma',
        role: 'Warehouse Supervisor',
        details: 'Marked cleared. Ticket sent to Safety Department Verification team.'
      }
    ]
  },
  {
    id: 'TCK-2026-0004',
    title: 'Boxes placed outside yellow line',
    category: 'Safety Hazards',
    type: 'Unsafe Stacking',
    image: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=600&q=80',
    severity: 50,
    riskLevel: 'Moderate',
    reportingDept: 'Warehouse',
    responsibleDept: 'Warehouse',
    location: 'Warehouse Section C Corridor',
    verificationDept: 'Safety',
    rootCause: 'Material boxes placement overflowed designated yellow walkways due to high inbound shipment density.',
    correctiveAction: 'Immediately move and stack the boxes back within the designated yellow storage borders.',
    preventiveAction: 'Perform supervisor sweep audits every morning and mark aisles with additional safety floor decals.',
    slaHours: 1.25, // 75 minutes SLA
    createdAt: new Date().toISOString(),
    targetCompletionDate: new Date(Date.now() + 75 * 60 * 1000).toISOString(), // 75 mins SLA target
    status: 'Open',
    currentEscalationLevel: 1,
    currentEscalationRole: 'Warehouse Supervisor',
    currentEscalationOwnerName: 'Mohit Sharma',
    history: [
      {
        timestamp: new Date().toISOString(),
        action: 'Ticket Created',
        user: 'Employee Warehouse Reporter',
        role: 'L1 operator',
        details: 'Reported hazard: Boxes placed outside yellow line boundary blocking safe walkway passage.'
      },
      {
        timestamp: new Date().toISOString(),
        action: 'Responsible Department Notified',
        user: 'System Routing Engine',
        role: 'Core Router',
        details: 'Routed hazard ticket to Warehouse Department. Pushed instant dispatch alert to Supervisor Mohit Sharma.'
      }
    ]
  }
];

export const INITIAL_PASSPORTS: EmployeeSafetyPassport[] = [
  {
    id: 'SHP-2026-0034',
    userId: 'USR_SHP_0034',
    name: 'Dinesh Kumar',
    department: 'Cutting',
    avatar: '👩‍🔧',
    safetyScore: 95,
    violations: 0,
    hazardsReported: 7,
    rewardPoints: 350,
    trainingCompleted: 5,
    activeCertifications: ['Metal Blade Knife Safety', 'General Warehouse Safety']
  },
  {
    id: 'SHP-2026-0156',
    userId: 'USR_SHP_0156',
    name: 'Pooja Sharma',
    department: 'Sewing',
    avatar: '🧵',
    safetyScore: 82,
    violations: 1,
    hazardsReported: 3,
    rewardPoints: 120,
    trainingCompleted: 4,
    activeCertifications: ['Ergonomics at Workstation', 'Needle Guard Compliance']
  },
  {
    id: 'SHP-2026-0241',
    userId: 'USR_SHP_0241',
    name: 'Manoj Singh',
    department: 'Warehouse',
    avatar: '📦',
    safetyScore: 71,
    violations: 2,
    hazardsReported: 1,
    rewardPoints: 40,
    trainingCompleted: 3,
    activeCertifications: ['Forklift Handling & Stacking']
  },
  {
    id: 'SHP-2026-0562',
    userId: 'USR_SHP_0562',
    name: 'Amina Khatun',
    department: 'Sewing',
    avatar: '👗',
    safetyScore: 98,
    violations: 0,
    hazardsReported: 12,
    rewardPoints: 620,
    trainingCompleted: 7,
    activeCertifications: ['First Aid Responder', 'Machine Guard Safety', 'Fire Extinguisher Ops']
  }
];

export const INITIAL_BEHAVIORAL_OBSERVATIONS: BehavioralObservation[] = [
  {
    id: 'BBS-001',
    observerName: 'Sanjay Dutt',
    observerRole: 'Safety Officer',
    department: 'Cutting',
    timestamp: new Date(Date.now() - 1 * 24 * 3600 * 1000).toISOString(),
    type: 'Safe Act',
    category: 'PPE Usage',
    description: 'Cutting operator observed strictly wearing full double chainmail steel gloves while servicing cutter ribbons.',
    severity: 'Minor'
  },
  {
    id: 'BBS-002',
    observerName: 'Rekha Sen',
    observerRole: 'Quality Supervisor',
    department: 'Sewing',
    timestamp: new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString(),
    type: 'PPE Violation',
    category: 'Eye Screen',
    description: 'Operator observed using button-hole attachment machine with standard perspex deflection screen turned aside.',
    severity: 'Moderate'
  },
  {
    id: 'BBS-03',
    observerName: 'Manoj Singh',
    observerRole: 'Warehouse HOD',
    department: 'Warehouse',
    timestamp: new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString(),
    type: 'Unsafe Act',
    category: 'Ergonomics',
    description: 'Logistics operator lifting 40kg dye weight box manually from floor without bending knees.',
    severity: 'Moderate'
  }
];

export const INITIAL_TRAINING_COURSES: TrainingCourse[] = [
  {
    id: 'TRN-001',
    courseName: 'Band Knife & Fabric Cutter Safety',
    targetDepartments: ['Cutting', 'Sampling'],
    durationHours: 4,
    complianceRate: 88,
    expiryMonths: 12,
    totalCertified: 42
  },
  {
    id: 'TRN-002',
    courseName: 'Machine Guard & Needle Protection Rules',
    targetDepartments: ['Sewing', 'Embroidery'],
    durationHours: 2,
    complianceRate: 76,
    expiryMonths: 24,
    totalCertified: 184
  },
  {
    id: 'TRN-003',
    courseName: 'Chemical Spills & Containment Standards',
    targetDepartments: ['Refinishing', 'Finishing', 'Warehouse'],
    durationHours: 6,
    complianceRate: 81,
    expiryMonths: 12,
    totalCertified: 18
  },
  {
    id: 'TRN-004',
    courseName: 'Emergency Fire Routing & Evacuation Drill',
    targetDepartments: ['Store', 'CAD', 'Sampling', 'Cutting', 'Sewing', 'Embroidery', 'Finishing', 'Refinishing', 'Warehouse', 'Industrial Engineering (IE)', 'Quality', 'Operational Excellence', 'Safety', 'Maintenance', 'HR', 'Planning'],
    durationHours: 3,
    complianceRate: 91,
    expiryMonths: 6,
    totalCertified: 480
  }
];

export const INITIAL_PREDICTIVE_TRENDS: PredictiveTrend[] = [
  {
    department: 'Sewing',
    recurringHazardType: 'Oil Spill / Needle Guard Detachment',
    accidentProbability: 42,
    highRiskSectors: ['High-Speed Hemming Lines', 'Under-bench drive motors'],
    futureSafetyTrend: 'deteriorating',
    aiRecommendations: [
      'Replace aging drive pulleys running dynamic lubricants.',
      'Enforce automated tool lockout interlocks on hem platforms.',
      'Deploy localized drip pads to mitigate oil accumulation.'
    ]
  },
  {
    department: 'Cutting',
    recurringHazardType: 'Steel Glove Slippage / Blade replacement injuries',
    accidentProbability: 25,
    highRiskSectors: ['Manual Band Cutters', 'Block Stacking areas'],
    futureSafetyTrend: 'improving',
    aiRecommendations: [
      'Double chainmail gloves standard verification before machinery power toggle.',
      'Enforce dual-button actuation triggers on die cutters.'
    ]
  },
  {
    department: 'Warehouse',
    recurringHazardType: 'Blocked Exit corridor / Falling items stack',
    accidentProbability: 58,
    highRiskSectors: ['Fabric stock aisles 3 & 4', 'Emergency exit ramp'],
    futureSafetyTrend: 'stable',
    aiRecommendations: [
      'Paint permanent yellow warning squares around access docks.',
      'Install electronic barrier photo-sensors to identify corridor blocking.'
    ]
  }
];
