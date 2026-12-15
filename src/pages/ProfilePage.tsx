import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { translateDietaryOption } from '../i18n/translations';
import { getStoredAllergyPreferences, getStoredDietaryPreferences } from '../utils/userPreferences';
import {
  Award,
  LogOut,
  LogIn,
  ShieldCheck,
  CheckCircle2,
  Heart,
  Settings,
  Scan,
} from 'lucide-react';

interface ProfilePageProps {
  onOpenAuth?: () => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({ onOpenAuth }) => {
  const navigate = useNavigate();
  const { userProfile, logout, isGuest } = useAuth();
  const { t } = useTheme();

  const dietaryPrefs = userProfile?.dietaryPreferences?.length
    ? userProfile.dietaryPreferences
    : getStoredDietaryPreferences();
  const allergyPrefs = userProfile?.allergyPreferences?.length
    ? userProfile.allergyPreferences
    : getStoredAllergyPreferences();

  const achievements = [
    {
      id: 'first_scan',
      title: t.achHealthExplorer,
      description: t.achHealthExplorerDesc,
      unlocked: (userProfile?.totalScans || 0) >= 1,
      icon: Scan,
    },
    {
      id: 'additive_detector',
      title: t.achAdditiveInspector,
      description: t.achAdditiveInspectorDesc,
      unlocked: (userProfile?.totalScans || 0) >= 5,
      icon: ShieldCheck,
    },
    {
      id: 'green_eater',
      title: t.achGreenEater,
      description: t.achGreenEaterDesc,
      unlocked: (userProfile?.healthyScansCount || 0) >= 3,
      icon: CheckCircle2,
    },
    {
      id: 'pro_scanner',
      title: t.achNutriScanPro,
      description: t.achNutriScanProDesc,
      unlocked: (userProfile?.totalScans || 0) >= 10,
      icon: Award,
    },
  ];

  const isSignedOutOrGuest = !userProfile || isGuest;

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#090D16] text-slate-900 dark:text-slate-100 pb-28 md:pb-12 transition-colors">
      {/* Header Banner */}
      <div className="bg-white dark:bg-[#0D1320] border-b border-slate-200/80 dark:border-slate-800/80 py-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-full bg-emerald-600 text-white flex items-center justify-center overflow-hidden flex-shrink-0">
              {userProfile?.photoURL ? (
                <img
                  src={userProfile.photoURL}
                  alt={userProfile.displayName || 'User'}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="font-extrabold text-xl font-['Outfit']">
                  {(userProfile?.displayName || 'N').charAt(0).toUpperCase()}
                </span>
              )}
            </div>

            <div className="space-y-0.5">
              <h2 className="text-xl font-extrabold text-slate-900 dark:text-white font-['Outfit']">
                {userProfile?.displayName || t.guestUser}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {userProfile?.email || 'guest@nutriscan.ai'}
                {isSignedOutOrGuest ? ` · ${t.guestMode}` : ''}
              </p>
            </div>
          </div>

          <div className="hidden sm:block">
            {isSignedOutOrGuest ? (
              onOpenAuth && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="h-10 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition-colors flex items-center gap-2"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{t.signInCreateAccount}</span>
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={logout}
                className="h-10 px-4 bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 font-bold text-xs rounded-xl transition-colors flex items-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                <span>{t.signOutSwitch}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column */}
          <div className="lg:col-span-5 space-y-5">
            {/* Unified 3-column Stats Strip */}
            <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 grid grid-cols-3 divide-x divide-slate-100 dark:divide-slate-800 text-center">
              <div className="p-4">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                  {t.totalScans}
                </span>
                <span className="text-xl font-extrabold tabular-nums text-slate-900 dark:text-white font-['Outfit'] mt-1 block">
                  {userProfile?.totalScans || 0}
                </span>
              </div>

              <div className="p-4">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                  {t.healthyLabel}
                </span>
                <span className="text-xl font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400 font-['Outfit'] mt-1 block">
                  {userProfile?.healthyScansCount || 0}
                </span>
              </div>

              <div className="p-4">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                  {t.unhealthyLabel}
                </span>
                <span className="text-xl font-extrabold tabular-nums text-rose-700 dark:text-rose-400 font-['Outfit'] mt-1 block">
                  {userProfile?.unhealthyScansCount || 0}
                </span>
              </div>
            </div>

            {/* Active Allergies & Dietary Preferences */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white font-['Outfit']">
                  {t.dietaryPreferences}
                </h3>
                <button
                  type="button"
                  onClick={() => navigate('/settings')}
                  className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 block mb-1.5">
                    {t.allergyPreferences}
                  </span>
                  {allergyPrefs.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {allergyPrefs.map((alg) => (
                        <span
                          key={alg}
                          className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[11px] font-semibold"
                        >
                          {alg}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 dark:text-slate-400">No personal allergies set.</p>
                  )}
                </div>

                <div>
                  <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 block mb-1.5">
                    {t.dietaryPreferences}
                  </span>
                  {dietaryPrefs.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {dietaryPrefs.map((pref) => (
                        <span
                          key={pref}
                          className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold"
                        >
                          {translateDietaryOption(pref, t)}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 dark:text-slate-400">No dietary preferences selected.</p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => navigate('/saved')}
                className="w-full h-10 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center justify-center gap-2 transition-colors"
              >
                <Heart className="w-4 h-4 text-rose-500 fill-rose-500" />
                <span>View {t.savedProducts}</span>
              </button>
            </div>

            <div className="sm:hidden">
              {isSignedOutOrGuest ? (
                onOpenAuth && (
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="w-full h-11 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-2"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>{t.signInCreateAccount}</span>
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={logout}
                  className="w-full h-11 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-rose-600 dark:text-rose-400 font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-2"
                >
                  <LogOut className="w-4 h-4" />
                  <span>{t.signOutSwitch}</span>
                </button>
              )}
            </div>
          </div>

          {/* Right Column: Milestones */}
          <div className="lg:col-span-7 p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white font-['Outfit'] flex items-center gap-2">
                <Award className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>{t.unlockableAchievements}</span>
              </h3>
              <span className="text-xs font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {achievements.filter((a) => a.unlocked).length} / {achievements.length}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {achievements.map((a) => {
                const Icon = a.icon;
                return (
                  <div
                    key={a.id}
                    className={`p-3.5 rounded-xl border flex items-center gap-3 transition-colors ${
                      a.unlocked
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-700/40'
                        : 'bg-slate-50 dark:bg-[#0D1320] border-slate-200/80 dark:border-slate-800 opacity-65'
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                        a.unlocked
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>

                    <div className="space-y-0.5 min-w-0">
                      <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {a.title}
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{a.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
