import {saveScanToFirestore} from '../services/scanService';
import {catalogCategories, extendedCount} from '../db/localFoodDb';
import coverage from '../data/catalogCoverage.json';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  searchProductsOfflineFirst,
  analyzeBarcodeOfflineFirst,
  SearchProductSummary,
} from '../services/scanService';
import { buildOfflineScanFromProduct } from '../engine/productToScanConverter';
import { countCatalogProducts } from '../db/localFoodDb';
import { FOOD_CATEGORIES } from '../utils/catalogUtils';
import { getStoredAllergyPreferences, getStoredDietaryPreferences } from '../utils/userPreferences';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { FoodScan } from '../types';
import { AddProductModal } from '../components/AddProductModal';
import { Search, ChevronRight, Package, Loader2, PlusCircle, X, RotateCcw, Database } from 'lucide-react';

interface SearchPageProps {
  onSelectScan: (scan: FoodScan) => void;
}

const POPULAR_SEARCHES = [
  'Vita Marie',
  'Good Day',
  '50-50',
  'Amul Milk',
  'Parle-G',
  'Oreo',
  'Maggi',
  'Nutella',
];

const ProductThumbnail: React.FC<{ imageUrl?: string; name: string }> = ({ imageUrl, name }) => {
  const [failed, setFailed] = useState(false);

  if (!imageUrl || failed) {
    return (
      <div className="w-12 h-12 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 flex items-center justify-center flex-shrink-0 border border-emerald-200/60 dark:border-emerald-500/20">
        <Package className="w-5 h-5" />
      </div>
    );
  }

  return (
    <img
      src={imageUrl}
      alt={name}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-12 h-12 rounded-xl object-cover bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex-shrink-0"
    />
  );
};

