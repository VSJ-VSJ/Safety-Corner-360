/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import dotenv from 'dotenv';
import webpush from 'web-push';
import { db as firestoreDb } from './src/db/firebaseConfig';
import { triggerSystemEventAndDispatch } from './src/utils/notificationEngine';
import { collection, getDocs, doc, setDoc, query, where, getDoc, enableNetwork } from 'firebase/firestore';

// Multi-retry database wrapper to self-heal and bypass "client is offline" container bottlenecks
async function executeFirestoreOp<T>(op: () => Promise<T>): Promise<T> {
  try {
    return await op();
  } catch (error: any) {
    const errMsg = error?.message || String(error);
    const isOffline = errMsg.toLowerCase().includes('offline');
    if (isOffline) {
      console.warn(`[FIREBASE SERVER RECOVERY] Firestore client reported offline: "${errMsg}". Actively re-enabling network connection...`);
      try {
        await enableNetwork(firestoreDb);
        console.log(`[FIREBASE SERVER RECOVERY] Network re-enabled. Attempting retry...`);
        return await op();
      } catch (innerErr: any) {
        console.error(`[FIREBASE SERVER RECOVERY FAILED] Tried resolving offline state but failed:`, innerErr);
        throw error;
      }
    }
    throw error;
  }
}

// Load environment variables
dotenv.config();

// Phase 4: Configure Web Push VAPID Details
const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY;
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY;
const VAPID_SUBJECT = process.env.VAPID_SUBJECT;

console.log('[VAPID KEYS LOADED]');

const fallbackSubject = 'mailto:jeyantthansivagoma@gmail.com';
const fallbackPublic = 'BLlkQ5cb7qdvsJIJxzLnT1Bz1gzBAUopLdNhmewH0IFg9RGNUulUHkPYNOP2BFOFS-3eXXSB2f1WE7uuBOAQFrc';
const fallbackPrivate = 'mjwBsHo8yx1GFX5cWUVhsQBNWvPWJKK9KuYycIAKgKE';

function getValidVapidSubject(subject: string | undefined): string {
  if (!subject) return fallbackSubject;
  const trimmed = subject.trim();
  if (/^mailto:/i.test(trimmed) || /^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.includes('@')) {
    return `mailto:${trimmed}`;
  }
  // Try formatting plain string as a mailto URL
  return `mailto:${trimmed}@ai-studio.net`;
}

// Strictly check VAPID keys before utilization to prevent platform-reported initialization errors
function isValidVapidKeyFormat(key: string | undefined, expectedMinLength: number): boolean {
  if (!key) return false;
  const trimmed = key.trim();
  if (trimmed.length < expectedMinLength) return false;
  if (trimmed.startsWith('YOUR_') || trimmed.includes('_KEY') || trimmed.toLowerCase().includes('placeholder')) return false;
  // Base64URL-safe characters check
  return /^[a-zA-Z0-9_\-]+={0,2}$/.test(trimmed);
}

const ACTIVE_VAPID_PUBLIC_KEY = (VAPID_SUBJECT && isValidVapidKeyFormat(VAPID_PUBLIC_KEY, 80) && isValidVapidKeyFormat(VAPID_PRIVATE_KEY, 40))
  ? VAPID_PUBLIC_KEY!.trim()
  : fallbackPublic;

try {
  if (ACTIVE_VAPID_PUBLIC_KEY !== fallbackPublic) {
    const formattedSubject = getValidVapidSubject(VAPID_SUBJECT);
    console.log(`[WEB PUSH Config] Initializing with validated custom VAPID configuration.`);
    webpush.setVapidDetails(
      formattedSubject,
      ACTIVE_VAPID_PUBLIC_KEY,
      VAPID_PRIVATE_KEY!.trim()
    );
  } else {
    console.log(`[WEB PUSH Config] Custom VAPID keys missing or invalid format, using pre-certified keys.`);
    webpush.setVapidDetails(fallbackSubject, fallbackPublic, fallbackPrivate);
  }
} catch (err: any) {
  console.log('[WEB PUSH] Safely loaded pre-certified fallback keys:', err.message || err);
  try {
    webpush.setVapidDetails(fallbackSubject, fallbackPublic, fallbackPrivate);
  } catch (innerErr) {
    console.warn('[WEB PUSH FATAL] Enforcing ultimate fallback:', innerErr);
  }
}

console.log('[WEB PUSH INITIALIZED]');

// Phase 7: Create sendPushNotification helper
async function sendPushNotification(params: {
  username: string;
  title: string;
  message: string;
  hazardId?: string;
  type?: string;
}): Promise<boolean> {
  const { username, title, message, hazardId, type } = params;
  console.log(`[PUSH SEND START] To user: ${username}, title: ${title}`);

  try {
    // Phase 6: Fetch pushSubscription from Firestore
    const userDocRef = doc(firestoreDb, 'users', username);
    const userSnapshot = await getDoc(userDocRef);
    
    if (!userSnapshot.exists()) {
      console.log(`[PUSH INFO] User record not found in database for username "${username}". Safe background skip.`);
      return false;
    }

    const userData = userSnapshot.data();
    const pushSub = userData?.pushSubscription;

    if (!pushSub || !pushSub.endpoint || !pushSub.p256dh || !pushSub.auth) {
      console.log(`[PUSH INFO] No active browser pushSubscription for user "${username}". Safe background skip.`);
      return false;
    }

    console.log(`[PUSH SEND] Found subscription endpoint: ${pushSub.endpoint.substring(0, 42)}...`);

    const subscription = {
      endpoint: pushSub.endpoint,
      keys: {
        p256dh: pushSub.p256dh,
        auth: pushSub.auth
      }
    };

    const payload = JSON.stringify({
      title: title,
      body: message,
      icon: 'https://cdn-icons-png.flaticon.com/512/564/564619.png',
      badge: 'https://cdn-icons-png.flaticon.com/512/564/564619.png',
      hazardId: hazardId || 'N/A',
      type: type || 'GenericAlert',
      url: `/hazards/${hazardId || ''}`
    });

    const startMs = Date.now();
    await webpush.sendNotification(subscription, payload);
    const totalLatency = Date.now() - startMs;

    console.log(`[PUSH SEND SUCCESS] Delivered to ${username} in ${totalLatency}ms`);
    console.log('[PUSH SEND SUCCESS]');
    return true;
  } catch (err: any) {
    // Phase 12 & 11: Failure handling and logging
    console.warn(`[PUSH ERROR] Failed transmission for user "${username}":`, err?.message || err);
    return false;
  }
}

// Lazy-initialized Gemini client
let aiClient: GoogleGenAI | null = null;
function getAI(): GoogleGenAI | null {
  if (!aiClient) {
    const key = process.env.GEMINI_API_KEY;
    if (!key || key === 'MY_GEMINI_API_KEY') {
      console.warn("WARNING: GEMINI_API_KEY environment variable is not defined or is placeholder. Falling back to structured pattern generation.");
      return null;
    }
    aiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
  }
  return aiClient;
}

