import { describe, expect, it } from 'vitest';
import {
  cleanBarcodeDigits,
  deduplicateCatalogProducts,
  extractENumbers,
  getBarcodeVariants,
  isValidGS1Barcode,
  normalizeCatalogProduct,
  standardizeCategory,
} from '../utils/catalogUtils';

describe('catalogUtils', () => {
  it('validates GS1 EAN-13, UPC-A, and EAN-8 check digits', () => {
    expect(isValidGS1Barcode('8901063150218')).toBe(true); // Valid 13-digit EAN
    expect(isValidGS1Barcode('012345678905')).toBe(true); // Valid 12-digit UPC-A
    expect(isValidGS1Barcode('96385074')).toBe(true); // Valid 8-digit EAN-8
    expect(isValidGS1Barcode('8901063150219')).toBe(false); // Wrong check digit
    expect(isValidGS1Barcode('123')).toBe(false);
  });

  it('generates bidirectional UPC-A and EAN-13 barcode variants', () => {
    const upcVariants = getBarcodeVariants('012345678905');
    expect(upcVariants).toContain('012345678905');
    expect(upcVariants).toContain('0012345678905');

    const eanVariants = getBarcodeVariants('0012345678905');
    expect(eanVariants).toContain('012345678905');
    expect(cleanBarcodeDigits('890-1063 150218')).toBe('8901063150218');
  });

  it('normalizes product fields, E-numbers, allergens, and deduplicates keeping higher quality record', () => {
    expect(standardizeCategory('en:chocolate-spreads')).toBe('Sauces & Spreads');
    expect(extractENumbers('Sugar, Palm Oil, Soy Lecithin (E322), E 150d')).toEqual(['E322', 'E150D']);

    const lowQuality = normalizeCatalogProduct({
      barcode: '8901063150218',
      productName: 'Sample Biscuit',
      brand: 'BrandA',
      ingredientsText: 'Wheat flour, sugar',
    });

    const highQuality = normalizeCatalogProduct({
      barcode: '8901063150218',
      productName: 'Sample Digestive Biscuit',
      brand: 'BrandA',
      category: 'Biscuits & Cookies',
      ingredientsText: 'Whole wheat flour, sugar, palm oil, milk solids, E500',
      nutrition: {
        caloriesKcal: 480,
        proteinG: 7,
        fatG: 20,
        saturatedFatG: 9,
        carbohydratesG: 65,
        sugarG: 18,
        fiberG: 4.5,
        saltG: 0.9,
      },
    });

    const { deduplicated, duplicatesRemoved } = deduplicateCatalogProducts([lowQuality, highQuality]);
    expect(duplicatesRemoved).toBe(1);
    expect(deduplicated).toHaveLength(1);
    expect(deduplicated[0].productName).toBe('Sample Digestive Biscuit');
    expect(deduplicated[0].allergens).toContain('Wheat / Gluten');
    expect(deduplicated[0].allergens).toContain('Milk / Dairy');
  });
});
