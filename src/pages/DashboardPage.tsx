import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { FoodScan } from '../types';
import {
  analyzeBarcodeOfflineFirst,
  fetchUserScans,
  saveScanToFirestore,
} from '../services/scanService';
import { countCatalogProducts, ensureCatalogSeeded } from '../db/localFoodDb';
import { getStoredAllergyPreferences, getStoredDietaryPreferences } from '../utils/userPreferences';
import { translateDietaryOption, translateRiskLevel } from '../i18n/translations';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell } from 'recharts';
import {
  Camera,
  Barcode,
  Upload,
  Heart,
  ChevronRight,
  Scan,
  Scale,
  SlidersHorizontal,
  Shield,
  Database,
  AlertTriangle,
  Search,
  ArrowRight,
  Loader2,
  Milk,
  Cookie,
  Utensils,
} from 'lucide-react';

interface DashboardPageProps {
  onOpenBarcodeScanner: () => void;
  onSelectScan: (scan: FoodScan) => void;
  onOpenAdmin?: () => void;
}

const EVERYDAY_STAPLES = [
  { name: 'Amul Taaza Milk', subtitle: 'Milk & Dairy', barcode: '8901262260121', icon: Milk },
  { name: 'Vita Marie Gold', subtitle: 'Biscuits', barcode: '8901063014473', icon: Cookie },
  { name: 'Britannia Good Day', subtitle: 'Cookies', barcode: '8901063092884', icon: Cookie },
  { name: 'Britannia 50-50', subtitle: 'Crackers', barcode: '8901063016613', icon: Cookie },
  { name: 'Parle-G Original', subtitle: 'Biscuits', barcode: '8901719125423', icon: Cookie },
  { name: 'Oreo Chocolate', subtitle: 'Cookies', barcode: '7622300336738', icon: Cookie },
  { name: 'Maggi 2-Min Noodles', subtitle: 'Noodles', barcode: '8901058851564', icon: Utensils },
  { name: 'Nutella Spread', subtitle: 'Spreads', barcode: '3017620422003', icon: Utensils },
];

