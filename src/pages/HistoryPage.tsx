import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { FoodScan } from '../types';
import { watchScans, fetchUserScans, deleteScanFromFirestore, toggleFavoriteScan } from '../services/scanService';
import { translateRiskLevel } from '../i18n/translations';
import {
  Search,
  Trash2,
  Heart,
  ChevronRight,
  Scan,
} from 'lucide-react';

interface HistoryPageProps {
  onSelectScan: (scan: FoodScan) => void;
  initialFilter?: 'all' | 'favorites' | 'healthy' | 'unhealthy';
}

export const HistoryPage: React.FC<HistoryPageProps> = ({ onSelectScan, initialFilter }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { userProfile } = useAuth();
  const { t } = useTheme();

  const [scans, setScans] = useState<FoodScan[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'favorites' | 'healthy' | 'unhealthy'>(
    initialFilter || location.state?.filter || 'all'
  );
  const [sortMode, setSortMode] = useState<'newest' | 'oldest' | 'high_score' | 'low_score'>('newest');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    const nextFilter = initialFilter || location.state?.filter;
    setFilterMode(nextFilter || 'all');
  }, [initialFilter, location.state?.filter]);

  useEffect(() => {
    return watchScans(userProfile?.uid || 'guest', items => {setScans(items); setLoading(false)});
  }, [userProfile?.uid]);

  const loadScans = async () => {
    setLoading(true);
    try {
      const data = await fetchUserScans(userProfile?.uid || 'guest');
      setScans(data);
    } catch (err) {
      console.warn('Error fetching scans:', err);
    } finally {
      setLoading(false);
    }
  };

  const confirmDelete = async () => {
    if (!confirmDeleteId) return;
    await deleteScanFromFirestore(confirmDeleteId, userProfile?.uid || 'guest');
    setScans((prev) => prev.filter((s) => s.id !== confirmDeleteId));
    setConfirmDeleteId(null);
  };

  const handleFavoriteToggle = async (e: React.MouseEvent, scan: FoodScan) => {
    e.stopPropagation();
    if (!scan.id) return;
    const nextFav = !scan.isFavorite;
    await toggleFavoriteScan(scan.id, nextFav, userProfile?.uid || 'guest');
    setScans((prev) => prev.map((s) => (s.id === scan.id ? { ...s, isFavorite: nextFav } : s)));
  };

  const filtered = scans.filter((s) => {
    const matchesSearch =
      (s.productName || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (s.brand || '').toLowerCase().includes(searchQuery.toLowerCase());

    if (!matchesSearch) return false;

    if (filterMode === 'favorites') return s.isFavorite;
    if (filterMode === 'healthy') return s.healthScore >= 60;
    if (filterMode === 'unhealthy') return s.healthScore < 60;
    return true;
  });

  filtered.sort((a, b) => {
    if (sortMode === 'newest') return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    if (sortMode === 'oldest') return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    if (sortMode === 'high_score') return b.healthScore - a.healthScore;
    if (sortMode === 'low_score') return a.healthScore - b.healthScore;
    return 0;
  });

  const filterLabels: Record<'all' | 'favorites' | 'healthy' | 'unhealthy', string> = {
    all: t.filterAll,
    favorites: t.filterFavorites,
    healthy: t.filterHealthy,
    unhealthy: t.filterUnhealthy,
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#090D16] text-slate-900 dark:text-slate-100 pb-28 md:pb-12 transition-colors">
      {/* Clean Page Header */}
      <div className="bg-white dark:bg-[#0D1320] border-b border-slate-200/80 dark:border-slate-800/80 py-5">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold font-['Outfit'] text-slate-900 dark:text-white tracking-tight">
                {t.scanHistory}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                {filtered.length} {filtered.length === 1 ? 'item' : 'items'}
              </p>
            </div>

            <div className="relative w-full md:max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                enterKeyHint="search"
                placeholder={t.searchHistoryPlaceholder}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-11 pl-10 pr-3.5 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl text-[15px] sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-0.5 scrollbar-none text-xs -mx-4 px-4 sm:mx-0 sm:px-0">
            {(['all', 'favorites', 'healthy', 'unhealthy'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setFilterMode(mode)}
                className={`min-h-[38px] px-3.5 py-2 rounded-xl font-semibold transition-colors flex-shrink-0 ${
                  filterMode === mode
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-[#111827] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {filterLabels[mode]}
              </button>
            ))}

            <select
              value={sortMode}
              onChange={(e: any) => setSortMode(e.target.value)}
              aria-label="Sort scans"
              className="ml-auto min-h-[38px] bg-slate-100 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium rounded-xl px-3 focus:outline-none flex-shrink-0"
            >
              <option value="newest">{t.sortNewest}</option>
              <option value="oldest">{t.sortOldest}</option>
              <option value="high_score">{t.sortHighScore}</option>
              <option value="low_score">{t.sortLowScore}</option>
            </select>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">{t.loadingHistory}</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 sm:p-10 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 text-center space-y-3 max-w-md mx-auto">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
              <Scan className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">{t.noScansFound}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.noProductMatchesFilter}</p>
            <button
              type="button"
              onClick={() => navigate('/scan')}
              className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition-colors"
            >
              {t.scanFoodProduct}
            </button>
          </div>
        ) : (
          <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            {filtered.map((scan) => {
              const scoreTone =
                scan.healthScore >= 60
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30'
                  : scan.healthScore >= 40
                  ? 'bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-400 dark:border-amber-500/30'
                  : 'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-400 dark:border-rose-500/30';

              return (
                <div
                  key={scan.id}
                  onClick={() => onSelectScan(scan)}
                  className="px-4 py-3.5 hover:bg-slate-50/90 dark:hover:bg-slate-800/40 flex items-center justify-between gap-3 cursor-pointer transition-colors min-h-[68px]"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-xl flex flex-col items-center justify-center font-bold font-['Outfit'] border flex-shrink-0 tabular-nums ${scoreTone}`}
                    >
                      <span className="text-sm leading-none">{scan.healthScore}</span>
                      <span className="text-[9px] uppercase mt-0.5">{scan.grade}</span>
                    </div>

                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {scan.productName}
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {scan.brand || t.foodItem} · {translateRiskLevel(scan.riskLevel, t)} ·{' '}
                        <span className="tabular-nums">
                          {new Date(scan.createdAt).toLocaleDateString()}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 flex-shrink-0">
                    <button
                      type="button"
                      aria-label={scan.isFavorite ? 'Remove favorite' : 'Favorite'}
                      onClick={(e) => handleFavoriteToggle(e, scan)}
                      className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
                        scan.isFavorite
                          ? 'text-rose-500'
                          : 'text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${scan.isFavorite ? 'fill-rose-500' : ''}`} />
                    </button>

                    <button
                      type="button"
                      aria-label="Delete scan"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (scan.id) setConfirmDeleteId(scan.id);
                      }}
                      className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>

                    <ChevronRight className="w-4 h-4 text-slate-400 ml-0.5" />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {confirmDeleteId && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 dark:bg-slate-950/80 sm:p-4 backdrop-blur-sm">
          <div className="w-full sm:max-w-xs bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl p-5 pb-safe space-y-4 shadow-2xl">
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-1" />
            <h3 className="text-base font-bold font-['Outfit'] text-slate-900 dark:text-white">{t.deleteConfirmTitle}</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{t.deleteConfirmMsg}</p>
            <div className="flex gap-2">
              <button
                type="button"
                data-back-dismiss onClick={() => setConfirmDeleteId(null)}
                className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
              >
                {t.deleteBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
