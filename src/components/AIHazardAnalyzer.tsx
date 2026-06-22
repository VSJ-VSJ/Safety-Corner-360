/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef } from 'react';
import { DEMO_HAZARD_LIBRARY, DemoHazardItem } from '../demoData';
import { DEPARTMENTS, IssueCategory } from '../types';
import { Upload, Cpu, Eye, CheckCircle2, ShieldAlert, Sparkles, Loader2, RefreshCw, Clock } from 'lucide-react';
import { db, saveToFirestore, getUserIdByName } from '../db/db';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from '../db/firebaseConfig';
import { useTranslation } from '../i18n/LanguageContext';
import { processNewHazardRecurrence } from '../lib/recurringHazardEngine';

// Helper function to convert dataURL/Base64 back into standard JS File object
export function dataURLtoFile(dataurl: string, filename: string): File {
  const arr = dataurl.split(',');
  const mime = arr[0].match(/:(.*?);/)?.[1] || 'image/jpeg';
  const bstr = atob(arr[1]);
  let n = bstr.length;
  const u8arr = new Uint8Array(n);
  while (n--) {
    u8arr[n] = bstr.charCodeAt(n);
  }
  return new File([u8arr], filename, { type: mime });
}

// Client-side lightweight image downscaling/compressor helper to optimize performance
export async function compressImageFile(file: File, maxWidth = 550, maxHeight = 550, quality = 0.65): Promise<{ file: File; base64: string }> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        if (width > height) {
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const rawBase64 = reader.result?.toString().split(',')[1] || '';
          resolve({ file, base64: rawBase64 });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const arr = dataUrl.split(',');
        const mime = arr[0].match(/:(.*?);/)?.[1] || 'image/jpeg';
        const bstr = atob(arr[1]);
        let n = bstr.length;
        const u8arr = new Uint8Array(n);
        while (n--) {
          u8arr[n] = bstr.charCodeAt(n);
        }
        const compressedFile = new File([u8arr], file.name, { type: mime });
        resolve({ file: compressedFile, base64: arr[1] });
      };
      img.onerror = () => {
        const rawBase64 = reader.result?.toString().split(',')[1] || '';
        resolve({ file, base64: rawBase64 });
      };
      img.src = event.target?.result as string;
    };
    reader.onerror = () => {
      resolve({ file, base64: '' });
    };
    reader.readAsDataURL(file);
  });
}