export const DashboardPage: React.FC<DashboardPageProps> = ({
  onOpenBarcodeScanner,
  onSelectScan,
  onOpenAdmin,
}) => {
  const navigate = useNavigate();
  const { userProfile, updateUserStats } = useAuth();
  const { t, theme } = useTheme();
  const [scans, setScans] = useState<FoodScan[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [dietaryPrefs, setDietaryPrefs] = useState<string[]>([]);
  const [allergyPrefs, setAllergyPrefs] = useState<string[]>([]);
  const [localCatalogCount, setLocalCatalogCount] = useState<number>(0);
  const [quickQuery, setQuickQuery] = useState<string>('');
  const [loadingStapleCode, setLoadingStapleCode] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadData() {
      setLoading(true);
      try {
        const data = await fetchUserScans(userProfile?.uid || 'guest');
        if (active) setScans(data);
        await ensureCatalogSeeded();
        const count = await countCatalogProducts();
        if (active) setLocalCatalogCount(count);
      } catch (err) {
        console.warn('Failed to load user scans', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadData();
    setDietaryPrefs(getStoredDietaryPreferences());
    setAllergyPrefs(getStoredAllergyPreferences());
    return () => {
      active = false;
    };
  }, [userProfile?.uid]);

  const recentScans = scans.slice(0, 7);
  const favoriteScans = scans.filter((s) => s.isFavorite);

  const healthyCount = scans.filter((s) => s.healthScore >= 60).length;
  const totalCount = scans.length;
  const healthyRatio = totalCount > 0 ? Math.round((healthyCount / totalCount) * 100) : 0;
  const avgScore =
    totalCount > 0
      ? Math.round(scans.reduce((acc, s) => acc + (s.healthScore || 0), 0) / totalCount)
      : 0;

  const trendData = useMemo(() => {
    return scans
      .slice(0, 7)
      .reverse()
      .map((s) => ({
        name: s.productName.length > 8 ? `${s.productName.slice(0, 8)}…` : s.productName,
        fullName: s.productName,
        score: s.healthScore,
      }));
  }, [scans]);

  const getScoreColor = (val: number) => {
    if (val >= 75) return '#059669';
    if (val >= 55) return '#65A30D';
    if (val >= 40) return '#D97706';
    return '#E11D48';
  };

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickQuery.trim();
    navigate('/search', { state: { initialQuery: trimmed } });
  };

  const handleStapleInspect = async (barcode: string) => {
    if (loadingStapleCode) return;
    setLoadingStapleCode(barcode);
    try {
      const uid = userProfile?.uid || 'guest';
      const res = await analyzeBarcodeOfflineFirst(barcode, uid);
      if (res.found && res.data) {
        const { id: _ignoreId, ...rest } = res.data;
        const saved = await saveScanToFirestore(
          {
            ...rest,
            userId: uid,
            createdAt: res.data.createdAt || new Date().toISOString(),
            isFavorite: false,
          },
          uid
        );
        await updateUserStats((saved.healthScore || 50) >= 60);
        onSelectScan(saved);
      } else {
        navigate('/search', { state: { initialQuery: barcode } });
      }
    } finally {
      setLoadingStapleCode(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#090D16] text-slate-900 dark:text-slate-100 pb-28 md:pb-12 transition-colors">
      {/* Consumer Mobile Hero & Quick Action Deck */}
      <section className="relative overflow-hidden bg-white dark:bg-[#0D1320] border-b border-slate-200/80 dark:border-slate-800/80">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 right-0 w-72 h-72 rounded-full bg-emerald-500/10 dark:bg-emerald-500/10 blur-3xl"
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tracking-wide">
                {t.hello}, {userProfile?.displayName || t.nutritionist}
              </p>
              <h2 className="text-[22px] sm:text-3xl font-extrabold font-['Outfit'] text-slate-900 dark:text-white tracking-tight leading-tight">
                {t.instantFoodAnalysis}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-xl leading-relaxed">
                {t.instantFoodDesc}
              </p>
            </div>

            {onOpenAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors flex-shrink-0"
                title={t.adminPasscodeTitle}
              >
                <Shield className="w-3.5 h-3.5" />
                <span className="hidden xs:inline sm:inline">{t.adminCornerLabel}</span>
              </button>
            )}
          </div>

          {/* Search Bar + Tactile Mobile Action Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
            <form onSubmit={handleQuickSearch} className="lg:col-span-5 relative flex items-center">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
              <input
                type="search"
                enterKeyHint="search"
                value={quickQuery}
                onChange={(e) => setQuickQuery(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="w-full h-12 sm:h-[52px] pl-10 pr-24 rounded-2xl bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-700/80 text-[15px] sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all"
              />
              <button
                type="submit"
                className="absolute right-1.5 top-1.5 bottom-1.5 px-3.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-1 transition-colors"
              >
                <span>{t.search}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>

            <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <button
                type="button"
                onClick={onOpenBarcodeScanner}
                className="min-h-[54px] px-3.5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white text-left flex items-center gap-2.5 shadow-sm transition-all"
              >
                <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center flex-shrink-0">
                  <Barcode className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-bold block truncate">{t.barcode}</span>
                  <span className="text-[10px] text-emerald-100 block truncate">Instant lookup</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => navigate('/scan', { state: { mode: 'photo' } })}
                className="min-h-[54px] px-3.5 py-2.5 rounded-2xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 active:scale-[0.98] text-white text-left flex items-center gap-2.5 transition-all"
              >
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center flex-shrink-0">
                  <Camera className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-bold block truncate">{t.takePhoto}</span>
                  <span className="text-[10px] text-slate-300 block truncate">Offline OCR</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => navigate('/scan', { state: { mode: 'upload' } })}
                className="min-h-[54px] px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#111827] hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-[0.98] border border-slate-200/90 dark:border-slate-800 text-slate-900 dark:text-slate-100 text-left flex items-center gap-2.5 transition-all"
              >
                <div className="w-9 h-9 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center flex-shrink-0">
                  <Upload className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-bold block truncate">{t.upload}</span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">Label photo</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => navigate('/compare')}
                className="min-h-[54px] px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#111827] hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-[0.98] border border-slate-200/90 dark:border-slate-800 text-slate-900 dark:text-slate-100 text-left flex items-center gap-2.5 transition-all"
              >
                <div className="w-9 h-9 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-emerald-600 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
                  <Scale className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-bold block truncate">{t.compare}</span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">Side-by-side</span>
                </div>
              </button>
            </div>
          </div>

          {/* Concise Offline Database Status Bar */}
          {localCatalogCount > 0 && (
            <div className="flex items-center justify-between gap-2 pt-0.5 text-xs text-slate-500 dark:text-slate-400">
              <button
                type="button"
                onClick={() => navigate('/search')}
                className="inline-flex items-center gap-1.5 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors min-h-[32px]"
              >
                <Database className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                <span className="font-medium truncate">
                  <strong className="tabular-nums text-slate-700 dark:text-slate-200">
                    {localCatalogCount.toLocaleString()}
                  </strong>{' '}
                  packaged products indexed offline
                </span>
                <ChevronRight className="w-3.5 h-3.5 flex-shrink-0" />
              </button>

              <span className="hidden sm:inline tabular-nums flex-shrink-0">
                {totalCount} {t.scansCount}
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Main Mobile-First Workspace */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-5 sm:mt-6 space-y-5 sm:space-y-6">
        {/* Everyday Staples 1-Tap Quick-Check Rail */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white font-['Outfit']">
              Quick Check Everyday Staples
            </h3>
            <button
              type="button"
              onClick={() => navigate('/search')}
              className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-0.5 min-h-[32px]"
            >
              <span>Browse 50k+</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1 scrollbar-none snap-x snap-mandatory -mx-4 px-4 sm:mx-0 sm:px-0">
            {EVERYDAY_STAPLES.map((item) => {
              const Icon = item.icon;
              const isBusy = loadingStapleCode === item.barcode;
              return (
                <button
                  key={item.barcode}
                  type="button"
                  disabled={Boolean(loadingStapleCode)}
                  onClick={() => void handleStapleInspect(item.barcode)}
                  className="snap-start flex-shrink-0 w-[164px] sm:w-[178px] p-3 rounded-2xl bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800/70 active:scale-[0.98] border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center gap-2.5 text-left transition-all"
                >
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
                    {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Icon className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-slate-900 dark:text-white block truncate">
                      {item.name}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                      {item.subtitle}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Clean 2x2 / 4-Column Summary Strip */}
        <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
          <div className="p-4 sm:px-5 flex flex-col justify-between border-r border-slate-100 dark:border-slate-800/80 sm:border-r-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t.totalScans}
            </span>
            <span className="text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white font-['Outfit'] mt-1">
              {totalCount}
            </span>
          </div>

          <div className="p-4 sm:px-5 flex flex-col justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t.healthyPercent}
            </span>
            <span className="text-2xl font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400 font-['Outfit'] mt-1">
              {healthyRatio}%
            </span>
          </div>

          <div className="p-4 sm:px-5 flex flex-col justify-between border-r border-slate-100 dark:border-slate-800/80 sm:border-r-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t.avgScore}
            </span>
            <span className="text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white font-['Outfit'] mt-1">
              {avgScore}
              <span className="text-xs font-semibold text-slate-400 ml-0.5">/100</span>
            </span>
          </div>

          <button
            type="button"
            onClick={() => navigate('/saved')}
            className="p-4 sm:px-5 flex flex-col justify-between text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
          >
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center justify-between w-full">
              <span>{t.favorites}</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            </span>
            <span className="text-2xl font-extrabold tabular-nums text-rose-600 dark:text-rose-400 font-['Outfit'] mt-1">
              {favoriteScans.length}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Primary Column: Recent Scans List */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white font-['Outfit']">
                {t.recentScans}
              </h3>
              <button
                type="button"
                onClick={() => navigate('/history')}
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-0.5 min-h-[32px]"
              >
                <span>{t.seeAll}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {loading ? (
              <div className="p-8 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 text-center text-xs text-slate-500">
                {t.loadingRecentScans}
              </div>
            ) : recentScans.length === 0 ? (
              <div className="p-7 sm:p-10 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 text-center space-y-3.5">
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                  <Scan className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200">{t.noScansYet}</h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto leading-relaxed">
                    Scan any packaged food barcode, tap a staple above, or search the 50,200+ offline database.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onOpenBarcodeScanner}
                    className="min-h-[42px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition-colors"
                  >
                    {t.startFirstScan}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/search')}
                    className="min-h-[42px] px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold text-xs rounded-xl transition-colors"
                  >
                    Browse Catalog
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                {recentScans.map((scan) => {
                  const scoreTone =
                    scan.healthScore >= 60
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30'
                      : scan.healthScore >= 40
                      ? 'bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-400 dark:border-amber-500/30'
                      : 'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-400 dark:border-rose-500/30';

                  return (
                    <button
                      key={scan.id}
                      type="button"
                      onClick={() => onSelectScan(scan)}
                      className="w-full px-4 py-3.5 hover:bg-slate-50/90 dark:hover:bg-slate-800/40 active:bg-slate-100/70 dark:active:bg-slate-800/70 flex items-center justify-between gap-3 text-left transition-colors min-h-[68px]"
                    >
                      <div className="flex items-center gap-3.5 min-w-0 flex-1">
                        <div
                          className={`w-11 h-11 rounded-xl flex flex-col items-center justify-center font-bold font-['Outfit'] border flex-shrink-0 tabular-nums ${scoreTone}`}
                        >
                          <span className="text-sm leading-none">{scan.healthScore}</span>
                          <span className="text-[9px] uppercase tracking-wider opacity-85 mt-0.5">
                            {scan.grade}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1">
                          <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {scan.productName}
                          </h4>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {scan.brand || t.foodItem} · {translateRiskLevel(scan.riskLevel, t)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-shrink-0">
                        {scan.isFavorite && (
                          <Heart className="w-4 h-4 text-rose-500 fill-rose-500" />
                        )}
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Secondary Column: Trend Chart, Saved Products & Personal Dietary Profile */}
          <div className="lg:col-span-5 space-y-5">
            {trendData.length >= 2 && (
              <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white font-['Outfit']">
                    {t.scoreTrendTitle}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{t.scoreTrendSubtitle}</p>
                </div>
                <div className="h-40 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={trendData} margin={{ top: 6, right: 6, left: -24, bottom: 0 }}>
                      <XAxis
                        dataKey="name"
                        tick={{ fontSize: 10, fill: theme === 'dark' ? '#94a3b8' : '#64748b' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        domain={[0, 100]}
                        tick={{ fontSize: 10, fill: theme === 'dark' ? '#94a3b8' : '#64748b' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        formatter={(value: any) => [`${value}/100`, t.score]}
                        labelFormatter={(_label, payload) => payload?.[0]?.payload?.fullName || ''}
                        contentStyle={{
                          backgroundColor: theme === 'dark' ? '#0f172a' : '#ffffff',
                          borderColor: theme === 'dark' ? '#1e293b' : '#e2e8f0',
                          borderRadius: '10px',
                          fontSize: '12px',
                          color: theme === 'dark' ? '#f1f5f9' : '#0f172a',
                        }}
                      />
                      <Bar dataKey="score" radius={[6, 6, 0, 0]} maxBarSize={28}>
                        {trendData.map((entry, idx) => (
                          <Cell key={idx} fill={getScoreColor(entry.score)} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* Saved Favorites Strip */}
            {favoriteScans.length > 0 && (
              <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white font-['Outfit'] flex items-center gap-2">
                    <Heart className="w-4 h-4 text-rose-500 fill-rose-500" />
                    <span>{t.favorites}</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => navigate('/saved')}
                    className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-0.5 min-h-[32px]"
                  >
                    <span>{t.viewAll}</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800/80 -mx-1">
                  {favoriteScans.slice(0, 4).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectScan(item)}
                      className="w-full px-1 py-2.5 min-h-[48px] hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-lg flex items-center justify-between gap-2 text-left transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {item.productName}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {item.brand}
                        </p>
                      </div>
                      <span className="text-xs font-bold tabular-nums text-emerald-700 dark:text-emerald-400 flex-shrink-0">
                        {item.healthScore} · {item.grade}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Personal Dietary & Allergy Profile Summary */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white font-['Outfit'] flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>{t.activeDietaryProfile}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => navigate('/settings')}
                  className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline min-h-[32px]"
                >
                  {t.settings}
                </button>
              </div>

              <div className="space-y-2 text-xs">
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {dietaryPrefs.length > 0
                    ? dietaryPrefs.map((p) => translateDietaryOption(p, t)).join(' · ')
                    : t.noDietaryPrefsSet}
                </p>

                {allergyPrefs.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-start gap-2 text-rose-600 dark:text-rose-400">
                    <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    <p className="leading-relaxed">
                      <span className="font-semibold">{t.allergyPreferences}:</span>{' '}
                      {allergyPrefs.join(' · ')}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
