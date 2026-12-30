import { VersionPanel } from '../components/VersionPanel';
import {Link} from 'react-router-dom';
import {extendedCount} from '../db/localFoodDb';
import {themes,darkPalette} from '../context/ThemeContext';
import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { AUTO_VOICES, useSpeech } from '../context/SpeechContext';
import {
  fetchMyFeedback,
  getEffectiveSenderIdentity,
  submitUserFeedback,
} from '../services/feedbackService';
import { syncOfflineData } from '../services/scanService';
import {
  ensureCatalogSeeded,
  getAllCatalogProducts,
  getLocalDbStats,
  importAdditionalDataset,
  LocalDbStats,
} from '../db/localFoodDb';
import {
  ALLERGEN_OPTIONS,
  getStoredAllergyPreferences,
  getStoredDietaryPreferences,
} from '../utils/userPreferences';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { FeedbackItem } from '../types';
import { DIETARY_KEYS, LANGUAGE_META, SupportedLanguage, translateDietaryOption } from '../i18n/translations';
import {
  Sun,
  Moon,
  Globe,
  Shield,
  Info,
  MessageSquare,
  Check,
  Heart,
  ChevronRight,
  Send,
  Volume2,
  Square,
  Smartphone,
  GraduationCap,
  Cpu,
  UserCheck,
  Loader2,
  AlertTriangle,
  Database,
  RefreshCw,
  Upload,
  Download,
} from 'lucide-react';