export const SearchPage: React.FC<SearchPageProps> = ({ onSelectScan }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { userProfile,updateUserStats } = useAuth();
  const { t } = useTheme();

  const initial = location.state as {initialQuery?:string; category?:string; page?:number} | null;
  const [query, setQuery] = useState(initial?.initialQuery || '');
  const [selectedCategory, setSelectedCategory] = useState(initial?.category || 'All');
  const [results, setResults] = useState<SearchProductSummary[]>([]);
  const [catalogCount, setCatalogCount] = useState<number>(0);
  const [counts,setCounts] = useState<Record<string,number>>({});
  const [page,setPage] = useState(initial?.page || 0);
  const directory = !query.trim();
  const totalBrowsable = Object.values<number>(counts).reduce((a,b)=>a+b,0);
  const available = selectedCategory === 'All' ? totalBrowsable : counts[selectedCategory] || 0;
  useEffect(()=>{ void catalogCategories().then(setCounts).catch(()=>{}); },[]);
  const [loading, setLoading] = useState(false);
  const [analyzingBarcode, setAnalyzingBarcode] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const searchSeqRef = useRef(0);

  const runSearch = useCallback(
    async (term: string, category: string) => {
      const seq = ++searchSeqRef.current;
      setLoading(true);
      setError(null);
      try {
        const res = await searchProductsOfflineFirst(term.trim(), category, term.trim() ? 0 : page*60);
        if (seq !== searchSeqRef.current) return;
        setResults(res);
        if (res.length === 0 && term.trim()) {
          setError(t.noExactMatch);
        }
        const total = await countCatalogProducts();
        if (seq === searchSeqRef.current) {
          setCatalogCount(total+extendedCount);
        }
      } catch {
        if (seq === searchSeqRef.current) {
          setError(t.searchFailed);
        }
      } finally {
        if (seq === searchSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [t.noExactMatch, t.searchFailed,page]
  );

  // Keep the current search on its own history entry when opening a report.
  const rememberSearch = () => navigate('/search', {
    replace:true, state:{initialQuery:query, category:selectedCategory, page}
  });
  useEffect(() => {
    ++searchSeqRef.current;
    setResults([]);
    setError(null);
    setLoading(true);
    const delay = query.trim() ? 200 : 0;
    const timer = window.setTimeout(() => {
      void runSearch(query, selectedCategory);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [query, selectedCategory, runSearch]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    await runSearch(query, selectedCategory);
  };

  const handleResetFilters = () => {
    setPage(0);
    setQuery('');
    setSelectedCategory('All');
    setError(null);
  };

  const handleSelectProduct = async (item: SearchProductSummary) => {
    setError(null);
    const uid = userProfile?.uid || 'guest';

    if (analyzingBarcode !== null) return;
    rememberSearch();
    setAnalyzingBarcode(item.barcode || 'catalog');
    async function record(result: FoodScan) {
      const {id,...data}=result;
      const saved=await saveScanToFirestore(data,uid);
      await updateUserStats(saved.healthScore>=60);
      if (mounted.current) onSelectScan(saved);
    }
    try {
      if (item.catalogProduct) {
        const scan = buildOfflineScanFromProduct(item.catalogProduct, {
          userId: uid,
          userAllergies: getStoredAllergyPreferences(),
          dietaryPreferences: getStoredDietaryPreferences(),
          analysisSource:
            item.catalogProduct.verificationStatus === 'user_submitted'
              ? 'user_submitted'
              : 'local_database',
        });
        await record(scan);
        return;
      }

      if (!item.barcode) return;

      const res = await analyzeBarcodeOfflineFirst(item.barcode, uid);
      if (res.found && res.data) {
        await record(res.data);
      } else {
        setError(res.message || t.productPartial);
      }
    } catch {
      setError(t.failedAnalyzeProduct);
    } finally {
      setAnalyzingBarcode(null);
    }
  };

  const getNutriScoreStyle = (grade?: string) => {
    const g = (grade || '').toUpperCase();
    if (g === 'A' || g === 'B') {
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30';
    }
    if (g === 'C') {
      return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-400 dark:border-amber-500/30';
    }
    if (g === 'D' || g === 'E') {
      return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-400 dark:border-rose-500/30';
    }
    return 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#090D16] text-slate-900 dark:text-slate-100 pb-28 md:pb-12 transition-colors">
      {/* Page Header & Search Controls */}
      <div className="bg-white dark:bg-[#0D1320] border-b border-slate-200/80 dark:border-slate-800/80 py-4 sm:py-5">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-3.5 sm:space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-xl sm:text-2xl font-extrabold font-['Outfit'] text-slate-900 dark:text-white tracking-tight">
                {t.searchFoodProducts}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                <span>{(totalBrowsable || catalogCount).toLocaleString()} products to browse</span>
              </p>
            </div>

            <button
              type="button"
              aria-label="Add product" onClick={() => setShowAddModal(true)}
              className="min-h-[44px] px-3 sm:px-3.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors flex-shrink-0"
            >
              <PlusCircle className="w-4 h-4 text-emerald-400" />
              <span className="hidden xs:inline sm:inline">Add Product</span>
            </button>
          </div>

          <form onSubmit={handleSearch} className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              enterKeyHint="search"
              placeholder={t.searchPlaceholder}
              value={query}
              onChange={(e) => {setPage(0);setQuery(e.target.value)}}
              className="w-full h-12 pl-10 pr-28 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-700/80 rounded-xl text-[15px] sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {setPage(0);setQuery('')}}
                className="absolute right-[84px] top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="submit"
              disabled={loading}
              className="absolute right-1.5 top-1.5 bottom-1.5 px-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg transition-colors flex items-center justify-center min-w-[74px]"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : t.search}
            </button>
          </form>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Browse by category or search by product, brand or barcode. Search also checks {Object.values(coverage.counts).reduce((a,b)=>a+b,0).toLocaleString()} {extendedCount ? 'on-device' : 'online'} records from the US, UK, Germany and France. Some products overlap.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 text-xs">
            {['All', ...FOOD_CATEGORIES].map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {setSelectedCategory(cat);setPage(0)}}
                  className={`min-h-[48px] px-2 py-2 rounded-xl font-semibold transition-colors text-left flex flex-col justify-center ${
                    active
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-slate-100 dark:bg-[#111827] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>{cat === 'All' ? 'All categories' : cat}</span>
                  {directory && <span className="tabular-nums font-normal">{(cat==='All' ? totalBrowsable : counts[cat])?.toLocaleString()}</span>}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5">
        {/* Everyday Staples Quick Bar */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none -mx-4 px-4 sm:mx-0 sm:px-0">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex-shrink-0">
            {t.popularSearches}:
          </span>
          {POPULAR_SEARCHES.map((term) => {
            const selected = query.trim().toLowerCase() === term.toLowerCase();
            return (
              <button
                key={term}
                type="button"
                onClick={() => {
                  setSelectedCategory('All');
                  setPage(0);setQuery(term);
                }}
                className={`min-h-[36px] px-3 py-1.5 border rounded-xl text-xs font-semibold flex-shrink-0 transition-colors ${
                  selected
                    ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                    : 'bg-white dark:bg-[#111827] border-slate-200/80 dark:border-slate-800 hover:border-emerald-500/60 text-slate-700 dark:text-slate-300'
                }`}
              >
                {term}
              </button>
            );
          })}
        </div>

        {/* Result Count & Clear Filters Bar */}
        {!error && (
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="tabular-nums font-medium">
              {loading
                ? 'Searching products…'
                : query.trim()
                ? `${results.length} match${results.length === 1 ? '' : 'es'} for "${query.trim()}"${
                    selectedCategory !== 'All' ? ` in ${selectedCategory}` : ''
                  }`
                : `Showing ${page*60+1}–${page*60+results.length} of ${available.toLocaleString()} products${
                    selectedCategory !== 'All' ? ` in ${selectedCategory}` : ''
                  }`}
            </span>
            {(query.trim() || selectedCategory !== 'All') && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline min-h-[32px]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        )}

        {error && (
          <div className="p-6 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 text-center space-y-3.5 max-w-lg mx-auto">
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {error}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {selectedCategory !== 'All' && (
                <button
                  type="button"
                  onClick={() => {setPage(0);setSelectedCategory('All')}}
                  className="min-h-[42px] px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold rounded-xl"
                >
                  Search All Categories
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="min-h-[42px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl"
              >
                Add Product Manually
              </button>
              <button
                type="button"
                onClick={() => navigate('/scan')}
                className="min-h-[42px] px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold rounded-xl"
              >
                {t.scanPackagingInstead}
              </button>
            </div>
          </div>
        )}

        <div id="directory-products" className="directory-products grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {results.map((item, idx) => (
            <button
              key={item.barcode || idx}
              type="button"
              disabled={analyzingBarcode !== null}
              onClick={() => void handleSelectProduct(item)}
              className="p-3.5 rounded-2xl bg-white dark:bg-[#111827] hover:bg-slate-50/90 dark:hover:bg-slate-800/50 active:scale-[0.99] border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center justify-between gap-3 text-left transition-all min-h-[78px]"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <ProductThumbnail imageUrl={item.imageUrl} name={item.productName} />

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <h4 className="text-[13px] sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                      {item.productName}
                    </h4>
                    {item.nutriscore && (
                      <span
                        className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-md border flex-shrink-0 ${getNutriScoreStyle(
                          item.nutriscore
                        )}`}
                      >
                        {item.nutriscore}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {item.brand}
                    {item.category ? ` · ${item.category}` : ''}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums truncate">
                    {item.calories} · Sugar {item.sugar}
                  </p>
                </div>
              </div>

              <div className="flex items-center flex-shrink-0">
                {analyzingBarcode === item.barcode ? (
                  <Loader2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 animate-spin" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                )}
              </div>
            </button>
          ))}
        </div>
        {directory && available>60 && <div className="flex items-center justify-between text-sm">
          {[-1,1].map(delta=><button key={delta} className="rounded-xl px-4 py-3 bg-emerald-700 text-white disabled:opacity-40"
            disabled={loading || (delta<0 ? !page : (page+1)*60>=available)}
            onClick={()=>{setPage(page+delta);document.getElementById('directory-products')?.scrollIntoView()}}>
            {delta<0?'Previous':'Next 60'}
          </button>)}
        </div>}
        <p className="text-xs text-slate-500">Sources include <a className="underline" href="https://world.openfoodfacts.org/data">Open Food Facts contributors (ODbL)</a> and USDA FoodData Central.</p>
      </div>

      {showAddModal && (
        <AddProductModal
          onClose={() => setShowAddModal(false)}
          onSaved={(savedScan) => {
            setShowAddModal(false);
            rememberSearch();
            onSelectScan(savedScan);
          }}
        />
      )}
    </div>
  );
};
