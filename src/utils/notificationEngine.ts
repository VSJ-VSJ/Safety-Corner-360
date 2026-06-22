/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { db as firestore } from '../db/firebaseConfig';
import { collection, doc as fireDoc, setDoc } from 'firebase/firestore';

// ============================================================================
// TYPES & SCHEMAS
// ============================================================================

export interface NotificationPreference {
  pushEnabled: boolean;
  desktopEnabled: boolean;
  emailEnabled: boolean;
  smsEnabled: boolean;
}

export interface SystemNotification {
  id: string;
  userId: string; // The username of the target recipient or 'All'
  title: string;
  message: string;
  type: string; // e.g. "Hazard Reported" | "Hazard Assigned" | "Hazard Escalated" | "Hazard Closed" | "Hazard Reopened" | "Critical Hazard Detected" | "Near Miss" | "BBS Observation" | "Escalation"
  status: 'unread' | 'read';
  createdAt: string;
}

export interface OutboundDispatchLog {
  id: string;
  timestamp: string;
  recipient: string;
  recipientRole: string;
  channel: 'Push (FCM)' | 'Desktop' | 'Email' | 'SMS' | 'WhatsApp';
  status: 'Delivered' | 'Config Disabled' | 'Sent';
  title: string;
  message: string;
}

// Default preferences for users
const DEFAULT_PREFS: NotificationPreference = {
  pushEnabled: true,
  desktopEnabled: true,
  emailEnabled: true,
  smsEnabled: true
};

// ============================================================================
// SYSTEM HELPER METHODS
// ============================================================================

/**
 * Retrieves the notification preferences for a specific username
 */
export function getNotificationPreferences(username: string): NotificationPreference {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const saved = localStorage.getItem(`s360_notif_prefs_${username}`);
    if (saved) return JSON.parse(saved);
  } catch (e) {
    console.error("Error reading notification preferences:", e);
  }
  return { ...DEFAULT_PREFS };
}

/**
 * Saves the notification preferences for a specific username
 */
export async function saveNotificationPreferences(
  username: string, 
  prefs: NotificationPreference
) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(`s360_notif_prefs_${username}`, JSON.stringify(prefs));
    
    // Save to Firestore for cross-session/database persistence
    try {
      const withTimeout = (promise: Promise<any>, ms = 30000) => {
        return Promise.race([
          promise,
          new Promise((_, reject) => setTimeout(() => reject(new Error(`Preference save timeout after ${ms}ms`)), ms))
        ]);
      };
      const prefDocRef = fireDoc(firestore, 'users', username);
      await withTimeout(setDoc(prefDocRef, { ...prefs, updatedAt: new Date().toISOString() }, { merge: true }), 30000);
    } catch (fsErr) {
      console.warn("Firestore save of user notification preferences failed:", fsErr);
    }
    
    window.dispatchEvent(new Event('storage'));
    window.dispatchEvent(new CustomEvent('s360_prefs_changed', { detail: { username, prefs } }));
  } catch (e) {
    console.error("Error saving notification preferences:", e);
  }
}

/**
 * Synthesizes a high-fidelity industrial multi-tone alert sound using Web Audio API
 */
export function playNotificationSound(severity: 'Critical' | 'High' | 'Normal') {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    
    if (severity === 'Critical') {
      // 🚨 Pulstative Dual-tone alarm sound
      const playSiren = (freq: number, start: number, duration: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.12, start);
        gain.gain.exponentialRampToValueAtTime(0.01, start + duration);
        osc.start(start);
        osc.stop(start + duration);
      };
      // Pulsing siren pattern (4 beeps rapid)
      playSiren(920, ctx.currentTime, 0.12);
      playSiren(690, ctx.currentTime + 0.15, 0.12);
      playSiren(920, ctx.currentTime + 0.30, 0.12);
      playSiren(690, ctx.currentTime + 0.45, 0.18);
    } else if (severity === 'High') {
      // ⚠️ Alert caution tone (double beep)
      const playBeep = (freq: number, start: number, duration: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.15, start);
        gain.gain.exponentialRampToValueAtTime(0.01, start + duration);
        osc.start(start);
        osc.stop(start + duration);
      };
      playBeep(587.33, ctx.currentTime, 0.15); // D5
      playBeep(587.33, ctx.currentTime + 0.20, 0.15); // D5
    } else {
      // ℹ️ Gentle digital notification chime
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
      osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.08); // E5
      osc.frequency.setValueAtTime(783.99, ctx.currentTime + 0.16); // G5
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    }
  } catch (error) {
    console.warn("Could not play synthesized audio alarm:", error);
  }
}

