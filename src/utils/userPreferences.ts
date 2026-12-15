import { UserProfile } from '../types';
import { ALLERGEN_OPTIONS } from './catalogUtils';

export const DIETARY_STORAGE_KEY = 'nutriscan_dietary';
export const ALLERGY_STORAGE_KEY = 'nutriscan_allergies';
export const CACHED_PROFILE_PREFIX = 'nutriscan_cached_profile_';

export { ALLERGEN_OPTIONS };

export function getStoredDietaryPreferences(): string[] {
  try {
    const raw = localStorage.getItem(DIETARY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function setStoredDietaryPreferences(prefs: string[]): void {
  try {
    localStorage.setItem(DIETARY_STORAGE_KEY, JSON.stringify(Array.from(new Set(prefs))));
  } catch {
    // ignore storage errors
  }
}

export function getStoredAllergyPreferences(): string[] {
  try {
    const raw = localStorage.getItem(ALLERGY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function setStoredAllergyPreferences(allergies: string[]): void {
  try {
    localStorage.setItem(ALLERGY_STORAGE_KEY, JSON.stringify(Array.from(new Set(allergies))));
  } catch {
    // ignore storage errors
  }
}

export function saveCachedUserProfile(profile: UserProfile): void {
  if (!profile?.uid || profile.uid === 'guest') return;
  try {
    localStorage.setItem(`${CACHED_PROFILE_PREFIX}${profile.uid}`, JSON.stringify(profile));
    localStorage.setItem('nutriscan_last_uid', profile.uid);
  } catch {
    // ignore quota errors
  }
}

export function loadCachedUserProfile(uid: string): UserProfile | null {
  if (!uid || uid === 'guest') return null;
  try {
    const raw = localStorage.getItem(`${CACHED_PROFILE_PREFIX}${uid}`);
    return raw ? (JSON.parse(raw) as UserProfile) : null;
  } catch {
    return null;
  }
}

export function getLastAuthenticatedUid(): string | null {
  try {
    return localStorage.getItem('nutriscan_last_uid');
  } catch {
    return null;
  }
}

export function clearLastAuthenticatedUid(): void {
  try {
    localStorage.removeItem('nutriscan_last_uid');
  } catch {
    // ignore
  }
}
