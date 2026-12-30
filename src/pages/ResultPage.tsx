import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FoodScan } from '../types';
import { NutritionPieChart } from '../components/NutritionPieChart';
import { SuitabilityGrid } from '../components/SuitabilityGrid';
import { toggleFavoriteScan, askProductQuestionWithAI, saveScanToFirestore } from '../services/scanService';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { AUTO_VOICES, useSpeech } from '../context/SpeechContext';
import { buildDailyReferences, evaluateDietaryMatches } from '../utils/nutritionUtils';
import { getStoredDietaryPreferences } from '../utils/userPreferences';
import {
  Heart,
  Share2,
  Scan,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Info,
  ChevronDown,
  ChevronUp,
  ArrowLeft,
  Package,
  Volume2,
  Square,
  Mic,
  Loader2,
  X,
  Check,
  Scale,
  MessageSquare,
  Send,
  ShieldCheck,
  Cpu,
} from 'lucide-react';

interface ResultPageProps {
  scan: FoodScan | null;
  onBack: () => void;
  onScanUpdated?: (scan: FoodScan) => void;
}

export const ResultPage: React.FC<ResultPageProps> = ({ scan, onBack, onScanUpdated }) => {
  const navigate = useNavigate();
  const { userProfile } = useAuth();
  const { t, language } = useTheme();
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
    buildScanNarration,
  } = useSpeech();

  const [isFavorite, setIsFavorite] = useState<boolean>(scan?.isFavorite || false);
  const [expandIngredients, setExpandIngredients] = useState<boolean>(false);
  const [shareSuccess, setShareSuccess] = useState<boolean>(false);
  const [showVoiceModal, setShowVoiceModal] = useState<boolean>(false);
  const [labelView,setLabelView] = useState(false);
  const [imgFailed, setImgFailed] = useState<boolean>(false);

  const [questionInput, setQuestionInput] = useState<string>('');
  const [qaList, setQaList] = useState<Array<{ q: string; a: string }>>([]);
  const [askingAI, setAskingAI] = useState<boolean>(false);
  const [qaError, setQaError] = useState<string | null>(null);

  const [dietaryPrefs, setDietaryPrefs] = useState<string[]>(() =>
    userProfile?.dietaryPreferences?.length
      ? userProfile.dietaryPreferences
      : getStoredDietaryPreferences()
  );

  useEffect(() => {
    setIsFavorite(scan?.isFavorite || false);
    setImgFailed(false);
    setQaList([]);
    setQaError(null);
    stop();
    setDietaryPrefs(
      userProfile?.dietaryPreferences?.length
        ? userProfile.dietaryPreferences
        : getStoredDietaryPreferences()
    );
  }, [scan, userProfile?.dietaryPreferences]);

  useEffect(() => {
    return () => {
      stop();
    };
  }, []);

  if (!scan) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#090D16] text-slate-900 dark:text-slate-100 flex flex-col items-center justify-center p-6 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center">
          <Scan className="w-7 h-7" />
        </div>
        <div className="space-y-1">
          <h2 className="text-lg font-bold font-['Outfit']">{t.noScanSelected}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs">{t.noScanSelectedDesc}</p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/scan')}
          className="min-h-[44px] px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition-colors"
        >
          {t.scanProductNow}
        </button>
      </div>
    );
  }

  const additives = scan.additives || [];
  const artificialColors = scan.artificialColors || [];
  const artificialSweeteners = scan.artificialSweeteners || [];
  const allergens = scan.allergens || [];
  const ingredients = scan.ingredients || [];
  const goodPoints = scan.goodPoints || [];
  const badPoints = scan.badPoints || [];
  const warnings = scan.warnings || [];
  const alternatives = scan.alternatives || [];

  const dailyRefs = buildDailyReferences(scan, t);
  const dietaryMatches = evaluateDietaryMatches(scan, dietaryPrefs, t);

  const handleReadToggle = async () => {
    if (isSpeaking || isLoadingAudio) {
      stop();
      return;
    }
    const narration = buildScanNarration(scan, language, t);
    await speak(narration, language);
  };

  const handleAskQuestion = async (customQuestion?: string) => {
    const q = (customQuestion ?? questionInput).trim();
    if (!q || askingAI) return;
    setAskingAI(true);
    setQaError(null);
    try {
      const answer = await askProductQuestionWithAI(scan, q);
      setQaList((prev) => [{ q, a: answer }, ...prev]);
      if (!customQuestion) setQuestionInput('');
    } catch (err: any) {
      setQaError(err?.message || 'Unable to answer right now');
    } finally {
      setAskingAI(false);
    }
  };

  const handleFavoriteToggle = async () => {
    const nextState = !isFavorite;
    setIsFavorite(nextState);
    const uid = userProfile?.uid || 'guest';
    if (scan.id) {
      await toggleFavoriteScan(scan.id, nextState, uid);
      onScanUpdated?.({ ...scan, isFavorite: nextState });
    } else {
      const { id: _ignoreId, ...rest } = scan;
      const saved = await saveScanToFirestore(
        { ...rest, userId: uid, isFavorite: nextState },
        uid
      );
      onScanUpdated?.(saved);
    }
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `NutriScan: ${scan.productName}`,
          text: `${t.score}: ${scan.healthScore}/100 (${scan.grade}) - ${scan.summary}`,
          url: window.location.href,
        });
      } catch {
        // user cancelled
      }
    } else {
      navigator.clipboard.writeText(
        `NutriScan: ${scan.productName} - ${t.score}: ${scan.healthScore}/100 ${t.grade} ${scan.grade}. ${scan.summary}`
      );
      setShareSuccess(true);
      setTimeout(() => setShareSuccess(false), 2500);
    }
  };

  const speedOptions = [
    { value: 0.8, label: t.speedSlow },
    { value: 1.0, label: t.speedNormal },
    { value: 1.15, label: t.speedFast },
  ];

  const activeVoiceLabel = selectedVoiceId === 'auto'
    ? AUTO_VOICES.find((v) => v.id === selectedVoiceId)?.name || 'Auto'
    : deviceVoices.find((v) => `browser:${v.voiceURI}` === selectedVoiceId)?.name || 'Device';

  const sourceLabel =
    scan.analysisSource === 'offline_ocr'
      ? 'Offline OCR'
      : scan.analysisSource === 'offline_ml'
      ? 'On-Device ML + Local DB'
      : scan.analysisSource === 'user_submitted'
      ? 'User Submitted'
      : scan.analysisSource === 'cloud_ai'
      ? 'Online Fallback'
      : 'Offline Food Database';

  const additiveRows = [
    { label: t.allergenLabel, items: allergens, tone: 'text-purple-700 dark:text-purple-300' },
    { label: t.additiveLabel, items: additives, tone: 'text-amber-700 dark:text-amber-300' },
    { label: t.colorLabel, items: artificialColors, tone: 'text-rose-700 dark:text-rose-300' },
    { label: t.sweetenerLabel, items: artificialSweeteners, tone: 'text-orange-700 dark:text-orange-300' },
  ].filter((row) => row.items.length > 0);

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#090D16] text-slate-900 dark:text-slate-100 pb-28 md:pb-12 transition-colors">
      {/* Contextual Mobile-Friendly Sub-Bar */}
      <div className="bg-white dark:bg-[#0D1320] border-b border-slate-200/80 dark:border-slate-800/80">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              stop();
              onBack();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 -ml-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors min-h-[44px] flex-shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate min-w-0 flex-1 text-center">
            Scan report
          </span>

          <div className="flex items-center gap-1 flex-shrink-0">
            <button
              type="button"
              onClick={() => navigate('/compare', { state: { productA: scan } })}
              aria-label={t.compareThisProduct}
              title={t.compareThisProduct}
              className="w-11 h-11 sm:w-9 sm:h-9 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors"
            >
              <Scale className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleFavoriteToggle}
              aria-label={t.favorites}
              className={`w-11 h-11 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center transition-colors ${
                isFavorite
                  ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-600'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-rose-500'
              }`}
            >
              <Heart className={`w-4 h-4 ${isFavorite ? 'fill-rose-500' : ''}`} />
            </button>
            <button
              type="button"
              onClick={handleShare}
              aria-label="Share analysis"
              className="w-11 h-11 sm:w-9 sm:h-9 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors"
            >
              <Share2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {shareSuccess && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-slate-900 dark:bg-slate-800 text-white px-4 py-2 rounded-xl text-xs font-semibold shadow-lg">
          {t.summaryCopied}
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
        <div className="product-report grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
          {/* Left Sticky Summary Column */}
          <div className="lg:col-span-5 space-y-4 min-w-0">
            <section className="insight-card">
              <div className="insight-kicker">
                <span>{scan.category || t.foodItem}</span>
                <b>{t.grade} {scan.grade}</b>
              </div>
              <div className="insight-main">
                <div>
                  <small>{scan.brand || t.foodItem}</small>
                  <h1>{scan.productName}</h1>
                  <span>{scan.netQuantity || scan.servingSize}</span>
                </div>
                <div className="insight-ring" style={{'--tone':scan.healthScore>=70?'#8ff9c6':scan.healthScore>=40?'#ffdb85':'#ffa99c'} as React.CSSProperties}>
                  <svg viewBox="0 0 112 112" aria-hidden="true">
                    <circle cx="56" cy="56" r="49" stroke="#ffffff24"/>
                    <circle cx="56" cy="56" r="49" pathLength="100" stroke="var(--tone)" strokeLinecap="round" strokeDasharray={scan.healthScore+' 100'}/>
                  </svg>
                  <strong>{scan.healthScore}</strong><small>{t.score} / 100</small>
                </div>
              </div>
              <div className="insight-source">
                {scan.imageUrl && !imgFailed && <img src={scan.imageUrl} alt="" referrerPolicy="no-referrer" onError={()=>setImgFailed(true)}/>}
                <div>{sourceLabel} {scan.verificationStatus && ' · '+scan.verificationStatus.replaceAll('_',' ')}
                  {scan.barcode && <div className="font-mono">{scan.barcode}</div>}
                </div>
              </div>
              <div className="insight-toggle">
                <button aria-pressed={!labelView} onClick={()=>setLabelView(false)}>{t.nutritionFacts}</button>
                <button aria-pressed={labelView} onClick={()=>setLabelView(true)}>Label details</button>
              </div>
              {labelView ? <div className="insight-label" key="label">
                <strong>{t.allergenLabel}</strong><p>{allergens.join(', ') || 'Check the package for allergens.'}</p>
                <strong>{t.additiveLabel}</strong><p>{additives.join(', ') || 'No additive data listed.'}</p>
                <strong>Ingredients</strong><p>{ingredients.join(', ') || t.ingredientsNotParsed}</p>
              </div> : <div key="facts" className="insight-facts">
                <p>{t.per} {scan.servingSize || '100g'}</p>
                <div>{[[t.calories,scan.calories],[t.sugar,scan.sugar],[t.protein,scan.protein],[t.fat,scan.fat]].map(([title,value])=>
                  <div key={title}><span>{title}</span><strong>{value || '—'}</strong></div>)}</div>
              </div>}
            </section>
            <nav aria-label="Product details" className="report-links">
              {[['facts',t.nutritionFacts],['ingredients',t.ingredientsAdditiveAnalysis],...(scan.scoreBreakdown ? [['score','Score details']] : [])].map(([id,title]) =>
                <button key={id} onClick={()=>{
                  if(id==='ingredients') setExpandIngredients(true);
                  requestAnimationFrame(()=>{
                    const panel=document.getElementById('report-'+id);
                    panel?.focus({preventScroll:true});
                    panel?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
                  });
                }}>{title}</button>)}
            </nav>
            {/* Personal Allergy Alert */}
            {scan.ingredientReport && scan.ingredientReport.personalAllergyAlerts.length > 0 && (
              <div
                role="alert"
                className="p-4 rounded-2xl bg-rose-600 text-white shadow-sm space-y-2"
              >
                <div className="flex items-center gap-2 font-bold text-sm font-['Outfit']">
                  <AlertTriangle className="w-5 h-5 flex-shrink-0" />
                  <span>Personal Allergy Warning</span>
                </div>
                <ul className="space-y-1 text-xs text-rose-50">
                  {scan.ingredientReport.personalAllergyAlerts.map((alert, idx) => (
                    <li key={idx}>
                      <strong>{alert.allergen}</strong> detected in {alert.matchedIn} (
                      {alert.source === 'confirmed_allergen' ? 'Declared allergen' : 'Ingredient list'})
                    </li>
                  ))}
                </ul>
                <p className="text-[11px] text-rose-100">
                  Always confirm physical packaging labels before consuming.
                </p>
              </div>
            )}

            <section className="verdict-panel">
              <h3>{scan.riskLevel}</h3><p>{scan.summary}</p>
              {scan.scoreBreakdown && <details>
                <summary>Label data · {scan.scoreBreakdown.completeness.percent}% complete</summary>
                <p>{scan.scoreBreakdown.completeness.missingFields.join(', ') || 'All tracked fields are available.'}</p>
              </details>}
            </section>

            {/* Read Aloud Accessibility Bar */}
            <div className="p-3 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center gap-2">
              <button
                type="button"
                onClick={handleReadToggle}
                className={`flex-1 min-h-[44px] px-4 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-colors ${
                  isSpeaking || isLoadingAudio
                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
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
                    <Volume2 className="w-4 h-4" />
                    <span>{t.readResult}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowVoiceModal(true)}
                className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-xs flex items-center gap-1.5 transition-colors flex-shrink-0"
              >
                <Mic className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>{t.changeVoice}</span>
              </button>
            </div>

            {/* Macro Donut Chart */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white font-['Outfit']">
                {t.macronutrientBreakdown}
              </h3>
              <NutritionPieChart
                protein={scan.protein}
                fat={scan.fat}
                carbs={scan.carbohydrates}
                sugar={scan.sugar}
              />
            </div>

            {!scan.ingredients?.length && <p role="note" className="rounded-xl bg-amber-100 p-3 text-sm text-amber-950">Ingredients unavailable. Check the package for allergens and dietary restrictions.</p>}
            {scan.mlPrediction && (
              <div className="p-4 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-slate-700 dark:text-slate-300 font-semibold">
                  <span className="flex items-center gap-1.5">
                    <Cpu className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    On-Device ML Match
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {scan.mlPrediction.inferenceTimeMs} ms
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Category: {scan.mlPrediction.predictedCategory || 'N/A'} (
                  {Math.round(scan.mlPrediction.categoryConfidence * 100)}%) ·{' '}
                  {scan.mlPrediction.honestNote}
                </p>
              </div>
            )}
          </div>

          {/* Right Dossier Column */}
          <div className="lg:col-span-7 space-y-5">
            {((scan.scoreBreakdown?.completeness.missingFields.length || 0) > 0 ||
              (scan.ingredientReport?.missingInfoNotices.length || 0) > 0) && (
              <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0" />
                  <span>
                    Data Completeness: {scan.scoreBreakdown?.completeness.percent ?? 100}%
                  </span>
                </div>
                {scan.scoreBreakdown?.completeness.missingFields.length ? (
                  <p className="text-[11px] text-amber-800 dark:text-amber-200/90">
                    Unavailable fields: {scan.scoreBreakdown.completeness.missingFields.join(', ')}.
                  </p>
                ) : null}
                {scan.ingredientReport?.missingInfoNotices.map((notice, i) => (
                  <p key={i} className="text-[11px] text-amber-800 dark:text-amber-200/90">
                    {notice}
                  </p>
                ))}
              </div>
            )}

            {/* Nutrition Facts & Daily Guideline Card */}
            <div id="report-facts" tabIndex={-1} className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white font-['Outfit']">
                  {t.nutritionFacts}
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {t.per} {scan.servingSize || '100g'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1320]">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">{t.calories}</span>
                  <span className="text-base font-extrabold tabular-nums text-slate-900 dark:text-white font-['Outfit']">
                    {scan.calories}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1320]">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">{t.protein}</span>
                  <span className="text-base font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400 font-['Outfit']">
                    {scan.protein}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1320]">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">{t.sugar}</span>
                  <span className="text-base font-extrabold tabular-nums text-rose-700 dark:text-rose-400 font-['Outfit']">
                    {scan.sugar}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1320]">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">{t.fat}</span>
                  <span className="text-base font-extrabold tabular-nums text-amber-700 dark:text-amber-400 font-['Outfit']">
                    {scan.fat}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-xs">
                <div>
                  <span className="text-[11px] text-slate-500 block">{t.salt}</span>
                  <span className="font-bold tabular-nums text-slate-900 dark:text-white">{scan.salt}</span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">{t.fiber}</span>
                  <span className="font-bold tabular-nums text-slate-900 dark:text-white">{scan.fiber}</span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">{t.carbs}</span>
                  <span className="font-bold tabular-nums text-slate-900 dark:text-white">
                    {scan.carbohydrates}
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-3">
                <div>
                  <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    {t.dailyGuidelineTitle}
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{t.dailyGuidelineSub}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
                  {dailyRefs.map((item) => (
                    <div key={item.key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700 dark:text-slate-300">{item.label}</span>
                        <span className="tabular-nums text-slate-500 dark:text-slate-400">
                          <strong className="text-slate-900 dark:text-white">{item.rawValue}</strong>{' '}
                          <span className={`font-semibold ${item.textColor}`}>· {item.percent}%</span>
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${item.barColor}`}
                          style={{ width: `${Math.max(4, item.percent)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Explainable Health Score Breakdown */}
            {scan.scoreBreakdown && (
              <div id="report-score" tabIndex={-1} className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white font-['Outfit']">
                    Score Calculation
                  </h3>
                  <span className="text-[11px] font-mono text-slate-400">
                    {scan.scoreBreakdown.formulaVersion}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1320]">
                    <span className="text-[11px] text-slate-500 block">Baseline</span>
                    <span className="font-extrabold tabular-nums text-slate-900 dark:text-white">
                      {scan.scoreBreakdown.baseScore}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/20">
                    <span className="text-[11px] text-rose-700 dark:text-rose-400 block">Risk Deductions</span>
                    <span className="font-extrabold tabular-nums text-rose-700 dark:text-rose-300">
                      -{scan.scoreBreakdown.negativePoints.total}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20">
                    <span className="text-[11px] text-emerald-700 dark:text-emerald-400 block">Nutrient Bonus</span>
                    <span className="font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300">
                      +{scan.scoreBreakdown.positivePoints.total}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/20">
                    <span className="text-[11px] text-amber-700 dark:text-amber-400 block">Additive Penalty</span>
                    <span className="font-extrabold tabular-nums text-amber-700 dark:text-amber-300">
                      -{scan.scoreBreakdown.additivePenalty.penalty}
                    </span>
                  </div>
                </div>

                {scan.scoreBreakdown.explanation.length > 0 && (
                  <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300 pt-1">
                    {scan.scoreBreakdown.explanation.map((line, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="text-slate-400">•</span>
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Personal Dietary Match */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white font-['Outfit'] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>{t.dietaryMatchTitle}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => navigate('/settings')}
                  className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline min-h-[32px]"
                >
                  {t.configurePrefs}
                </button>
              </div>

              {dietaryMatches.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">{t.noDietaryPrefsSet}</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {dietaryMatches.map((m) => (
                    <div
                      key={m.key}
                      className={`px-3 py-2.5 rounded-xl border flex items-center justify-between text-xs font-semibold ${
                        m.compatible
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                          : 'bg-rose-50/70 dark:bg-rose-950/25 border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300'
                      }`}
                    >
                      <span>{m.label}</span>
                      <span className="flex items-center gap-1 font-bold">
                        {m.compatible ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" /> {t.dietaryCompatible}
                          </>
                        ) : (
                          <>
                            <AlertTriangle className="w-3.5 h-3.5" /> {t.dietaryCaution}
                          </>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Expandable Ingredients & Structured Additive/Allergen Summary */}
            <div id="report-ingredients" tabIndex={-1} className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
              <button
                type="button"
                aria-expanded={expandIngredients} onClick={() => setExpandIngredients(!expandIngredients)}
                className="w-full flex items-center justify-between text-left min-h-[44px]"
              >
                <h3 className="text-sm font-bold text-slate-900 dark:text-white font-['Outfit']">
                  {t.ingredientsAdditiveAnalysis}
                </h3>
                {expandIngredients ? (
                  <ChevronUp className="w-4 h-4 text-slate-500" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500" />
                )}
              </button>

              {additiveRows.length > 0 && (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl bg-slate-50 dark:bg-[#0D1320] px-3.5 text-xs">
                  {additiveRows.map((row) => (
                    <div key={row.label} className="py-2.5 flex items-start justify-between gap-3">
                      <span className={`font-bold flex-shrink-0 ${row.tone}`}>{row.label}</span>
                      <span className="text-slate-700 dark:text-slate-300 text-right break-words">
                        {row.items.join(' · ')}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {expandIngredients && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3 text-xs">
                  <div>
                    <p className="font-semibold text-slate-800 dark:text-slate-200 mb-1">
                      {t.fullIngredientsList}
                    </p>
                    <p className="leading-relaxed bg-slate-50 dark:bg-[#0D1320] p-3 rounded-xl font-mono text-[11px] text-slate-600 dark:text-slate-400 break-words">
                      {ingredients.length > 0 ? ingredients.join(', ') : t.ingredientsNotParsed}
                    </p>
                  </div>

                  {scan.ingredientReport && scan.ingredientReport.analyzedIngredients.length > 0 && (
                    <div className="space-y-2">
                      <p className="font-semibold text-slate-800 dark:text-slate-200">
                        Ingredient Role Breakdown ({scan.ingredientReport.analyzedIngredients.length})
                      </p>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-800 max-h-64 overflow-y-auto">
                        {scan.ingredientReport.analyzedIngredients.map((item, idx) => {
                          const tierClass =
                            item.riskTier === 'high_concern'
                              ? 'text-rose-700 dark:text-rose-400'
                              : item.riskTier === 'moderate_caution'
                              ? 'text-amber-700 dark:text-amber-400'
                              : item.riskTier === 'safe'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-500';

                          const tierLabel =
                            item.riskTier === 'high_concern'
                              ? 'High Concern'
                              : item.riskTier === 'moderate_caution'
                              ? 'Moderate Caution'
                              : item.riskTier === 'safe'
                              ? 'Low Risk'
                              : 'Unclassified';

                          return (
                            <div key={`${item.name}_${idx}`} className="p-3 space-y-0.5">
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="font-bold text-slate-900 dark:text-white">
                                  {item.name}
                                  {item.eNumber ? ` (${item.eNumber})` : ''}
                                </span>
                                <span className={`text-[11px] font-bold ${tierClass}`}>
                                  {item.role} · {tierLabel}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-600 dark:text-slate-400">{item.note}</p>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Population Suitability */}
            <SuitabilityGrid suitability={scan.suitability} />

            {/* Positives / Watch-outs / Warnings / Daily Advice */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {goodPoints.length > 0 && (
                <div className="p-4 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 space-y-2">
                  <h4 className="text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" /> {t.positivesGoodPoints}
                  </h4>
                  <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    {goodPoints.map((pt, i) => (
                      <li key={i}>• {pt}</li>
                    ))}
                  </ul>
                </div>
              )}

              {badPoints.length > 0 && (
                <div className="p-4 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 space-y-2">
                  <h4 className="text-xs font-bold text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
                    <XCircle className="w-4 h-4" /> {t.drawbacksBadPoints}
                  </h4>
                  <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    {badPoints.map((pt, i) => (
                      <li key={i}>• {pt}</li>
                    ))}
                  </ul>
                </div>
              )}

              {warnings.length > 0 && (
                <div className="p-4 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 space-y-2">
                  <h4 className="text-xs font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" /> {t.warningsPrecautions}
                  </h4>
                  <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    {warnings.map((w, i) => (
                      <li key={i}>• {w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {scan.dailyAdvice && (
                <div className="p-4 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 space-y-2">
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Info className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> {t.dailyConsumptionAdvice}
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{scan.dailyAdvice}</p>
                </div>
              )}
            </div>

            {alternatives.length > 0 && (
              <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 space-y-3">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white font-['Outfit']">
                  {t.healthierAlternatives}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {alternatives.map((alt, i) => (
                    <div key={i} className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1320] text-xs space-y-0.5">
                      <span className="font-bold text-slate-900 dark:text-white block">{alt.name}</span>
                      <span className="text-slate-500 dark:text-slate-400 text-[11px]">{alt.reason}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Quick Nutrition Q&A */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 space-y-3.5">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white font-['Outfit'] flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>{t.askNutritionist}</span>
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t.askNutritionistDesc}</p>
              </div>

              <div className="flex flex-wrap gap-2">
                {[t.quickQKids, t.quickQWeight, t.quickQSwap, t.quickQTime].map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={askingAI}
                    onClick={() => void handleAskQuestion(q)}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-300 text-xs font-medium text-left transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={questionInput}
                  onChange={(e) => setQuestionInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleAskQuestion();
                  }}
                  placeholder={t.askPlaceholder}
                  className="flex-1 h-11 px-3.5 rounded-xl bg-slate-50 dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 text-[15px] sm:text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 min-w-0"
                />
                <button
                  type="button"
                  disabled={!questionInput.trim() || askingAI}
                  onClick={() => void handleAskQuestion()}
                  className="h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 transition-colors flex-shrink-0"
                >
                  {askingAI ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>{askingAI ? t.thinkingAnswer : t.sendQuestion}</span>
                </button>
              </div>

              {qaError && <p className="text-xs text-rose-600 dark:text-rose-400">{qaError}</p>}

              {qaList.length > 0 && (
                <div className="space-y-2 pt-1">
                  {qaList.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0D1320] space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                          {item.q}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (isSpeaking) stop();
                            else void speak(item.a, language);
                          }}
                          className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-emerald-700 flex items-center gap-1 flex-shrink-0 min-h-[32px]"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>{t.listenAnswer}</span>
                        </button>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{item.a}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Bottom Actions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => navigate('/compare', { state: { productA: scan } })}
                className="h-12 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition-colors"
              >
                <Scale className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>{t.compareThisProduct}</span>
              </button>

              <button
                type="button"
                onClick={() => navigate('/scan')}
                className="h-12 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-sm flex items-center justify-center gap-2 transition-colors"
              >
                <Scan className="w-4 h-4" />
                <span>{t.scanAnotherProduct}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Voice & Speed Bottom Sheet / Modal */}
      {showVoiceModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/65 dark:bg-slate-950/85 sm:p-4 backdrop-blur-sm">
          <div className="w-full sm:max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl p-5 pb-safe text-slate-900 dark:text-white space-y-4 shadow-2xl max-h-[85vh] overflow-y-auto">
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-1 mb-1" />
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold font-['Outfit'] flex items-center gap-2">
                  <Mic className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>{t.changeVoice}</span>
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{activeVoiceLabel}</p>
              </div>
              <button
                type="button"
                data-back-dismiss onClick={() => setShowVoiceModal(false)}
                aria-label="Close voice settings"
                className="w-11 h-11 sm:w-9 sm:h-9 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300 block">
                {t.readingSpeed}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {speedOptions.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSpeechRate(opt.value)}
                    className={`min-h-[42px] rounded-xl text-xs font-bold border transition-colors ${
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

            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300 block">
                {t.languageLabel}
              </label>
              <div className="space-y-1.5">
                {AUTO_VOICES.map((v) => {
                  const selected = selectedVoiceId === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedVoiceId(v.id)}
                      className={`w-full min-h-[44px] p-2.5 rounded-xl border text-left text-xs font-semibold flex items-center justify-between transition-colors ${
                        selected
                          ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-50 dark:bg-[#0D1320] border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <span>{v.label}</span>
                      {selected && <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300 block">
                {t.deviceVoicesGroup}
              </label>
              {deviceVoices.length === 0 ? (
                <p className="text-[11px] text-slate-500 p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1320]">
                  {t.voiceLoadHint}
                </p>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {deviceVoices.map((dv) => {
                    const id = `browser:${dv.voiceURI}`;
                    const selected = selectedVoiceId === id;
                    return (
                      <button
                        key={dv.voiceURI}
                        type="button"
                        onClick={() => setSelectedVoiceId(id)}
                        className={`w-full min-h-[44px] p-2.5 rounded-xl border text-left text-xs font-semibold flex items-center justify-between transition-colors ${
                          selected
                            ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-50 dark:bg-[#0D1320] border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <span className="truncate pr-2">
                          {dv.name} ({dv.lang})
                        </span>
                        {selected && <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  if (isSpeaking || isLoadingAudio) {
                    stop();
                  } else {
                    void speak(t.sampleTestSentence, language);
                  }
                }}
                className="flex-1 min-h-[44px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-white font-bold text-xs flex items-center justify-center gap-1.5"
              >
                {isSpeaking || isLoadingAudio ? (
                  <>
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>{t.stopReading}</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>{t.testVoice}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowVoiceModal(false)}
                className="flex-1 min-h-[44px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
              >
                {t.gotIt}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