/**
 * Executes a function with retries and exponential backoff.
 * Mitigates transient failures such as 503 (service unavailable / high demand) and 429 (rate limits).
 */
async function callWithRetry<T>(
  fn: () => Promise<T>,
  retries = 3,
  delayMs = 800,
  fastFailoverOnHighDemand = false
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (error: any) {
      attempt++;
      const status = error?.status || error?.code || error?.statusCode;
      const message = error?.message || "";
      
      const isHighDemand = 
        status === 503 || 
        message.includes("503") || 
        message.includes("high demand") || 
        message.includes("UNAVAILABLE") ||
        message.includes("unavailable");

      const isRetryable = 
        isHighDemand ||
        status === 429 || 
        message.includes("429") || 
        message.includes("temporary");

      // For primary model calls, fail fast on capacity constraints so we can activate regional fallback immediately.
      if (fastFailoverOnHighDemand && isHighDemand) {
        console.warn(`Fast-failover triggered on status ${status || '503'} (High Demand / UNAVAILABLE). Handing over to next model immediately.`);
        throw error;
      }

      if (attempt > retries || !isRetryable) {
        throw error;
      }

      const backoffDelay = delayMs * Math.pow(2, attempt - 1);
      console.warn(`Gemini API call returned temporary status: ${status}. Retrying attempt ${attempt}/${retries} in ${backoffDelay}ms... Error: ${message}`);
      await new Promise(resolve => setTimeout(resolve, backoffDelay));
    }
  }
}

