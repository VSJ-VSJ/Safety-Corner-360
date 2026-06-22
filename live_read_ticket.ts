import { db as firestoreDb } from './src/db/firebaseConfig';
import { doc, getDoc, deleteDoc } from 'firebase/firestore';

async function readLiveTicket() {
  const ticketId = "HZ-LIVE-VAL-99999";
  console.log(`\n⚡ Fetching the updated state of ${ticketId} directly from Firestore...`);
  
  const afterDoc = await getDoc(doc(firestoreDb, 'tickets', ticketId));
  if (!afterDoc.exists()) {
    console.error("❌ Error: Ticket document was not found or has not been written yet!");
    return;
  }

  const afterState = afterDoc.data();
  console.log("=== 📜 PRODUCTION AFTER SNAPSHOT (Retrieved from Firestore) ===");
  console.log(JSON.stringify(afterState, null, 2));

  // Clean up
  console.log("\n🧹 Removing the validation ticket from Firestore to keep production clean...");
  await deleteDoc(doc(firestoreDb, 'tickets', ticketId));
  await deleteDoc(doc(firestoreDb, 'hazards', ticketId));
  console.log("[FIRESTORE CLEANUP SUCCESS] Expired ticket validation records fully purged.");
}

readLiveTicket().catch(err => {
  console.error("❌ Live Read Failed:", err);
});
