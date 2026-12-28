import React, {createContext, useContext, useState, useEffect} from 'react';
import {User as FirebaseUser, onAuthStateChanged, signInWithPopup, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, signOut, updateProfile} from 'firebase/auth';
import {doc, setDoc, onSnapshot, increment} from 'firebase/firestore';
import {auth, googleProvider, db} from '../lib/firebase';
import {UserProfile} from '../types';
import {setStoredAllergyPreferences, setStoredDietaryPreferences} from '../utils/userPreferences';

interface AuthContextType {
  firebaseUser: FirebaseUser | null;
  userProfile: UserProfile | null;
  loading: boolean;
  isGuest: boolean;
  isLocalEmailAuth: boolean;
  signInWithGoogle: () => Promise<void>;
  loginWithEmail: (e: string, p: string) => Promise<void>;
  registerWithEmail: (e: string, p: string, name: string) => Promise<void>;
  resetPassword: (e: string) => Promise<void>;
  logout: () => Promise<void>;
  enableGuestMode: () => void;
  updateUserStats: (isHealthy: boolean) => Promise<void>;
  updateUserPreferences: (dietaryPreferences: string[], allergyPreferences: string[]) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);


export const AuthProvider: React.FC<{children: React.ReactNode}> = ({children}) => {
  const [firebaseUser, setUser] = useState<FirebaseUser | null>(null);
  const [userProfile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState(false);

  useEffect(() => {
    localStorage.removeItem('nutriscan_local_accounts');
    localStorage.removeItem('nutriscan_email_session');
    let unsubscribe = () => {};
    const failed = () => setSyncError(true);
    window.addEventListener('scan-sync-error',failed);
    const stop = onAuthStateChanged(auth, user => {
      unsubscribe();
      setSyncError(false);
      setProfile(null);
      setLoading(false);
      setUser(user?.emailVerified ? user : null);
      if (!user?.emailVerified) {
        setStoredAllergyPreferences(JSON.parse(localStorage.getItem('guestAllergies') || '[]'));
        setStoredDietaryPreferences(JSON.parse(localStorage.getItem('guestDiet') || '[]'));
        return;
      }
      const {uid, email, displayName, photoURL} = user;
      const ref = doc(db, 'users', uid);
      const base = {uid, email, displayName, photoURL, createdAt: user.metadata.creationTime || new Date().toISOString()};
      const initial = {...base, totalScans:0, healthyScansCount:0, unhealthyScansCount:0};
      setStoredAllergyPreferences([]);
      setStoredDietaryPreferences([]);
      setProfile(initial);
      void setDoc(ref, base, {merge:true}).catch(() => setSyncError(true));
      unsubscribe = onSnapshot(ref, snapshot => {
        const profile = {...initial, ...snapshot.data(), uid} as UserProfile;
        setStoredAllergyPreferences(profile.allergyPreferences || []);
        setStoredDietaryPreferences(profile.dietaryPreferences || []);
        setProfile(profile);
      }, () => setSyncError(true));
    });
    return () => {window.removeEventListener('scan-sync-error',failed); stop(); unsubscribe()};
  }, []);

  async function loginWithEmail(email:string, password:string) {
    const {user} = await signInWithEmailAndPassword(auth, email.trim(), password);
    if (!user.emailVerified) {
      try { await sendEmailVerification(user) } finally { await signOut(auth) }
      throw new Error('Check your inbox for a new verification link, then sign in again.');
    }
  }
  async function registerWithEmail(email:string, password:string, name:string) {
    if (password.length < 8) throw new Error('Use at least 8 characters.');
    const {user} = await createUserWithEmailAndPassword(auth, email.trim(), password);
    try {
      await updateProfile(user, {displayName:name.trim().slice(0,120)});
      await sendEmailVerification(user);
    } finally { await signOut(auth) }
  }
  async function updateUserStats(healthy:boolean) {
    if (!firebaseUser) return;
    void setDoc(doc(db,'users',firebaseUser.uid), {
      uid:firebaseUser.uid, totalScans:increment(1),
      [healthy ? 'healthyScansCount':'unhealthyScansCount']:increment(1)
    }, {merge:true}).catch(() => setSyncError(true));
  }
  async function updateUserPreferences(dietaryPreferences:string[], allergyPreferences:string[]) {
    if (!firebaseUser) {
      localStorage.setItem('guestDiet', JSON.stringify(dietaryPreferences));
      localStorage.setItem('guestAllergies', JSON.stringify(allergyPreferences));
      setStoredDietaryPreferences(dietaryPreferences);
      setStoredAllergyPreferences(allergyPreferences);
      return;
    }
    void setDoc(doc(db,'users',firebaseUser.uid), {uid:firebaseUser.uid, dietaryPreferences, allergyPreferences},
      {merge:true}).catch(() => setSyncError(true));
  }
  return <AuthContext.Provider value={{firebaseUser, userProfile, loading, isGuest:!firebaseUser,
    isLocalEmailAuth:false, loginWithEmail, registerWithEmail, updateUserStats, updateUserPreferences,
    resetPassword: email => sendPasswordResetEmail(auth,email.trim()),
    signInWithGoogle: async () => {await signInWithPopup(auth,googleProvider)},
    logout: () => signOut(auth), enableGuestMode: () => void signOut(auth)}}>
    {syncError && <div role="alert">Account sync failed. Check your connection and account access.</div>}
    {!loading && <React.Fragment key={firebaseUser?.uid || 'guest'}>{children}</React.Fragment>}
  </AuthContext.Provider>
};
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('Missing AuthProvider');
  return context;
}