/**
 * Triggers HTML5 Browser Desktop Notification
 */
export async function sendBrowserDesktopNotification(title: string, message: string, riskLevel: 'Critical' | 'High' | 'Normal' = 'Normal') {
  if (typeof window === 'undefined') return;
  
  // Log browser visibility state and focus state (Check 3/Logs requested)
  console.log('[sendBrowserDesktopNotification] Visibility:', document.visibilityState);
  console.log('[sendBrowserDesktopNotification] Has Focus:', document.hasFocus());
  console.log('[sendBrowserDesktopNotification] Params:', { title, message, riskLevel });

  if (!('Notification' in window)) {
    console.warn('[sendBrowserDesktopNotification] Notifications not supported in window.');
    return;
  }
  
  if (window.Notification.permission === 'granted') {
    const icon = riskLevel === 'Critical' ? '🚨' : (riskLevel === 'High' ? '⚠️' : '🔔');
    const options = {
      body: message,
      icon: 'https://cdn-icons-png.flaticon.com/512/564/564619.png', // Fallback URL info
      tag: `s360-notif-${Date.now()}`
    };

    // If service worker is ready/supported, attempt service worker-based push displaying (always works for background & hidden tabs)
    if ('serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.ready;
        if (reg && reg.showNotification) {
          console.log('[sendBrowserDesktopNotification] Executing registration.showNotification (robust mechanism)');
          await reg.showNotification(title, options);
          return;
        }
      } catch (swErr) {
        console.warn("[sendBrowserDesktopNotification] SW showNotification failed, trying fallback constructor:", swErr);
      }
    }

    // Direct Notification constructor fallback
    try {
      console.log('[sendBrowserDesktopNotification] Executing new window.Notification constructor (legacy fallback)');
      new window.Notification(title, options);
    } catch (e) {
      console.warn("Desktop notification instantiation bypassed:", e);
    }
  } else {
    console.warn('[sendBrowserDesktopNotification] Notification permission is not GRANTED (Value:', window.Notification.permission, ')');
  }
}

// ============================================================================
// CORE NOTIFICATION ROUTING SYSTEM
// ============================================================================

/**
 * Routes and registers a master notification out-of-bounds to SMS, WhatsApp, Email, Desktop and Push FCM,
 * then persists the historical record inside Firestore's `notifications` collection.
 */