export const SettingsPage: React.FC = () => {
  const { userProfile, isGuest, isLocalEmailAuth, updateUserPreferences } = useAuth();
  const { theme, setTheme, toggleTheme, language, setLanguage, t } = useTheme();
  const {
    selectedVoiceId,
    setSelectedVoiceId,
    speechRate,
    setSpeechRate,
    deviceVoices,
    isSpeaking,
    isLoadingAudio,
    speak,
    stop,
  } = useSpeech();

  const [dietary, setDietary] = useState<string[]>(() => getStoredDietaryPreferences());
  const [allergies, setAllergies] = useState<string[]>(() => getStoredAllergyPreferences());

  const [dbStats, setDbStats] = useState<LocalDbStats | null>(null);
  const [syncingDb, setSyncingDb] = useState(false);
  const [dbNotice, setDbNotice] = useState<string | null>(null);

  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [feedbackText, setFeedbackText] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [myFeedback, setMyFeedback] = useState<FeedbackItem[]>([]);

  const senderIdentity = getEffectiveSenderIdentity(userProfile, isGuest, isLocalEmailAuth);

  useEffect(() => {
    setDietary(getStoredDietaryPreferences());
    setAllergies(getStoredAllergyPreferences());
  }, [userProfile?.uid, userProfile?.dietaryPreferences, userProfile?.allergyPreferences]);

  useEffect(() => {
    let active = true;
    fetchMyFeedback(senderIdentity.senderUid)
      .then((items) => {
        if (active) setMyFeedback(items);
      })
      .catch(() => {});
    ensureCatalogSeeded()
      .then(() => getLocalDbStats())
      .then((stats) => {
        if (active) setDbStats(stats);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [senderIdentity.senderUid]);

  const toggleDietary = (item: string) => {
    const updated = dietary.includes(item)
      ? dietary.filter((d) => d !== item)
      : [...dietary, item];
    setDietary(updated);
    void updateUserPreferences(updated, allergies);
  };

  const toggleAllergy = (item: string) => {
    const updated = allergies.includes(item)
      ? allergies.filter((a) => a !== item)
      : [...allergies, item];
    setAllergies(updated);
    void updateUserPreferences(dietary, updated);
  };

  const handleSyncDatabase = async () => {
    setSyncingDb(true);
    setDbNotice(null);
    try {
      await ensureCatalogSeeded(true);
      await syncOfflineData(userProfile?.uid);
      const stats = await getLocalDbStats();
      setDbStats(stats);
      setDbNotice(
        `Catalog verified (${stats.totalProducts.toLocaleString()} products). Account changes sync automatically when connected.`
      );
    } catch {
      setDbNotice('Sync could not complete right now. Offline catalog remains ready.');
    } finally {
      setSyncingDb(false);
    }
  };

  const handleImportDataset = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSyncingDb(true);
    setDbNotice(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const records = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.products)
        ? parsed.products
        : [];
      const res = await importAdditionalDataset(records);
      const stats = await getLocalDbStats();
      setDbStats(stats);
      setDbNotice(
        `Imported ${res.imported} product(s) into local IndexedDB (${res.duplicatesSkipped} duplicate(s), ${res.invalidSkipped} invalid skipped).`
      );
    } catch {
      setDbNotice('Invalid JSON dataset file. Expected an array of packaged food products.');
    } finally {
      setSyncingDb(false);
      e.target.value = '';
    }
  };

  const handleExportCatalog = async () => {
    try {
      const products = await getAllCatalogProducts();
      const blob = new Blob([JSON.stringify(products)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nutriscan-local-catalog-${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setDbNotice('Failed to export local catalog.');
    }
  };

  const languages: SupportedLanguage[] = ['English', 'Spanish', 'French', 'German', 'Hindi', 'Arabic'];

  const handleSendFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackText.trim() || submittingFeedback) return;
    setSubmittingFeedback(true);
    setFeedbackError(null);
    try {
      const saved = await submitUserFeedback({
        ...senderIdentity,
        message: feedbackText.trim(),
      });
      setMyFeedback((prev) => [saved, ...prev]);
      setFeedbackSent(true);
      setTimeout(() => {
        setFeedbackSent(false);
        setShowFeedbackModal(false);
        setFeedbackText('');
      }, 1400);
    } catch (err: any) {
      setFeedbackError(err?.message || 'Failed to submit feedback');
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const speedOptions = [
    { value: 0.8, label: t.speedSlow },
    { value: 1.0, label: t.speedNormal },
    { value: 1.15, label: t.speedFast },
  ];

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#090D16] text-slate-900 dark:text-slate-100 pb-28 md:pb-12 transition-colors">
      {/* Page Header */}
      <div className="bg-white dark:bg-[#0D1320] border-b border-slate-200/80 dark:border-slate-800/80 py-5">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-xl sm:text-2xl font-extrabold font-['Outfit'] text-slate-900 dark:text-white tracking-tight">
            {t.preferencesSettings}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {t.themeMode} · {t.languageLabel} · {t.voiceAccessibility}
          </p>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Diet, Allergies, Offline Database & App Install */}
          <div className="lg:col-span-6 space-y-5">
            <VersionPanel settings />
            {/* Dietary Preferences */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white font-['Outfit'] flex items-center gap-2">
                <Heart className="w-4 h-4 text-rose-500" />
                <span>{t.dietaryPreferences}</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.dietaryDesc}</p>
              <div className="flex flex-wrap gap-2">
                {DIETARY_KEYS.map((opt) => {
                  const active = dietary.includes(opt);
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => toggleDietary(opt)}
                      className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                        active
                          ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                          : 'bg-slate-50 dark:bg-[#0D1320] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      {active && <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />}
                      <span>{translateDietaryOption(opt, t)}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Personal Allergy Preferences */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white font-['Outfit'] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-500" />
                <span>{t.allergyPreferences}</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.allergyDesc}</p>
              <div className="flex flex-wrap gap-2">
                {ALLERGEN_OPTIONS.map((alg) => {
                  const active = allergies.includes(alg);
                  return (
                    <button
                      key={alg}
                      type="button"
                      onClick={() => toggleAllergy(alg)}
                      className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                        active
                          ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40'
                          : 'bg-slate-50 dark:bg-[#0D1320] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      {active && <Check className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />}
                      <span>{alg}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Offline Food Database & Sync */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white font-['Outfit'] flex items-center gap-2">
                <Database className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>{t.offlineDatabaseTitle}</span>
              </h3>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1320]">
                  <span className="text-[11px] text-slate-500 block">Products</span>
                  <span className="text-base font-extrabold tabular-nums text-slate-900 dark:text-white font-['Outfit']">
                    {dbStats ? (dbStats.totalProducts+extendedCount).toLocaleString() : '—'}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1320]">
                  <span className="text-[11px] text-slate-500 block">Verified</span>
                  <span className="text-base font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400 font-['Outfit']">
                    {dbStats ? dbStats.verifiedCount.toLocaleString() : '—'}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1320]">
                  <span className="text-[11px] text-slate-500 block">Local additions</span>
                  <span className="text-base font-extrabold tabular-nums text-amber-700 dark:text-amber-400 font-['Outfit']">
                    {(dbStats?.userSubmittedCount ?? 0).toLocaleString()}
                  </span>
                </div>
              </div>

              {dbStats && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Open Food Facts (ODbL 1.0) · USDA FoodData Central · CodeJetNet food-data · {dbStats.storageEngine} · Catalog v{dbStats.version} · User Submitted:{' '}
                  {dbStats.userSubmittedCount}
                </p>
              )}

              {dbNotice && (
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800/50">
                  {dbNotice}
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleSyncDatabase()}
                  disabled={syncingDb}
                  className="flex-1 h-10 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingDb ? 'animate-spin' : ''}`} />
                  <span>Sync Updates</span>
                </button>

                <label className="h-10 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold text-xs flex items-center gap-1.5 cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Import JSON</span>
                  <input type="file" accept="application/json,.json" onChange={handleImportDataset} className="hidden" />
                </label>

                <button
                  type="button"
                  onClick={() => void handleExportCatalog()}
                  className="h-10 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold text-xs flex items-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                  <span>Export</span>
                </button>
              </div>
            </div>

            {/* Install App */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white font-['Outfit'] flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>{t.addToHomeScreen}</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {t.addToHomeScreenDesc}
              </p>
              <PWAInstallButton className="w-full h-11" />
            </div>
          </div>

          {/* Right Column: Appearance, Language, Voice & Support */}
          <div className="lg:col-span-6 space-y-5">
            {/* Appearance & Language */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                    {darkPalette(theme) ? (
                      <Moon className="w-4 h-4 text-indigo-400" />
                    ) : (
                      <Sun className="w-4 h-4 text-amber-500" />
                    )}
                  </div>
                  <div>
                    <span className="text-sm font-bold text-slate-900 dark:text-white block">{t.themeMode}</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {darkPalette(theme) ? t.darkMode : t.lightMode}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="h-9 px-3.5 bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-semibold text-xs rounded-xl transition-colors"
                >
                  {t.toggleTheme}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2" aria-label={t.themeMode}>
                {themes.map((name,i) => <button key={name} onClick={()=>setTheme(name)}
                  aria-pressed={theme===name} className="capitalize text-xs py-3 rounded-xl border border-slate-400/40 aria-pressed:ring-2 ring-emerald-500">
                  <span className="block h-3 rounded-full mx-auto w-10 mb-2" style={{background:['#475569','#cbd5e1','#0891b2','#9333ea','#ea580c','#6366f1'][i]}}/>
                  {name==='dark'?t.darkMode:name==='light'?t.lightMode:name}
                </button>)}
              </div>

              <div className="space-y-2.5">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white font-['Outfit'] flex items-center gap-2">
                  <Globe className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>{t.languageLabel}</span>
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {languages.map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setLanguage(lang)}
                      className={`h-10 px-3 rounded-xl border text-xs font-semibold text-left flex items-center justify-between transition-colors ${
                        language === lang
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 dark:bg-[#0D1320] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <span className="truncate">{LANGUAGE_META[lang].nativeName}</span>
                      {language === lang && <Check className="w-3.5 h-3.5 flex-shrink-0" />}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Voice & Reading Assistant */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white font-['Outfit'] flex items-center gap-2">
                  <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>{t.voiceAccessibility}</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  {t.voiceAccessibilityDesc}
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
                  {t.selectVoice}
                </label>
                <select
                  value={selectedVoiceId}
                  onChange={(e) => setSelectedVoiceId(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 text-[15px] sm:text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                >
                  <optgroup label={t.languageLabel}>
                    {AUTO_VOICES.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </optgroup>
                  {deviceVoices.length > 0 && (
                    <optgroup label={t.deviceVoicesGroup}>
                      {deviceVoices.map((dv) => (
                        <option key={dv.voiceURI} value={`browser:${dv.voiceURI}`}>
                          {dv.name} ({dv.lang})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
                  {t.readingSpeed}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {speedOptions.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setSpeechRate(opt.value)}
                      className={`h-10 rounded-xl border text-xs font-bold transition-colors ${
                        speechRate === opt.value
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 dark:bg-[#0D1320] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (isSpeaking || isLoadingAudio) {
                    stop();
                  } else {
                    void speak(t.sampleTestSentence, language);
                  }
                }}
                className={`w-full h-10 px-4 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-colors ${
                  isSpeaking || isLoadingAudio
                    ? 'bg-rose-600 text-white'
                    : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-900 dark:text-white'
                }`}
              >
                {isLoadingAudio ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{t.readingResult}</span>
                  </>
                ) : isSpeaking ? (
                  <>
                    <Square className="w-3.5 h-3.5 fill-white" />
                    <span>{t.stopReading}</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>{t.testVoice}</span>
                  </>
                )}
              </button>
            </div>

            {/* Support, Feedback & About */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white font-['Outfit']">
                {t.aboutLegal}
              </h3>

              <button
                type="button"
                onClick={() => setShowFeedbackModal(true)}
                className="w-full h-11 px-3.5 rounded-xl bg-slate-50 hover:bg-slate-100 dark:bg-[#0D1320] dark:hover:bg-slate-800/70 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-200 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>{t.sendFeedback}</span>
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </button>

              {myFeedback.length > 0 && (
                <div className="pt-2 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700 dark:text-slate-300">{t.myFeedbackTitle}</span>
                    {myFeedback.filter((f) => f.status === 'replied').length > 0 && (
                      <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {myFeedback.filter((f) => f.status === 'replied').length} {t.adminRepliedBadge}
                      </span>
                    )}
                  </div>

                  <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-800 max-h-56 overflow-y-auto">
                    {myFeedback.map((fb) => (
                      <div key={fb.id} className="p-3 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span>{new Date(fb.createdAt).toLocaleDateString()}</span>
                          <span
                            className={`font-bold ${
                              fb.status === 'replied'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {fb.status === 'replied' ? t.adminRepliedBadge : t.adminPendingBadge}
                          </span>
                        </div>
                        <p className="text-slate-800 dark:text-slate-200 leading-relaxed">{fb.message}</p>
                        {fb.adminReply && (
                          <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 text-slate-800 dark:text-slate-200 space-y-0.5">
                            <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 block">
                              {t.adminReplyFromLabel}
                            </span>
                            <p className="leading-relaxed">{fb.adminReply}</p>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                <div className="py-3 flex items-start gap-2.5">
                  <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white block">{t.privacyEncryption}</span>
                    <p className="text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">{t.privacyDesc}</p>
                    <Link to="/privacy" className="block py-2 underline">Privacy policy</Link>
                    <Link to="/delete-account" className="block py-2 underline">Delete account</Link>
                    <p>Check ingredients and allergens on the package. NutriScan is not a medical device and does not diagnose, treat, cure or prevent medical conditions. Consult a healthcare professional for medical advice.</p>
                  </div>
                </div>

                <div className="py-3 flex items-start gap-2.5">
                  <Info className="w-4 h-4 text-slate-500 flex-shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white block">{t.aboutNutriScan}</span>
                    <p className="text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">{t.aboutDesc}</p>
                  </div>
                </div>

                <div className="pt-3 flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white font-extrabold font-['Outfit'] text-sm flex items-center justify-center flex-shrink-0">
                    US
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>{t.creatorTitle}</span>
                    </div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">{t.creatorName}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <GraduationCap className="w-3.5 h-3.5" />
                      <span>{t.creatorRole}</span>
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <Cpu className="w-3.5 h-3.5" />
                      <span>{t.creatorDept}</span>
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Feedback Bottom Sheet / Modal */}
      {showFeedbackModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 dark:bg-slate-950/80 sm:p-4 backdrop-blur-sm">
          <div className="w-full sm:max-w-sm bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl p-5 pb-safe text-slate-900 dark:text-white space-y-4 shadow-2xl">
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-1" />
            <h3 className="text-base font-bold font-['Outfit'] flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <span>{t.sendAppFeedback}</span>
            </h3>
            {feedbackSent ? (
              <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50 rounded-xl text-xs text-emerald-700 dark:text-emerald-300 text-center font-bold">
                {t.feedbackThanks}
              </div>
            ) : (
              <form onSubmit={handleSendFeedback} className="space-y-3">
                <textarea
                  required
                  rows={4}
                  placeholder={t.feedbackPlaceholder}
                  value={feedbackText}
                  onChange={(e) => setFeedbackText(e.target.value)}
                  className="w-full p-3 bg-slate-50 dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl text-[15px] sm:text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                />
                {feedbackError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">{feedbackError}</p>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    data-back-dismiss onClick={() => setShowFeedbackModal(false)}
                    className="flex-1 min-h-[44px] px-3.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold rounded-xl"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={submittingFeedback}
                    className="flex-1 min-h-[44px] px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5"
                  >
                    {submittingFeedback ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>{t.submit}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
