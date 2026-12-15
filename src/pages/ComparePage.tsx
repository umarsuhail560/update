import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useSpeech } from '../context/SpeechContext';
import { FoodScan } from '../types';
import {
  analyzeBarcodeOfflineFirst,
  compareProductsWithAI,
  fetchUserScans,
  ProductComparisonResult,
  saveScanToFirestore,
  searchProductsOfflineFirst,
  SearchProductSummary,
} from '../services/scanService';
import { buildOfflineScanFromProduct } from '../engine/productToScanConverter';
import { getStoredAllergyPreferences, getStoredDietaryPreferences } from '../utils/userPreferences';
import { parseCalories, parseNutrientGrams } from '../utils/nutritionUtils';
import { translateRiskLevel } from '../i18n/translations';
import {
  ArrowLeftRight,
  CheckCircle2,
  Loader2,
  Scale,
  Trophy,
  Volume2,
  Square,
  Package,
  Scan,
  Search,
} from 'lucide-react';

interface ComparePageProps {
  onSelectScan?: (scan: FoodScan) => void;
}

const QUICK_COMPARE_PRESETS = [
  { label: 'Vita Marie vs Oreo', codeA: '8901063014473', codeB: '7622300336738' },
  { label: 'Good Day vs 50-50', codeA: '8901063092884', codeB: '8901063016613' },
  { label: 'Amul Milk vs Nutella', codeA: '8901262260121', codeB: '3017620422003' },
];