export async function dispatchRealTimeNotification(params: {
  eventKey: string; // The event string (e.g., 'New Hazard Reported', 'Supervisor SLA Expired')
  title: string;
  message: string;
  riskLevel: 'Critical' | 'High' | 'Normal';
  department: string;
  location?: string;
  hazardId?: string;
  recipients: Array<{ username: string; fullName: string; role: string; department: string }>;
}) {
  const { eventKey, title, message, riskLevel, department, location, hazardId, recipients } = params;
  const nowIso = new Date().toISOString();
  
  for (const recipient of recipients) {
    // 1. Get user preferences (saved locally or cloud synced)
    const prefs = getNotificationPreferences(recipient.username);
    
    // 2. Generate FCM Device Token (Simulated push registry check)
    let fcmToken: string | null = null;
    if (typeof localStorage !== 'undefined') {
      try {
        fcmToken = localStorage.getItem(`s360_fcm_token_${recipient.username}`);
      } catch (e) {
        console.warn("Could not read local FCM token:", e);
      }
    }
    if (!fcmToken) {
      fcmToken = `fcm-token-${recipient.username}-${Math.floor(Math.random() * 89999 + 10000)}`;
      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem(`s360_fcm_token_${recipient.username}`, fcmToken);
        } catch (e) {
          console.warn("Could not write local FCM token:", e);
        }
      }
    }
    
    // 3. Prepare primary Notification Entity record
    const notificationId = `notif-${Math.floor(Math.random() * 899999 + 100000)}`;
    const notificationRecord: SystemNotification = {
      id: notificationId,
      userId: recipient.username,
      title: title,
      message: message,
      type: eventKey,
      status: 'unread',
      createdAt: nowIso
    };

    // 4. Save to Firestore `notifications` collection
    try {
      const withTimeout = (promise: Promise<any>, ms = 30000) => {
        return Promise.race([
          promise,
          new Promise((_, reject) => setTimeout(() => reject(new Error(`Notification save timeout after ${ms}ms`)), ms))
        ]);
      };
      const docRef = fireDoc(firestore, 'notifications', notificationId);
      await withTimeout(setDoc(docRef, notificationRecord), 30000);
    } catch (fsErr) {
      console.warn(`Firestore save of notification ${notificationId} failed:`, fsErr);
    }

    // 5. Save to LocalStorage `s360_notifications` collection
    if (typeof window !== 'undefined') {
      try {
        const currentNotifs = JSON.parse(localStorage.getItem('s360_notifications') || '[]');
        currentNotifs.unshift(notificationRecord);
        localStorage.setItem('s360_notifications', JSON.stringify(currentNotifs.slice(0, 100))); // Keep last 100
      } catch (e) {
        console.error("Local storage notification history error:", e);
      }
    }

    // 6. Push Multi-channel Dispatch simulator event logs
    const activeDispatches: OutboundDispatchLog[] = [];
    const dispatchBase = {
      timestamp: nowIso,
      recipient: recipient.fullName,
      recipientRole: `${recipient.department} ${recipient.role}`,
      title,
      message
    };

    // CHANNEL A: Browser Desktop Notification & Audio Sound
    if (prefs.desktopEnabled) {
      activeDispatches.push({
        ...dispatchBase,
        id: `disp-desk-${Date.now()}-${Math.floor(Math.random() * 899999 + 100000)}`,
        channel: 'Desktop',
        status: 'Delivered'
      });
      
      // If currently logged-in user, execute real sound and push popup trigger
      if (typeof window !== 'undefined') {
        const loggedUserRaw = localStorage.getItem('s360_current_logged_user');
        const loggedUser = loggedUserRaw ? JSON.parse(loggedUserRaw) : null;
        if (loggedUser && loggedUser.username === recipient.username) {
          playNotificationSound(riskLevel);
          
          // Segment: Visible tab -> in-app toast + sound; Hidden tab -> browser desktop notification + sound
          if (document.visibilityState === 'hidden') {
            console.log('[dispatch] Tab is HIDDEN. Dispatching robust browser desktop notification.');
            sendBrowserDesktopNotification(title, message, riskLevel);
          } else {
            console.log('[dispatch] Tab is VISIBLE. Dispatching in-app toast popup option.');
            // Custom on-screen trigger
            window.dispatchEvent(new CustomEvent('s360_desktop_alert_popup', {
              detail: {
                title,
                message,
                riskLevel,
                department,
                location: location || 'Production Line',
                hazardId,
                event: eventKey
              }
            }));
          }
        }
      }
    } else {
      activeDispatches.push({
        ...dispatchBase,
        id: `disp-desk-disabled-${Date.now()}-${Math.floor(Math.random() * 899999 + 100000)}`,
        channel: 'Desktop',
        status: 'Config Disabled'
      });
    }

    // CHANNEL B: FCM Mobile Push Notification
    if (prefs.pushEnabled) {
      activeDispatches.push({
        ...dispatchBase,
        id: `disp-fcm-${Date.now()}-${Math.floor(Math.random() * 899999 + 100000)}`,
        channel: 'Push (FCM)',
        status: 'Delivered',
        message: `${message} [FCM Token: ${fcmToken.substring(0, 18)}...]`
      });
    } else {
      activeDispatches.push({
        ...dispatchBase,
        id: `disp-fcm-disabled-${Date.now()}-${Math.floor(Math.random() * 899999 + 100000)}`,
        channel: 'Push (FCM)',
        status: 'Config Disabled'
      });
    }

    // CHANNEL C: Email Notification
    if (prefs.emailEnabled) {
      activeDispatches.push({
        ...dispatchBase,
        id: `disp-mail-${Date.now()}-${Math.floor(Math.random() * 899999 + 100000)}`,
        channel: 'Email',
        status: 'Sent',
        title: `📧 [REPORTS] ${title}`,
        message: `To: ${recipient.username}@factorycorp.com\n\nSubject: ${title}\n\n${message}\n\nPlease click to review: https://ai.studio/build`
      });
    } else {
      activeDispatches.push({
        ...dispatchBase,
        id: `disp-mail-disabled-${Date.now()}-${Math.floor(Math.random() * 899999 + 100000)}`,
        channel: 'Email',
        status: 'Config Disabled'
      });
    }

    // CHANNEL D: SMS / WhatsApp Notification (Simulated outside software carrier)
    if (prefs.smsEnabled) {
      activeDispatches.push({
        ...dispatchBase,
        id: `disp-sms-${Date.now()}-${Math.floor(Math.random() * 899999 + 100000)}`,
        channel: 'SMS',
        status: 'Sent',
        message: `💬 [SMS Alert] HZ-REF: ${hazardId || 'N/A'} in ${department}. ${message}`
      });
    } else {
      activeDispatches.push({
        ...dispatchBase,
        id: `disp-sms-disabled-${Date.now()}-${Math.floor(Math.random() * 899999 + 100000)}`,
        channel: 'SMS',
        status: 'Config Disabled'
      });
    }

    // Save outbound dispatches to centralized log array in localStorage
    if (typeof window !== 'undefined') {
      try {
        const currentDispatches = JSON.parse(localStorage.getItem('s360_outbound_dispatches') || '[]');
        currentDispatches.unshift(...activeDispatches);
        localStorage.setItem('s360_outbound_dispatches', JSON.stringify(currentDispatches.slice(0, 200))); // Store last 200 dispatches
        window.dispatchEvent(new Event('storage'));
      } catch (e) {
        console.error("Local storage outbount dispatch log error:", e);
      }
    }

    // Phase 8: Append real Web Push notification delivery relay
    if (typeof window !== 'undefined' && window.fetch) {
      window.fetch('/api/send-push', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          username: recipient.username,
          title: title,
          message: message,
          hazardId: hazardId || 'N/A',
          type: eventKey
        })
      }).catch(err => {
        console.warn('[PUSH RELAY ERROR] Failed to send push dispatch to backend relay:', err);
      });
    }
  }
}