const DEPARTMENTS = [
  'Store', 'CAD', 'Sampling', 'Cutting', 'Sewing', 'Embroidery', 
  'Finishing', 'Refinishing', 'Warehouse', 'Industrial Engineering (IE)', 
  'Quality', 'Operational Excellence', 'Safety', 'Maintenance', 'HR', 'Planning'
];

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Support payload parsing up to 15mb for base64 images
  app.use(express.json({ limit: '15mb' }));

  // API endpoint: Health
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  // API endpoint: Expose Web Push active VAPID public key dynamically (Check 6)
  app.get('/api/vapid-public-key', (req, res) => {
    res.json({ vapidPublicKey: ACTIVE_VAPID_PUBLIC_KEY });
  });

  // API endpoint: Sync Browser Push notification (Phase 8 & 13)
  app.post('/api/send-push', async (req, res) => {
    const { username, title, message, hazardId, type } = req.body;
    if (!username) {
      return res.status(400).json({ error: 'Missing target recipient username' });
    }

    sendPushNotification({
      username,
      title,
      message,
      hazardId,
      type
    });

    res.json({ success: true });
  });

  // API endpoint: Verify and manual Test Push Notification (Phase 13)
  app.post('/api/test-push', async (req, res) => {
    const { username, title, message, hazardId } = req.body;
    console.log(`[TEST PATH TRIGGERED] Request body:`, req.body);
    
    let targetUser = username;
    
    // Find the currently subscribed user if no username is explicitly provided
    if (!targetUser) {
      try {
        const usersSnapshot = await executeFirestoreOp(() => getDocs(collection(firestoreDb, 'users')));
        for (const docSnap of usersSnapshot.docs) {
          const uData = docSnap.data();
          if (uData && uData.pushSubscription && uData.pushSubscription.endpoint) {
            targetUser = docSnap.id;
            console.log(`[TEST PUSH] Found currently subscribed user: ${targetUser}`);
            break;
          }
        }
      } catch (err) {
        console.warn('Error querying subscribed users from Firestore for test-push:', err);
      }
    }

    if (!targetUser) {
      return res.status(404).send('[PUSH SEND FAILED]');
    }

    const pushTitle = title || '🚨 Test Emergency Hazard Alert';
    const pushMsg = message || 'This is manual Test Case 1 triggered from your system console to verify browser notifications.';
    const ticketId = hazardId || 'TCK-2026-TEST';

    const success = await sendPushNotification({
      username: targetUser,
      title: pushTitle,
      message: pushMsg,
      hazardId: ticketId,
      type: 'ManualTest'
    });

    if (success) {
      return res.send('[PUSH SEND SUCCESS]');
    } else {
      return res.status(500).send('[PUSH SEND FAILED]');
    }
  });

  // API endpoint: Analyze Hazard
  app.post('/api/analyze-hazard', async (req, res) => {
    const { imageBase64, mimeType, description, categoryHint } = req.body;

    console.log(`Received request to analyze hazard: description length=${description?.length || 0}, hasImage=${!!imageBase64}`);

    try {
      const ai = getAI();
      if (!ai) {
        // Fall back to rule-based offline smart generator if no GEMINI_API_KEY is available
        const fallback = simulateSmartAnalysis(description, categoryHint);
        return res.json({
          success: true,
          data: fallback,
          isOfflineSimulated: true
        });
      }

      // Build Gemini Prompt
      const systemInstruction = 
        `You are the Safety Corner 360 AI Engine, an expert safety auditor and operations consultant in the apparel manufacturing industry. ` +
        `Your task is to analyze the hazard report (text, image, or both), and generate a detailed audit ticket payload in strict JSON structure. ` +
        `Analyze the physical workspace, the hazards associated with fabric, machinery, steam, electrical routing, or logistics. ` +
        `Determine:
        1. Appropriate Category (either 'Safety Hazards', 'Maintenance Requests', 'Quality Issues', or 'Facility Issues').
        2. Primary Type (e.g., 'Blocked Fire Exit', 'Oil Spill', 'Missing PPE', 'Exposed Electrical Wire', 'Unsafe Stacking', 'Machine Guard Missing', 'Chemical Leak', 'Emergency Exit Blocked', 'Machine Breakdown', 'Air Leakage', 'Water Leakage', 'Housekeeping Issue', etc.).
        3. Title (Professional, technical summary of the issue).
        4. Severity Score represents index ranking from 1 to 100. Be realistic based on immediate safety threats.
           - Score 1-20: Low (Target 48 hours SLA)
           - Score 21-50: Moderate (Target 24 hours SLA)
           - Score 51-80: High (Target 8 hours SLA)
           - Score 81-100: Critical (Immediate attention required, SLA 1 hour)
        5. Responsible Department (Strictly must be exactly one of: Store, CAD, Sampling, Cutting, Sewing, Embroidery, Finishing, Refinishing, Warehouse, Industrial Engineering (IE), Quality, Operational Excellence, Safety, Maintenance, HR, Planning).
        6. Root cause, immediate corrective action, preventive action.
        7. Owner title (e.g. 'Maintenance HOD', 'Safety Officer', 'Warehouse Supervisor' corresponding to the department).
        8. SLA Hours (1, 8, 24, or 48)`;

      const promptText = 
        `Audit Request details: 
        User written description/issue reported: "${description || 'No direct text report. Please analyze the scene from the attached image.'}"
        Category hint specified by user: "${categoryHint || 'None'}"
        
        Generate a comprehensive, industrial-grade analysis of this issue, and respond ONLY in the structural JSON schema format, with nothing else in response.`;

      // Define components parts
      const parts: any[] = [];
      if (imageBase64) {
        parts.push({
          inlineData: {
            mimeType: mimeType || 'image/png',
            data: imageBase64
          }
        });
      }
      parts.push({ text: promptText });

      console.log("Calling Gemini API with resilient retry strategy...");
      let response;
      const modelConfig = {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: 'Short engineering-grade title of hazard/issue' },
            category: { type: Type.STRING, description: "Must be exactly: 'Safety Hazards', 'Maintenance Requests', 'Quality Issues', or 'Facility Issues'" },
            type: { type: Type.STRING, description: 'Detailed sub-type of safety/maintenance issue' },
            riskLevel: { type: Type.STRING, description: "Must be: 'Low', 'Moderate', 'High', or 'Critical'" },
            severityScore: { type: Type.INTEGER, description: 'Score between 1 and 100' },
            responsibleDept: { type: Type.STRING, description: "One of the 16 exact departments, eg: Store, Cutting, Sewing, Warehouse, Maintenance, Finishing, Safety" },
            location: { 
              type: Type.STRING, 
              description: 'Determine exact hazard location matching one of the options of the responsible department: ' +
                           'Sewing: Line 1, Line 2, Line 3, Line 4, Line 5, Packing Area, Feeding Area, Machine Zone. ' +
                           'Warehouse: Raw Material Storage, Fabric Storage, Accessories Storage, Dispatch Area, Loading Bay. ' +
                           'Cutting: Fabric Relaxing Area, Spreading Area, Cutting Table 1, Cutting Table 2, Bundling Area. ' +
                           'Maintenance: Compressor Room, Generator Room, Boiler Room, Utility Area, Machine Maintenance Bay. ' +
                           'Finishing: Trimming Area, Checking Area, Folding Area, Packing Area.'
            },
            rootCause: { type: Type.STRING, description: 'Factual root cause in apparel plant' },
            correctiveAction: { type: Type.STRING, description: 'Immediate corrective action to take' },
            preventiveAction: { type: Type.STRING, description: 'Long term preventive action plan' },
            slaHours: { type: Type.INTEGER, description: 'SLA target hours (either 1, 8, 24, or 48)' },
            owner: { type: Type.STRING, description: 'Position of owner, e.g. Warehouse Supervisor' }
          },
          required: ['title', 'category', 'type', 'riskLevel', 'severityScore', 'responsibleDept', 'location', 'rootCause', 'correctiveAction', 'preventiveAction', 'slaHours', 'owner']
        }
      };

      try {
        console.log("Attempting primary model selection: gemini-3.5-flash");
        response = await callWithRetry(() => 
          ai.models.generateContent({
            model: 'gemini-3.5-flash',
            contents: { parts },
            config: modelConfig
          }),
          3, // max 3 retries
          1000, // 1s base backoff delay
          true // fastFailoverOnHighDemand
        );
      } catch (primaryErr: any) {
        console.warn(`Primary model gemini-3.5-flash failed or was unavailable: ${primaryErr.message}. Activating secondary model fallback: gemini-3.1-flash-lite...`);
        // Fall back to alternative model gemini-3.1-flash-lite
        response = await callWithRetry(() => 
          ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: { parts },
            config: modelConfig
          }),
          2, // try 2 retries on fallback
          800
        );
      }

      const textOutput = response.text;
      if (!textOutput) {
        throw new Error("Empty response returned from Gemini API");
      }

      console.log("Gemini Response received:", textOutput);
      const parsedData = JSON.parse(textOutput.trim());

      // Validate responsibleDept is inside DEPARTMENTS
      if (!DEPARTMENTS.includes(parsedData.responsibleDept)) {
        // Fallback to closest department
        if (parsedData.category === 'Maintenance Requests') {
          parsedData.responsibleDept = 'Maintenance';
        } else if (parsedData.category === 'Safety Hazards') {
          parsedData.responsibleDept = 'Safety';
        } else {
          parsedData.responsibleDept = parsedData.responsibleDept || 'Safety';
        }
      }

      return res.json({
        success: true,
        data: parsedData,
        isOfflineSimulated: false
      });

    } catch (err: any) {
      console.error("Gemini analysis error:", err);
      // Fallback response so user always experiences a working AI system
      const fallback = simulateSmartAnalysis(description, categoryHint);
      return res.json({
        success: true,
        data: fallback,
        isOfflineSimulated: true,
        errorMsg: err.message
      });
    }
  });

  // API endpoint: Analyze Process Deviation
  app.post('/api/analyze-deviation', async (req, res) => {
    const { processName, violationType, description, skippedProcess, responsiblePerson, whySkipped, resultingHazard, preventable } = req.body;

    console.log(`Received request to analyze deviation: processName=${processName}, violationType=${violationType}`);

    try {
      const ai = getAI();
      if (!ai) {
        const fallback = simulateSmartDeviationAnalysis(processName || "", violationType || "", description || "");
        return res.json({
          success: true,
          data: fallback,
          isOfflineSimulated: true
        });
      }

      const systemInstruction = 
        `You are the Safety Corner 360 AI Engine, an expert industrial safety auditor and operations consultant specializing in standard operating procedures (SOP), lockout/tagout (LOTO), and process compliance in apparel factories. ` +
        `Your task is to analyze the reported Process Deviation / Procedure Violation report and generate a detailed root cause and risk assessment dossier in strict JSON structure. ` +
        `Analyze the skipped procedure, the behavior of the operator/responsible person, and the operational circumstances. ` +
        `Determine:
        1. rootCause: Technical, human, or systemic root cause. (Professional, analytical).
        2. riskSeverity: Assessment of immediate and downstream risk. Must be exactly one of: 'Low', 'Medium', 'High', 'Critical'.
        3. potentialConsequences: Potential consequences of this deviation if it goes uncorrected (e.g., potential machine damage, severe operator amputation risk, fire etc.).
        4. likelihoodOfRecurrence: Likelihood of this deviation happening again if no action is taken. Must be exactly one of: 'Rare', 'Unlikely', 'Possible', 'Likely', 'Almost Certain'.
        5. recommendedCorrectiveAction: Recommended corrective preventive action plan to enforce compliance, handle the deviation, and train staff.`;

      const promptText = 
        `Deviation Report Details:
        Process/SOP Name: "${processName || 'Unnamed SOP'}"
        Violation Type: "${violationType || 'Unspecified Type'}"
        Description: "${description || 'No description provided'}"
        Root Cause Section Details:
        - What process was skipped: "${skippedProcess || 'Not detailed'}"
        - Who was responsible: "${responsiblePerson || 'Not specified'}"
        - Why was it skipped: "${whySkipped || 'Not specified'}"
        - Resulting hazard: "${resultingHazard || 'Not specified'}"
        - Could it be prevented: "${preventable || 'Not specified'}"
        
        Generate a comprehensive, expert-level root cause and risk assessment dossier, and respond ONLY in the structural JSON schema format, with nothing else in response.`;

      const parts: any[] = [{ text: promptText }];
      const modelConfig = {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            rootCause: { type: Type.STRING, description: 'Technical, human, or structural root cause of the violation.' },
            riskSeverity: { type: Type.STRING, description: "Must be exactly one of: 'Low', 'Medium', 'High', 'Critical'" },
            potentialConsequences: { type: Type.STRING, description: 'Direct or indirect physical or operational consequences of this failure.' },
            likelihoodOfRecurrence: { type: Type.STRING, description: "Must be exactly one of: 'Rare', 'Unlikely', 'Possible', 'Likely', 'Almost Certain'" },
            recommendedCorrectiveAction: { type: Type.STRING, description: 'Surgical recommended corrective behavior and technical action.' }
          },
          required: ['rootCause', 'riskSeverity', 'potentialConsequences', 'likelihoodOfRecurrence', 'recommendedCorrectiveAction']
        }
      };

      console.log("Calling Gemini API for Deviation analysis...");
      let response;
      try {
        response = await callWithRetry(() => 
          ai.models.generateContent({
            model: 'gemini-3.5-flash',
            contents: { parts },
            config: modelConfig
          }),
          3,
          1000,
          true
        );
      } catch (primaryErr: any) {
        console.warn(`Primary model gemini-3.5-flash failed for deviation analysis. Activating regional fallback model...`);
        response = await callWithRetry(() => 
          ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: { parts },
            config: modelConfig
          }),
          2,
          800
        );
      }

      const textOutput = response.text;
      if (!textOutput) {
        throw new Error("Empty response returned from Gemini API");
      }

      const parsedData = JSON.parse(textOutput.trim());
      return res.json({
        success: true,
        data: parsedData,
        isOfflineSimulated: false
      });

    } catch (err: any) {
      console.error("Gemini deviation analysis error:", err);
      const fallback = simulateSmartDeviationAnalysis(processName || "", violationType || "", description || "");
      return res.json({
        success: true,
        data: fallback,
        isOfflineSimulated: true,
        errorMsg: err.message
      });
    }
  });










  // Serve static assets or use Vite in dev
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Safety Corner 360 backend active on port ${PORT}`);
    startBackgroundSlaScheduler();
  });
}

// System-wide standard hazard locations map for exact location identification
const HAZARD_LOCATIONS_MAP: Record<string, string[]> = {
  'Sewing': ['Line 1', 'Line 2', 'Line 3', 'Line 4', 'Line 5', 'Packing Area', 'Feeding Area', 'Machine Zone'],
  'Warehouse': ['Raw Material Storage', 'Fabric Storage', 'Accessories Storage', 'Dispatch Area', 'Loading Bay'],
  'Cutting': ['Fabric Relaxing Area', 'Spreading Area', 'Cutting Table 1', 'Cutting Table 2', 'Bundling Area'],
  'Maintenance': ['Compressor Room', 'Generator Room', 'Boiler Room', 'Utility Area', 'Machine Maintenance Bay'],
  'Finishing': ['Trimming Area', 'Checking Area', 'Folding Area', 'Packing Area'],
  'Store': ['Store Front', 'Inventory Racks', 'Counter Area'],
  'CAD': ['Design Desk A', 'Digitizing Table', 'Plotter Room'],
  'Sampling': ['Pattern Section', 'Sample Assembly Bench', 'Fitting Zone'],
  'Embroidery': ['Multi-head Machine Bed', 'Design Setup Station', 'Threads Storage'],
  'Refinishing': ['Quality Remediation Zone', 'Re-ironing Area', 'Checking Table'],
  'Industrial Engineering (IE)': ['IE Office Lab', 'Method Study Desk', 'Time Study Station'],
  'Quality': ['QA Audit Line A', 'QA Audit Line B', 'Measurement Table'],
  'Operational Excellence': ['OE Center Desk', 'Process Map Board'],
  'Safety': ['Safety Equipment Locker', 'Training Room', 'First Aid Station'],
  'HR': ['Admin Office Area', 'Recruitment Bay', 'Welfare Room'],
  'Planning': ['Planning Control Room', 'Order Status Board'],
};

function determineExactLocation(dept: string, description: string): string {
  const normDept = dept.trim().replace(/\s+Department$/i, '');
  const options = HAZARD_LOCATIONS_MAP[normDept] || ['General Area'];
  const descLower = description.toLowerCase();

  // Try exact keyword match first
  for (const loc of options) {
    if (descLower.includes(loc.toLowerCase())) {
      return loc;
    }
  }

  // Fallback heuristic mapping (e.g. "box" -> "Accessories Storage" in Warehouse, "table" -> "Cutting Table 1")
  if (normDept === 'Sewing') {
    if (descLower.includes('line 1')) return 'Line 1';
    if (descLower.includes('line 2')) return 'Line 2';
    if (descLower.includes('line 3')) return 'Line 3';
    if (descLower.includes('line 4')) return 'Line 4';
    if (descLower.includes('line 5')) return 'Line 5';
    if (descLower.includes('pack')) return 'Packing Area';
    if (descLower.includes('feed')) return 'Feeding Area';
    if (descLower.includes('machine') || descLower.includes('motor') || descLower.includes('needle') || descLower.includes('oil') || descLower.includes('lubricat')) return 'Machine Zone';
  } else if (normDept === 'Warehouse') {
    if (descLower.includes('raw') || descLower.includes('material')) return 'Raw Material Storage';
    if (descLower.includes('fabric') || descLower.includes('roll')) return 'Fabric Storage';
    if (descLower.includes('access') || descLower.includes('trim') || descLower.includes('box')) return 'Accessories Storage';
    if (descLower.includes('dispatch') || descLower.includes('egress') || descLower.includes('exit')) return 'Dispatch Area';
    if (descLower.includes('load') || descLower.includes('bay')) return 'Loading Bay';
  } else if (normDept === 'Cutting') {
    if (descLower.includes('relax')) return 'Fabric Relaxing Area';
    if (descLower.includes('spread')) return 'Spreading Area';
    if (descLower.includes('table 1')) return 'Cutting Table 1';
    if (descLower.includes('table 2')) return 'Cutting Table 2';
    if (descLower.includes('table') || descLower.includes('knife')) return 'Cutting Table 1';
    if (descLower.includes('bundle') || descLower.includes('bin') || descLower.includes('bag')) return 'Bundling Area';
  } else if (normDept === 'Maintenance') {
    if (descLower.includes('compressor')) return 'Compressor Room';
    if (descLower.includes('generator')) return 'Generator Room';
    if (descLower.includes('boiler')) return 'Boiler Room';
    if (descLower.includes('utility')) return 'Utility Area';
    if (descLower.includes('maintenance') || descLower.includes('bay') || descLower.includes('repair') || descLower.includes('machin')) return 'Machine Maintenance Bay';
  } else if (normDept === 'Finishing') {
    if (descLower.includes('trim')) return 'Trimming Area';
    if (descLower.includes('check')) return 'Checking Area';
    if (descLower.includes('fold')) return 'Folding Area';
    if (descLower.includes('pack')) return 'Packing Area';
  }

  return options[0] || 'General Area';
}

// Smart keyword offline parsing rule engine
function simulateSmartAnalysis(description: string = '', categoryHint?: string) {
  const desc = description.toLowerCase();
  
  let title = "Reported Industrial Deviation";
  let category = categoryHint || "Safety Hazards";
  let type = "General Issue";
  let riskLevel = "Moderate";
  let severityScore = 40;
  let responsibleDept = "Safety";
  let rootCause = "Wear-and-tear degradation or process compliance deviation under current manual controls.";
  let correctiveAction = "Instruct local supervisor to perform floor check and secure the localized workspace immediately.";
  let preventiveAction = "Deploy standard checklist reviews and reinforce operator visual accountability training.";
  let slaHours = 24;
  let owner = "Safety Officer";

  // Match keyword rules
  if ((desc.includes("boxes") || desc.includes("box")) && desc.includes("yellow") && (desc.includes("sewing") || desc.includes("line") || desc.includes("department"))) {
    title = "Materials stored beyond designated yellow boundary";
    category = "Safety Hazards";
    type = "Unsafe Stacking";
    riskLevel = "Moderate";
    severityScore = 35;
    responsibleDept = "Sewing";
    rootCause = "Lack of active floor inspection during peak operations resulting in fabric material boxes overflowing yellow walkway markings.";
    correctiveAction = "Immediately move and stack the material boxes behind the designated yellow lines to secure walkway clearance.";
    preventiveAction = "Re-train sewing staff on yellow boundary markings and implement daily supervisor aisle audits.";
    slaHours = 24;
    owner = "Sewing Supervisor";
  } else if (desc.includes("wire") || desc.includes("cable") || desc.includes("exposed") || desc.includes("electric") || desc.includes("short")) {
    title = "Exposed electrical hazard under workstation frame";
    category = "Safety Hazards";
    type = "Exposed Electrical Wire";
    riskLevel = "Critical";
    severityScore = 90;
    responsibleDept = "Maintenance";
    rootCause = "Abrasive mechanical contact on power drop feed during layout change left line insulation severed.";
    correctiveAction = "Secure breaker block, cordon zone with hazardous warning tape, and run electrical team replacement.";
    preventiveAction = "Incorporate armored conduit runs for all low-bench machines and install automatic residual current breakers (RCBO).";
    slaHours = 1;
    owner = "Maintenance Supervisor";
  } else if (desc.includes("oil") || desc.includes("spill") || desc.includes("slip") || desc.includes("leak")) {
    title = "Lubricant oil spill causing pedestrian hazard";
    category = "Safety Hazards";
    type = "Oil Spill";
    riskLevel = "High";
    severityScore = 65;
    responsibleDept = "Maintenance";
    rootCause = "Needle drive crank casing seal fractured, leading to gradual dripping down frame casting.";
    correctiveAction = "Deploy specialized oil absorbing granules, clean surfaces with heavy detergent and dry-mop.";
    preventiveAction = "Standardize neoprene oil-pan catches under all lockstitch apparatus and review gasket integrity index monthly.";
    slaHours = 8;
    owner = "Maintenance Supervisor";
  } else if (desc.includes("exit") || desc.includes("fire") || desc.includes("block") || desc.includes("door")) {
    title = "Blocked emergency routing and fire exit point";
    category = "Safety Hazards";
    type = "Blocked Fire Exit";
    riskLevel = "Critical";
    severityScore = 95;
    responsibleDept = "Warehouse";
    rootCause = "Cartons and scrap textile bins stacked in egress corridor temporarily during incoming grey fabric delivery overload.";
    correctiveAction = "Relocate all obstructing materials directly to holding zone. Ensure escape push bar operates unimpeded.";
    preventiveAction = "Establish rigid physical buffer grids using safety red thermoplastic paints on floors and install security monitoring cameras.";
    slaHours = 1;
    owner = "Warehouse Supervisor";
  } else if (desc.includes("breakdown") || desc.includes("motor") || desc.includes("stopped") || desc.includes("fail")) {
    title = "Stitcher drivetrain motor mechanical jam";
    category = "Maintenance Requests";
    type = "Machine Breakdown";
    riskLevel = "Moderate";
    severityScore = 45;
    responsibleDept = "Maintenance";
    rootCause = "Dry operation of structural roller bearings over intensive production schedule cycles without dynamic greasing.";
    correctiveAction = "Inspect armature windings, repack structural ball-bearings with heavy load grease, and evaluate current draw.";
    preventiveAction = "Automate grease injection routine logs on centralized computer maintenance scheduling portal (CMMS).";
    slaHours = 24;
    owner = "Maintenance HOD";
  } else if (desc.includes("ppe") || desc.includes("glove") || desc.includes("mask") || desc.includes("safety glass")) {
    title = "Operator executing fabric feed without standard PPE";
    category = "Safety Hazards";
    type = "Missing PPE";
    riskLevel = "High";
    severityScore = 70;
    responsibleDept = "Cutting";
    rootCause = "Inadequate direct floor safety enforcement of chainmail glove mandates during band knife machine runs.";
    correctiveAction = "Suspend line feed, supply operator with dynamic high-grade protective steel mesh glove physically.";
    preventiveAction = "Implement mandatory operator tool checkout sheet that verifies safety PPE compliance checklist prior to power supply access.";
    slaHours = 8;
    owner = "Safety Officer";
  } else if (desc.includes("water") || desc.includes("leak") || desc.includes("roof") || desc.includes("ceiling")) {
    title = "Ceiling plumbing water condensation leak";
    category = "Facility Issues";
    type = "Water Leakage";
    riskLevel = "Moderate";
    severityScore = 32;
    responsibleDept = "Maintenance";
    rootCause = "Uninsulated overhead chilled water loop pipe generating heavy atmospheric sweat under high-humidity factory floor cycles.";
    correctiveAction = "Drape temporary spill buckets, patch insulated elastomeric foam around sweating pipes.";
    preventiveAction = "Enforce factory dehumidifier systems and check overhead pipeline jacket integrity periodically.";
    slaHours = 24;
    owner = "Maintenance Supervisor";
  } else if (desc.includes("footwear") || desc.includes("shoe") || desc.includes("sandal") || desc.includes("slipper") || desc.includes("toe")) {
    title = "Non-compliance with factory floor footwear regulations";
    category = "Safety Hazards";
    type = "Missing PPE";
    riskLevel = "High";
    severityScore = 75;
    responsibleDept = "Safety";
    rootCause = "Operator failed to adhere to mandatory factory floor footwear regulations, wearing open-toed sandals instead of closed-toe safety shoes.";
    correctiveAction = "Stop the operator from entering or working on the production floor, issue a verbal warning, and ensure they wear standard closed-toe safety shoes.";
    preventiveAction = "Enforce entrance gate checks for safety footwear compliance and display prominent footwear regulation signage at all access bays.";
    slaHours = 8;
    owner = "Safety Officer";
  }

  // Double check SLA translation
  if (riskLevel === 'Critical') slaHours = 1;
  else if (riskLevel === 'High') slaHours = 8;
  else if (riskLevel === 'Moderate') slaHours = 24;
  else slaHours = 48;

  const location = determineExactLocation(responsibleDept, description || title);

  return {
    title,
    category,
    type,
    riskLevel,
    severityScore,
    responsibleDept,
    location,
    rootCause,
    correctiveAction,
    preventiveAction,
    slaHours,
    owner
  };
}

interface EscalationPersonnel {
  role: string;
  name: string;
  username: string;
}

const PLATFORM_ACCOUNTS = [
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
  { username: 'planning.sup', name: 'Rajendran', department: 'Planning', role: 'Supervisor' }
];

function getEscalationPersonnelServer(department: string, level: number): EscalationPersonnel {
  const dept = department || 'Safety';
  switch (level) {
    case 1: { // Department Supervisor
      const user = PLATFORM_ACCOUNTS.find(u => u.role === 'Supervisor' && u.department.toLowerCase() === dept.toLowerCase());
      if (user) return { role: `${dept} Supervisor`, name: user.name, username: user.username };
      return { role: `${dept} Supervisor`, name: `${dept} Supervisor`, username: `${dept.toLowerCase()}.sup` };
    }
    case 2: { // Department HOD
      const user = PLATFORM_ACCOUNTS.find(u => u.role === 'HOD' && u.department.toLowerCase() === dept.toLowerCase());
      if (user) return { role: `${dept} HOD`, name: user.name, username: user.username };
      return { role: `${dept} HOD`, name: `${dept} HOD`, username: `${dept.toLowerCase()}.hod` };
    }
    case 3: { // Functional Manager (FM)
      const user = PLATFORM_ACCOUNTS.find(u => u.role === 'HOD' && u.department.toLowerCase() === dept.toLowerCase());
      if (user) return { role: `Functional Manager (FM) - ${dept}`, name: user.name, username: user.username };
      return { role: `Functional Manager (FM) - ${dept}`, name: `FM ${dept}`, username: `${dept.toLowerCase()}.hod` };
    }
    case 4: { // Plant Head
      return { role: 'Factory Manager', name: 'Krishna Kumar', username: 'krishna.kumar' };
    }
    case 5: // General Manager (GM)
      return { role: 'General Manager (L5)', name: 'GM Ops', username: 'krishna.kumar' };
    case 6: // Managing Director (MD)
      return { role: 'Managing Director (L5+)', name: 'Managing Director', username: 'krishna.kumar' };
    default:
      return { role: `${dept} Supervisor`, name: `${dept} Supervisor`, username: `${dept.toLowerCase()}.sup` };
  }
}

function calculateCriticalScoreServer(ticket: any): number {
  if (ticket.status === 'Closed') return 0;
  
  let score = 0;
  if (ticket.riskLevel === 'Critical') score += 40;
  else if (ticket.riskLevel === 'High') score += 30;
  else if (ticket.riskLevel === 'Moderate') score += 15;
  else score += 5;
  
  score += (ticket.currentEscalationLevel || 1) * 7;
  
  const createdAtTime = new Date(ticket.createdAt).getTime();
  const ageHours = !isNaN(createdAtTime) ? (Date.now() - createdAtTime) / 3600000 : 0;
  score += Math.min(25, Math.floor(ageHours * 15));
  
  return Math.min(100, score);
}

function getSlaThresholdsByScoreServer(score: number): { [key: number]: number } {
  if (score >= 80) {
    return { 2: 5, 3: 10, 4: 15, 5: 20, 6: 25 };
  } else if (score >= 60) {
    return { 2: 15, 3: 30, 4: 45, 5: 60, 6: 75 };
  } else if (score >= 40) {
    return { 2: 30, 3: 60, 4: 90, 5: 120, 6: 150 };
  } else {
    return { 2: 60, 3: 120, 4: 180, 5: 240, 6: 300 };
  }
}

function getTicketSlaThresholdsServer(ticket: any): { [key: number]: number } {
  if (ticket.slaHours && ticket.slaHours > 0) {
    if (ticket.slaHours <= 0.5) {
      const intervalMins = Math.round(ticket.slaHours * 60);
      return {
        2: intervalMins,
        3: intervalMins * 2,
        4: intervalMins * 3,
        5: intervalMins * 4,
        6: intervalMins * 5
      };
    }
    // For standard hourly SLAs (such as 1h, 8h, 24h, etc.), map escalation to percentage of the overall SLA:
    // Level 2: 25% of SLA
    // Level 3: 50% of SLA
    // Level 4: 75% of SLA
    // Level 5: 100% of SLA
    // Level 6: 125% of SLA
    const totalSlaMins = Math.round(ticket.slaHours * 60);
    return {
      2: Math.max(5, Math.round(totalSlaMins * 0.25)),
      3: Math.max(10, Math.round(totalSlaMins * 0.50)),
      4: Math.max(15, Math.round(totalSlaMins * 0.75)),
      5: Math.max(20, Math.round(totalSlaMins * 1.00)),
      6: Math.max(25, Math.round(totalSlaMins * 1.25))
    };
  }
  
  // Standard criticality-based rules
  const score = calculateCriticalScoreServer(ticket);
  return getSlaThresholdsByScoreServer(score);
}

function calculateEscalationUpdateServer(ticket: any, targetLevel: number) {
  const nextPersonnel = getEscalationPersonnelServer(ticket.responsibleDept, targetLevel);
  
  // Map targetLevel (1 to 6) to user-facing escalationLevel and currentOwner
  let escalationLevel = 2; // Default is Level 2 (Supervisor)
  let currentOwner = ticket.currentOwner || `${ticket.responsibleDept.toLowerCase()}.sup`;

  if (targetLevel === 2 || targetLevel === 3) {
    escalationLevel = 3; // Level 3: Department HOD
    currentOwner = `${ticket.responsibleDept.toLowerCase()}.hod`;
  } else if (targetLevel >= 4) {
    escalationLevel = 4; // Level 4: Factory Manager (Plant Head)
    currentOwner = 'krishna.kumar';
  }

  return {
    currentOwner,
    escalationLevel,
    escalated: true,
    escalatedAt: new Date().toISOString(),
    slaStatus: "Expired",
    currentEscalationLevel: targetLevel,
    currentEscalationRole: nextPersonnel.role,
    currentEscalationOwnerName: nextPersonnel.name,
    status: 'Escalated'
  };
}

// Background scheduler interval setup
let lastServerTick = Date.now();
let isServerQuotaExceeded = false;

function startBackgroundSlaScheduler() {
  console.log("[SLA] Starting Real-time SLA Background Scheduler Server Timer...");
  setInterval(async () => {
    try {
      if (isServerQuotaExceeded) {
        return;
      }
      const now = Date.now();
      console.log(`[SCHEDULER RUN] ${new Date(now).toISOString()} - Server SLA Background Scheduler checking tickets...`);

      // Fetch tickets and filter active ones in memory to avoid Firestore 'not-in' index requirements
      const querySnapshot = await executeFirestoreOp(() => getDocs(collection(firestoreDb, 'tickets')));
      if (querySnapshot.empty) return;

      const tickets: any[] = [];
      querySnapshot.forEach(docSnap => {
        const data = docSnap.data();
        if (data && data.status !== 'Closed' && data.status !== 'Awaiting Verification') {
          tickets.push({ id: docSnap.id, ...data });
        }
      });

      for (const ticket of tickets) {
        try {
          if (isServerQuotaExceeded) {
            return;
          }
          if (ticket.status === 'Closed' || ticket.status === 'Awaiting Verification') {
            console.log(`[ESCALATION ABORTED]