const CompareThumb: React.FC<{ imageUrl?: string; name: string }> = ({ imageUrl, name }) => {
  const [failed, setFailed] = useState(false);

  if (!imageUrl || failed) {
    return (
      <div className="w-12 h-12 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
        <Package className="w-5 h-5" />
      </div>
    );
  }

  return (
    <img
      src={imageUrl}
      alt={name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 flex-shrink-0"
    />
  );
};

export const ComparePage: React.FC<ComparePageProps> = ({ onSelectScan }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { userProfile } = useAuth();
  const { t, language } = useTheme();
  const { speak, stop, isSpeaking, isLoadingAudio } = useSpeech();

  const initialProductA = (location.state as { productA?: FoodScan } | null)?.productA || null;

  const [historyScans, setHistoryScans] = useState<FoodScan[]>([]);
  const [productA, setProductA] = useState<FoodScan | null>(initialProductA);
  const [productB, setProductB] = useState<FoodScan | null>(null);

  const [barcodeInputA, setBarcodeInputA] = useState('');
  const [barcodeInputB, setBarcodeInputB] = useState('');
  const [matchesA, setMatchesA] = useState<SearchProductSummary[]>([]);
  const [matchesB, setMatchesB] = useState<SearchProductSummary[]>([]);
  const [loadingSide, setLoadingSide] = useState<'A' | 'B' | null>(null);

  const [comparing, setComparing] = useState(false);
  const [aiResult, setAiResult] = useState<ProductComparisonResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchUserScans(userProfile?.uid || 'guest')
      .then((list) => {
        if (!active) return;
        setHistoryScans(list);
        if (!initialProductA && list.length >= 1 && !productA) {
          setProductA(list[0]);
        }
        if (list.length >= 2 && !productB) {
          const second = list.find((s) => s.id !== (initialProductA?.id || list[0]?.id));
          if (second) setProductB(second);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
      stop();
    };
  }, [userProfile?.uid]);

  useEffect(() => {
    setAiResult(null);
    setErrorMsg(null);
  }, [productA?.id, productB?.id, productA?.productName, productB?.productName]);

  const applySummaryToSide = async (side: 'A' | 'B', item: SearchProductSummary) => {
    const uid = userProfile?.uid || 'guest';
    let scan: FoodScan | null = null;
    if (item.catalogProduct) {
      scan = buildOfflineScanFromProduct(item.catalogProduct, {
        userId: uid,
        userAllergies: getStoredAllergyPreferences(),
        dietaryPreferences: getStoredDietaryPreferences(),
        analysisSource:
          item.catalogProduct.verificationStatus === 'user_submitted'
            ? 'user_submitted'
            : 'local_database',
      });
    } else if (item.barcode) {
      const res = await analyzeBarcodeOfflineFirst(item.barcode, uid);
      if (res.found && res.data) scan = res.data;
    }

    if (!scan) {
      setErrorMsg(t.barcodeUnavailableMsg);
      return;
    }

    if (side === 'A') {
      setProductA(scan);
      setBarcodeInputA('');
      setMatchesA([]);
    } else {
      setProductB(scan);
      setBarcodeInputB('');
      setMatchesB([]);
    }
  };

  const handleLoadBarcode = async (side: 'A' | 'B') => {
    const raw = (side === 'A' ? barcodeInputA : barcodeInputB).trim();
    if (!raw) return;
    setLoadingSide(side);
    setErrorMsg(null);
    try {
      const uid = userProfile?.uid || 'guest';
      const isDigits = /^\d{6,14}$/.test(raw.replace(/\s+/g, ''));

      if (isDigits) {
        const res = await analyzeBarcodeOfflineFirst(raw, uid);
        if (res.found && res.data) {
          const { id: _ignoreId, ...rest } = res.data;
          const payload: Omit<FoodScan, 'id'> = {
            ...rest,
            userId: uid,
            createdAt: res.data.createdAt || new Date().toISOString(),
            isFavorite: false,
          };
          const saved = await saveScanToFirestore(payload, uid);
          setHistoryScans((prev) => [saved, ...prev]);
          if (side === 'A') {
            setProductA(saved);
            setBarcodeInputA('');
            setMatchesA([]);
          } else {
            setProductB(saved);
            setBarcodeInputB('');
            setMatchesB([]);
          }
        } else {
          setErrorMsg(res.message || t.barcodeUnavailableMsg);
        }
        return;
      }

      const hits = await searchProductsOfflineFirst(raw, 'All');
      if (hits.length === 0) {
        setErrorMsg(`No offline catalog match for "${raw}". Try another product name or barcode.`);
        if (side === 'A') setMatchesA([]);
        else setMatchesB([]);
        return;
      }

      if (hits.length === 1) {
        await applySummaryToSide(side, hits[0]);
      } else {
        if (side === 'A') setMatchesA(hits.slice(0, 5));
        else setMatchesB(hits.slice(0, 5));
      }
    } catch (err: any) {
      setErrorMsg(err?.message || t.barcodeFailedMsg);
    } finally {
      setLoadingSide(null);
    }
  };

  const handlePresetCompare = async (codeA: string, codeB: string) => {
    setComparing(true);
    setErrorMsg(null);
    try {
      const uid = userProfile?.uid || 'guest';
      const [resA, resB] = await Promise.all([
        analyzeBarcodeOfflineFirst(codeA, uid),
        analyzeBarcodeOfflineFirst(codeB, uid),
      ]);
      if (resA.found && resA.data && resB.found && resB.data) {
        setProductA(resA.data);
        setProductB(resB.data);
        const verdict = await compareProductsWithAI(resA.data, resB.data);
        setAiResult(verdict);
      }
    } catch {
      setErrorMsg('Could not load preset comparison.');
    } finally {
      setComparing(false);
    }
  };

  const handleSwap = () => {
    const prevA = productA;
    setProductA(productB);
    setProductB(prevA);
  };

  const handleRunComparison = async () => {
    if (!productA || !productB) return;
    setComparing(true);
    setErrorMsg(null);
    try {
      const result = await compareProductsWithAI(productA, productB);
      setAiResult(result);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Comparison failed');
    } finally {
      setComparing(false);
    }
  };

  const handleSpeakVerdict = () => {
    if (!aiResult) return;
    if (isSpeaking || isLoadingAudio) {
      stop();
      return;
    }
    const text = [aiResult.headline, aiResult.verdict, aiResult.recommendation].filter(Boolean).join('. ');
    void speak(text, language);
  };

  const metricRows = useMemo(() => {
    if (!productA || !productB) return [];
    const calA = parseCalories(productA.calories);
    const calB = parseCalories(productB.calories);
    const sugA = parseNutrientGrams(productA.sugar);
    const sugB = parseNutrientGrams(productB.sugar);
    const proA = parseNutrientGrams(productA.protein);
    const proB = parseNutrientGrams(productB.protein);
    const fatA = parseNutrientGrams(productA.fat);
    const fatB = parseNutrientGrams(productB.fat);
    const saltA = parseNutrientGrams(productA.salt);
    const saltB = parseNutrientGrams(productB.salt);
    const fibA = parseNutrientGrams(productA.fiber);
    const fibB = parseNutrientGrams(productB.fiber);

    return [
      {
        label: t.score,
        valA: `${productA.healthScore}/100`,
        valB: `${productB.healthScore}/100`,
        numA: productA.healthScore,
        numB: productB.healthScore,
        higherIsBetter: true,
      },
      {
        label: t.calories,
        valA: productA.calories,
        valB: productB.calories,
        numA: calA,
        numB: calB,
        higherIsBetter: false,
      },
      {
        label: t.sugar,
        valA: productA.sugar,
        valB: productB.sugar,
        numA: sugA,
        numB: sugB,
        higherIsBetter: false,
      },
      {
        label: t.protein,
        valA: productA.protein,
        valB: productB.protein,
        numA: proA,
        numB: proB,
        higherIsBetter: true,
      },
      {
        label: t.fat,
        valA: productA.fat,
        valB: productB.fat,
        numA: fatA,
        numB: fatB,
        higherIsBetter: false,
      },
      {
        label: t.salt,
        valA: productA.salt,
        valB: productB.salt,
        numA: saltA,
        numB: saltB,
        higherIsBetter: false,
      },
      {
        label: t.fiber,
        valA: productA.fiber,
        valB: productB.fiber,
        numA: fibA,
        numB: fibB,
        higherIsBetter: true,
      },
      {
        label: t.additiveLabel,
        valA: String((productA.additives || []).length),
        valB: String((productB.additives || []).length),
        numA: (productA.additives || []).length,
        numB: (productB.additives || []).length,
        higherIsBetter: false,
      },
    ];
  }, [productA, productB, t]);

  const renderSelectorCard = (
    side: 'A' | 'B',
    selected: FoodScan | null,
    onSelect: (scan: FoodScan | null) => void,
    barcodeVal: string,
    setBarcodeVal: (v: string) => void,
    matches: SearchProductSummary[]
  ) => {
    const isWinner =
      aiResult &&
      ((side === 'A' && aiResult.winner === 'A') || (side === 'B' && aiResult.winner === 'B'));

    return (
      <div
        className={`p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border transition-colors space-y-3.5 ${
          isWinner
            ? 'border-emerald-500 ring-1 ring-emerald-500/30'
            : 'border-slate-200/80 dark:border-slate-800'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {side === 'A' ? t.productA : t.productB}
          </span>
          {isWinner && (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">
              <Trophy className="w-3.5 h-3.5" /> {t.winner}
            </span>
          )}
        </div>

        <select
          value={selected?.id && historyScans.some((h) => h.id === selected.id) ? selected.id : ''}
          onChange={(e) => {
            const found = historyScans.find((s) => s.id === e.target.value) || null;
            onSelect(found);
          }}
          className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 text-[15px] sm:text-xs font-medium text-slate-800 dark:text-slate-200 focus:outline-none focus:border-emerald-500"
        >
          <option value="">{t.selectFromHistory}</option>
          {historyScans.map((item) => (
            <option key={item.id || item.productName} value={item.id || ''}>
              {item.productName} ({item.healthScore}/100 · {item.grade})
            </option>
          ))}
        </select>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              enterKeyHint="search"
              value={barcodeVal}
              onChange={(e) => setBarcodeVal(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleLoadBarcode(side);
              }}
              placeholder="Search name or barcode..."
              className="w-full h-11 pl-9 pr-3 rounded-xl bg-slate-50 dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 text-[15px] sm:text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
            />
          </div>
          <button
            type="button"
            disabled={!barcodeVal.trim() || loadingSide === side}
            onClick={() => void handleLoadBarcode(side)}
            className="h-11 px-4 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 transition-colors flex-shrink-0"
          >
            {loadingSide === side ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : t.search}
          </button>
        </div>

        {matches.length > 0 && (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 max-h-48 overflow-y-auto">
            {matches.map((cand) => (
              <button
                key={cand.barcode || cand.productName}
                type="button"
                onClick={() => void applySummaryToSide(side, cand)}
                className="w-full min-h-[48px] px-3 py-2 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/30 flex items-center justify-between gap-2 text-left text-xs transition-colors"
              >
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 dark:text-white truncate">{cand.productName}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {cand.brand} · {cand.calories}
                  </p>
                </div>
                <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 flex-shrink-0">
                  Select
                </span>
              </button>
            ))}
          </div>
        )}

        {selected && (
          <button
            type="button"
            onClick={() => onSelectScan?.(selected)}
            className="w-full pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-3 text-left group min-h-[56px]"
          >
            <CompareThumb imageUrl={selected.imageUrl} name={selected.productName} />

            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                {selected.brand || t.foodItem}
              </p>
              <h3 className="text-sm font-bold font-['Outfit'] text-slate-900 dark:text-white truncate group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
                {selected.productName}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums mt-0.5 truncate">
                {selected.healthScore}/100 · {t.grade} {selected.grade} ·{' '}
                {translateRiskLevel(selected.riskLevel, t)}
              </p>
            </div>
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#090D16] text-slate-900 dark:text-slate-100 pb-28 md:pb-12 transition-colors">
      {/* Header */}
      <div className="bg-white dark:bg-[#0D1320] border-b border-slate-200/80 dark:border-slate-800/80 py-4 sm:py-5">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold font-['Outfit'] text-slate-900 dark:text-white tracking-tight">
              {t.compareTitle}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              {t.compareSubtitle}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleSwap}
              disabled={!productA && !productB}
              className="min-h-[44px] sm:min-h-[40px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 transition-colors"
            >
              <ArrowLeftRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>{t.swapProducts}</span>
            </button>

            <button
              type="button"
              disabled={!productA || !productB || comparing}
              onClick={() => void handleRunComparison()}
              className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition-colors"
            >
              {comparing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t.analyzingComparison}</span>
                </>
              ) : (
                <>
                  <Scale className="w-4 h-4" />
                  <span>{t.compareWithAI}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5 sm:space-y-6">
        {/* Quick Everyday Compare Presets Bar */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none -mx-4 px-4 sm:mx-0 sm:px-0">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex-shrink-0">
            Quick Compare:
          </span>
          {QUICK_COMPARE_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              disabled={comparing}
              onClick={() => void handlePresetCompare(preset.codeA, preset.codeB)}
              className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 hover:border-emerald-500/60 text-slate-700 dark:text-slate-200 text-xs font-semibold flex-shrink-0 transition-colors"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs font-semibold text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
          {renderSelectorCard('A', productA, setProductA, barcodeInputA, setBarcodeInputA, matchesA)}
          {renderSelectorCard('B', productB, setProductB, barcodeInputB, setBarcodeInputB, matchesB)}
        </div>

        {aiResult && (
          <div className="p-4 sm:p-6 rounded-2xl bg-white dark:bg-[#111827] border border-emerald-300 dark:border-emerald-700/60 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center flex-shrink-0">
                  <Trophy className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 block">
                    {aiResult.winner === 'Tie' ? t.tieResult : t.winner}
                  </span>
                  <h3 className="text-base sm:text-lg font-extrabold font-['Outfit'] text-slate-900 dark:text-white break-words">
                    {aiResult.headline}
                  </h3>
                </div>
              </div>

              <button
                type="button"
                onClick={handleSpeakVerdict}
                className={`min-h-[42px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${
                  isSpeaking || isLoadingAudio
                    ? 'bg-rose-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {isLoadingAudio ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : isSpeaking ? (
                  <Square className="w-3.5 h-3.5 fill-current" />
                ) : (
                  <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                )}
                <span>{isSpeaking ? t.stopReading : t.readComparison}</span>
              </button>
            </div>

            <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
              {aiResult.verdict}
            </p>

            {aiResult.keyDifferences && aiResult.keyDifferences.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {t.keyDifferences}
                  </h4>
                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                    {aiResult.keyDifferences.map((diff, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
                        <span>{diff}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {aiResult.recommendation && (
                  <div className="space-y-1.5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {t.nutritionRecommendation}
                    </h4>
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      {aiResult.recommendation}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {productA && productB ? (
          <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="grid grid-cols-12 px-3 sm:px-6 py-3.5 bg-slate-50 dark:bg-[#0D1320] border-b border-slate-200/80 dark:border-slate-800 text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              <div className="col-span-4 truncate">{t.nutritionFacts}</div>
              <div className="col-span-4 text-center truncate px-1 sm:px-2 text-slate-800 dark:text-slate-200">
                {productA.productName}
              </div>
              <div className="col-span-4 text-center truncate px-1 sm:px-2 text-slate-800 dark:text-slate-200">
                {productB.productName}
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {metricRows.map((row) => {
                const diff = row.numA - row.numB;
                const aWins = diff !== 0 && (row.higherIsBetter ? row.numA > row.numB : row.numA < row.numB);
                const bWins = diff !== 0 && (row.higherIsBetter ? row.numB > row.numA : row.numB < row.numA);

                return (
                  <div key={row.label} className="grid grid-cols-12 items-center px-3 sm:px-6 py-3.5 text-xs sm:text-sm">
                    <div className="col-span-4 font-semibold text-slate-700 dark:text-slate-300 truncate pr-1">
                      {row.label}
                    </div>
                    <div
                      className={`col-span-4 text-center tabular-nums font-bold px-1 truncate ${
                        aWins
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {row.valA}
                    </div>
                    <div
                      className={`col-span-4 text-center tabular-nums font-bold px-1 truncate ${
                        bWins
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {row.valB}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="p-6 sm:p-10 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
              <Scale className="w-6 h-6" />
            </div>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {t.compareEmptyHint}
            </p>
            <button
              type="button"
              onClick={() => navigate('/scan')}
              className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Scan className="w-4 h-4" />
              <span>{t.startFirstScan}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
