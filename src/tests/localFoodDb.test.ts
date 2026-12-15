import { describe, expect, it } from 'vitest';
import {
  countCatalogProducts,
  lookupProductByBarcodeOffline,
  searchProductsOffline,
  upsertCatalogProduct,
} from '../db/localFoodDb';

describe('localFoodDb (offline memory store fallback)', () => {
  it('upserts products, resolves barcode aliases, searches by keyword/category, and returns null for unknown codes', async () => {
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
});
