import {
  collection,
  doc,
  getDocs, getDocsFromServer,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { FeedbackItem, RegisteredAccountSummary, UserProfile } from '../types';

const GUEST_SENDER_KEY = 'nutriscan_guest_sender_id';


export function getOrCreateGuestSenderId(): string {
  try {
    let existing = localStorage.getItem(GUEST_SENDER_KEY);
    if (!existing) {
      const rand =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
          : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      existing = `guest_${rand}`;
      localStorage.setItem(GUEST_SENDER_KEY, existing);
    }
    return existing;
  } catch {
    return `guest_${Date.now()}`;
  }
}

export function getEffectiveSenderIdentity(
  userProfile: UserProfile | null,
  isGuest: boolean,
  isLocalEmailAuth: boolean
): {
  senderUid: string;
  senderName: string;
  senderEmail: string;
  senderType: 'google' | 'email' | 'guest';
} {
  if (userProfile && !isGuest && userProfile.uid !== 'guest') {
    const isGoogle = auth.currentUser?.providerData.some(p=>p.providerId==='google.com');
    return {
      senderUid: userProfile.uid,
      senderName: userProfile.displayName || userProfile.email?.split('@')[0] || 'NutriScan User',
      senderEmail: userProfile.email || 'user@nutriscan.ai',
      senderType: isGoogle ? 'google' : 'email',
    };
  }
  return {
    senderUid: getOrCreateGuestSenderId(),
    senderName: 'Guest User',
    senderEmail: 'guest@nutriscan.ai',
    senderType: 'guest',
  };
}

export async function syncUserAccountToServer(
  profile: UserProfile,
  provider: 'google' | 'email'
): Promise<void> {
  if (!profile?.uid || profile.uid === 'guest') return;
  try {
    await fetch('/api/users/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uid: profile.uid,
        displayName: profile.displayName || profile.email?.split('@')[0] || 'NutriScan User',
        email: profile.email || '',
        photoURL: profile.photoURL || null,
        provider,
        totalScans: profile.totalScans || 0,
        healthyScansCount: profile.healthyScansCount || 0,
        unhealthyScansCount: profile.unhealthyScansCount || 0,
        createdAt: profile.createdAt || new Date().toISOString(),
      }),
    });
  } catch {
    // Non-fatal network sync
  }
}

export async function submitUserFeedback(params: {
  senderUid: string;
  senderName: string;
  senderEmail: string;
  senderType: 'google' | 'email' | 'guest';
  message: string;
}): Promise<FeedbackItem> {
  const feedbackId = `fb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();

  const payload: FeedbackItem = {
    id: feedbackId,
    senderUid: params.senderUid,
    senderName: params.senderName,
    senderEmail: params.senderEmail,
    senderType: params.senderType,
    message: params.message.trim(),
    status: 'pending',
    adminReply: null,
    repliedAt: null,
    createdAt: now,
  };

  if (!auth.currentUser?.emailVerified || auth.currentUser.uid !== params.senderUid)
    throw new Error('Sign in with a verified email to send feedback.');
  if (!navigator.onLine) throw new Error('Connect to the internet to send feedback.');
  await setDoc(doc(db, 'feedback', feedbackId), payload);
  return payload;
}

export async function fetchMyFeedback(senderUid: string): Promise<FeedbackItem[]> {
  if (!senderUid) return [];

  const merged = new Map<string, FeedbackItem>();

  // Check sender's own Firestore feedback docs if signed into Firebase
  if (auth.currentUser && auth.currentUser.uid === senderUid) {
    try {
      const q = query(collection(db, 'feedback'), where('senderUid', '==', auth.currentUser.uid));
      const snap = await getDocs(q);
      snap.forEach((docSnap) => {
        const fb = docSnap.data() as FeedbackItem;
        const prev = merged.get(fb.id);
        if (!prev || (fb.adminReply && !prev.adminReply)) {
          merged.set(fb.id, fb);
        }
      });
    } catch {
      // ignore offline or unverified errors
    }
  }

  return Array.from(merged.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

// --- Admin Authentication & Actions ---

export interface AdminOverviewResponse {
  adminName: string;
  accounts: RegisteredAccountSummary[];
  feedback: FeedbackItem[];
  stats: {
    totalAccounts: number;
    totalFeedback: number;
    pendingFeedback: number;
    totalScansStored: number;
  };
}


export function isVerifiedAdmin(user: {email: string | null; emailVerified: boolean} | null) {
  return !!user?.emailVerified && user.email === 'umarsuhail560@gmail.com';
}

// Firestore enforces access on the server. Never use cached lists after a sign-out.
export async function fetchAdminOverview() {
  if (!isVerifiedAdmin(auth.currentUser)) throw new Error('ADMIN_UNAUTHORIZED');
  const [users,messages] = await Promise.allSettled([
    getDocsFromServer(collection(db,'users')),
    getDocsFromServer(collection(db,'feedback'))
  ]);
  const accounts: RegisteredAccountSummary[]=[];
  const feedback: FeedbackItem[]=[];
  const errors:string[]=[];
  if (users.status==='fulfilled') {
    for(const entry of users.value.docs){
      const u=entry.data() as UserProfile;
      accounts.push({
        uid:entry.id, displayName:u.displayName || 'NutriScan User', email:u.email || '',
        photoURL:u.photoURL || null, provider:'unknown',
        totalScans:u.totalScans || 0, healthyScansCount:u.healthyScansCount || 0,
        unhealthyScansCount:u.unhealthyScansCount || 0,
        createdAt:u.createdAt || '',lastActiveAt:''
      });
    }
  } else errors.push('Accounts');
  if (messages.status==='fulfilled') {
    for(const entry of messages.value.docs) feedback.push({...entry.data(),id:entry.id} as FeedbackItem);
    feedback.sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  } else errors.push('Feedback');
  return {accounts,feedback,errors,stats:{
    totalAccounts:accounts.length,totalFeedback:feedback.length,
    pendingFeedback:feedback.filter(item=>item.status!=='replied').length,
    totalScansStored:accounts.reduce((sum,u)=>sum+u.totalScans,0)
  }};
}

export async function replyToUserFeedback(feedbackId:string,reply:string) {
  if (!isVerifiedAdmin(auth.currentUser)) throw new Error('ADMIN_UNAUTHORIZED');
  const changes={adminReply:reply.trim(),repliedAt:new Date().toISOString(),status:'replied' as const};
  await updateDoc(doc(db,'feedback',feedbackId),changes);
  return changes;
}