// Helper list of exact recipient accounts from user database
const PLATFORM_ACCOUNTS_SEED = [
  { username: 'krishna.kumar', name: 'Krishna Kumar', department: 'Factory Management', role: 'Factory Manager' },
  { username: 'safety.hod', name: 'Balamurugan', department: 'Safety', role: 'Safety HOD' },
  { username: 'store.hod', name: 'Varalakshmi', department: 'Store', role: 'HOD' },
  { username: 'cad.hod', name: 'Shivaraju', department: 'CAD', role: 'HOD' },
  { username: 'sampling.hod', name: 'Ziaul Haq', department: 'Sampling', role: 'HOD' },
  { username: 'cutting.hod', name: 'Vijayakumar', department: 'Cutting', role: 'HOD' },
  { username: 'sewing.hod', name: 'Dheenadhayalan', department: 'Sewing', role: 'HOD' },
  { username: 'embroidery.hod', name: 'Hemanth Kumar', department: 'Embroidery', role: 'HOD' },
  { username: 'finishing.hod', name: 'Arulmozhi', department: 'Finishing', role: 'HOD' },
  { username: 'refinishing.hod', name: 'Sundharrajan', department: 'Refinishing', role: 'HOD' },
  { username: 'warehouse.hod', name: 'Anantha Kumar', department: 'Warehouse', role: 'HOD' },
  { username: 'ie.hod', name: 'Venkatesh', department: 'Industrial Engineering (IE)', role: 'HOD' },
  { username: 'quality.hod', name: 'Nivas', department: 'Quality', role: 'HOD' },
  { username: 'oe.hod', name: 'Varalakshmi GM', department: 'Operational Excellence', role: 'HOD' },
  { username: 'maintenance.hod', name: 'Sudhakar', department: 'Maintenance', role: 'HOD' },
  { username: 'hr.hod', name: 'Selvakumar', department: 'HR', role: 'HOD' },
  { username: 'planning.hod', name: 'Srinivasan', department: 'Planning', role: 'HOD' },
  { username: 'store.sup', name: 'Sathyamoorthy', department: 'Store', role: 'Supervisor' },
  { username: 'cad.sup', name: 'Krishnan', department: 'CAD', role: 'Supervisor' },
  { username: 'sampling.sup', name: 'Gurusamy', department: 'Sampling', role: 'Supervisor' },
  { username: 'cutting.sup', name: 'Perumal', department: 'Cutting', role: 'Supervisor' },
  { username: 'sewing.sup', name: 'Mani', department: 'Sewing', role: 'Supervisor' },
  { username: 'embroidery.sup', name: 'Ranganathan', department: 'Embroidery', role: 'Supervisor' },
  { username: 'finishing.sup', name: 'Subramani', department: 'Finishing', role: 'Supervisor' },
  { username: 'refinishing.sup', name: 'Jagan', department: 'Refinishing', role: 'Supervisor' },
  { username: 'warehouse.sup', name: 'Kumar', department: 'Warehouse', role: 'Supervisor' },
  { username: 'ie.sup', name: 'Loganathan', department: 'Industrial Engineering (IE)', role: 'Supervisor' },
  { username: 'quality.sup', name: 'Sridhar', department: 'Quality', role: 'Supervisor' },
  { username: 'oe.sup', name: 'Arun', department: 'Operational Excellence', role: 'Supervisor' },
  { username: 'safety.sup', name: 'Sanjay Dutt', department: 'Safety', role: 'Supervisor' },
  { username: 'maintenance.sup', name: 'Aslam Khan', department: 'Maintenance', role: 'Supervisor' },
  { username: 'hr.sup', name: 'Ponnusamy', department: 'HR', role: 'Supervisor' },
  { username: 'planning.sup', name: 'Rajendran', department: 'Planning', role: 'Supervisor' },
  { username: 'cutting.op', name: 'Cutting Operator', department: 'Cutting', role: 'Operator' },
  { username: 'sewing.op', name: 'Sewing Operator', department: 'Sewing', role: 'Operator' },
  { username: 'warehouse.op', name: 'Warehouse Operator', department: 'Warehouse', role: 'Operator' },
  { username: 'maintenance.op', name: 'Maintenance Operator', department: 'Maintenance', role: 'Operator' },
  { username: 'finishing.op', name: 'Finishing Operator', department: 'Finishing', role: 'Operator' }
];

