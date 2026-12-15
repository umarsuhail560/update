import { describe, expect, it } from 'vitest';
import {
  countCatalogProducts,
  lookupProductByBarcodeOffline,
  searchProductsOffline,
  upsertCatalogProduct,
} from '../db/localFoodDb';

describe('localFoodDb (offline memory store & accurate search ranking)', () => {
  it('upserts products, resolves barcode aliases, searches accurately, and returns null for unknown codes', async () => {
    await upsertCatalogProduct(
      {
        barcode: '012345678905', // UPC-A 12-digit
        productName: 'Crunch Oats Granola',
        brand: 'SunHarvest',
        category: 'Breakfast Cereals',
        country: 'USA',
        ingredientsText: 'Rolled oats, honey, almonds',
        nutrition: {
          caloriesKcal: 410,
          proteinG: 10,
          fatG: 11,
          saturatedFatG: 1.5,
          carbohydratesG: 65,
          sugarG: 12,
          fiberG: 8,
          saltG: 0.2,
          sodiumMg: 80,
        },
      },
      true
    );

    expect(await countCatalogProducts()).toBeGreaterThanOrEqual(1);

    // Lookup using EAN-13 leading zero alias of UPC-A
    const hitByAlias = await lookupProductByBarcodeOffline('0012345678905');
    expect(hitByAlias).not.toBeNull();
    expect(hitByAlias?.productName).toBe('Crunch Oats Granola');

    // Keyword & category search
    const searchHits = await searchProductsOffline('Granola', 'Breakfast Cereals');
    expect(searchHits.length).toBeGreaterThanOrEqual(1);
    expect(searchHits[0].brand).toBe('SunHarvest');

    // Unknown barcode must return null honestly
    const miss = await lookupProductByBarcodeOffline('9999999999999');
    expect(miss).toBeNull();
  });

  it('prevents category substring bleed and arbitrary mid-word matches during search', async () => {
    const baseNutrition = {
      caloriesKcal: 120,
      proteinG: 4,
      fatG: 5,
      saturatedFatG: 2,
      carbohydratesG: 14,
      sugarG: 5,
      fiberG: 1,
      saltG: 0.2,
      sodiumMg: 80,
    };

    await upsertCatalogProduct(
      {
        barcode: '8901262260121',
        productName: 'Amul Taaza Toned Milk',
        brand: 'Amul',
        category: 'Milk & Dairy',
        country: 'India',
        ingredientsText: 'Toned Milk',
        nutrition: baseNutrition,
        verificationStatus: 'verified',
      },
      true
    );

    await upsertCatalogProduct(
      {
        barcode: '8901262010023',
        productName: 'Amul Pasteurised Salted Butter',
        brand: 'Amul',
        category: 'Milk & Dairy',
        country: 'India',
        ingredientsText: 'Milk Fat, Common Salt',
        nutrition: { ...baseNutrition, caloriesKcal: 722, fatG: 80 },
        verificationStatus: 'verified',
      },
      true
    );

    await upsertCatalogProduct(
      {
        barcode: '7622201122334',
        productName: 'Cadbury Dairy Milk Chocolate',
        brand: 'Cadbury',
        category: 'Chocolates & Confectionery',
        country: 'India',
        ingredientsText: 'Sugar, Milk Solids, Cocoa Butter',
        nutrition: { ...baseNutrition, caloriesKcal: 530, sugarG: 54 },
        verificationStatus: 'verified',
      },
      true
    );

    await upsertCatalogProduct(
      {
        barcode: '8901058851564',
        productName: 'Maggi 2-Minute Masala Noodles',
        brand: 'Maggi',
        category: 'Noodles & Pasta',
        country: 'India',
        ingredientsText: 'Wheat flour, palm oil, spices',
        nutrition: { ...baseNutrition, caloriesKcal: 380 },
        verificationStatus: 'verified',
      },
      true
    );

    await upsertCatalogProduct(
      {
        barcode: '8001122334455',
        productName: 'Pizza Quattro Formaggi',
        brand: 'Italiano',
        category: 'Pantry Staples',
        country: 'Italy',
        ingredientsText: 'Wheat, mozzarella, gorgonzola',
        nutrition: { ...baseNutrition, caloriesKcal: 270 },
        verificationStatus: 'verified',
      },
      true
    );

    await upsertCatalogProduct(
      {
        barcode: '8901719125423',
        productName: 'Parle-G Original Gluco Biscuits',
        brand: 'Parle',
        category: 'Biscuits & Cookies',
        country: 'India',
        ingredientsText: 'Wheat flour, sugar, palm oil',
        nutrition: { ...baseNutrition, caloriesKcal: 451 },
        verificationStatus: 'verified',
      },
      true
    );

    await upsertCatalogProduct(
      {
        barcode: '5449000000996',
        productName: 'Coca-Cola Original Taste',
        brand: 'Coca-Cola',
        category: 'Juices & Beverages',
        country: 'International',
        ingredientsText: 'Carbonated water, sugar',
        nutrition: { ...baseNutrition, caloriesKcal: 42 },
        verificationStatus: 'verified',
      },
      true
    );

    await upsertCatalogProduct(
      {
        barcode: '8901063016613',
        productName: 'Britannia 50-50 Sweet & Salty Biscuits',
        brand: 'Britannia',
        category: 'Biscuits & Cookies',
        country: 'India',
        ingredientsText: 'Refined wheat flour, sugar, edible salt',
        nutrition: { ...baseNutrition, caloriesKcal: 480 },
        verificationStatus: 'verified',
      },
      true
    );

    // 1. "amul milk" must return Amul Taaza Toned Milk and NOT Amul Butter (category bleed guard)
    const amulMilkHits = await searchProductsOffline('amul milk', 'All');
    expect(amulMilkHits[0]?.productName).toBe('Amul Taaza Toned Milk');
    expect(amulMilkHits.some((p) => p.productName.includes('Salted Butter'))).toBe(false);

    // 2. "dairy milk" must rank Cadbury Dairy Milk first and NOT match Amul Butter
    const dairyMilkHits = await searchProductsOffline('dairy milk', 'All');
    expect(dairyMilkHits[0]?.productName).toBe('Cadbury Dairy Milk Chocolate');
    expect(dairyMilkHits.some((p) => p.productName.includes('Salted Butter'))).toBe(false);

    // 3. "maggi" must match Maggi Noodles and NOT Pizza Quattro Formaggi
    const maggiHits = await searchProductsOffline('maggi', 'All');
    expect(maggiHits[0]?.productName).toBe('Maggi 2-Minute Masala Noodles');
    expect(maggiHits.some((p) => p.productName.includes('Formaggi'))).toBe(false);

    // 4. Punctuation normalization & single-letter token support: "parle g", "coca cola", "50 50"
    const parleHits = await searchProductsOffline('parle g', 'All');
    expect(parleHits[0]?.productName).toBe('Parle-G Original Gluco Biscuits');

    const colaHits = await searchProductsOffline('coca cola', 'All');
    expect(colaHits[0]?.productName).toBe('Coca-Cola Original Taste');

    const fiftyFiftyHits = await searchProductsOffline('50 50', 'All');
    expect(fiftyFiftyHits[0]?.productName).toBe('Britannia 50-50 Sweet & Salty Biscuits');

    // 5. Plural/singular stem matching: "biscuit" matches "Biscuits"
    const biscuitHits = await searchProductsOffline('biscuit', 'All');
    expect(biscuitHits.length).toBeGreaterThanOrEqual(2);
  });
});
