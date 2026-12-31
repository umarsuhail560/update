import {darkPalette} from '../context/ThemeContext';
import {catalogCategories} from '../db/localFoodDb';
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { FoodScan } from '../types';
import {
  analyzeBarcodeOfflineFirst,
  watchScans,
  saveScanToFirestore,
} from '../services/scanService';
import { ensureCatalogSeeded } from '../db/localFoodDb';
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
  const { t, theme, language } = useTheme();
  const [indexed,quick,browse] = {
    English:['offline products','Everyday essentials','Browse all'],
    Spanish:['productos sin conexión','Productos cotidianos','Ver todos'],
    French:['produits hors ligne','Produits du quotidien','Tout voir'],
    German:['Produkte offline','Alltagsprodukte','Alle ansehen'],
    Hindi:['ऑफ़लाइन उत्पाद','रोज़मर्रा के उत्पाद','सभी देखें'],
    Arabic:['منتجات دون إنترنت','منتجات يومية','عرض الكل']
  }[language];
  const [savedOnly,setSavedOnly]=useState(false);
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

        await ensureCatalogSeeded();
        const counts = await catalogCategories();
        if (active) setLocalCatalogCount(Object.values(counts).reduce((a,b)=>a+b,0));
      } catch (err) {
        console.warn('Failed to load user scans', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    const stop = watchScans(userProfile?.uid || 'guest',setScans);
    void loadData();
    setDietaryPrefs(userProfile?.dietaryPreferences || getStoredDietaryPreferences());
    setAllergyPrefs(userProfile?.allergyPreferences || getStoredAllergyPreferences());
    return () => {
      stop(); active = false;
    };
  }, [userProfile?.uid, userProfile?.dietaryPreferences, userProfile?.allergyPreferences]);

  const recentScans = scans.slice(0, 7);
  const favoriteScans = scans.filter((s) => s.isFavorite);

  const deck=savedOnly ? favoriteScans.slice(0,7) : recentScans;
  const deckTitle=savedOnly ? t.favorites : t.recentScans;
  const saveTip={
    English:'Tap the heart on a report to save it here.',
    Spanish:'Toca el corazón de un informe para guardarlo aquí.',
    French:'Touchez le cœur du rapport pour le garder ici.',
    German:'Tippe auf das Herz im Bericht, um ihn hier zu speichern.',
    Hindi:'रिपोर्ट को यहाँ सहेजने के लिए दिल पर टैप करें।',
    Arabic:'اضغط على القلب في التقرير لحفظه هنا.'
  }[language];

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
      <div className="home-layout">
        <div className="home-tools">
          <form className="home-search" onSubmit={handleQuickSearch} role="search">
            <Search size={20} aria-hidden/>
            <input type="search" enterKeyHint="search" aria-label={t.search} placeholder={t.searchPlaceholder}
              value={quickQuery} onChange={e=>setQuickQuery(e.target.value)} />
            <button type="submit" aria-label={t.search}><ArrowRight size={19}/></button>
          </form>
          {onOpenAdmin && <button className="home-admin" onClick={onOpenAdmin} aria-label={t.adminPasscodeTitle} title={t.adminPasscodeTitle}><Shield size={18}/></button>}
        </div>
        <section className="scan-feature">
          <div>
            <p>{userProfile?.displayName ? t.hello + ', ' + userProfile.displayName : t.appName}</p>
            <h2>{t.instantFoodAnalysis}</h2>
            <button onClick={onOpenBarcodeScanner}><Barcode size={22}/>{t.barcode}<ArrowRight size={17}/></button>
          </div>
          <PackArtwork/>
          <aside className="hero-metrics">
            <button onClick={()=>navigate('/history')}><strong>{totalCount}</strong>{t.totalScans}</button>
            <button onClick={()=>navigate('/history')}><strong>{totalCount ? avgScore : '—'}</strong>{t.avgScore}</button>
            <button onClick={()=>navigate('/saved')}><strong>{favoriteScans.length}</strong>{t.favorites}</button>
          </aside>
        </section>
        <div className="quick-actions">
          <button onClick={()=>navigate('/scan',{state:{mode:'photo'}})}><span><Camera/></span>{t.takePhoto}<ArrowRight size={16}/></button>
          <button onClick={()=>navigate('/scan',{state:{mode:'upload'}})}><span><Upload/></span>{t.upload}<ArrowRight size={16}/></button>
          <button onClick={()=>navigate('/compare')}><span><Scale/></span>{t.compare}<ArrowRight size={16}/></button>
        </div>
        {recentScans.length > 0 && <section className="scan-library">
          <div className="library-switch">
            <button type="button" aria-pressed={!savedOnly} onClick={()=>setSavedOnly(false)}>{t.recentScans}</button>
            <button type="button" aria-pressed={savedOnly} onClick={()=>setSavedOnly(true)}>
              <Heart size={15} fill={savedOnly?'currentColor':'none'}/>{t.favorites} ({favoriteScans.length})
            </button>
            <button type="button" aria-label={browse+' · '+deckTitle} onClick={()=>navigate(savedOnly?'/saved':'/history')}><ArrowRight size={18}/></button>
          </div>
          {!deck.length && <p role="status" className="library-tip">{saveTip}</p>}
          <div key={deckTitle} className="scan-deck" role="group" aria-label={deckTitle}>
          {deck.map((item,index) => <button key={item.id} onClick={()=>onSelectScan(item)}>
            <span><small>{deckTitle} · {index+1} / {deck.length}</small>
              <strong>{item.productName}</strong>
              <span>{item.category || item.brand}</span>
            </span>
            {item.imageUrl ? <img alt="" loading="lazy" src={item.imageUrl} onError={e=>e.currentTarget.hidden=true}/> : <Barcode size={36}/>}
            <ChevronRight size={18}/>
          </button>)}
          </div>
        </section>}
        {localCatalogCount>0 && <button className="offline-count" onClick={()=>navigate('/search')}>
          <Database size={15}/>{localCatalogCount.toLocaleString(document.documentElement.lang)} {indexed}<ChevronRight size={15}/>
        </button>}
      </div>

      <div className="home-body">
        {/* Everyday Staples 1-Tap Quick-Check Rail */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white font-['Outfit']">
              {quick}
            </h3>
            <button
              type="button"
              onClick={() => navigate('/search')}
              className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-0.5 min-h-[32px]"
            >
              <span>{browse}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="pantry-scroll scrollbar-none">
            {EVERYDAY_STAPLES.map((item) => {
              const Icon = item.icon;
              const isBusy = loadingStapleCode === item.barcode;
              return (
                <button
                  key={item.barcode}
                  type="button"
                  disabled={Boolean(loadingStapleCode)}
                  onClick={() => void handleStapleInspect(item.barcode)}
                  className="pantry-card">
                  <span className="pantry-icon">{isBusy ? <Loader2 className="animate-spin"/>:<Icon/>}</span>
                  <ChevronRight size={16}/>
                  <span>{item.name}</span>
                </button>
              );
            })}
          </div>
        </section>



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
                    {t.instantFoodDesc}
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
                    {browse}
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
                        tick={{ fontSize: 10, fill: darkPalette(theme) ? '#94a3b8' : '#64748b' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        domain={[0, 100]}
                        tick={{ fontSize: 10, fill: darkPalette(theme) ? '#94a3b8' : '#64748b' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        formatter={(value: any) => [`${value}/100`, t.score]}
                        labelFormatter={(_label, payload) => payload?.[0]?.payload?.fullName || ''}
                        contentStyle={{
                          backgroundColor: darkPalette(theme) ? '#0f172a' : '#ffffff',
                          borderColor: darkPalette(theme) ? '#1e293b' : '#e2e8f0',
                          borderRadius: '10px',
                          fontSize: '12px',
                          color: darkPalette(theme) ? '#f1f5f9' : '#0f172a',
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

function PackArtwork() {
  return <svg className="pack-art" viewBox="0 0 210 218" aria-hidden="true" fill="none">
    <defs>
      <linearGradient id="carton"><stop stopColor="#fffdf0"/><stop offset="1" stopColor="#f5e9c6"/></linearGradient>
      <linearGradient id="fruit" x2="1" y2="1"><stop stopColor="#ffcf65"/><stop offset="1" stopColor="#f47236"/></linearGradient>
    </defs>
    <circle cx="108" cy="110" r="88" fill="white" opacity=".07"/>
    <circle cx="108" cy="110" r="103" stroke="white" opacity=".12"/>
    <ellipse cx="114" cy="189" rx="78" ry="10" fill="#001910" opacity=".25"/>
    <g transform="rotate(10 105 100)">
      <path d="M52 67L68 36H150L131 67Z" fill="#c7d6a0"/>
      <path d="M68 36V23H150V36" fill="#f9f4d8"/>
      <path d="M131 67L150 36L164 62V169L131 183" fill="#95b88c"/>
      <path d="M52 67H131V183H52Z" fill="url(#carton)"/>
      <path d="M52 67H131V85H52Z" fill="#ffb444"/>
      <path d="M52 127Q83 102 131 121V147H52" fill="#cbe48c"/>
      <path d="M52 129Q95 152 131 121V147H52" fill="#469974"/>
      <path d="M88 112Q76 94 106 89Q106 109 88 112M85 110Q70 109 72 96Q85 96 85 110" fill="#125641"/>
      {[0,4,7,11,16,19,22,27,31,35,38,43,46,49].map((x,i)=><rect key={x} x={66+x} y="154" width={i%3===0?3:1.4} height="20" fill="#203932"/>)}
      <ellipse cx="91" cy="49" rx="14" ry="6" fill="#308461"/>
      <ellipse cx="91" cy="44" rx="14" ry="6" fill="#58ad81"/>
    </g>
    <circle cx="158" cy="161" r="32" fill="url(#fruit)"/>
    <path d="M154 134Q145 104 123 114Q130 135 154 134" fill="#c5ef81"/>
    <path d="M155 134Q184 139 188 113Q166 112 155 134" fill="#78ce83"/>
    <path d="M28 81V65Q28 57 36 57H51M156 57H173Q181 57 181 65V81M28 142V158Q28 166 36 166H51" stroke="#e0ffb0" strokeWidth="3.5" strokeLinecap="round"/>
    <path d="M15 112H191" stroke="#caff90" strokeWidth="9" opacity=".24"/>
    <path d="M15 112H191" stroke="#e4ffbf" strokeWidth="2.5" strokeLinecap="round"/>
  </svg>
}