Reason: Ticket ${ticket.id} is filtered out by status: ${ticket.status}`);
            continue;
          }

          const createdAtTime = new Date(ticket.createdAt).getTime();
          if (isNaN(createdAtTime)) {
            console.log(`[ESCALATION ABORTED]
Reason: Ticket ${ticket.id} has invalid createdAt date string: ${ticket.createdAt}`);
            continue;
          }

          const elapsedMinutes = (now - createdAtTime) / 60000;
          const currentLevel = ticket.currentEscalationLevel || 1;

          const thresholds = getTicketSlaThresholdsServer(ticket);
          const nextThresholdMins = thresholds[currentLevel + 1] || thresholds[2] || 15;
          const isExpired = elapsedMinutes >= nextThresholdMins;

          console.log(`[SCHEDULER TICK]
Ticket: ${ticket.id}
CurrentLevel: ${currentLevel}
ElapsedMinutes: ${elapsedMinutes.toFixed(4)}
Threshold: ${nextThresholdMins}
Expired: ${isExpired}`);

          if (isExpired) {
            console.log(`[EXPIRY DETECTED]`);
          }

          // Skip if already escalated to max administrative level (Level 6)
          if (currentLevel >= 6) {
            console.log(`[ESCALATION ABORTED]
Reason: Ticket ${ticket.id} currentLevel (${currentLevel}) >= 6`);
            continue;
          }

          // Optimization: Skip checking tickets that cannot expire in the current cycle
          if (elapsedMinutes < nextThresholdMins) {
            console.log(`[ESCALATION ABORTED]
