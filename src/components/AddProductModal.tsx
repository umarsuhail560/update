import React, { useState } from 'react';
import { X, PlusCircle, CheckCircle2, AlertCircle } from 'lucide-react';
import { FoodCategory, FoodScan } from '../types';
import { ALLERGEN_OPTIONS, FOOD_CATEGORIES, isValidGS1Barcode } from '../utils/catalogUtils';
import { upsertCatalogProduct } from '../db/localFoodDb';
import { buildOfflineScanFromProduct } from '../engine/productToScanConverter';
import { saveScanToFirestore } from '../services/scanService';
import { useAuth } from '../context/AuthContext';
import { getStoredAllergyPreferences, getStoredDietaryPreferences } from '../utils/userPreferences';

interface AddProductModalProps {
  initialBarcode?: string;
  onClose: () => void;
  onSaved: (scan: FoodScan) => void;
}

export const AddProductModal: React.FC<AddProductModalProps> = ({
  initialBarcode = '',
  onClose,
  onSaved,
}) => {
  const { userProfile, updateUserStats } = useAuth();
  const [barcode, setBarcode] = useState(initialBarcode);
  const [productName, setProductName] = useState('');
  const [brand, setBrand] = useState('');
  const [category, setCategory] = useState<FoodCategory>('Pantry Staples');
  const [country, setCountry] = useState('India / International');
  const [servingSize, setServingSize] = useState('100g');
  const [ingredientsText, setIngredientsText] = useState('');
  const [selectedAllergens, setSelectedAllergens] = useState<string[]>([]);

  const [calories, setCalories] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [sugar, setSugar] = useState('');
  const [fat, setFat] = useState('');
  const [satFat, setSatFat] = useState('');
  const [fiber, setFiber] = useState('');
  const [salt, setSalt] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const gs1Valid = barcode.trim().length >= 8 && isValidGS1Barcode(barcode.trim());

  const toggleAllergen = (item: string) => {
    setSelectedAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanCode = barcode.trim();
    if (!cleanCode || cleanCode.length < 6) {
      setError('Please enter a valid barcode (at least 6 characters).');
      return;
    }
    if (!productName.trim()) {
      setError('Product name is required.');
      return;
    }

    setSaving(true);
    try {
      const toNumOrNull = (v: string) => {
        const trimmed = v.trim();
        if (!trimmed) return null;
        const n = parseFloat(trimmed);
        return Number.isFinite(n) && n >= 0 ? n : null;
      };

      const product = await upsertCatalogProduct(
        {
          barcode: cleanCode,
          productName: productName.trim(),
          brand: brand.trim() || 'Community Brand',
          category,
          country: country.trim() || 'International',
          servingSize: servingSize.trim() || '100g',
          ingredientsText: ingredientsText.trim(),
          allergens: selectedAllergens,
          nutrition: {
            caloriesKcal: toNumOrNull(calories),
            proteinG: toNumOrNull(protein),
            carbohydratesG: toNumOrNull(carbs),
            sugarG: toNumOrNull(sugar),
            fatG: toNumOrNull(fat),
            saturatedFatG: toNumOrNull(satFat),
            fiberG: toNumOrNull(fiber),
            saltG: toNumOrNull(salt),
            sodiumMg: null,
          },
          source: 'User Contributed (Local Offline DB)',
          license: 'Community Contribution',
          verificationStatus: 'user_submitted',
        },
        false
      );

      const scan = buildOfflineScanFromProduct(product, {
        userId: userProfile?.uid || 'guest',
        userAllergies: getStoredAllergyPreferences(),
        dietaryPreferences: getStoredDietaryPreferences(),
        analysisSource: 'user_submitted',
      });

      const saved = await saveScanToFirestore(scan, userProfile?.uid || 'guest');
      await updateUserStats(saved.healthScore >= 60);
      onSaved(saved);
    } catch (err: any) {
      setError(err?.message || 'Failed to save product to local database.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/70 dark:bg-slate-950/85 backdrop-blur-sm sm:p-4">
      <div className="w-full sm:max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl shadow-2xl text-slate-900 dark:text-slate-100 flex flex-col max-h-[92vh] pb-safe">
        <div className="sm:hidden pt-2.5 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex-shrink-0">
              <PlusCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold font-['Outfit'] truncate">Add Product to Local Database</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Product saved to this device. Sign in to sync your scan history.
              </p>
            </div>
          </div>
          <button
            type="button"
            data-back-dismiss onClick={onClose}
            aria-label="Close modal"
            className="w-11 h-11 sm:w-9 sm:h-9 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center flex-shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold block mb-1">Barcode / GTIN *</label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="e.g. 8901063150218"
                className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[15px] sm:text-xs"
              />
              {barcode.trim().length >= 8 && (
                <span
                  className={`inline-flex items-center gap-1 text-[10px] mt-1 font-semibold ${
                    gs1Valid ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  <CheckCircle2 className="w-3 h-3" />
                  {gs1Valid ? 'Valid GS1 check digit' : 'Non-standard barcode format'}
                </span>
              )}
            </div>

            <div>
              <label className="font-semibold block mb-1">Product Name *</label>
              <input
                type="text"
                required
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="e.g. Roasted Oats Biscuits"
                className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[15px] sm:text-xs"
              />
            </div>

            <div>
              <label className="font-semibold block mb-1">Brand</label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Brand name"
                className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[15px] sm:text-xs"
              />
            </div>

            <div>
              <label className="font-semibold block mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as FoodCategory)}
                className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[15px] sm:text-xs"
              >
                {FOOD_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-semibold block mb-1">Country</label>
              <input
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[15px] sm:text-xs"
              />
            </div>

            <div>
              <label className="font-semibold block mb-1">Reference Serving</label>
              <input
                type="text"
                value={servingSize}
                onChange={(e) => setServingSize(e.target.value)}
                placeholder="100g"
                className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[15px] sm:text-xs"
              />
            </div>
          </div>

          <div>
            <label className="font-semibold block mb-1">Ingredients List (comma-separated)</label>
            <textarea
              rows={2}
              value={ingredientsText}
              onChange={(e) => setIngredientsText(e.target.value)}
              placeholder="e.g. Whole wheat flour, rolled oats, sugar, sunflower oil, salt, E322"
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[15px] sm:text-xs"
            />
          </div>

          <div>
            <label className="font-semibold block mb-1.5">Nutrition per 100g / 100ml (leave blank if unknown)</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                ['Calories (kcal)', calories, setCalories],
                ['Protein (g)', protein, setProtein],
                ['Carbs (g)', carbs, setCarbs],
                ['Sugar (g)', sugar, setSugar],
                ['Fat (g)', fat, setFat],
                ['Sat. Fat (g)', satFat, setSatFat],
                ['Fiber (g)', fiber, setFiber],
                ['Salt (g)', salt, setSalt],
              ].map(([label, val, setter]: any) => (
                <div key={label}>
                  <span className="text-[10px] text-slate-500 block mb-0.5">{label}</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={val}
                    onChange={(e) => setter(e.target.value)}
                    placeholder="—"
                    className="w-full h-10 px-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 tabular-nums text-[15px] sm:text-xs"
                  />
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="font-semibold block mb-1.5">Declared Allergens</label>
            <div className="flex flex-wrap gap-1.5">
              {ALLERGEN_OPTIONS.map((alg) => {
                const active = selectedAllergens.includes(alg);
                return (
                  <button
                    key={alg}
                    type="button"
                    onClick={() => toggleAllergen(alg)}
                    className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-all ${
                      active
                        ? 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/40'
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {alg}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[44px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold"
            >
              {saving ? 'Saving...' : 'Save & Analyze Offline'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
