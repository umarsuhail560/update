import React, { useEffect, useState } from 'react';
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
import { Search, ChevronRight, Package, Loader2, PlusCircle, X } from 'lucide-react';

interface SearchPageProps {
  onSelectScan: (scan: FoodScan) => void;
}

const POPULAR_SEARCHES = [
  'Vita Marie',
  'Good Day',
  'Amul Milk',
  'Oreo',
  'Maggi',
  'Greek Yogurt',
  'Oat Milk',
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
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-12 h-12 rounded-xl object-cover bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex-shrink-0"
    />
  );
};

export const SearchPage: React.FC<SearchPageProps> = ({ onSelectScan }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { userProfile } = useAuth();
  const { t } = useTheme();

  const initialQueryFromNav = (location.state as { initialQuery?: string } | null)?.initialQuery || '';
  const [query, setQuery] = useState(initialQueryFromNav);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [results, setResults] = useState<SearchProductSummary[]>([]);
  const [catalogCount, setCatalogCount] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [analyzingBarcode, setAnalyzingBarcode] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runSearch = async (term: string, category = selectedCategory) => {
    setLoading(true);
    setError(null);
    try {
      const res = await searchProductsOfflineFirst(term.trim(), category);
      setResults(res);
      if (res.length === 0 && term.trim()) {
        setError(t.noExactMatch);
      }
      const total = await countCatalogProducts();
      setCatalogCount(total);
    } catch {
      setError(t.searchFailed);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void runSearch(initialQueryFromNav, 'All');
  }, [initialQueryFromNav]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    await runSearch(query, selectedCategory);
  };

  const handleCategoryChange = (cat: string) => {
    setSelectedCategory(cat);
    void runSearch(query, cat);
  };

  const handleSelectProduct = async (item: SearchProductSummary) => {
    setError(null);
    const uid = userProfile?.uid || 'guest';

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
      onSelectScan(scan);
      navigate('/result');
      return;
    }

    if (!item.barcode) return;
    setAnalyzingBarcode(item.barcode);
    try {
      const res = await analyzeBarcodeOfflineFirst(item.barcode, uid);
      if (res.found && res.data) {
        onSelectScan(res.data);
        navigate('/result');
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
      {/* Clean Page Header & Search Controls */}
      <div className="bg-white dark:bg-[#0D1320] border-b border-slate-200/80 dark:border-slate-800/80 py-5">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold font-['Outfit'] text-slate-900 dark:text-white tracking-tight">
                {t.searchFoodProducts}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {catalogCount.toLocaleString()} packaged products indexed locally on device
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="self-start sm:self-auto px-3.5 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors"
            >
              <PlusCircle className="w-4 h-4 text-emerald-400" />
              <span>Add Missing Product</span>
            </button>
          </div>

          <form onSubmit={handleSearch} className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder={t.searchPlaceholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full h-12 pl-10 pr-28 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQuery('');
                  void runSearch('', selectedCategory);
                }}
                className="absolute right-24 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="submit"
              disabled={loading}
              className="absolute right-1.5 top-1.5 bottom-1.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg transition-colors flex items-center justify-center min-w-[76px]"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : t.search}
            </button>
          </form>

          {/* Scrollable Category Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none text-xs">
            {['All', ...FOOD_CATEGORIES].map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => handleCategoryChange(cat)}
                  className={`px-3 py-2 rounded-xl font-semibold transition-colors flex-shrink-0 ${
                    active
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-slate-100 dark:bg-[#111827] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        {/* Quick Everyday Staples Bar */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex-shrink-0">
            {t.popularSearches}:
          </span>
          {POPULAR_SEARCHES.map((term) => (
            <button
              key={term}
              type="button"
              onClick={() => {
                setQuery(term);
                void runSearch(term, selectedCategory);
              }}
              className="px-3 py-1.5 bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 hover:border-emerald-500/60 rounded-xl text-xs text-slate-700 dark:text-slate-300 font-medium flex-shrink-0 transition-colors"
            >
              {term}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-6 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 text-center space-y-3 max-w-lg mx-auto">
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">{error}</p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl"
              >
                Add Product Manually
              </button>
              <button
                type="button"
                onClick={() => navigate('/scan')}
                className="px-4 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold rounded-xl"
              >
                {t.scanPackagingInstead}
              </button>
            </div>
          </div>
        )}

        {/* Clean Uniform Product Directory Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {results.map((item, idx) => (
            <button
              key={item.barcode || idx}
              type="button"
              onClick={() => void handleSelectProduct(item)}
              className="p-3.5 rounded-2xl bg-white dark:bg-[#111827] hover:bg-slate-50/90 dark:hover:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center justify-between gap-3 text-left transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <ProductThumbnail imageUrl={item.imageUrl} name={item.productName} />

                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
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
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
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
      </div>

      {showAddModal && (
        <AddProductModal
          onClose={() => setShowAddModal(false)}
          onSaved={(savedScan) => {
            setShowAddModal(false);
            onSelectScan(savedScan);
            navigate('/result');
          }}
        />
      )}
    </div>
  );
};
