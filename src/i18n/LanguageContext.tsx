/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { db as firestore } from '../db/firebaseConfig';
import { doc, getDoc, updateDoc } from 'firebase/firestore';

export type LanguageType = 'en' | 'ta' | 'kn';

interface LanguageContextProps {
  currentLanguage: LanguageType;
  setLanguage: (lang: LanguageType) => Promise<void>;
  t: (key: string, variables?: Record<string, string | number>) => string;
  loading: boolean;
}

const LanguageContext = createContext<LanguageContextProps | undefined>(undefined);

// In-memory cache for loaded languages
const languageCache: Record<LanguageType, any | null> = {
  en: null,
  ta: null,
  kn: null,
};

export function LanguageProvider({ children, loggedInUser }: { children: ReactNode; loggedInUser?: any }) {
  const [currentLanguage, setCurrentLanguageState] = useState<LanguageType>('en');
  const [dictionary, setDictionary] = useState<any | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  // Lazy load file content asynchronously based on standard split-chunks import
  const lazyLoadDictionary = async (lang: LanguageType): Promise<any> => {
    if (languageCache[lang]) {
      return languageCache[lang];
    }
    
    let loadedDict: any;
    try {
      if (lang === 'en') {
        const mod = await import('./en');
        loadedDict = mod.default;
      } else if (lang === 'ta') {
        const mod = await import('./ta');
        loadedDict = mod.default;
      } else if (lang === 'kn') {
        const mod = await import('./kn');
        loadedDict = mod.default;
      }
      languageCache[lang] = loadedDict;
      return loadedDict;
    } catch (err) {
      console.error(`Failed to lazy load translation dictionary for language code: ${lang}`, err);
      // Fallback to English direct bundle import in case of failure
      const fallbackMod = await import('./en');
      return fallbackMod.default;
    }
  };

  // Resolve preference cascading: 1) LocalStorage, 2) User context 3) default 'en'
  useEffect(() => {
    const initializeLanguage = async () => {
      setLoading(true);
      let initialLang: LanguageType = 'en';

      if (typeof window !== 'undefined') {
        const localSaved = window.localStorage.getItem('s360_preferred_language') as LanguageType;
        if (localSaved === 'en' || localSaved === 'ta' || localSaved === 'kn') {
          initialLang = localSaved;
        } else if (loggedInUser?.preferredLanguage) {
          initialLang = loggedInUser.preferredLanguage;
        }
      }

      const dict = await lazyLoadDictionary(initialLang);
      setDictionary(dict);
      setCurrentLanguageState(initialLang);
      setLoading(false);
    };

    initializeLanguage();
  }, []);

  // Sync preference with logged in user Firestore document when user shifts or updates
  useEffect(() => {
    const syncFirestorePreference = async () => {
      if (!loggedInUser) return;
      try {
        const uid = window.localStorage.getItem('s360_firebase_session_uid');
        if (uid) {
          const userDocRef = doc(firestore, 'users', uid);
          await updateDoc(userDocRef, {
            preferredLanguage: currentLanguage
          });
          console.log(`[Language Context Sync] Preference synchronized to user profile document: ${currentLanguage}`);
        }
      } catch (err) {
        // Quietly fail or log warning if document isn't fully set up yet
        console.warn("Unable to sync preference to cloud user session profile:", err);
      }
    };
    
    if (!loading) {
      syncFirestorePreference();
    }
  }, [loggedInUser, currentLanguage, loading]);

  const setLanguage = async (lang: LanguageType) => {
    if (lang === currentLanguage && dictionary) return;
    
    setLoading(true);
    const dict = await lazyLoadDictionary(lang);
    setDictionary(dict);
    setCurrentLanguageState(lang);
    
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('s360_preferred_language', lang);
      
      // Update local storage s360_current_logged_user cache copy if logged in
      const currentLogged = window.localStorage.getItem('s360_current_logged_user');
      if (currentLogged) {
        try {
          const parsed = JSON.parse(currentLogged);
          parsed.preferredLanguage = lang;
          window.localStorage.setItem('s360_current_logged_user', JSON.stringify(parsed));
        } catch (_) {}
      }
    }
    
    // Attempt real-time Firestore synchronization if session is already running
    try {
      const uid = window.localStorage.getItem('s360_firebase_session_uid');
      if (uid) {
        const userDocRef = doc(firestore, 'users', uid);
        await updateDoc(userDocRef, {
          preferredLanguage: lang
        });
      }
    } catch (_) {}

    setLoading(false);
  };

  const t = (path: string, variables?: Record<string, string | number>): string => {
    if (!dictionary) return path;

    const parts = path.split('.');
    let current = dictionary;
    
    for (const part of parts) {
      if (current == null || typeof current !== 'object') {
        // Fall back to english dictionary
        const englishDict = languageCache['en'];
        if (englishDict) {
          let engCurrent = englishDict;
          for (const engPart of parts) {
            if (engCurrent == null || typeof engCurrent !== 'object') {
              engCurrent = null;
              break;
            }
            engCurrent = engCurrent[engPart];
          }
          if (typeof engCurrent === 'string') {
            return resolveTemplate(engCurrent, variables);
          }
        }
        return path;
      }
      current = current[part];
    }

    if (typeof current !== 'string') {
      // Fallback
      return path;
    }

    return resolveTemplate(current, variables);
  };

  const resolveTemplate = (str: string, variables?: Record<string, string | number>): string => {
    if (!variables) return str;
    let text = str;
    for (const [key, val] of Object.entries(variables)) {
      text = text.replace(new RegExp(`{{\\s*${key}\\s*}}`, 'g'), String(val));
    }
    return text;
  };

  return (
    <LanguageContext.Provider value={{ currentLanguage, setLanguage, t, loading }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useTranslation() {
  const context = useContext(LanguageContext);
  if (context === undefined) {
    throw new Error('useTranslation must be used within a LanguageProvider');
  }
  return context;
}
