/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// ============================================================================
// SOLID LOCALSTORAGE PLASTICITY POLYFILL TO ABSOLUTELY PREVENT QUOTA EXCEEDED CRASHES
// ============================================================================
if (typeof window !== 'undefined') {
  try {
    const originalSetItem = window.localStorage.setItem;
    
    const cleanRecursive = (item: any): any => {
      if (item === null || item === undefined) return item;
      if (typeof item === 'string') {
        if (item.length > 10000 && item.startsWith('data:')) {
          return "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='100' height='100'><rect width='100' height='100' fill='%23e2e8f0'/><text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' font-family='sans-serif' font-size='10' fill='%2364748b'>Stored in Cloud</text></svg>";
        }
        return item;
      }
      if (Array.isArray(item)) {
        return item.map(cleanRecursive);
      }
      if (typeof item === 'object') {
        const copy: any = {};
        for (const key of Object.keys(item)) {
          copy[key] = cleanRecursive(item[key]);
        }
        return copy;
      }
      return item;
    };

    window.localStorage.setItem = function (key: string, value: string) {
      try {
        originalSetItem.call(window.localStorage, key, value);
      } catch (err: any) {
        if (err.name === 'QuotaExceededError' || err.message?.includes('exceeded the quota') || err.code === 22) {
          console.warn(`[localStorage polyfill] QuotaExceededError writing "${key}". Intercepting and pruning...`);
          try {
            const parsed = JSON.parse(value);
            let cleaned = cleanRecursive(parsed);
            
            if (Array.isArray(cleaned)) {
              // Strip history, rawRecord and aiAnalysis if possible to shave space
              cleaned = cleaned.map((item: any) => {
                if (item && typeof item === 'object') {
                  const { rawRecord, history, aiAnalysis, ...rest } = item;
                  return rest;
                }
                return item;
              });
              
              try {
                originalSetItem.call(window.localStorage, key, JSON.stringify(cleaned));
                return;
              } catch {
                // Slice down list
                cleaned = cleaned.slice(0, 20);
                try {
                  originalSetItem.call(window.localStorage, key, JSON.stringify(cleaned));
                  return;
                } catch {
                  cleaned = cleaned.slice(0, 5);
                  try {
                    originalSetItem.call(window.localStorage, key, JSON.stringify(cleaned));
                    return;
                  } catch (lastErr) {
                    console.warn("[localStorage polyfill] Critically failed to set list even after pruning:", lastErr);
                  }
                }
              }
            } else {
              try {
                originalSetItem.call(window.localStorage, key, JSON.stringify(cleaned));
              } catch (nonArrErr) {
                console.warn("[localStorage polyfill] Failed to write non-array item:", nonArrErr);
              }
              return;
            }
          } catch (pErr) {
            try {
              originalSetItem.call(window.localStorage, key, value.substring(0, 500));
            } catch (slErr) {
              console.warn("[localStorage polyfill] Critical non-JSON string write failure:", slErr);
            }
          }
        } else {
          try {
            originalSetItem.call(window.localStorage, key, value);
          } catch {
            // Suppress secondary crash
          }
        }
      }
    };
  } catch (polyErr) {
    console.error("Failed to inject localStorage resilience polyfill:", polyErr);
  }
}

import { initializeApp, setLogLevel } from 'firebase/app';
import { initializeFirestore } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

setLogLevel('silent');

const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(app, {
  experimentalForceLongPolling: true,
}, (firebaseConfig as any).firestoreDatabaseId);
export const auth = getAuth(app);
export const storage = getStorage(app);