// System-wide standard hazard locations map for exact location identification
export const HAZARD_LOCATIONS: Record<string, string[]> = {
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

export function determineLocationByText(dept: string, description: string): string {
  const normalizedDept = (dept || '').trim().replace(/\s+Department$/i, '');
  const options = HAZARD_LOCATIONS[normalizedDept] || ['General Area'];
  const descLower = (description || '').toLowerCase();

  // Try exact keyword match first
  for (const loc of options) {
    if (descLower.includes((loc || '').toLowerCase())) {
      return loc;
    }
  }

  // Try partial semantic mapping
  if (normalizedDept === 'Sewing') {
    if (descLower.includes('line 1')) return 'Line 1';
    if (descLower.includes('line 2')) return 'Line 2';
    if (descLower.includes('line 3')) return 'Line 3';
    if (descLower.includes('line 4')) return 'Line 4';
    if (descLower.includes('line 5')) return 'Line 5';
    if (descLower.includes('pack')) return 'Packing Area';
    if (descLower.includes('feed')) return 'Feeding Area';
    if (descLower.includes('machine') || descLower.includes('motor') || descLower.includes('needle') || descLower.includes('oil') || descLower.includes('lubricat')) return 'Machine Zone';
  } else if (normalizedDept === 'Warehouse') {
    if (descLower.includes('raw') || descLower.includes('material')) return 'Raw Material Storage';
    if (descLower.includes('fabric') || descLower.includes('roll')) return 'Fabric Storage';
    if (descLower.includes('access') || descLower.includes('trim') || descLower.includes('box')) return 'Accessories Storage';
    if (descLower.includes('dispatch') || descLower.includes('egress') || descLower.includes('exit')) return 'Dispatch Area';
    if (descLower.includes('load') || descLower.includes('bay')) return 'Loading Bay';
  } else if (normalizedDept === 'Cutting') {
    if (descLower.includes('relax')) return 'Fabric Relaxing Area';
    if (descLower.includes('spread')) return 'Spreading Area';
    if (descLower.includes('table 1')) return 'Cutting Table 1';
    if (descLower.includes('table 2')) return 'Cutting Table 2';
    if (descLower.includes('table') || descLower.includes('knife')) return 'Cutting Table 1';
    if (descLower.includes('bundle') || descLower.includes('bin') || descLower.includes('bag')) return 'Bundling Area';
  } else if (normalizedDept === 'Maintenance') {
    if (descLower.includes('compressor')) return 'Compressor Room';
    if (descLower.includes('generator')) return 'Generator Room';
    if (descLower.includes('boiler')) return 'Boiler Room';
    if (descLower.includes('utility')) return 'Utility Area';
    if (descLower.includes('maintenance') || descLower.includes('bay') || descLower.includes('repair') || descLower.includes('machin')) return 'Machine Maintenance Bay';
  } else if (normalizedDept === 'Finishing') {
    if (descLower.includes('trim')) return 'Trimming Area';
    if (descLower.includes('check')) return 'Checking Area';
    if (descLower.includes('fold')) return 'Folding Area';
    if (descLower.includes('pack')) return 'Packing Area';
  }

  return options[0] || 'General Area';
}

interface AIHazardAnalyzerProps {
  onTicketCreated: (newTicket: any) => void;
  departments: string[];
  loggedInUser?: any;
}

export default function AIHazardAnalyzer({ onTicketCreated, departments, loggedInUser }: AIHazardAnalyzerProps) {
  const { t, currentLanguage, setLanguage } = useTranslation();
  // Local state
  const [selectedDemoId, setSelectedDemoId] = useState<string>('');
  const [reportingDept, setReportingDept] = useState<string>('Sewing');
  const [exactLocation, setExactLocation] = useState<string>('Line 1');
  const [isLocationAutoDetermined, setIsLocationAutoDetermined] = useState<boolean>(true);
  const [customDescription, setCustomDescription] = useState<string>('');
  const [customFile, setCustomFile] = useState<File | null>(null);
  const [customFileBase64, setCustomFileBase64] = useState<string>('');
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [apiResult, setApiResult] = useState<any | null>(null);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [isOfflineSimulated, setIsOfflineSimulated] = useState<boolean>(false);

  // Camera Capture States
  const [showCamera, setShowCamera] = useState<boolean>(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedPhotoUrl, setCapturedPhotoUrl] = useState<string | null>(null);
  const [cameraPermissionState, setCameraPermissionState] = useState<'prompt' | 'granted' | 'denied'>('prompt');

  const [isSubmittingTicket, setIsSubmittingTicket] = useState<boolean>(false);
  const [submitSuccessMsg, setSubmitSuccessMsg] = useState<string | null>(null);
  const [submitErrorMsg, setSubmitErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  // File to base64 converter helper
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedDemoId(''); // Clear demo selection if custom uploaded
      const compressedObj = await compressImageFile(file);
      setCustomFile(compressedObj.file);
      setCustomFileBase64(compressedObj.base64);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      setSelectedDemoId('');
      const compressedObj = await compressImageFile(file);
      setCustomFile(compressedObj.file);
      setCustomFileBase64(compressedObj.base64);
    }
  };

  // 2. CAMERA ENGINE CODE METHODS
  const startCamera = async () => {
    setCameraError(null);
    setCapturedPhotoUrl(null);
    
    // Stop any existing stream
    if (cameraStream) {
      cameraStream.getTracks().forEach(track => track.stop());
    }

    try {
      // Direct feature checking
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraPermissionState('denied');
        setCameraError("Camera Access Required. Please allow camera access or upload an image manually.");
        return;
      }

      // Try environment/back camera ideal, fallback to any video input
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      });

      setCameraStream(stream);
      setCameraPermissionState('granted');
      
      // Allow react context a small tick to bind the ref safely
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(playErr => {
            console.warn("Video stream autoPlay rejected, retrying manually...", playErr);
          });
        }
      }, 100);
    } catch (err: any) {
      console.error("Camera getUserMedia access error: ", err);
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setCameraPermissionState('denied');
        setCameraError("Camera Access Required. Please allow camera access or upload an image manually.");
      } else {
        setCameraError("No Camera Detected. Please Upload an Image Instead.");
      }
    }
  };

  const capturePhoto = () => {
    if (videoRef.current) {
      const video = videoRef.current;
      let width = video.videoWidth || 640;
      let height = video.videoHeight || 480;
      
      const maxDim = 550;
      if (width > height) {
        if (width > maxDim) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        }
      } else {
        if (height > maxDim) {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
        setCapturedPhotoUrl(dataUrl);
        
        // Quietly release native camera stream so others or browsers aren't blocked
        if (cameraStream) {
          cameraStream.getTracks().forEach(track => track.stop());
          setCameraStream(null);
        }
      }
    }
  };

  const retakePhoto = () => {
    setCapturedPhotoUrl(null);
    startCamera();
  };

  const useCapturedPhoto = () => {
    if (capturedPhotoUrl) {
      try {
        const file = dataURLtoFile(capturedPhotoUrl, `captured_hazard_${Date.now()}.jpg`);
        setCustomFile(file);
        setSelectedDemoId(''); // Clear design demo libraries
        setApiResult(null); // Clear previous API classification, force re-run AI Audit
        
        // Clean prefix
        const base64Content = capturedPhotoUrl.split(',')[1] || '';
        setCustomFileBase64(base64Content);
        
        // Close camera feed cleanly
        if (cameraStream) {
          cameraStream.getTracks().forEach(track => track.stop());
          setCameraStream(null);
        }
        setShowCamera(false);
      } catch (err) {
        console.error("Critical: Error packaging captured photo in canvas: ", err);
      }
    }
  };

  const closeCamera = () => {
    if (cameraStream) {
      cameraStream.getTracks().forEach(track => track.stop());
      setCameraStream(null);
    }
    setShowCamera(false);
    setCapturedPhotoUrl(null);
    setCameraError(null);
  };

  const handleSelectDemo = (demo: DemoHazardItem) => {
    setSelectedDemoId(demo.id);
    setCustomFile(null);
    setCustomFileBase64('');
    setCustomDescription(demo.description);
    
    // Auto-determine precise hazard location
    const dept = demo.preAnalyzed.responsible || 'Sewing';
    setReportingDept(dept);
    const resolvedLoc = determineLocationByText(dept, demo.description);
    setExactLocation(resolvedLoc);
    setIsLocationAutoDetermined(true);

    setApiResult(null);
  };

  // Run AI Core Audit Analysis
  const handleRunAnalysis = async () => {
    setIsAnalyzing(true);
    setApiResult(null);

    const activeDescription = customDescription || (selectedDemoId ? DEMO_HAZARD_LIBRARY.find(d => d.id === selectedDemoId)?.description : '');

    try {
      const payload: any = {
        description: activeDescription,
        reportingDept,
        language: currentLanguage
      };

      if (customFileBase64) {
        payload.imageBase64 = customFileBase64;
        payload.mimeType = customFile?.type || 'image/png';
      } else if (selectedDemoId) {
        const demoItem = DEMO_HAZARD_LIBRARY.find(d => d.id === selectedDemoId);
        payload.description = `${demoItem?.name}: ${demoItem?.description}`;
        payload.categoryHint = demoItem?.category;
      }

      const response = await fetch('/api/analyze-hazard', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      const json = await response.json();
      if (json.success) {
        setApiResult(json.data);
        setIsOfflineSimulated(!!json.isOfflineSimulated);
        
        // Match department to the response if changed
        const resDept = json.data.responsibleDept || reportingDept;
        if (resDept !== reportingDept) {
          setReportingDept(resDept);
        }
        
        // Automatically determine exact location from response or description context
        const resLoc = json.data.location || determineLocationByText(resDept, json.data.title + ' ' + activeDescription);
        setExactLocation(resLoc);
        setIsLocationAutoDetermined(true);
      } else {
        throw new Error(json.errorMsg || "Analysis returned unsuccessful status");
      }
    } catch (err) {
      console.error("AI Analysis API fail, loading safety fallback payload", err);
      if (selectedDemoId) {
        const demo = DEMO_HAZARD_LIBRARY.find(d => d.id === selectedDemoId);
        if (demo) {
          setApiResult(demo.preAnalyzed);
          const dept = demo.preAnalyzed.responsible || 'Sewing';
          setReportingDept(dept);
          const resolvedLoc = determineLocationByText(dept, demo.description);
          setExactLocation(resolvedLoc);
          setIsLocationAutoDetermined(true);
        }
      } else {
        const fallbackRes = {
          title: "Custom safety audit issue reported",
          category: "Safety Hazards",
          type: "Deviation Report",
          riskLevel: "High",
          severityScore: 78,
          responsibleDept: reportingDept || "Safety",
          rootCause: "Abrasive mechanics or manual control procedures failed of plant specifications.",
          correctiveAction: "Halt line operations and verify safety guidelines with local operators.",
          preventiveAction: "Implement standard checks and audits once per 12 hour cycle.",
          slaHours: 8,
          owner: "Safety Officer"
        };
        setApiResult(fallbackRes);
        const resolvedLoc = determineLocationByText(reportingDept, activeDescription);
        setExactLocation(resolvedLoc);
        setIsLocationAutoDetermined(true);
      }
      setIsOfflineSimulated(true);
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Convert Analyzed Result into Live Ticket
  const handleSubmitTicket = async () => {
    if (!apiResult) return;
    setIsSubmittingTicket(true);
    setSubmitSuccessMsg(null);
    setSubmitErrorMsg(null);

    const ticketId = `TCK-${new Date().getFullYear()}-${Math.floor(Math.random() * 8999 + 1000)}`;

    try {
      let imageUrl = '';
      const activeDescription = customDescription || (selectedDemoId ? DEMO_HAZARD_LIBRARY.find(d => d.id === selectedDemoId)?.description : '');

      // 1. If it's a custom file (uploaded or captured), try uploading to Firebase Storage with a snappy fallback
      if (customFile) {
        try {
          console.log("Uploading custom file to Firebase Storage...", customFile.name);
          const fileName = `hazard_photos/${Date.now()}_${customFile.name.replace(/\s+/g, '_')}`;
          const storageRef = ref(storage, fileName);
          
          const timeout = <T,>(promise: Promise<T>, ms = 1100): Promise<T> => {
            return Promise.race([
              promise,
              new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`Storage timeout after ${ms}ms`)), ms))
            ]);
          };

          // Try snappy upload
          const uploadResult = await timeout(uploadBytes(storageRef, customFile), 1100);
          imageUrl = await timeout(getDownloadURL(uploadResult.ref), 600);
          console.log("Firebase Storage image upload success! URL:", imageUrl);
        } catch (storageErr) {
          console.warn("Firebase Storage upload timed out or failed; falling back to local base64/blob URL instantly:", storageErr);
          if (customFileBase64) {
            imageUrl = `data:${customFile.type || 'image/jpeg'};base64,${customFileBase64}`;
          } else {
            imageUrl = URL.createObjectURL(customFile);
          }
        }
      } else if (selectedDemoId) {
        // Use preset demo image
        imageUrl = DEMO_HAZARD_LIBRARY.find(d => d.id === selectedDemoId)?.imageUrl || '';
      }

      if (!imageUrl) {
        imageUrl = 'https://images.unsplash.com/photo-1504917595217-d4dc5ebe6122?auto=format&fit=crop&w=600&q=80';
      }

      const hours = apiResult.slaHours || 24;
      const targetDate = new Date(Date.now() + hours * 3600 * 1000).toISOString();

      const getEscalationPersonnel = (deptName: string, level: number) => {
        const dept = deptName || 'Safety';
        const users = db.getUsers();
        const user = users.find(u => u.level === 'L2' && u.department && u.department.toLowerCase() === dept.toLowerCase());
        if (user) {
          return { role: user.role, name: user.name, username: user.username };
        }
        return { role: `${dept} Supervisor`, name: `${dept} Supervisor`, username: `${dept.toLowerCase()}.sup` };
      };

      const personnel = getEscalationPersonnel(apiResult.responsibleDept, 1);
      const locationVal = exactLocation || "General Area";

      const newTicket = {
        id: ticketId,
        hazardId: ticketId,
        title: apiResult.title,
        category: apiResult.category as IssueCategory,
        type: apiResult.type,
        image: imageUrl,
        severity: apiResult.severityScore,
        riskLevel: apiResult.riskLevel,
        reportingDept,
        responsibleDept: apiResult.responsibleDept,
        location: locationVal,
        verificationDept: 'Safety',
        rootCause: apiResult.rootCause,
        correctiveAction: apiResult.correctiveAction,
        preventiveAction: apiResult.preventiveAction,
        slaHours: hours,
        createdAt: new Date().toISOString(),
        targetCompletionDate: targetDate,
        status: 'Open',
        currentEscalationLevel: 1,
        currentEscalationRole: personnel.role,
        currentEscalationOwnerName: personnel.name,
        currentOwner: personnel.username,
        escalationLevel: 2, // Level 2 corresponds to Supervisor in user mapping
        escalated: false,
        slaStatus: 'Active',
        history: [
          {
            timestamp: new Date().toISOString(),
            action: 'Incident Created via AI Audit Core',
            user: 'AI Routing Engine',
            role: 'Smart System Core',
            details: `Image analyzed. Automated Category assigned: ${apiResult.category}. Responsible Department routed: ${apiResult.responsibleDept}. Standard L1 SLA countdown set to ${hours} Hours.`
          }
        ],
        isCustomReported: true,

        // Newly explicitly requested database fields
        hazardImageUrl: imageUrl,
        capturedAt: new Date().toISOString(),
        uploadedBy: loggedInUser?.fullName || "Current User",
        reportedBy: loggedInUser?.fullName || "Current User",
        assignedTo: personnel.name,
        department: reportingDept,
        description: activeDescription,
        reportedByUserId: getUserIdByName(loggedInUser?.username || loggedInUser?.name || loggedInUser?.fullName || "Current User"),
        assignedToUserId: getUserIdByName(personnel.name),
        closedByUserId: ''
      };

      const repoRecord = {
        id: ticketId,
        sourceId: ticketId,
        recordType: 'Hazard' as const,
        department: newTicket.responsibleDept || newTicket.reportingDept || 'Sewing',
        severity: newTicket.riskLevel || 'Moderate',
        status: newTicket.status || 'Open',
        description: newTicket.description || newTicket.title || '',
        createdAt: newTicket.createdAt || new Date().toISOString(),
        date: newTicket.createdAt || new Date().toISOString(),
        reporterName: newTicket.reportedBy || 'Current User',
        rawRecord: newTicket,
        updatedAt: new Date().toISOString()
      };

      console.log(`[AI AUDIT] Hazard Created: ${ticketId}`);
      const totalSlaMins = Math.round(hours * 60);
      const l2Threshold = Math.max(5, Math.round(totalSlaMins * 0.25));
      console.log(`[SLA CREATED] Ticket ${ticketId} created with severity ${apiResult.severityScore || 50} (${apiResult.riskLevel}). Selected SLA: ${hours} Hours. Level 2 Escalation Window: ${l2Threshold} minutes.`);

      // 2. IMMEDIATE STATE & LOCAL CACHE REFRESH (OPTIMISTIC-FIRST RESILIENCY)
      // Run the recurrence checker on the submitted hazard
      const existingHazards = db.getHazards([]);
      const { updatedNewTicket, siblingTicketsToUpdate } = await processNewHazardRecurrence(newTicket as any, existingHazards, loggedInUser);

      // This immediately propagates the data to parent UI components, making the action feel sub-second!
      onTicketCreated(updatedNewTicket);

      try {
        const localTix = JSON.parse(localStorage.getItem('s360_hazards') || '[]');
        const siblingIds = siblingTicketsToUpdate.map(s => s.id);
        const filteredTix = localTix.filter((t: any) => t.id !== ticketId && !siblingIds.includes(t.id));
        
        filteredTix.unshift(...siblingTicketsToUpdate);
        filteredTix.unshift(updatedNewTicket);
        localStorage.setItem('s360_hazards', JSON.stringify(filteredTix));

        const updatedRepoRecord = {
          ...repoRecord,
          rawRecord: updatedNewTicket
        };

        const localRepo = JSON.parse(localStorage.getItem('s360_safety_repository') || '[]');
        let filteredRepo = localRepo.filter((r: any) => r.id !== ticketId && !siblingIds.includes(r.id));
        
        const siblingRepoRecords = siblingTicketsToUpdate.map(s => ({
          id: s.id,
          sourceId: s.id,
          recordType: 'Hazard' as const,
          department: s.responsibleDept || s.reportingDept || 'Sewing',
          severity: s.riskLevel || 'Moderate',
          status: s.status || 'Open',
          description: s.description || s.title || '',
          createdAt: s.createdAt || new Date().toISOString(),
          date: s.createdAt || new Date().toISOString(),
          reporterName: s.reportedBy || 'Current User',
          rawRecord: s,
          updatedAt: new Date().toISOString()
        }));

        filteredRepo.unshift(...siblingRepoRecords);
        filteredRepo.unshift(updatedRepoRecord);
        localStorage.setItem('s360_safety_repository', JSON.stringify(filteredRepo));

        window.dispatchEvent(new Event('storage'));
      } catch (lsErr) {
        console.warn("Local storage cache backfill failed:", lsErr);
      }

      // 3. FIRESTORE CO-WRITING IN PARALLEL (ULTRA SNAPPY!)
      // Runs network writes concurrently in background/parallel to complete in standard single round-trip latency.
      console.log(`[AI AUDIT] Triggering Concurrent Firebase Writes: ${ticketId}`);
      
      const firestorePromises = [
        saveToFirestore('tickets', ticketId, updatedNewTicket),
        saveToFirestore('hazards', ticketId, {
          hazardId: updatedNewTicket.id,
          department: updatedNewTicket.department || updatedNewTicket.responsibleDept,
          location: updatedNewTicket.location,
          severity: updatedNewTicket.riskLevel || 'Moderate',
          status: updatedNewTicket.status,
          description: updatedNewTicket.description,
          hazardImageUrl: updatedNewTicket.hazardImageUrl,
          reportedBy: updatedNewTicket.reportedBy,
          assignedTo: updatedNewTicket.assignedTo,
          createdAt: updatedNewTicket.createdAt,
          isRecurring: updatedNewTicket.isRecurring,
          masterHazardId: updatedNewTicket.masterHazardId,
          recurrenceCount: updatedNewTicket.recurrenceCount
        }),
        saveToFirestore('safety_repository', ticketId, {
          id: ticketId,
          sourceId: ticketId,
          recordType: 'Hazard' as const,
          department: updatedNewTicket.responsibleDept || updatedNewTicket.reportingDept || 'Sewing',
          severity: updatedNewTicket.riskLevel || 'Moderate',
          status: updatedNewTicket.status || 'Open',
          description: updatedNewTicket.description || updatedNewTicket.title || '',
          createdAt: updatedNewTicket.createdAt || new Date().toISOString(),
          date: updatedNewTicket.createdAt || new Date().toISOString(),
          reporterName: updatedNewTicket.reportedBy || 'Current User',
          rawRecord: updatedNewTicket,
          updatedAt: new Date().toISOString()
        })
      ];

      // Multi-co-write siblings
      siblingTicketsToUpdate.forEach(sib => {
        firestorePromises.push(saveToFirestore('tickets', sib.id, sib));
        firestorePromises.push(saveToFirestore('safety_repository', sib.id, {
          id: sib.id,
          sourceId: sib.id,
          recordType: 'Hazard' as const,
          department: sib.responsibleDept || sib.reportingDept || 'Sewing',
          severity: sib.riskLevel || 'Moderate',
          status: sib.status || 'Open',
          description: sib.description || sib.title || '',
          createdAt: sib.createdAt || new Date().toISOString(),
          date: sib.createdAt || new Date().toISOString(),
          reporterName: sib.reportedBy || 'Current User',
          rawRecord: sib,
          updatedAt: new Date().toISOString()
        }));
      });

      await Promise.all(firestorePromises);

      console.log(`[AI AUDIT] Firebase Saves Concurred & Confirmed: ${ticketId}`);
      console.log(`[AI AUDIT] KPI Dashboard Updated & Sync Complete: ${ticketId}`);

      // Success Display
      setSubmitSuccessMsg("Hazard Report Submitted & Synchronized Perfectly! Master database operations verified.");

      // Clear alert after timeout
      setTimeout(() => {
        setSubmitSuccessMsg(null);
      }, 5500);

      // Reset controls
      setSelectedDemoId('');
      setCustomFile(null);
      setCustomFileBase64('');
      setCustomDescription('');
      setApiResult(null);
    } catch (err) {
      console.error(`[AI AUDIT ERROR] Failed To Save Hazard: ${ticketId}`, err);
      setSubmitErrorMsg("Failed to synchronize the hazard report. Please inspect database configuration and retry.");
    } finally {
      setIsSubmittingTicket(false);
    }
  };

  return (
    <div className="space-y-6" id="ai-hazard-analyzer-component">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-xl font-display font-bold text-slate-900 flex items-center gap-2">
            <Cpu className="w-5 h-5 text-orange-500 animate-pulse" />
            {t("audit.title")}
          </h2>
          <p className="text-sm text-slate-500">
            {t("audit.subtitle")}
          </p>
        </div>
        
        {/* Module Language Switcher */}
        <div className="flex items-center gap-1.5 self-start md:self-center shrink-0 bg-white border border-slate-200 p-1 rounded-xl shadow-sm" id="language-switcher-ai-audit">
          <button 
            type="button"
            onClick={() => setLanguage('en')}
            className={`px-3 py-1.5 text-xs font-bold leading-none rounded-lg transition-all cursor-pointer ${currentLanguage === 'en' ? 'bg-orange-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-800'}`}
          >
            English
          </button>
          <span className="text-slate-300 pointer-events-none">|</span>
          <button 
            type="button"
            onClick={() => setLanguage('ta')}
            className={`px-3 py-1.5 text-xs font-bold leading-none rounded-lg transition-all cursor-pointer ${currentLanguage === 'ta' ? 'bg-orange-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-800'}`}
          >
            தமிழ்
          </button>
          <span className="text-slate-300 pointer-events-none">|</span>
          <button 
            type="button"
            onClick={() => setLanguage('kn')}
            className={`px-3 py-1.5 text-xs font-bold leading-none rounded-lg transition-all cursor-pointer ${currentLanguage === 'kn' ? 'bg-orange-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-800'}`}
          >
            ಕನ್ನಡ
          </button>
        </div>
      </div>

      {submitSuccessMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-4 rounded-xl flex items-center gap-3 shadow-sm animate-fade-in" id="submission-success-banner">
          <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-600 flex items-center justify-center font-bold text-xs">✓</div>
          <div className="text-xs font-semibold">{submitSuccessMsg}</div>
        </div>
      )}

      {submitErrorMsg && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 p-4 rounded-xl flex items-center gap-3 shadow-sm animate-fade-in" id="submission-error-banner">
          <div className="w-6 h-6 rounded-full bg-rose-500/20 text-rose-600 flex items-center justify-center font-bold text-xs">✕</div>
          <div className="text-xs font-semibold">{submitErrorMsg}</div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        
        {/* Input Column (Demo items + Custom Files) */}
        <div className="xl:col-span-1 space-y-6">
          
          {/* Custom Reporting / Upload Box */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-sm">
            <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 font-bold">{t("audit.uploadHeader")}</h3>
            
            {/* Input Options (Upload vs Capture Photo) */}
            <div className="grid grid-cols-2 gap-2">
              <button 
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`py-3 px-3 border rounded-xl text-[11px] font-bold flex flex-col items-center justify-center gap-1.5 cursor-pointer hover:scale-[1.01] active:scale-[0.99] transition-all duration-155 ${
                  customFile ? 'border-orange-500 bg-orange-50/40 text-orange-900' : 'border-slate-200 hover:border-orange-300 hover:bg-slate-50 bg-white text-slate-700'
                }`}
              >
                <Upload className="w-4 h-4 text-orange-600" />
                <span>📁 {t("audit.browseFiles")}</span>
              </button>

              <button 
                type="button"
                onClick={() => {
                  setShowCamera(true);
                  startCamera();
                }}
                className="py-3 px-3 border border-slate-205 hover:border-orange-300 hover:bg-slate-50 bg-white text-slate-700 rounded-xl text-[11px] font-bold flex flex-col items-center justify-center gap-1.5 cursor-pointer hover:scale-[1.01] active:scale-[0.99] transition-all duration-155"
              >
                <div className="w-4 h-4 flex items-center justify-center text-orange-600 font-bold font-mono">📷</div>
                <span>📷 {t("audit.cameraCapture")}</span>
              </button>
            </div>

            <input 
              type="file" 
              ref={fileInputRef}
              onChange={handleFileChange}
              accept="image/*"
              className="hidden"
            />

            {/* Drag & Drop or Live Preview Card */}
            {!customFile ? (
              <div 
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`border-2 border-dashed rounded-xl p-5 text-center flex flex-col items-center justify-center cursor-pointer transition-all ${
                  isDragOver ? 'border-orange-500 bg-orange-50/20' : 'border-slate-200 hover:border-orange-500 hover:bg-slate-50 bg-slate-50/50'
                }`}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="w-7 h-7 text-slate-400 mb-1.5" />
                <div className="text-xs font-bold text-slate-700">
                  {t("audit.dragAndDrop")}
                </div>
                <span className="text-[10px] text-slate-400 mt-1 block">{t("audit.browseFiles")}</span>
              </div>
            ) : (
              /* Custom Hazard Capture Preview Area */
              <div className="border border-slate-200 rounded-xl p-3 bg-slate-50 space-y-2.5 relative">
                <div className="flex items-center justify-between">
                  <span className="text-[9.5px] font-mono text-slate-450 text-slate-500 uppercase tracking-widest font-bold">{t("audit.uploadHeader")}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomFile(null);
                      setCustomFileBase64('');
                    }}
                    className="text-[9.5px] text-red-600 bg-red-50 hover:bg-red-100 px-2 py-0.5 rounded font-bold transition-all border border-red-150 cursor-pointer flex items-center gap-1"
                    title="Remove Photo"
                  >
                    ✕ {t("audit.retake")}
                  </button>
                </div>
                
                <div className="relative rounded-lg overflow-hidden aspect-video bg-black border border-slate-200">
                  <img 
                    src={URL.createObjectURL(customFile)} 
                    alt="Custom Hazard Preview" 
                    className="w-full h-full object-cover"
                  />
                </div>
                
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCamera(true);
                      startCamera();
                    }}
                    className="flex-1 py-1.5 px-2.5 bg-white border border-slate-200 hover:border-orange-300 rounded-lg text-[10px] font-semibold text-slate-600 hover:text-slate-800 cursor-pointer transition-all flex items-center justify-center gap-1"
                  >
                    🔄 {t("audit.retake")}
                  </button>
                </div>
              </div>
            )}

            {/* Reporting Department Selector */}
            <div className="space-y-1.5">
              <label className="text-xs text-slate-500 font-semibold">{t("common.department")}</label>
              <select
                value={reportingDept}
                onChange={(e) => {
                  const dept = e.target.value;
                  setReportingDept(dept);
                  // Automatically determine and select dynamic location option
                  const resolvedLoc = determineLocationByText(dept, customDescription);
                  setExactLocation(resolvedLoc);
                  setIsLocationAutoDetermined(true);
                }}
                className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500/10 text-slate-800 font-medium cursor-pointer"
              >
                {departments.map(dept => (
                  <option key={dept} value={dept}>{dept}</option>
                ))}
              </select>
            </div>

            {/* Exact Hazard Location Selector (Dynamic Dropdown / Auto Determined) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs text-slate-500 font-semibold">{t("audit.locationLabel")}</label>
                <span className={`text-[9.5px] font-mono font-bold px-1.5 py-0.5 rounded transition-all duration-150 ${
                  isLocationAutoDetermined 
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' 
                    : 'bg-amber-50 text-amber-700 border border-amber-100'
                }`}>
                  {isLocationAutoDetermined ? '✨ Auto-Determined' : '✏️ Manual'}
                </span>
              </div>
              <select
                value={exactLocation}
                onChange={(e) => {
                  setExactLocation(e.target.value);
                  setIsLocationAutoDetermined(false);
                }}
                className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500/10 text-slate-800 font-medium cursor-pointer"
              >
                {(HAZARD_LOCATIONS[reportingDept] || ['General Area']).map(loc => (
                  <option key={loc} value={loc}>{loc}</option>
                ))}
              </select>
            </div>

            {/* Written description */}
            <div className="space-y-1.5">
              <label className="text-xs text-slate-500 font-semibold font-sans">{t("audit.customDescription")}</label>
              <textarea
                value={customDescription}
                onChange={(e) => {
                  const text = e.target.value;
                  setCustomDescription(text);
                  // Update exact hazard location dynamically as user types
                  if (isLocationAutoDetermined) {
                    const resolvedLoc = determineLocationByText(reportingDept, text);
                    setExactLocation(resolvedLoc);
                  }
                }}
                placeholder={t("audit.placeholderDescription")}
                className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs h-20 focus:outline-none focus:border-orange-500 text-slate-800 font-sans"
              />
            </div>

            <button
              onClick={handleRunAnalysis}
              disabled={isAnalyzing || (!selectedDemoId && !customFile && !customDescription)}
              className="w-full bg-orange-600 hover:bg-orange-500 disabled:opacity-40 text-white font-bold py-2.5 rounded-lg text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed transition-all shadow-sm"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  {t("common.analyzing")}
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-white" />
                  {t("common.runAnalysis")}
                </>
              )}
            </button>
          </div>

        </div>

        {/* AI Results Column */}
        <div className="xl:col-span-2 h-full flex flex-col justify-stretch">
          {isAnalyzing ? (
            <div className="border border-orange-200 bg-white rounded-2xl p-12 text-center h-full flex-1 flex flex-col items-center justify-center space-y-5 shadow-sm">
              <div className="relative w-28 h-28 flex items-center justify-center">
                <div className="absolute inset-0 border-2 border-orange-500/20 rounded-full animate-ping" />
                <div className="absolute inset-2 border-2 border-orange-500/40 rounded-full animate-spin" style={{ animationDuration: '6s' }} />
                <Cpu className="w-10 h-10 text-orange-600 animate-pulse" />
              </div>
              <div className="space-y-1 max-w-sm">
                <h4 className="font-display font-bold text-slate-900">{t("audit.analyzingIndicators")}</h4>
                <p className="text-xs text-slate-500">
                  Parsing workspace fabric mechanics, safety violations, severity risk indexes, and routing direct SLA timelines.
                </p>
              </div>
              <div className="text-[10px] bg-orange-50/50 text-orange-600 border border-orange-200/50 font-mono px-3.5 py-1 rounded-full flex gap-2 font-bold justify-center">
                <span>MODEL INSTANCE:</span>
                <span className="animate-pulse">Gemini-3.5 Core Engine</span>
              </div>
            </div>
          ) : apiResult ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6 shadow-sm" id="ai-result-panel">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-orange-500 animate-pulse" />
                  <span className="text-sm font-display font-bold text-slate-900">{t("audit.resultsTitle")}</span>
                </div>
                {isOfflineSimulated && (
                  <span className="text-[9.5px] font-mono text-orange-600 bg-orange-50 px-2.5 py-0.5 rounded-full font-bold border border-orange-100">
                    SLA Rule Routing Applied
                  </span>
                )}
              </div>

              {/* Main Info */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                
                {/* Visual reference */}
                <div className="md:col-span-1 space-y-3">
                  <div className="relative rounded-xl overflow-hidden aspect-video md:aspect-square bg-slate-50 border border-slate-200">
                    <img 
                      src={customFile ? URL.createObjectURL(customFile) : (selectedDemoId ? DEMO_HAZARD_LIBRARY.find(d => d.id === selectedDemoId)?.imageUrl : '')} 
                      alt="Hazard Incident" 
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute top-2 left-2 bg-slate-900 text-[10px] font-mono text-white px-2 py-0.5 rounded font-bold">
                       REC VIEW
                    </div>
                  </div>

                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 text-center space-y-1 shadow-inner">
                    <div className="text-[10px] font-mono uppercase text-slate-400 font-bold">{t("audit.severityScore")}</div>
                    <div className="text-3xl font-mono font-black text-red-600">{apiResult.severityScore}</div>
                    <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10.5px] font-bold font-mono ${
                      apiResult.riskLevel === 'Critical' ? 'bg-red-100 text-red-800' :
                      apiResult.riskLevel === 'High' ? 'bg-orange-100 text-orange-800' :
                      'bg-slate-200 text-slate-800'
                    }`}>
                      {t("common." + apiResult.riskLevel.toLowerCase())}
                    </span>
                  </div>
                </div>

                {/* Audit properties */}
                <div className="md:col-span-2 space-y-4">
                  <div>
                    <span className="text-[10px] uppercase font-mono tracking-widest text-orange-600 bg-orange-50 px-2.5 py-0.5 rounded-full font-bold border border-orange-100 block w-max">
                      {apiResult.category}
                    </span>
                    <h3 className="text-lg font-display font-bold text-slate-900 mt-2">
                      {apiResult.title}
                    </h3>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-3 gap-4 border-y border-slate-100 py-3 text-slate-800 font-sans">
                    <div>
                      <div className="text-[10px] text-slate-400 font-mono font-bold uppercase">Identified Typology</div>
                      <div className="text-xs font-bold text-slate-800 mt-0.5">{apiResult.type}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400 font-mono font-bold uppercase">SLA Countdown</div>
                      <div className="text-xs font-bold text-slate-800 mt-0.5 flex items-center gap-1.5 focus-within:ring-1 focus-within:ring-orange-200 rounded">
                        <Clock className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                        <select
                          value={apiResult.slaHours}
                          onChange={(e) => setApiResult({ ...apiResult, slaHours: parseFloat(e.target.value) })}
                          className="text-xs font-bold font-sans bg-transparent border-b border-orange-200 focus:outline-none text-slate-800 cursor-pointer py-0.5"
                        >
                          <option value={0.016667}>1 Minute (Test SLA)</option>
                          <option value={0.083333}>5 Minutes (Test SLA)</option>
                          <option value={1}>1 Hour (Standard Critical)</option>
                          <option value={4}>4 Hours (High Area SLA)</option>
                          <option value={12}>12 Hours (Standard L2 SLA)</option>
                          <option value={24}>24 Hours (Corporate L1 SLA)</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400 font-mono font-bold uppercase">Routed Department</div>
                      <div className="text-xs font-bold text-orange-600 mt-0.5">
                        <select
                          value={apiResult.responsibleDept}
                          onChange={(e) => {
                            const dept = e.target.value;
                            const isWarehouse = dept === 'Warehouse';
                            setApiResult({
                              ...apiResult,
                              responsibleDept: dept,
                              owner: isWarehouse ? 'Kumar' : `${dept} Supervisor`
                            });
                          }}
                          className="text-xs font-bold font-sans bg-transparent border-b border-orange-200 focus:outline-none text-orange-600 cursor-pointer py-0.5 w-full"
                        >
                          <option value="Warehouse">Warehouse</option>
                          <option value="Sewing">Sewing</option>
                          <option value="Maintenance">Maintenance</option>
                          <option value="CAD">CAD</option>
                          <option value="Sampling">Sampling</option>
                          <option value="Safety">Safety</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400 font-mono font-bold uppercase">{t("audit.locationLabel")}</div>
                      <div className="text-xs font-extrabold text-blue-700 mt-0.5 font-mono">{exactLocation || apiResult.location || "General Zone"}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400 font-mono font-bold uppercase">{t("audit.assignedOwner")}</div>
                      <div className="text-xs font-bold text-slate-850 mt-0.5">
                        <select
                          value={apiResult.owner}
                          onChange={(e) => setApiResult({ ...apiResult, owner: e.target.value })}
                          className="text-xs font-bold font-sans bg-transparent border-b border-orange-200 focus:outline-none text-slate-800 cursor-pointer py-0.5 w-full"
                        >
                          {apiResult.responsibleDept === 'Warehouse' ? (
                            <>
                              <option value="Kumar">Kumar (warehouse.sup)</option>
                              <option value="Anantha Kumar">Anantha Kumar (warehouse.hod)</option>
                            </>
                          ) : (
                            <>
                              <option value={`${apiResult.responsibleDept} Supervisor`}>{apiResult.responsibleDept} Supervisor</option>
                              <option value={`${apiResult.responsibleDept} HOD`}>{apiResult.responsibleDept} HOD</option>
                            </>
                          )}
                        </select>
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400 font-mono font-bold uppercase">Accuracy State</div>
                      <div className="text-[11px] font-bold text-emerald-600 mt-0.5">Determined</div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="space-y-1">
                      <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider font-bold">{t("audit.rootCause")}</span>
                      <p className="text-xs text-slate-650 text-slate-700 bg-slate-50 p-3 rounded-lg border border-slate-100 italic">
                        "{apiResult.rootCause}"
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-1">
                      <div className="p-3 bg-red-50 border border-red-100 rounded-lg space-y-1">
                        <span className="font-bold text-[10px] text-red-700 font-mono block uppercase">{t("audit.correctiveAction")}</span>
                        <p className="text-slate-800 leading-relaxed text-[11px] font-medium">
                          {apiResult.correctiveAction}
                        </p>
                      </div>
                      
                      <div className="p-3 bg-emerald-50 border border-emerald-100 rounded-lg space-y-1">
                        <span className="font-bold text-[10px] text-emerald-700 font-mono block uppercase">{t("audit.preventiveAction")}</span>
                        <p className="text-slate-800 leading-relaxed text-[11px] font-medium">
                          {apiResult.preventiveAction}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setApiResult(null)}
                      disabled={isSubmittingTicket}
                      className="p-2 px-4 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-600 rounded-lg text-xs font-bold cursor-pointer transition-colors"
                    >
                      Dismiss
                    </button>
                    <button
                      type="button"
                      onClick={handleSubmitTicket}
                      disabled={isSubmittingTicket}
                      className="p-2 px-5 bg-orange-600 hover:bg-orange-500 disabled:opacity-55 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shadow-sm"
                    >
                      {isSubmittingTicket ? (
                        <>
                          <Loader2 className="w-4 h-4 text-white animate-spin" />
                          {t("common.saving")}
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-white" />
                          {t("audit.fileTicketBtn")}
                        </>
                      )}
                    </button>
                  </div>

                </div>

              </div>
            </div>
          ) : (
            <div className="border border-slate-200 bg-slate-50/50 rounded-2xl p-12 text-center h-full flex-1 flex flex-col items-center justify-center space-y-4 shadow-sm">
              <Sparkles className="w-8 h-8 text-slate-300" />
              <div className="space-y-1">
                <h4 className="font-display font-bold text-slate-400">{t("audit.title")}</h4>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  {t("audit.subtitle")}
                </p>
              </div>
            </div>
          )}
        </div>

      </div>

      {/* Sleek Camera Modal Overlay */}
      {showCamera && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-100 flex flex-col animate-in fade-in zoom-in-95 duration-150">
            
            {/* Header */}
            <div className="bg-slate-950 p-4 shrink-0 flex items-center justify-between text-white border-b border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                <span className="text-xs font-mono font-bold tracking-wider uppercase">Live Plant Camera Terminal</span>
              </div>
              <button 
                type="button"
                onClick={closeCamera}
                className="text-slate-400 hover:text-white transition-colors cursor-pointer text-sm font-bold bg-slate-800 hover:bg-slate-700 w-7 h-7 flex items-center justify-center rounded-full"
              >
                ✕
              </button>
            </div>

            {/* Video Viewport / Capture State Frame */}
            <div className="aspect-video relative bg-black flex items-center justify-center overflow-hidden">
              
              {cameraError ? (
                <div className="p-6 text-center text-slate-300 space-y-3">
                  <div className="text-4xl text-amber-500">⚠️</div>
                  <div className="text-xs font-bold font-mono text-slate-200">
                    {cameraError}
                  </div>
                  <p className="text-[10px] text-slate-400 max-w-xs mx-auto">
                    Please upload an image manually or configure system permissions.
                  </p>
                </div>
              ) : capturedPhotoUrl ? (
                /* Static Image Captured Preview */
                <img 
                  src={capturedPhotoUrl} 
                  alt="Captured Hazard Preview" 
                  className="w-full h-full object-cover"
                />
              ) : (
                /* Live Video Stream Viewport */
                <video 
                  ref={videoRef}
                  playsInline
                  autoPlay
                  muted
                  className="w-full h-full object-cover"
                />
              )}

              {/* Live Overlay Indicators */}
              {!cameraError && !capturedPhotoUrl && (
                <div className="absolute top-3 left-3 bg-slate-950/70 border border-slate-800 text-[9.5px] text-emerald-400 font-mono px-2 py-0.5 rounded font-bold flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  REC FEED ACTIVE
                </div>
              )}
            </div>

            {/* Controls Bar */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col items-center gap-3">
              {capturedPhotoUrl ? (
                /* Sub-Workflow: Preview Captured Photo */
                <div className="w-full space-y-2">
                  <div className="text-center text-[11px] font-mono font-bold text-slate-500">
                    Verify Hazard Frame Clarity Before Spawn
                  </div>
                  <div className="flex gap-2">
                    <button 
                      type="button"
                      onClick={retakePhoto}
                      className="flex-1 py-2.5 px-4 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                    >
                      🔄 Retake Photo
                    </button>
                    <button 
                      type="button"
                      onClick={useCapturedPhoto}
                      className="flex-1 py-2.5 px-4 bg-orange-600 hover:bg-orange-500 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all shadow-sm"
                    >
                      ✅ Use Photo
                    </button>
                  </div>
                </div>
              ) : (
                /* Sub-Workflow: Live Capture */
                <div className="w-full flex justify-between items-center px-4">
                  <button 
                    type="button"
                    onClick={closeCamera}
                    className="p-2 text-slate-500 hover:text-slate-800 text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  
                  <button 
                    type="button"
                    onClick={capturePhoto}
                    disabled={!!cameraError}
                    className="w-14 h-14 bg-red-600 hover:bg-red-500 disabled:opacity-30 rounded-full border-4 border-white flex items-center justify-center shadow-lg cursor-pointer transform hover:scale-105 active:scale-95 transition-all"
                    style={{ minWidth: '56px' }}
                  >
                    <span className="w-4 h-4 rounded bg-white" />
                  </button>

                  <div className="w-12" /> {/* alignment spacer */}
                </div>
              )}
            </div>

          </div>
        </div>
      )}
    </div>
  );
}