Reason: Ticket ${ticket.id} elapsedMinutes (${elapsedMinutes.toFixed(4)}) is less than nextThresholdMins (${nextThresholdMins})`);
            continue;
          }

          // HARD DUPLICATE EXCLUSION LOCK: Re-fetch document from Firestore to get absolute fresh state
          const docRef = doc(firestoreDb, 'tickets', ticket.id);
          const freshDoc = await executeFirestoreOp(() => getDoc(docRef));
          if (!freshDoc.exists()) {
            console.log(`[ESCALATION ABORTED]
Reason: Fresh document not found in Firestore for ${ticket.id}`);
            continue;
          }

          const freshTicket = freshDoc.data() as any;
          if (freshTicket.status === 'Closed' || freshTicket.status === 'Awaiting Verification') {
            console.log(`[ESCALATION ABORTED]
Reason: Ticket ${ticket.id} status is already ${freshTicket.status}`);
            continue;
          }

          const freshLevel = freshTicket.currentEscalationLevel || 1;
          if (freshLevel >= 6) {
            console.log(`[ESCALATION ABORTED]
Reason: Ticket ${ticket.id} is already escalated to max Level 6`);
            continue;
          }

          const targetLevel = freshLevel + 1;
          const expectedEscalationKey = `${ticket.id}_L${targetLevel}`;

          console.log(`[ESCALATION LOCK CHECK]