export async function triggerSystemEventAndDispatch(params: {
  eventKey: 
    | 'New Hazard Reported' 
    | 'Hazard Assigned' 
    | 'Hazard Escalated' 
    | 'Hazard Closed' 
    | 'Hazard Reopened' 
    | 'Critical Hazard Detected' 
    | 'New Near Miss Submitted' 
    | 'High-Risk Near Miss Detected' 
    | 'New BBS Observation Logged' 
    | 'Unsafe Behavior Detected' 
    | 'Repeated Unsafe Behavior Detected' 
    | 'Supervisor SLA Expired' 
    | 'HOD SLA Expired' 
    | 'Manager SLA Expired' 
    | 'Critical Escalation Triggered';
  department: string;
  location?: string;
  hazardId?: string;
  customDetails?: string;
}) {
  const { eventKey, department, location, hazardId, customDetails } = params;
  const nowIso = new Date().toISOString();
  
  // 1. Resolve recipients based on specified roles and escalation levels defined in prompt
  const recipients: Array<any> = [];
  const addedUsernames = new Set<string>();

  const addUser = (username: string) => {
    if (addedUsernames.has(username)) return;
    const user = PLATFORM_ACCOUNTS_SEED.find(u => u.username === username);
    if (user) {
      recipients.push({
        username: user.username,
        fullName: user.name,
        role: user.role,
        department: user.department
      });
      addedUsernames.add(username);
    }
  };

  // RULE 1: Safety HOD (Balamurugan) must receive ALL notifications across every department for All Hazards, Near Misses, BBS Observations, and Escalations.
  addUser('safety.hod');

  // RULE 2: Factory Manager (Krishna Kumar) must receive Critical Hazards, Manager-Level Escalations, and Plant-Wide Safety Alerts.
  const isCritical = eventKey === 'Critical Hazard Detected' || 
                     eventKey === 'High-Risk Near Miss Detected' || 
                     eventKey === 'Critical Escalation Triggered' ||
                     eventKey === 'Repeated Unsafe Behavior Detected' ||
                     (customDetails && customDetails.toLowerCase().includes('critical')) ||
                     (customDetails && customDetails.toLowerCase().includes('boiler'));

  const isManagerOrEscalation = eventKey === 'Manager SLA Expired' || 
                                 eventKey === 'Critical Escalation Triggered' ||
                                 eventKey === 'Supervisor SLA Expired' ||
                                 eventKey === 'HOD SLA Expired';

  if (isCritical || isManagerOrEscalation) {
    addUser('krishna.kumar');
  }

  // RULE 3: Responsible Department Personnel (Operator, Supervisor, HOD) receive notifications according to assigned department.
  const deptUsers = PLATFORM_ACCOUNTS_SEED.filter(
    u => u.department && u.department.toLowerCase() === (department || '').toLowerCase()
  );

  // Add Supervisor
  const supervisor = deptUsers.find(u => u.role === 'Supervisor');
  if (supervisor) {
    addUser(supervisor.username);
  }

  // Add HOD
  const hod = deptUsers.find(u => u.role === 'HOD' || u.role === 'Safety HOD');
  if (hod) {
    addUser(hod.username);
  }

  // Add Operator for closure related events
  if (eventKey === 'Hazard Closed' || eventKey === 'Hazard Reopened' || eventKey === 'Hazard Assigned') {
    const operators = deptUsers.filter(u => u.role === 'Operator');
    operators.forEach(op => addUser(op.username));
  }

  // 2. Draft dynamic subject title and messaging profiles
  let title = `🔔 HSE Notice: ${eventKey}`;
  let message = `Incident: ${eventKey}\nDepartment: ${department}\nHazard ID: ${hazardId || 'N/A'}\nLocation: ${location || 'N/A'}\nDetails: ${customDetails || 'Audit status update'}`;

  if (eventKey === 'New Hazard Reported') {
    title = `🆕 New Hazard Reported: ${hazardId || 'HZ-NEW'}`;
    message = `A new hazard has been logged. Ref: ${hazardId || 'N/A'}\nDepartment: ${department}\nLocation: ${location || 'N/A'}\nDetails: ${customDetails || ''}\n\nPlease review immediately.`;
  } else if (eventKey === 'Hazard Assigned') {
    title = `📋 Hazard ${hazardId || ''} Assigned`;
    message = `Hazard ${hazardId || 'N/A'} in the ${department} department at ${location || 'N/A'} has been assigned to your department for swift corrective action.\n\nDescription: ${customDetails || 'Please review immediately.'}`;
  } else if (eventKey === 'Hazard Escalated') {
    title = `⚠️ Hazard ${hazardId || ''} Escalated`;
    message = `SLA Warning! Unresolved Hazard Ticket ${hazardId || 'N/A'} in ${department} department requires escalated revision.\n\nDetails: ${customDetails || ''}`;
  } else if (eventKey === 'Hazard Closed') {
    title = `✅ Hazard Resolved & Verified: ${hazardId || ''}`;
    message = `Compliance Resolved: Hazard ${hazardId || 'N/A'} in ${department} department has been closed and successfully verified.\n\nResolution comments: ${customDetails || 'Completed.'}`;
  } else if (eventKey === 'Hazard Reopened') {
    title = `🔄 Hazard REOPENED: ${hazardId || ''}`;
    message = `Action Mandate: Closed status was rejected! Hazard ${hazardId || 'N/A'} in ${department} department because corrective proof was inadequate.\n\nFeedback: ${customDetails || 'Please re-verify.'}`;
  } else if (eventKey === 'Critical Hazard Detected') {
    title = `🚨 Critical Hazard Alert: ${hazardId || 'HZ-CRITICAL'}`;
    message = `⚠ Critical Hazard Detected!\n\nDepartment: ${department}\nSeverity: Critical\nLocation: ${location || 'N/A'}\nDetails: ${customDetails || 'Immediate action required'}\n\nPlease log in and review immediately.`;
  } else if (eventKey === 'New Near Miss Submitted') {
    title = `⚠️ Near Miss Reported: ${hazardId || 'NM-NEW'}`;
    message = `A new close-shave Near Miss incident has been submitted.\n\nDepartment: ${department}\nDescription: ${customDetails || 'No additional notes'}`;
  } else if (eventKey === 'High-Risk Near Miss Detected') {
    title = `🚨 High-Risk Near Miss Detected!`;
    message = `CRITICAL ALERT: High-risk Near Miss logged under ${department} department at ${location || 'N/A'}.\n\nDetails: ${customDetails || 'High probability safety violation risk'}.\n\nMandatory safety review triggered.`;
  } else if (eventKey === 'New BBS Observation Logged') {
    title = `📊 New BBS Observation Logged`;
    message = `A Behavior-Based Safety (BBS) observation has been filed under ${department} department.\n\nObserver: ${location || 'Safety Professional'}\nDetails: ${customDetails || 'Logged details'}`;
  } else if (eventKey === 'Unsafe Behavior Detected') {
    title = `⚠️ Unsafe BBS Behavior Logged`;
    message = `An unsafe act or checklist PPE violation was recorded inside ${department}.\n\nCategory: ${location || 'HSE Compliance'}\nDetails: ${customDetails || 'Auditor notes'}`;
  } else if (eventKey === 'Repeated Unsafe Behavior Detected') {
    title = `🚨 CRITICAL: Repeated Unsafe Behavior Logged`;
    message = `ALERT: Repeated unsafe activities and multiple safety non-compliance observations recorded inside ${department} department.\n\nImmediate disciplinary or retraining program mandated.`;
  } else if (eventKey === 'Supervisor SLA Expired') {
    title = `⏳ Supervisor SLA Expired: ${hazardId || ''}`;
    message = `SLA Breach level 1: Hazard ${hazardId || 'N/A'} in ${department} was not addressed by supervisor within SLA limits. Escalated to HOD level.`;
  } else if (eventKey === 'HOD SLA Expired') {
    title = `⏳ HOD SLA Expired: ${hazardId || ''}`;
    message = `SLA Breach level 2: Hazard ${hazardId || 'N/A'} in ${department} remains unresolved. Department HOD intervention time elapsed. Escalation level updated to Manager.`;
  } else if (eventKey === 'Manager SLA Expired') {
    title = `⏳ Manager SLA Expired: ${hazardId || ''}`;
    message = `SLA Breach level 3: Hazard ${hazardId || 'N/A'} in ${department} is unresolved beyond Manager thresholds. Factory Manager and HOD Safety notified.`;
  } else if (eventKey === 'Critical Escalation Triggered') {
    title = `🚨 Critical Escalation Alert: ${hazardId || ''}`;
    message = `CRITICAL ESCALATION: Hazard ${hazardId || 'N/A'} in ${department} has triggered emergency routing. Safety HOD and Plant Head notified for immediate resolution.`;
  }

  // 3. Dispatch to all resolved recipient accounts
  await dispatchRealTimeNotification({
    eventKey,
    title,
    message,
    riskLevel: isCritical ? 'Critical' : (eventKey.includes('Escalated') || eventKey.includes('Expired') ? 'High' : 'Normal'),
    department,
    location,
    hazardId,
    recipients
  });
}