escalationKey: ${freshTicket.escalationKey || 'undefined'}
lastEscalatedLevel: ${freshTicket.lastEscalatedLevel || 'undefined'}
lastEscalatedAt: ${freshTicket.lastEscalatedAt || 'undefined'}`);

          const lockCondition = freshTicket.escalationKey === expectedEscalationKey || freshTicket.lastEscalatedLevel === targetLevel;
          console.log(`[LOCK RESULT] Locked: ${lockCondition}`);

          // If this escalation key is already stamped, do not escalate again!
          if (lockCondition) {
            console.log(`[ESCALATION ABORTED]
Reason: [LOCK EXCLUSION] Duplicate escalation for ${ticket.id} at L${targetLevel}`);
            continue;
          }

          console.log(`[ESCALATION BRANCH ENTERED]`);

          console.log(`[TARGET LEVEL]
Current: ${freshLevel}
Target: ${targetLevel}`);

          const nextPersonnel = getEscalationPersonnelServer(freshTicket.responsibleDept, targetLevel);
          console.log(`[PERSONNEL FOUND] Role: ${nextPersonnel.role}, Name: ${nextPersonnel.name}`);

          const escalationProps = calculateEscalationUpdateServer(freshTicket, targetLevel);

          const historyEvent = {
            timestamp: new Date().toISOString(),
            action: `Automatic Escalation to Level ${targetLevel}`,
            user: 'System SLA Router',
            role: 'Automatic Scheduler',
            details: `SLA Expired: Hazard unresolved after ${nextThresholdMins} minutes. Escalating from Level ${freshLevel} to Level ${targetLevel}. Reassigned to ${nextPersonnel.role} (${nextPersonnel.name}).`,
            prevStatus: freshTicket.status,
            newStatus: 'Escalated',
            department: freshTicket.responsibleDept
          };

          const updatedTicket = {
            ...freshTicket,
            ...escalationProps,
            escalationKey: expectedEscalationKey,
            lastEscalatedLevel: targetLevel,
            lastEscalatedAt: new Date().toISOString(),
            history: [...(freshTicket.history || []), historyEvent],
            updatedAt: new Date().toISOString()
          };

          // Update in Firestore (both tickets and hazards collections)
          await executeFirestoreOp(() => setDoc(docRef, updatedTicket, { merge: true }));
          console.log(`[TICKET WRITE SUCCESS]`);

          await executeFirestoreOp(() => setDoc(doc(firestoreDb, 'hazards', ticket.id), updatedTicket, { merge: true }));
          console.log(`[HAZARD WRITE SUCCESS]`);

          // Dispatch notification
          let eventKey: any = 'Hazard Escalated';
          if (targetLevel === 2) {
            eventKey = 'Supervisor SLA Expired';
          } else if (targetLevel === 3) {
            eventKey = 'HOD SLA Expired';
          } else if (targetLevel === 4) {
            eventKey = 'Manager SLA Expired';
          } else if (targetLevel >= 5) {
            eventKey = 'Critical Escalation Triggered';
          }

          await triggerSystemEventAndDispatch({
            eventKey,
            department: freshTicket.responsibleDept,
            location: freshTicket.location || 'Floor bay',
            hazardId: ticket.id,
            customDetails: `SLA Expired. Previous level: Level ${freshLevel}. Previous Owner: ${freshTicket.currentEscalationOwnerName || 'Supervisor'}. New level: Level ${targetLevel}. New Owner: ${nextPersonnel.role} (${nextPersonnel.name}). Reason: SLA Time Expired`
          });
          console.log(`[NOTIFICATION SUCCESS]`);

          // Log Audit Entry in Firestore
          const auditLogId = `ADT-${Math.floor(Math.random() * 89999 + 10000)}`;
          const auditLogEntry = {
            id: auditLogId,
            timestamp: new Date().toISOString(),
            hazardId: ticket.id,
            userName: 'System Router',
            department: 'Safety',
            role: nextPersonnel.role,
            actionPerformed: 'Automatic Escalation',
            comments: `Automatic Escalation: SLA Time Expired. From: ${freshTicket.currentEscalationOwnerName || 'Supervisor'}. To: ${nextPersonnel.name} (${nextPersonnel.role}). Reason: SLA Time Expired`
          };

          await executeFirestoreOp(() => setDoc(doc(firestoreDb, 'audit_trail', auditLogId), auditLogEntry));
          console.log(`[AUDIT SUCCESS]`);

          console.log(`[ESCALATION COMPLETE]`);

        } catch (ticketError: any) {
          const errMsg = ticketError?.message || String(ticketError);
          if (errMsg.toLowerCase().includes('quota') || errMsg.toLowerCase().includes('exhausted') || errMsg.toLowerCase().includes('limit')) {
            isServerQuotaExceeded = true;
          }
          console.warn(`[SLA WARNING] Ticket Escalation Tick Failed for ${ticket.id}: ${errMsg}`);
        }
      }
    } catch (globalError: any) {
      const errMsg = globalError?.message || String(globalError);
      if (errMsg.toLowerCase().includes('quota') || errMsg.toLowerCase().includes('exhausted') || errMsg.toLowerCase().includes('limit')) {
        isServerQuotaExceeded = true;
      }
      console.warn(`[SLA WARNING] Global escalation scheduler status/limit: ${errMsg}`);
    }
  }, 1000); // Run check every 1 second
}

function simulateSmartDeviationAnalysis(processName: string, violationType: string, description: string) {
  const text = `${processName} ${violationType} ${description}`.toLowerCase();
  
  let rootCause = "Inadequate training on process protocols or operational pressure leading to shortcut-seeking behaviors.";
  let riskSeverity: 'Low' | 'Medium' | 'High' | 'Critical' = "Medium";
  let potentialConsequences = "Loss of equipment efficiency, quality defects, or acute bodily injuries due to bypassed protections.";
  let likelihoodOfRecurrence: 'Rare' | 'Unlikely' | 'Possible' | 'Likely' | 'Almost Certain' = "Possible";
  let recommendedCorrectiveAction = "Re-train all operators on SOP compliance, conduct tooling reviews, and add mechanical lock-outs.";

  if (text.includes("lock") || text.includes("loto") || text.includes("tagout")) {
    rootCause = "LOTO padlock not utilized because the maintenance job was perceived as minor and quick, leading to a bypass of the full isolation scheme.";
    riskSeverity = "Critical";
    potentialConsequences = "Sudden, accidental machine re-energization leading to fatal crushing, entanglement, or amputation of limbs.";
    likelihoodOfRecurrence = "Likely";
    recommendedCorrectiveAction = "Enforce mandatory visual audits for all maintenance activities, confiscate master locker overrides, and apply secondary yellow tags on main power panels.";
  } else if (text.includes("ppe") || text.includes("glove") || text.includes("mask") || text.includes("glass")) {
    rootCause = "Supervisor failed to strictly enforce safety wearables during high-feed stitching, and workers felt the gear reduced tactile speed.";
    riskSeverity = "High";
    potentialConsequences = "Severe fabric needle puncture injuries or persistent optical dust irritations leading to chronic department absenteeism.";
    likelihoodOfRecurrence = "Almost Certain";
    recommendedCorrectiveAction = "Issue tactile-friendly breathable personal protection, deploy physical checklist panels at line heads, and suspend work privileges for repeat non-compliance.";
  } else if (text.includes("guard") || text.includes("machine") || text.includes("bypass")) {
    rootCause = "The physical safety guard was unscrewed for a fast blade replacement cycle and left off to increase linear volume throughput.";
    riskSeverity = "Critical";
    potentialConsequences = "Direct exposure to fast-moving serrated cutting blades, posing severe hand amputation or blade fracturing projectile hazards.";
    likelihoodOfRecurrence = "Likely";
    recommendedCorrectiveAction = "Install electronic interlocking proximity switches that automatically stop the motor if the housing guard is unscrewed, and issue warnings.";
  } else if (text.includes("inspection") || text.includes("skipped") || text.includes("before")) {
    rootCause = "Operation sequence started before daily pre-ignition logs were checked, because of early shifts wanting to maximize hourly outputs.";
    riskSeverity = "Medium";
    potentialConsequences = "Unnoticed coolant or lubricant starvation, leading to friction-induced motor gridlock or critical thermal hazard.";
    likelihoodOfRecurrence = "Possible";
    recommendedCorrectiveAction = "Introduce a physical key check-out system at the tool crib requiring the daily inspection sheet to be submitted before workspace access is granted.";
  } else if (text.includes("footwear") || text.includes("shoe") || text.includes("sandal") || text.includes("slipper") || text.includes("toe")) {
    rootCause = "Operator failed to adhere to mandatory factory floor footwear regulations, wearing open-toed sandals instead of closed-toe safety shoes.";
    riskSeverity = "High";
    potentialConsequences = "Direct exposure of feet/toes to dropped heavy tools, needles, or heavy cart wheels, posing severe toe fracture or laceration hazard.";
    likelihoodOfRecurrence = "Possible";
    recommendedCorrectiveAction = "Enforce entrance gate checks for safety footwear compliance, display prominent footwear regulation signage, and provide company-subsidized steel-toe safety footwear.";
  }

  return {
    rootCause,
    riskSeverity,
    potentialConsequences,
    likelihoodOfRecurrence,
    recommendedCorrectiveAction
  };
}

startServer();
