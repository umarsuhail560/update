import fs from 'fs';
import path from 'path';
import { CatalogProduct, FoodCategory } from '../src/types';
import {
  cleanBarcodeDigits,
  deduplicateCatalogProducts,
  isValidGS1Barcode,
  normalizeCatalogProduct,
  standardizeCategory,
} from '../src/utils/catalogUtils';

interface RawSeedInput {
  barcode: string;
  productName: string;
  brand: string;
  manufacturer?: string;
  category: FoodCategory;
  country: string;
  variant?: string;
  servingSize: string;
  netQuantity?: string;
  ingredientsText: string;
  caloriesKcal: number | null;
  proteinG: number | null;
  fatG: number | null;
  saturatedFatG: number | null;
  carbohydratesG: number | null;
  sugarG: number | null;
  fiberG: number | null;
  saltG: number | null;
  allergens?: string[];
  additives?: string[];
  source?: string;
}

// Verified manufacturer & ODbL benchmark products across multiple countries & categories
const CURATED_VERIFIED_PRODUCTS: RawSeedInput[] = [
  {
    barcode: '3017620422003',
    productName: 'Nutella Hazelnut Spread with Cocoa',
    brand: 'Ferrero',
    manufacturer: 'Ferrero S.p.A.',
    category: 'Sauces & Spreads',
    country: 'Global / Italy',
    variant: 'Classic Jar',
    servingSize: '100g',
    netQuantity: '400g',
    ingredientsText: 'Sugar, Palm Oil, Hazelnuts (13%), Skimmed Milk Powder (8.7%), Fat-Reduced Cocoa (7.4%), Emulsifier: Lecithins (Soy) (E322), Vanillin.',
    caloriesKcal: 539,
    proteinG: 6.3,
    fatG: 30.9,
    saturatedFatG: 10.6,
    carbohydratesG: 57.5,
    sugarG: 56.3,
    fiberG: 3.4,
    saltG: 0.107,
    allergens: ['Tree Nuts', 'Milk / Dairy', 'Soy'],
    additives: ['E322'],
    source: 'Open Food Facts (ODbL-1.0) & Manufacturer Label',
  },
  {
    barcode: '5449000000996',
    productName: 'Coca-Cola Original Taste',
    brand: 'Coca-Cola',
    manufacturer: 'The Coca-Cola Company',
    category: 'Juices & Beverages',
    country: 'Global / USA',
    variant: '330ml Can',
    servingSize: '100ml',
    netQuantity: '330ml',
    ingredientsText: 'Carbonated Water, Sugar, Colour (Caramel E150d), Acid (Phosphoric Acid E338), Natural Flavourings including Caffeine.',
    caloriesKcal: 42,
    proteinG: 0,
    fatG: 0,
    saturatedFatG: 0,
    carbohydratesG: 10.6,
    sugarG: 10.6,
    fiberG: 0,
    saltG: 0,
    allergens: [],
    additives: ['E150d', 'E338'],
    source: 'Open Food Facts (ODbL-1.0) & Manufacturer Label',
  },
  {
    barcode: '8901058851564',
    productName: 'Maggi 2-Minute Masala Instant Noodles',
    brand: 'Maggi',
    manufacturer: 'Nestle India Ltd.',
    category: 'Noodles & Pasta',
    country: 'India',
    variant: 'Masala',
    servingSize: '100g',
    netQuantity: '70g',
    ingredientsText: 'Refined Wheat Flour (Maida), Palm Oil, Salt, Wheat Gluten, Mineral (Calcium Carbonate), Thickeners (Guar Gum E412), Humectant (Sodium Tripolyphosphate E451), Acidity Regulators (E501, E500), Mixed Spices, Sugar, Flavour Enhancer (E635), Colour (E150d).',
    caloriesKcal: 427,
    proteinG: 8.0,
    fatG: 15.7,
    saturatedFatG: 6.8,
    carbohydratesG: 63.5,
    sugarG: 2.3,
    fiberG: 2.8,
    saltG: 2.55,
    allergens: ['Wheat / Gluten'],
    additives: ['E412', 'E451', 'E501', 'E500', 'E635', 'E150d'],
    source: 'Manufacturer Nutrition Label (India)',
  },
  {
    barcode: '8901719125423',
    productName: 'Parle-G Original Gluco Biscuits',
    brand: 'Parle',
    manufacturer: 'Parle Products Pvt. Ltd.',
    category: 'Biscuits & Cookies',
    country: 'India',
    variant: 'Original',
    servingSize: '100g',
    netQuantity: '80g',
    ingredientsText: 'Wheat Flour (Maida), Sugar, Edible Vegetable Oil (Palm Oil), Invert Sugar Syrup, Milk Solids, Raising Agents (E503, E500), Salt, Emulsifier (E322, E471), Dough Conditioner (E223).',
    caloriesKcal: 451,
    proteinG: 6.7,
    fatG: 12.5,
    saturatedFatG: 5.8,
    carbohydratesG: 78.2,
    sugarG: 25.5,
    fiberG: 1.9,
    saltG: 0.65,
    allergens: ['Wheat / Gluten', 'Milk / Dairy', 'Soy', 'Sulfites'],
    additives: ['E503', 'E500', 'E322', 'E471', 'E223'],
    source: 'Manufacturer Nutrition Label (India)',
  },
  {
    barcode: '8901262010016',
    productName: 'Amul Pasteurised Salted Butter',
    brand: 'Amul',
    manufacturer: 'GCMMF Ltd. (Amul)',
    category: 'Milk & Dairy',
    country: 'India',
    variant: 'Salted',
    servingSize: '100g',
    netQuantity: '100g',
    ingredientsText: 'Milk Fat (80%), Water, Common Salt (2.0%), Permitted Natural Colour Annatto (E160b).',
    caloriesKcal: 722,
    proteinG: 0.5,
    fatG: 80.0,
    saturatedFatG: 51.0,
    carbohydratesG: 0.0,
    sugarG: 0.0,
    fiberG: 0.0,
    saltG: 2.0,
    allergens: ['Milk / Dairy'],
    additives: ['E160b'],
    source: 'Manufacturer Nutrition Label (India)',
  },
  {
    barcode: '8901491101837',
    productName: "Lay's India's Magic Masala Potato Chips",
    brand: "Lay's",
    manufacturer: 'PepsiCo India',
    category: 'Chips & Snacks',
    country: 'India',
    variant: "India's Magic Masala",
    servingSize: '100g',
    netQuantity: '50g',
    ingredientsText: 'Potato (62%), Edible Vegetable Oil (Palmolein, Rice Bran Oil), Seasoning (Spices & Condiments, Iodised Salt, Black Salt, Sugar, Tomato Powder, Onion Powder, Garlic Powder, Flavour Enhancer E627, E631, Acidity Regulator E330).',
    caloriesKcal: 540,
    proteinG: 6.8,
    fatG: 32.0,
    saturatedFatG: 13.0,
    carbohydratesG: 55.0,
    sugarG: 3.0,
    fiberG: 4.5,
    saltG: 1.9,
    allergens: [],
    additives: ['E627', 'E631', 'E330'],
    source: 'Manufacturer Nutrition Label (India)',
  },
  {
    barcode: '7622210449283',
    productName: 'Oreo Original Vanilla Creme Biscuits',
    brand: 'Oreo',
    manufacturer: 'Mondelez International',
    category: 'Biscuits & Cookies',
    country: 'Global / UK',
    variant: 'Original',
    servingSize: '100g',
    netQuantity: '154g',
    ingredientsText: 'Wheat Flour, Sugar, Palm Oil, Rapeseed Oil, Fat Reduced Cocoa Powder (4.3%), Wheat Starch, Glucose-Fructose Syrup, Raising Agents (E501, E503, E500), Salt, Emulsifier (Soya Lecithins E322), Flavouring.',
    caloriesKcal: 476,
    proteinG: 5.3,
    fatG: 20.0,
    saturatedFatG: 5.4,
    carbohydratesG: 68.0,
    sugarG: 38.0,
    fiberG: 2.7,
    saltG: 0.73,
    allergens: ['Wheat / Gluten', 'Soy'],
    additives: ['E501', 'E503', 'E500', 'E322'],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8901725121228',
    productName: 'Quaker Rolled Oats 100% Wholegrain',
    brand: 'Quaker',
    manufacturer: 'PepsiCo / Quaker Oats',
    category: 'Breakfast Cereals',
    country: 'India / Global',
    variant: '100% Wholegrain',
    servingSize: '100g',
    netQuantity: '1000g',
    ingredientsText: '100% Wholegrain Rolled Oats.',
    caloriesKcal: 380,
    proteinG: 13.0,
    fatG: 7.5,
    saturatedFatG: 1.4,
    carbohydratesG: 67.0,
    sugarG: 1.0,
    fiberG: 10.0,
    saltG: 0.02,
    allergens: ['Wheat / Gluten'],
    additives: [],
    source: 'Manufacturer Nutrition Label',
  },
  {
    barcode: '5000159461122',
    productName: 'Snickers Chocolate Bar with Peanuts & Caramel',
    brand: 'Snickers',
    manufacturer: 'Mars Wrigley',
    category: 'Chocolates & Confectionery',
    country: 'UK / Global',
    variant: 'Single Bar',
    servingSize: '100g',
    netQuantity: '48g',
    ingredientsText: 'Sugar, Peanuts (22%), Glucose Syrup, Skimmed Milk Powder, Cocoa Butter, Cocoa Mass, Sunflower Oil, Palm Fat, Lactose, Whey Powder, Milk Fat, Salt, Emulsifier (Soya Lecithin E322), Egg White Powder.',
    caloriesKcal: 484,
    proteinG: 8.6,
    fatG: 23.0,
    saturatedFatG: 8.3,
    carbohydratesG: 60.0,
    sugarG: 51.0,
    fiberG: 2.2,
    saltG: 0.56,
    allergens: ['Peanuts', 'Milk / Dairy', 'Soy', 'Eggs'],
    additives: ['E322'],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8076800195057',
    productName: 'Barilla Spaghetti No. 5 Durum Wheat Pasta',
    brand: 'Barilla',
    manufacturer: 'Barilla G. e R. Fratelli',
    category: 'Noodles & Pasta',
    country: 'Italy / Global',
    variant: 'No. 5',
    servingSize: '100g',
    netQuantity: '500g',
    ingredientsText: 'Durum Wheat Semolina, Water.',
    caloriesKcal: 359,
    proteinG: 12.5,
    fatG: 2.0,
    saturatedFatG: 0.5,
    carbohydratesG: 71.2,
    sugarG: 3.5,
    fiberG: 3.0,
    saltG: 0.01,
    allergens: ['Wheat / Gluten'],
    additives: [],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '0038000199332',
    productName: "Kellogg's Corn Flakes Original",
    brand: "Kellogg's",
    manufacturer: 'Kellanova',
    category: 'Breakfast Cereals',
    country: 'USA / Global',
    variant: 'Original',
    servingSize: '100g',
    netQuantity: '500g',
    ingredientsText: 'Maize (89%), Sugar, Barley Malt Flavouring, Salt, Vitamins (Niacin, B6, B2, B1, Folic Acid, D, B12), Iron.',
    caloriesKcal: 378,
    proteinG: 7.0,
    fatG: 0.9,
    saturatedFatG: 0.2,
    carbohydratesG: 84.0,
    sugarG: 8.0,
    fiberG: 3.0,
    saltG: 1.13,
    allergens: ['Wheat / Gluten'],
    additives: [],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '5411188119098',
    productName: 'Alpro Oat Original Unsweetened Plant Drink',
    brand: 'Alpro',
    manufacturer: 'Danone / Alpro',
    category: 'Milk & Dairy',
    country: 'Europe / UK',
    variant: 'Unsweetened',
    servingSize: '100ml',
    netQuantity: '1000ml',
    ingredientsText: 'Oat Base (Water, Oat 10%), Soluble Corn Fibre, Sunflower Oil, Calcium (Tri-calcium Phosphate), Sea Salt, Stabiliser (Gellan Gum E418), Vitamins (B2, B12, D2).',
    caloriesKcal: 40,
    proteinG: 0.3,
    fatG: 1.5,
    saturatedFatG: 0.2,
    carbohydratesG: 5.5,
    sugarG: 0.0,
    fiberG: 1.5,
    saltG: 0.09,
    allergens: ['Wheat / Gluten'],
    additives: ['E418'],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '0087703013344',
    productName: 'Chobani Nonfat Plain Greek Yogurt',
    brand: 'Chobani',
    manufacturer: 'Chobani LLC',
    category: 'Milk & Dairy',
    country: 'USA',
    variant: 'Nonfat Plain',
    servingSize: '100g',
    netQuantity: '907g',
    ingredientsText: 'Cultured Nonfat Milk, Live and Active Cultures (S. Thermophilus, L. Bulgaricus, L. Acidophilus, Bifidus, L. Casei).',
    caloriesKcal: 59,
    proteinG: 10.0,
    fatG: 0.0,
    saturatedFatG: 0.0,
    carbohydratesG: 3.5,
    sugarG: 2.9,
    fiberG: 0.0,
    saltG: 0.09,
    allergens: ['Milk / Dairy'],
    additives: [],
    source: 'Manufacturer Label & USDA FoodData Central',
  },
  {
    barcode: '0602652171000',
    productName: 'KIND Dark Chocolate Nuts & Sea Salt Bar',
    brand: 'KIND',
    manufacturer: 'KIND Snacks',
    category: 'Protein & Bars',
    country: 'USA / Global',
    variant: 'Dark Chocolate Nuts & Sea Salt',
    servingSize: '100g',
    netQuantity: '40g',
    ingredientsText: 'Almonds, Peanuts, Chicory Root Fiber, Honey, Palm Kernel Oil, Sugar, Glucose Syrup, Rice Flour, Alkalized Cocoa, Sea Salt, Soy Lecithin (E322).',
    caloriesKcal: 450,
    proteinG: 15.0,
    fatG: 37.5,
    saturatedFatG: 8.8,
    carbohydratesG: 40.0,
    sugarG: 12.5,
    fiberG: 17.5,
    saltG: 0.88,
    allergens: ['Tree Nuts', 'Peanuts', 'Soy'],
    additives: ['E322'],
    source: 'Manufacturer Nutrition Label',
  },
  {
    barcode: '0013000006408',
    productName: 'Heinz Tomato Ketchup',
    brand: 'Heinz',
    manufacturer: 'Kraft Heinz',
    category: 'Condiments & Spices',
    country: 'USA / Global',
    variant: 'Classic',
    servingSize: '100g',
    netQuantity: '570g',
    ingredientsText: 'Tomatoes (148g per 100g Ketchup), Spirit Vinegar, Sugar, Salt, Spice and Herb Extracts (contains Celery), Spice.',
    caloriesKcal: 102,
    proteinG: 1.2,
    fatG: 0.1,
    saturatedFatG: 0.0,
    carbohydratesG: 23.2,
    sugarG: 22.8,
    fiberG: 0.6,
    saltG: 1.8,
    allergens: [],
    additives: [],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '3046920029759',
    productName: 'Lindt Excellence 85% Cocoa Dark Chocolate',
    brand: 'Lindt',
    manufacturer: 'Lindt & Sprungli',
    category: 'Chocolates & Confectionery',
    country: 'Switzerland / Global',
    variant: '85% Cocoa',
    servingSize: '100g',
    netQuantity: '100g',
    ingredientsText: 'Cocoa Mass, Fat-Reduced Cocoa Powder, Cocoa Butter, Demerara Sugar, Vanilla.',
    caloriesKcal: 584,
    proteinG: 12.5,
    fatG: 46.0,
    saturatedFatG: 27.0,
    carbohydratesG: 19.0,
    sugarG: 11.0,
    fiberG: 15.0,
    saltG: 0.05,
    allergens: [],
    additives: [],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '5053990156009',
    productName: 'Pringles Original Potato Crisps',
    brand: 'Pringles',
    manufacturer: 'Kellanova',
    category: 'Chips & Snacks',
    country: 'Global / UK',
    variant: 'Original',
    servingSize: '100g',
    netQuantity: '165g',
    ingredientsText: 'Dehydrated Potatoes, Sunflower Oil, Wheat Flour, Corn Flour, Rice Flour, Maltodextrin, Emulsifier (E471), Salt, Colour (Annatto Norbixin E160b).',
    caloriesKcal: 534,
    proteinG: 5.9,
    fatG: 31.0,
    saturatedFatG: 2.9,
    carbohydratesG: 56.0,
    sugarG: 1.4,
    fiberG: 3.5,
    saltG: 1.1,
    allergens: ['Wheat / Gluten'],
    additives: ['E471', 'E160b'],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8901063014015',
    productName: 'Britannia Good Day Cashew Cookies',
    brand: 'Britannia',
    manufacturer: 'Britannia Industries Ltd.',
    category: 'Biscuits & Cookies',
    country: 'India',
    variant: 'Cashew',
    servingSize: '100g',
    netQuantity: '100g',
    ingredientsText: 'Refined Wheat Flour (Maida), Sugar, Edible Vegetable Oil (Palm Oil), Cashew Bits (5%), Butter (2.5%), Invert Sugar Syrup, Milk Solids, Raising Agents (E503, E500), Salt, Emulsifiers (E322, E471, E472e).',
    caloriesKcal: 500,
    proteinG: 6.5,
    fatG: 22.0,
    saturatedFatG: 10.5,
    carbohydratesG: 69.0,
    sugarG: 24.0,
    fiberG: 2.0,
    saltG: 0.7,
    allergens: ['Wheat / Gluten', 'Tree Nuts', 'Milk / Dairy', 'Soy'],
    additives: ['E503', 'E500', 'E322', 'E471', 'E472e'],
    source: 'Manufacturer Nutrition Label (India)',
  },
  {
    barcode: '8904063200075',
    productName: 'Haldiram Aloo Bhujia Crispy Potato Noodles',
    brand: "Haldiram's",
    manufacturer: 'Haldiram Snacks Pvt. Ltd.',
    category: 'Chips & Snacks',
    country: 'India',
    variant: 'Aloo Bhujia',
    servingSize: '100g',
    netQuantity: '200g',
    ingredientsText: 'Potato Flakes (42%), Edible Vegetable Oil (Palmolein), Chickpea Flour (Besan), Moth Bean Flour, Starch, Salt, Red Chilli Powder, Mango Powder, Black Salt, Ginger Powder, Black Pepper, Mint Powder, Acidity Regulator (E330).',
    caloriesKcal: 576,
    proteinG: 9.0,
    fatG: 39.0,
    saturatedFatG: 16.0,
    carbohydratesG: 47.0,
    sugarG: 1.5,
    fiberG: 4.5,
    saltG: 2.2,
    allergens: [],
    additives: ['E330'],
    source: 'Manufacturer Nutrition Label (India)',
  },
  {
    barcode: '8901725113124',
    productName: 'Tropicana 100% Pure Orange Juice',
    brand: 'Tropicana',
    manufacturer: 'PepsiCo',
    category: 'Juices & Beverages',
    country: 'India / Global',
    variant: '100% Pure Pressed',
    servingSize: '100ml',
    netQuantity: '1000ml',
    ingredientsText: '100% Orange Juice (Water, Orange Juice Concentrate). No Added Sugar, No Preservatives.',
    caloriesKcal: 45,
    proteinG: 0.7,
    fatG: 0.1,
    saturatedFatG: 0.0,
    carbohydratesG: 10.4,
    sugarG: 8.8,
    fiberG: 0.2,
    saltG: 0.01,
    allergens: [],
    additives: [],
    source: 'Manufacturer Nutrition Label',
  },
  {
    barcode: '9002490100070',
    productName: 'Red Bull Energy Drink',
    brand: 'Red Bull',
    manufacturer: 'Red Bull GmbH',
    category: 'Juices & Beverages',
    country: 'Austria / Global',
    variant: 'Original 250ml',
    servingSize: '100ml',
    netQuantity: '250ml',
    ingredientsText: 'Water, Sucrose, Glucose, Acid (Citric Acid E330), Carbon Dioxide, Taurine (0.4%), Acidity Regulator (Sodium Carbonates E500, Magnesium Carbonates), Caffeine (0.03%), Vitamins (Niacin, Pantothenic Acid, B6, B12), Colours (Caramel E150a, Riboflavins E101).',
    caloriesKcal: 45,
    proteinG: 0.0,
    fatG: 0.0,
    saturatedFatG: 0.0,
    carbohydratesG: 11.0,
    sugarG: 11.0,
    fiberG: 0.0,
    saltG: 0.1,
    allergens: [],
    additives: ['E330', 'E500', 'E150a', 'E101'],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8901030833519',
    productName: 'Kissan Fresh Tomato Ketchup',
    brand: 'Kissan',
    manufacturer: 'Hindustan Unilever Ltd.',
    category: 'Condiments & Spices',
    country: 'India',
    variant: 'Fresh Tomato',
    servingSize: '100g',
    netQuantity: '500g',
    ingredientsText: 'Water, Tomato Paste (28%), Sugar, Salt, Acidity Regulator (Acetic Acid E260), Thickener (E1422), Onion Powder, Garlic Powder, Spices & Condiments, Preservative (Sodium Benzoate E211).',
    caloriesKcal: 138,
    proteinG: 1.3,
    fatG: 0.2,
    saturatedFatG: 0.0,
    carbohydratesG: 33.0,
    sugarG: 26.0,
    fiberG: 0.8,
    saltG: 2.3,
    allergens: [],
    additives: ['E260', 'E1422', 'E211'],
    source: 'Manufacturer Nutrition Label (India)',
  },
  {
    barcode: '8901425002223',
    productName: 'Saffola Masala Oats Classic Masala',
    brand: 'Saffola',
    manufacturer: 'Marico Ltd.',
    category: 'Breakfast Cereals',
    country: 'India',
    variant: 'Classic Masala',
    servingSize: '100g',
    netQuantity: '500g',
    ingredientsText: 'Rolled Oats (71.5%), Maltodextrin, Salt, Dehydrated Vegetables (Carrots, Onion, Green Peas), Spices & Condiments (Turmeric, Coriander, Cumin, Red Chilli), Sugar, Flavour Enhancers (E627, E631), Rice Bran Oil.',
    caloriesKcal: 368,
    proteinG: 10.5,
    fatG: 6.2,
    saturatedFatG: 1.5,
    carbohydratesG: 67.5,
    sugarG: 4.5,
    fiberG: 8.2,
    saltG: 2.8,
    allergens: ['Wheat / Gluten'],
    additives: ['E627', 'E631'],
    source: 'Manufacturer Nutrition Label (India)',
  },
  {
    barcode: '0016000275287',
    productName: 'Nature Valley Crunchy Oats & Honey Granola Bars',
    brand: 'Nature Valley',
    manufacturer: 'General Mills',
    category: 'Protein & Bars',
    country: 'USA / Global',
    variant: 'Oats & Honey',
    servingSize: '100g',
    netQuantity: '42g',
    ingredientsText: 'Whole Grain Oats (60%), Sugar, Sunflower Oil, Honey (3%), Salt, Molasses, Emulsifier (Sunflower Lecithin E322), Raising Agent (Sodium Bicarbonate E500).',
    caloriesKcal: 465,
    proteinG: 8.8,
    fatG: 17.5,
    saturatedFatG: 2.2,
    carbohydratesG: 67.0,
    sugarG: 26.0,
    fiberG: 6.0,
    saltG: 0.72,
    allergens: ['Wheat / Gluten'],
    additives: ['E322', 'E500'],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '5010029000016',
    productName: 'Weetabix Original Wholegrain Wheat Biscuits',
    brand: 'Weetabix',
    manufacturer: 'Weetabix Ltd.',
    category: 'Breakfast Cereals',
    country: 'UK / Global',
    variant: 'Original',
    servingSize: '100g',
    netQuantity: '430g',
    ingredientsText: 'Wholegrain Wheat (95%), Malted Barley Extract, Sugar, Salt, Niacin, Iron, Riboflavin (B2), Thiamin (B1), Folic Acid.',
    caloriesKcal: 362,
    proteinG: 12.0,
    fatG: 2.0,
    saturatedFatG: 0.6,
    carbohydratesG: 69.0,
    sugarG: 4.2,
    fiberG: 10.0,
    saltG: 0.28,
    allergens: ['Wheat / Gluten'],
    additives: [],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  // --- Daily Indian & Global Biscuits (Vita Marie, Marie Gold, Good Day, 50-50, Oreo, Monaco, Krackjack, Bourbon) ---
  {
    barcode: '8901063014473',
    productName: 'Britannia Vita Marie Gold Biscuits',
    brand: 'Britannia',
    manufacturer: 'Britannia Industries Ltd.',
    category: 'Biscuits & Cookies',
    country: 'India',
    variant: 'Vita Marie Gold',
    servingSize: '100g',
    netQuantity: '250g',
    ingredientsText: 'Refined Wheat Flour (Maida) (73%), Sugar, Refined Palm Oil, Invert Sugar Syrup, Milk Solids, Raising Agents (E503, E500), Iodised Salt, Vitamins & Minerals, Emulsifier (E472e), Dough Conditioner (E223), Colour (E150d).',
    caloriesKcal: 445,
    proteinG: 7.9,
    fatG: 10.6,
    saturatedFatG: 5.1,
    carbohydratesG: 79.5,
    sugarG: 21.2,
    fiberG: 2.2,
    saltG: 0.79,
    allergens: ['Wheat / Gluten', 'Milk / Dairy', 'Sulfites'],
    additives: ['E503', 'E500', 'E472e', 'E223', 'E150d'],
    source: 'Open Food Facts (ODbL-1.0) & Manufacturer Label (India)',
  },
  {
    barcode: '8901063162648',
    productName: 'Britannia Marie Gold Crisp Light Biscuits',
    brand: 'Britannia',
    manufacturer: 'Britannia Industries Ltd.',
    category: 'Biscuits & Cookies',
    country: 'India',
    variant: 'Marie Gold',
    servingSize: '100g',
    netQuantity: '250g',
    ingredientsText: 'Refined Wheat Flour (Maida) (73%), Sugar, Refined Palm Oil, Invert Sugar Syrup, Milk Products, Raising Agents (E503, E500), Iodised Salt, Emulsifier (E472e), Dough Conditioner (E223), Colour (E150d).',
    caloriesKcal: 445,
    proteinG: 7.9,
    fatG: 10.6,
    saturatedFatG: 5.1,
    carbohydratesG: 79.5,
    sugarG: 21.2,
    fiberG: 2.0,
    saltG: 0.79,
    allergens: ['Wheat / Gluten', 'Milk / Dairy', 'Sulfites'],
    additives: ['E503', 'E500', 'E472e', 'E223', 'E150d'],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8901063092884',
    productName: 'Britannia Good Day Butter Cookies',
    brand: 'Britannia',
    manufacturer: 'Britannia Industries Ltd.',
    category: 'Biscuits & Cookies',
    country: 'India',
    variant: 'Butter',
    servingSize: '100g',
    netQuantity: '200g',
    ingredientsText: 'Refined Wheat Flour (Maida), Sugar, Refined Palm Oil, Butter (5%), Milk Solids, Invert Sugar Syrup, Raising Agents (E503, E500), Iodised Salt, Emulsifiers (E322, E471, E472e).',
    caloriesKcal: 505,
    proteinG: 6.4,
    fatG: 22.8,
    saturatedFatG: 11.2,
    carbohydratesG: 68.5,
    sugarG: 24.5,
    fiberG: 1.8,
    saltG: 0.72,
    allergens: ['Wheat / Gluten', 'Milk / Dairy', 'Soy'],
    additives: ['E503', 'E500', 'E322', 'E471', 'E472e'],
    source: 'Open Food Facts (ODbL-1.0) & Manufacturer Label (India)',
  },
  {
    barcode: '8901063093522',
    productName: 'Britannia Good Day Cashew Cookies Pack',
    brand: 'Britannia',
    manufacturer: 'Britannia Industries Ltd.',
    category: 'Biscuits & Cookies',
    country: 'India',
    variant: 'Cashew 200g',
    servingSize: '100g',
    netQuantity: '200g',
    ingredientsText: 'Refined Wheat Flour (Maida), Sugar, Edible Vegetable Oil (Palm Oil), Cashew Bits (5.5%), Butter, Invert Sugar Syrup, Milk Solids, Raising Agents (E503, E500), Salt, Emulsifiers (E322, E471).',
    caloriesKcal: 512,
    proteinG: 6.6,
    fatG: 23.4,
    saturatedFatG: 10.8,
    carbohydratesG: 68.7,
    sugarG: 23.8,
    fiberG: 2.0,
    saltG: 0.7,
    allergens: ['Wheat / Gluten', 'Tree Nuts', 'Milk / Dairy', 'Soy'],
    additives: ['E503', 'E500', 'E322', 'E471'],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8901063016613',
    productName: 'Britannia 50-50 Sweet & Salty Biscuits',
    brand: 'Britannia',
    manufacturer: 'Britannia Industries Ltd.',
    category: 'Biscuits & Cookies',
    country: 'India',
    variant: 'Sweet & Salty',
    servingSize: '100g',
    netQuantity: '150g',
    ingredientsText: 'Refined Wheat Flour (Maida), Edible Vegetable Oil (Palm Oil), Sugar, Invert Sugar Syrup, Iodised Salt (2.1%), Raising Agents (E503, E500), Yeast, Malt Extract, Dough Conditioner (E223), Emulsifier (E471).',
    caloriesKcal: 486,
    proteinG: 7.4,
    fatG: 20.5,
    saturatedFatG: 9.8,
    carbohydratesG: 68.0,
    sugarG: 14.5,
    fiberG: 2.1,
    saltG: 2.1,
    allergens: ['Wheat / Gluten', 'Sulfites'],
    additives: ['E503', 'E500', 'E223', 'E471'],
    source: 'Open Food Facts (ODbL-1.0) & Manufacturer Label (India)',
  },
  {
    barcode: '8901063007826',
    productName: 'Britannia 50-50 Potazos Masti Masala Cracker Crisps',
    brand: 'Britannia',
    manufacturer: 'Britannia Industries Ltd.',
    category: 'Biscuits & Cookies',
    country: 'India',
    variant: 'Potazos',
    servingSize: '100g',
    netQuantity: '71.5g',
    ingredientsText: 'Refined Wheat Flour (Maida), Edible Vegetable Oil (Palmolein), Dehydrated Potato Flakes, Sugar, Seasoning (Spices & Condiments, Iodised Salt, Flavour Enhancers E627, E631), Raising Agents (E500, E503).',
    caloriesKcal: 492,
    proteinG: 7.0,
    fatG: 21.8,
    saturatedFatG: 9.5,
    carbohydratesG: 67.0,
    sugarG: 11.0,
    fiberG: 2.5,
    saltG: 2.2,
    allergens: ['Wheat / Gluten'],
    additives: ['E627', 'E631', 'E500', 'E503'],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8901063017702',
    productName: 'Britannia 50-50 Gol Maal Jeera Biscuits',
    brand: 'Britannia',
    manufacturer: 'Britannia Industries Ltd.',
    category: 'Biscuits & Cookies',
    country: 'India',
    variant: 'Gol Maal',
    servingSize: '100g',
    netQuantity: '75g',
    ingredientsText: 'Refined Wheat Flour (Maida), Edible Vegetable Oil (Palm Oil), Sugar, Cumin Seeds (Jeera), Iodised Salt, Raising Agents (E503, E500), Invert Sugar Syrup, Yeast, Emulsifier (E471).',
    caloriesKcal: 488,
    proteinG: 7.2,
    fatG: 21.0,
    saturatedFatG: 9.6,
    carbohydratesG: 67.5,
    sugarG: 13.0,
    fiberG: 2.3,
    saltG: 2.0,
    allergens: ['Wheat / Gluten'],
    additives: ['E503', 'E500', 'E471'],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '7622300336738',
    productName: 'Oreo Original Chocolate Sandwich Biscuits',
    brand: 'Oreo',
    manufacturer: 'Mondelez International',
    category: 'Biscuits & Cookies',
    country: 'India / Global',
    variant: 'Original Creme',
    servingSize: '100g',
    netQuantity: '120g',
    ingredientsText: 'Refined Wheat Flour (Maida), Sugar, Edible Vegetable Fat (Palm Oil), Cocoa Solids (4.5%), Invert Sugar Syrup, Raising Agents (E500, E503), Iodised Salt, Emulsifier (Soy Lecithin E322), Nature Identical Vanilla Flavour.',
    caloriesKcal: 483,
    proteinG: 4.8,
    fatG: 20.4,
    saturatedFatG: 9.7,
    carbohydratesG: 70.1,
    sugarG: 37.8,
    fiberG: 2.5,
    saltG: 0.9,
    allergens: ['Wheat / Gluten', 'Soy'],
    additives: ['E500', 'E503', 'E322'],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8901063139329',
    productName: 'Britannia Bourbon The Original Chocolate Cream Biscuits',
    brand: 'Britannia',
    manufacturer: 'Britannia Industries Ltd.',
    category: 'Biscuits & Cookies',
    country: 'India',
    variant: 'Bourbon',
    servingSize: '100g',
    netQuantity: '150g',
    ingredientsText: 'Refined Wheat Flour (Maida), Sugar, Edible Vegetable Oil (Palm Oil), Cocoa Solids (4.2%), Invert Sugar Syrup, Raising Agents (E503, E500), Iodised Salt, Emulsifiers (E322, E471), Colour (E150d).',
    caloriesKcal: 488,
    proteinG: 5.5,
    fatG: 20.0,
    saturatedFatG: 10.2,
    carbohydratesG: 71.5,
    sugarG: 36.0,
    fiberG: 2.4,
    saltG: 0.65,
    allergens: ['Wheat / Gluten', 'Soy'],
    additives: ['E503', 'E500', 'E322', 'E471', 'E150d'],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8901719135156',
    productName: 'Parle Monaco Classic Salted Biscuits',
    brand: 'Parle',
    manufacturer: 'Parle Products Pvt. Ltd.',
    category: 'Biscuits & Cookies',
    country: 'India',
    variant: 'Classic Salted',
    servingSize: '100g',
    netQuantity: '200g',
    ingredientsText: 'Wheat Flour (Maida), Edible Vegetable Oils (Palm Oil), Sugar, Iodised Salt (2.3%), Raising Agents (E503, E500), Yeast, Invert Sugar Syrup, Emulsifier (E322, E471), Dough Conditioner (E223).',
    caloriesKcal: 492,
    proteinG: 7.5,
    fatG: 21.5,
    saturatedFatG: 9.9,
    carbohydratesG: 67.2,
    sugarG: 9.8,
    fiberG: 2.2,
    saltG: 2.3,
    allergens: ['Wheat / Gluten', 'Soy', 'Sulfites'],
    additives: ['E503', 'E500', 'E322', 'E471', 'E223'],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8901719135248',
    productName: 'Parle Krackjack Sweet & Salty Crackers',
    brand: 'Parle',
    manufacturer: 'Parle Products Pvt. Ltd.',
    category: 'Biscuits & Cookies',
    country: 'India',
    variant: 'Original',
    servingSize: '100g',
    netQuantity: '200g',
    ingredientsText: 'Wheat Flour (Maida), Edible Vegetable Oils (Palm Oil), Sugar, Invert Sugar Syrup, Salt (2.0%), Raising Agents (E503, E500), Milk Solids, Yeast, Emulsifier (E322), Dough Conditioner (E223).',
    caloriesKcal: 486,
    proteinG: 7.1,
    fatG: 20.4,
    saturatedFatG: 9.5,
    carbohydratesG: 68.5,
    sugarG: 15.6,
    fiberG: 2.0,
    saltG: 2.0,
    allergens: ['Wheat / Gluten', 'Milk / Dairy', 'Soy', 'Sulfites'],
    additives: ['E503', 'E500', 'E322', 'E223'],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8901719121685',
    productName: 'Parle 20-20 Butter Cookies',
    brand: 'Parle',
    manufacturer: 'Parle Products Pvt. Ltd.',
    category: 'Biscuits & Cookies',
    country: 'India',
    variant: 'Butter',
    servingSize: '100g',
    netQuantity: '200g',
    ingredientsText: 'Wheat Flour (Maida), Sugar, Edible Vegetable Oils (Palm Oil), Butter (2.5%), Milk Solids, Raising Agents (E503, E500), Salt, Emulsifiers (E322, E471), Flavouring.',
    caloriesKcal: 495,
    proteinG: 6.8,
    fatG: 21.0,
    saturatedFatG: 10.1,
    carbohydratesG: 69.8,
    sugarG: 24.0,
    fiberG: 1.7,
    saltG: 0.7,
    allergens: ['Wheat / Gluten', 'Milk / Dairy', 'Soy'],
    additives: ['E503', 'E500', 'E322', 'E471'],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  // --- Daily Milk & Dairy Packets (India & Global Cooperatives / Brands) ---
  {
    barcode: '8901262260121',
    productName: 'Amul Taaza Toned Milk Packet',
    brand: 'Amul',
    manufacturer: 'GCMMF Ltd. (Amul)',
    category: 'Milk & Dairy',
    country: 'India',
    variant: 'Toned Milk 3% Fat',
    servingSize: '100ml',
    netQuantity: '500ml',
    ingredientsText: 'Pasteurised Toned Milk (Milk Fat 3.0% min, Milk Solids Not Fat 8.5% min).',
    caloriesKcal: 58,
    proteinG: 3.0,
    fatG: 3.0,
    saturatedFatG: 1.9,
    carbohydratesG: 4.8,
    sugarG: 4.8,
    fiberG: 0,
    saltG: 0.12,
    allergens: ['Milk / Dairy'],
    additives: [],
    source: 'Open Food Facts (ODbL-1.0) & Manufacturer Label (India)',
  },
  {
    barcode: '8901262260107',
    productName: 'Amul Gold Full Cream Milk Packet',
    brand: 'Amul',
    manufacturer: 'GCMMF Ltd. (Amul)',
    category: 'Milk & Dairy',
    country: 'India',
    variant: 'Full Cream 6% Fat',
    servingSize: '100ml',
    netQuantity: '500ml',
    ingredientsText: 'Pasteurised Full Cream Milk (Milk Fat 6.0% min, Milk Solids Not Fat 9.0% min).',
    caloriesKcal: 87,
    proteinG: 3.3,
    fatG: 6.0,
    saturatedFatG: 3.8,
    carbohydratesG: 5.0,
    sugarG: 5.0,
    fiberG: 0,
    saltG: 0.12,
    allergens: ['Milk / Dairy'],
    additives: [],
    source: 'Open Food Facts (ODbL-1.0) & Manufacturer Label (India)',
  },
  {
    barcode: '8901262260954',
    productName: 'Amul Buffalo Milk Rich Full Cream Packet',
    brand: 'Amul',
    manufacturer: 'GCMMF Ltd. (Amul)',
    category: 'Milk & Dairy',
    country: 'India',
    variant: 'Buffalo Milk',
    servingSize: '100ml',
    netQuantity: '500ml',
    ingredientsText: 'Pasteurised Buffalo Milk (Milk Fat 6.5% min, SNF 9.0% min).',
    caloriesKcal: 94,
    proteinG: 3.8,
    fatG: 6.5,
    saturatedFatG: 4.2,
    carbohydratesG: 5.1,
    sugarG: 5.1,
    fiberG: 0,
    saltG: 0.11,
    allergens: ['Milk / Dairy'],
    additives: [],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8901648920120',
    productName: 'Mother Dairy Pasteurised Cow Milk Packet',
    brand: 'Mother Dairy',
    manufacturer: 'Mother Dairy Fruit & Vegetable Pvt. Ltd.',
    category: 'Milk & Dairy',
    country: 'India',
    variant: 'Cow Milk 4% Fat',
    servingSize: '100ml',
    netQuantity: '500ml',
    ingredientsText: 'Pasteurised Fresh Cow Milk (Milk Fat 4.0% min, Milk SNF 8.5% min), Vitamin A & Vitamin D.',
    caloriesKcal: 68,
    proteinG: 3.2,
    fatG: 4.0,
    saturatedFatG: 2.5,
    carbohydratesG: 4.8,
    sugarG: 4.8,
    fiberG: 0,
    saltG: 0.11,
    allergens: ['Milk / Dairy'],
    additives: [],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8904011301601',
    productName: 'Aavin Green Magic Full Cream Milk Packet',
    brand: 'Aavin',
    manufacturer: 'Tamil Nadu Co-op Milk Producers Federation (Aavin)',
    category: 'Milk & Dairy',
    country: 'India',
    variant: 'Full Cream',
    servingSize: '100ml',
    netQuantity: '500ml',
    ingredientsText: 'Pasteurised Full Cream Milk (Milk Fat 6.0%, SNF 9.0%).',
    caloriesKcal: 86,
    proteinG: 3.2,
    fatG: 6.0,
    saturatedFatG: 3.7,
    carbohydratesG: 4.9,
    sugarG: 4.9,
    fiberG: 0,
    saltG: 0.12,
    allergens: ['Milk / Dairy'],
    additives: [],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8904011302837',
    productName: 'Aavin Delite Standardized Milk Packet',
    brand: 'Aavin',
    manufacturer: 'Tamil Nadu Co-op Milk Producers Federation (Aavin)',
    category: 'Milk & Dairy',
    country: 'India',
    variant: 'Delite 3.5% Fat',
    servingSize: '100ml',
    netQuantity: '500ml',
    ingredientsText: 'Pasteurised Homogenised Milk (Milk Fat 3.5%, SNF 8.5%).',
    caloriesKcal: 62,
    proteinG: 3.1,
    fatG: 3.5,
    saturatedFatG: 2.2,
    carbohydratesG: 4.8,
    sugarG: 4.8,
    fiberG: 0,
    saltG: 0.11,
    allergens: ['Milk / Dairy'],
    additives: [],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8901826601209',
    productName: 'Verka Shakti Standardized Milk Packet',
    brand: 'Verka',
    manufacturer: 'MILKFED Punjab (Verka)',
    category: 'Milk & Dairy',
    country: 'India',
    variant: 'Shakti 4.5% Fat',
    servingSize: '100ml',
    netQuantity: '500ml',
    ingredientsText: 'Pasteurised Standardized Milk (Milk Fat 4.5%, Milk Solids Not Fat 8.5%).',
    caloriesKcal: 73,
    proteinG: 3.2,
    fatG: 4.5,
    saturatedFatG: 2.8,
    carbohydratesG: 4.9,
    sugarG: 4.9,
    fiberG: 0,
    saltG: 0.12,
    allergens: ['Milk / Dairy'],
    additives: [],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8906049972433',
    productName: 'Sudha Shakti Standardized Milk Packet',
    brand: 'Sudha',
    manufacturer: 'Bihar State Milk Co-op Federation (COMFED Sudha)',
    category: 'Milk & Dairy',
    country: 'India',
    variant: 'Shakti 4.5% Fat',
    servingSize: '100ml',
    netQuantity: '500ml',
    ingredientsText: 'Pasteurised Standardized Milk (Fat 4.5%, SNF 8.5%).',
    caloriesKcal: 72,
    proteinG: 3.2,
    fatG: 4.5,
    saturatedFatG: 2.8,
    carbohydratesG: 4.8,
    sugarG: 4.8,
    fiberG: 0,
    saltG: 0.12,
    allergens: ['Milk / Dairy'],
    additives: [],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8904057395770',
    productName: 'Arokya Full Cream Fresh Milk Packet',
    brand: 'Arokya',
    manufacturer: 'Hatsun Agro Product Ltd.',
    category: 'Milk & Dairy',
    country: 'India',
    variant: 'Full Cream',
    servingSize: '100ml',
    netQuantity: '500ml',
    ingredientsText: 'Pasteurised Full Cream Cow & Buffalo Milk (Fat 6.0%, SNF 9.0%).',
    caloriesKcal: 86,
    proteinG: 3.3,
    fatG: 6.0,
    saturatedFatG: 3.8,
    carbohydratesG: 4.9,
    sugarG: 4.9,
    fiberG: 0,
    saltG: 0.12,
    allergens: ['Milk / Dairy'],
    additives: [],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8904057396166',
    productName: 'Arokya Toned Milk Packet',
    brand: 'Arokya',
    manufacturer: 'Hatsun Agro Product Ltd.',
    category: 'Milk & Dairy',
    country: 'India',
    variant: 'Toned 3% Fat',
    servingSize: '100ml',
    netQuantity: '500ml',
    ingredientsText: 'Pasteurised Toned Milk (Milk Fat 3.0%, SNF 8.5%).',
    caloriesKcal: 58,
    proteinG: 3.0,
    fatG: 3.0,
    saturatedFatG: 1.9,
    carbohydratesG: 4.8,
    sugarG: 4.8,
    fiberG: 0,
    saltG: 0.11,
    allergens: ['Milk / Dairy'],
    additives: [],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8906009501031',
    productName: 'Chitale Pasteurised Cow Milk Packet',
    brand: 'Chitale Dairy',
    manufacturer: 'Chitale Dairy (B.G. Chitale)',
    category: 'Milk & Dairy',
    country: 'India',
    variant: 'Cow Milk',
    servingSize: '100ml',
    netQuantity: '500ml',
    ingredientsText: 'Pasteurised Whole Cow Milk (Fat 3.5%, SNF 8.5%).',
    caloriesKcal: 63,
    proteinG: 3.1,
    fatG: 3.5,
    saturatedFatG: 2.2,
    carbohydratesG: 4.8,
    sugarG: 4.8,
    fiberG: 0,
    saltG: 0.11,
    allergens: ['Milk / Dairy'],
    additives: [],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8906177761084',
    productName: 'Akshayakalpa Organic High Protein Milk Packet',
    brand: 'Akshayakalpa',
    manufacturer: 'Akshayakalpa Farms & Foods Pvt. Ltd.',
    category: 'Milk & Dairy',
    country: 'India',
    variant: 'Organic High Protein',
    servingSize: '100ml',
    netQuantity: '500ml',
    ingredientsText: 'Certified Organic Pasteurised Cow Milk, Milk Protein Concentrate.',
    caloriesKcal: 68,
    proteinG: 5.0,
    fatG: 3.0,
    saturatedFatG: 1.9,
    carbohydratesG: 5.0,
    sugarG: 5.0,
    fiberG: 0,
    saltG: 0.12,
    allergens: ['Milk / Dairy'],
    additives: [],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8906137050029',
    productName: 'Milma Pasteurised Homogenised Toned Milk Packet',
    brand: 'Milma',
    manufacturer: 'Kerala Co-op Milk Marketing Federation (Milma)',
    category: 'Milk & Dairy',
    country: 'India',
    variant: 'Toned Milk',
    servingSize: '100ml',
    netQuantity: '500ml',
    ingredientsText: 'Pasteurised Homogenised Toned Milk (Milk Fat 3.0%, SNF 8.5%).',
    caloriesKcal: 59,
    proteinG: 3.0,
    fatG: 3.0,
    saturatedFatG: 1.9,
    carbohydratesG: 4.9,
    sugarG: 4.9,
    fiberG: 0,
    saltG: 0.11,
    allergens: ['Milk / Dairy'],
    additives: [],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8906117360353',
    productName: 'Country Delight Farm Fresh Buffalo Milk Packet',
    brand: 'Country Delight',
    manufacturer: 'Country Delight',
    category: 'Milk & Dairy',
    country: 'India',
    variant: 'Buffalo Milk',
    servingSize: '100ml',
    netQuantity: '450ml',
    ingredientsText: '100% Pure Farm Fresh Raw Chilled Buffalo Milk (Milk Fat 6.5%, SNF 9.0%).',
    caloriesKcal: 90,
    proteinG: 3.7,
    fatG: 6.5,
    saturatedFatG: 4.1,
    carbohydratesG: 5.0,
    sugarG: 5.0,
    fiberG: 0,
    saltG: 0.11,
    allergens: ['Milk / Dairy'],
    additives: [],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8906117360360',
    productName: 'Country Delight Farm Fresh Cow Milk Packet',
    brand: 'Country Delight',
    manufacturer: 'Country Delight',
    category: 'Milk & Dairy',
    country: 'India',
    variant: 'Cow Milk',
    servingSize: '100ml',
    netQuantity: '450ml',
    ingredientsText: '100% Pure Pasteurised Fresh Cow Milk (Milk Fat 3.8%, SNF 8.5%).',
    caloriesKcal: 61,
    proteinG: 3.2,
    fatG: 3.8,
    saturatedFatG: 2.3,
    carbohydratesG: 4.7,
    sugarG: 4.7,
    fiberG: 0,
    saltG: 0.11,
    allergens: ['Milk / Dairy'],
    additives: [],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8906117360223',
    productName: 'Country Delight A2 Desi Cow Milk Packet',
    brand: 'Country Delight',
    manufacturer: 'Country Delight',
    category: 'Milk & Dairy',
    country: 'India',
    variant: 'A2 Cow Milk',
    servingSize: '100ml',
    netQuantity: '450ml',
    ingredientsText: '100% Pure A2 Beta-Casein Desi Cow Milk (Milk Fat 4.0%, SNF 8.5%).',
    caloriesKcal: 64,
    proteinG: 3.3,
    fatG: 4.0,
    saturatedFatG: 2.5,
    carbohydratesG: 4.8,
    sugarG: 4.8,
    fiberG: 0,
    saltG: 0.11,
    allergens: ['Milk / Dairy'],
    additives: [],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8908001700184',
    productName: 'Namaste India Pasteurised Full Cream Milk Packet',
    brand: 'Namaste India',
    manufacturer: 'Namaste India Foods Pvt. Ltd.',
    category: 'Milk & Dairy',
    country: 'India',
    variant: 'Full Cream',
    servingSize: '100ml',
    netQuantity: '500ml',
    ingredientsText: 'Pasteurised Full Cream Milk (Milk Fat 6.0%, SNF 9.0%).',
    caloriesKcal: 86,
    proteinG: 3.3,
    fatG: 6.0,
    saturatedFatG: 3.8,
    carbohydratesG: 4.9,
    sugarG: 4.9,
    fiberG: 0,
    saltG: 0.12,
    allergens: ['Milk / Dairy'],
    additives: [],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8904089920490',
    productName: 'Heritage Total Fresh Curd Packet',
    brand: 'Heritage',
    manufacturer: 'Heritage Foods Ltd.',
    category: 'Milk & Dairy',
    country: 'India',
    variant: 'Total Curd',
    servingSize: '100g',
    netQuantity: '400g',
    ingredientsText: 'Pasteurised Toned Milk, Active Lactic Culture.',
    caloriesKcal: 62,
    proteinG: 3.4,
    fatG: 3.1,
    saturatedFatG: 2.0,
    carbohydratesG: 5.0,
    sugarG: 4.5,
    fiberG: 0,
    saltG: 0.13,
    allergens: ['Milk / Dairy'],
    additives: [],
    source: 'Open Food Facts (ODbL-1.0)',
  },
  {
    barcode: '8904083303077',
    productName: 'Milky Mist Farm Fresh Plain Dahi / Curd',
    brand: 'Milky Mist',
    manufacturer: 'Milky Mist Dairy Food Pvt. Ltd.',
    category: 'Milk & Dairy',
    country: 'India',
    variant: 'Plain Curd',
    servingSize: '100g',
    netQuantity: '400g',
    ingredientsText: 'Pasteurised Toned Milk, Milk Solids, Active Probiotic Culture.',
    caloriesKcal: 64,
    proteinG: 3.6,
    fatG: 3.2,
    saturatedFatG: 2.0,
    carbohydratesG: 5.2,
    sugarG: 4.6,
    fiberG: 0,
    saltG: 0.12,
    allergens: ['Milk / Dairy'],
    additives: [],
    source: 'Open Food Facts (ODbL-1.0)',
  },
];

interface OffQuerySpec {
  categoryTag: string;
  countryTag: string;
  countryLabel: string;
  fallbackCategory: FoodCategory;
  pageSize: number;
}

const OFF_QUERIES: OffQuerySpec[] = [
  { categoryTag: 'biscuits-and-cakes', countryTag: 'india', countryLabel: 'India', fallbackCategory: 'Biscuits & Cookies', pageSize: 45 },
  { categoryTag: 'biscuits', countryTag: 'united-kingdom', countryLabel: 'UK', fallbackCategory: 'Biscuits & Cookies', pageSize: 35 },
  { categoryTag: 'chips-and-fries', countryTag: 'united-states', countryLabel: 'USA', fallbackCategory: 'Chips & Snacks', pageSize: 45 },
  { categoryTag: 'salty-snacks', countryTag: 'india', countryLabel: 'India', fallbackCategory: 'Chips & Snacks', pageSize: 40 },
  { categoryTag: 'chocolates', countryTag: 'france', countryLabel: 'France', fallbackCategory: 'Chocolates & Confectionery', pageSize: 40 },
  { categoryTag: 'dairy', countryTag: 'united-states', countryLabel: 'USA', fallbackCategory: 'Milk & Dairy', pageSize: 45 },
  { categoryTag: 'yogurts', countryTag: 'germany', countryLabel: 'Germany', fallbackCategory: 'Milk & Dairy', pageSize: 35 },
  { categoryTag: 'fruit-juices', countryTag: 'united-kingdom', countryLabel: 'UK', fallbackCategory: 'Juices & Beverages', pageSize: 40 },
  { categoryTag: 'sodas', countryTag: 'united-states', countryLabel: 'USA', fallbackCategory: 'Juices & Beverages', pageSize: 35 },
  { categoryTag: 'noodles', countryTag: 'india', countryLabel: 'India', fallbackCategory: 'Noodles & Pasta', pageSize: 35 },
  { categoryTag: 'pastas', countryTag: 'italy', countryLabel: 'Italy', fallbackCategory: 'Noodles & Pasta', pageSize: 35 },
  { categoryTag: 'breakfast-cereals', countryTag: 'united-states', countryLabel: 'USA', fallbackCategory: 'Breakfast Cereals', pageSize: 45 },
  { categoryTag: 'breakfast-cereals', countryTag: 'united-kingdom', countryLabel: 'UK', fallbackCategory: 'Breakfast Cereals', pageSize: 35 },
  { categoryTag: 'spreads', countryTag: 'france', countryLabel: 'France', fallbackCategory: 'Sauces & Spreads', pageSize: 35 },
  { categoryTag: 'cereal-bars', countryTag: 'united-states', countryLabel: 'USA', fallbackCategory: 'Protein & Bars', pageSize: 35 },
  { categoryTag: 'breads', countryTag: 'germany', countryLabel: 'Germany', fallbackCategory: 'Bread & Bakery', pageSize: 35 },
  { categoryTag: 'sauces', countryTag: 'united-states', countryLabel: 'USA', fallbackCategory: 'Condiments & Spices', pageSize: 35 },
  { categoryTag: 'plant-based-foods-and-beverages', countryTag: 'united-arab-emirates', countryLabel: 'UAE', fallbackCategory: 'Pantry Staples', pageSize: 35 },
];

async function fetchOffQuery(spec: OffQuerySpec): Promise<any[]> {
  const url = `https://world.openfoodfacts.org/api/v2/search?categories_tags_en=${encodeURIComponent(
    spec.categoryTag
  )}&countries_tags_en=${encodeURIComponent(
    spec.countryTag
  )}&fields=code,product_name,product_name_en,brands,categories,ingredients_text_en,ingredients_text,nutriments,serving_size,quantity,allergens_tags,additives_tags,image_front_small_url,last_modified_t&page_size=${
    spec.pageSize
  }`;

  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'NutriScan-AI-DatasetPipeline/1.0 (academic-project)',
        },
      });
      if (!res.ok) continue;
      const json: any = await res.json();
      return Array.isArray(json.products) ? json.products : [];
    } catch {
      // retry once
    } finally {
      clearTimeout(timer);
    }
  }
  return [];
}

function mapOffProductToCatalog(p: any, spec: OffQuerySpec): { product: CatalogProduct | null; reason?: string } {
  const rawCode = cleanBarcodeDigits(p?.code || '');
  if (!rawCode || rawCode.length < 8 || rawCode.length > 14) {
    return { product: null, reason: 'invalid_barcode_length' };
  }
  if (!isValidGS1Barcode(rawCode)) {
    return { product: null, reason: 'invalid_gs1_checksum' };
  }

  const productName = String(p.product_name_en || p.product_name || '').trim();
  if (!productName || productName.length < 2) {
    return { product: null, reason: 'missing_name' };
  }

  const nut = p.nutriments || {};
  const kcal =
    nut['energy-kcal_100g'] ??
    nut['energy-kcal'] ??
    (nut['energy-kj_100g'] ? Math.round(Number(nut['energy-kj_100g']) / 4.184) : null);

  const ingredientsText = String(p.ingredients_text_en || p.ingredients_text || '').trim();

  const additives: string[] = Array.isArray(p.additives_tags)
    ? p.additives_tags
        .map((t: string) => String(t).replace(/^en:/i, '').toUpperCase())
        .filter((t: string) => /^E\d+/i.test(t))
    : [];

  const allergens: string[] = Array.isArray(p.allergens_tags)
    ? p.allergens_tags.map((t: string) => String(t).replace(/^en:/i, ''))
    : [];

  const hasAnyNutrition =
    kcal !== null && kcal !== undefined ||
    nut.proteins_100g !== undefined ||
    nut.sugars_100g !== undefined;

  if (!hasAnyNutrition && !ingredientsText) {
    return { product: null, reason: 'insufficient_metadata' };
  }

  const normalized = normalizeCatalogProduct({
    barcode: rawCode,
    productName,
    brand: String(p.brands || '').split(',')[0].trim() || 'Unknown Brand',
    manufacturer: String(p.brands || '').split(',')[0].trim() || 'Unknown Manufacturer',
    category: p.categories ? standardizeCategory(p.categories) : spec.fallbackCategory,
    country: spec.countryLabel,
    variant: '',
    imageUrl: String(p.image_front_small_url || ''),
    ingredientsText,
    nutrition: {
      caloriesKcal: kcal ?? null,
      proteinG: nut.proteins_100g ?? nut.proteins ?? null,
      fatG: nut.fat_100g ?? nut.fat ?? null,
      saturatedFatG: nut['saturated-fat_100g'] ?? nut['saturated-fat'] ?? null,
      carbohydratesG: nut.carbohydrates_100g ?? nut.carbohydrates ?? null,
      sugarG: nut.sugars_100g ?? nut.sugars ?? null,
      fiberG: nut.fiber_100g ?? nut.fiber ?? null,
      saltG: nut.salt_100g ?? nut.salt ?? null,
      sodiumMg: nut.sodium_100g !== undefined ? Number(nut.sodium_100g) * 1000 : null,
    },
    servingSize: String(p.serving_size || '100g'),
    netQuantity: String(p.quantity || ''),
    allergens,
    additives,
    source: 'Open Food Facts (ODbL-1.0)',
    license: 'ODbL-1.0',
    lastUpdated: p.last_modified_t
      ? new Date(Number(p.last_modified_t) * 1000).toISOString().split('T')[0]
      : new Date().toISOString().split('T')[0],
  });

  return { product: normalized };
}

interface SearchAliciousSpec {
  query: string;
  pages: number;
  fallbackCategory?: FoodCategory;
  countryOverride?: string;
}

const SEARCH_ALICIOUS_QUERIES: SearchAliciousSpec[] = [
  // Iconic Biscuits & Cookies (User explicitly requested Vita Marie, Good Day, 50-50, Oreo & daily biscuits)
  { query: 'britannia', pages: 3, fallbackCategory: 'Biscuits & Cookies', countryOverride: 'India' },
  { query: 'britannia vita marie', pages: 1, fallbackCategory: 'Biscuits & Cookies', countryOverride: 'India' },
  { query: 'marie biscuit', pages: 2, fallbackCategory: 'Biscuits & Cookies' },
  { query: 'good day', pages: 2, fallbackCategory: 'Biscuits & Cookies' },
  { query: 'parle', pages: 3, fallbackCategory: 'Biscuits & Cookies', countryOverride: 'India' },
  { query: 'sunfeast', pages: 2, fallbackCategory: 'Biscuits & Cookies', countryOverride: 'India' },
  { query: 'oreo', pages: 8, fallbackCategory: 'Biscuits & Cookies' },
  { query: 'mcvities', pages: 3, fallbackCategory: 'Biscuits & Cookies' },
  { query: 'biscoff', pages: 2, fallbackCategory: 'Biscuits & Cookies' },
  { query: 'biscuit', pages: 22, fallbackCategory: 'Biscuits & Cookies' },
  { query: 'cookies', pages: 16, fallbackCategory: 'Biscuits & Cookies' },

  // 60+ Milk & Dairy Companies (India & Worldwide Milk Packets + Dairy)
  { query: 'amul', pages: 3, fallbackCategory: 'Milk & Dairy', countryOverride: 'India' },
  { query: 'mother dairy', pages: 2, fallbackCategory: 'Milk & Dairy', countryOverride: 'India' },
  { query: 'nandini', pages: 1, fallbackCategory: 'Milk & Dairy', countryOverride: 'India' },
  { query: 'aavin', pages: 1, fallbackCategory: 'Milk & Dairy', countryOverride: 'India' },
  { query: 'milma', pages: 1, fallbackCategory: 'Milk & Dairy', countryOverride: 'India' },
  { query: 'country delight', pages: 1, fallbackCategory: 'Milk & Dairy', countryOverride: 'India' },
  { query: 'heritage', pages: 2, fallbackCategory: 'Milk & Dairy' },
  { query: 'dodla', pages: 1, fallbackCategory: 'Milk & Dairy', countryOverride: 'India' },
  { query: 'arokya', pages: 1, fallbackCategory: 'Milk & Dairy', countryOverride: 'India' },
  { query: 'hatsun', pages: 1, fallbackCategory: 'Milk & Dairy', countryOverride: 'India' },
  { query: 'thirumala', pages: 1, fallbackCategory: 'Milk & Dairy', countryOverride: 'India' },
  { query: 'verka', pages: 1, fallbackCategory: 'Milk & Dairy', countryOverride: 'India' },
  { query: 'saras', pages: 1, fallbackCategory: 'Milk & Dairy', countryOverride: 'India' },
  { query: 'sudha', pages: 1, fallbackCategory: 'Milk & Dairy', countryOverride: 'India' },
  { query: 'gowardhan', pages: 1, fallbackCategory: 'Milk & Dairy', countryOverride: 'India' },
  { query: 'chitale', pages: 1, fallbackCategory: 'Milk & Dairy', countryOverride: 'India' },
  { query: 'akshayakalpa', pages: 1, fallbackCategory: 'Milk & Dairy', countryOverride: 'India' },
  { query: 'milky mist', pages: 2, fallbackCategory: 'Milk & Dairy', countryOverride: 'India' },
  { query: 'epigamia', pages: 1, fallbackCategory: 'Milk & Dairy', countryOverride: 'India' },
  { query: 'almarai', pages: 3, fallbackCategory: 'Milk & Dairy' },
  { query: 'nada milk', pages: 1, fallbackCategory: 'Milk & Dairy' },
  { query: 'al ain milk', pages: 1, fallbackCategory: 'Milk & Dairy' },
  { query: 'arla', pages: 4, fallbackCategory: 'Milk & Dairy' },
  { query: 'fairlife', pages: 2, fallbackCategory: 'Milk & Dairy' },
  { query: 'horizon organic', pages: 2, fallbackCategory: 'Milk & Dairy' },
  { query: 'organic valley', pages: 3, fallbackCategory: 'Milk & Dairy' },
  { query: 'parmalat', pages: 3, fallbackCategory: 'Milk & Dairy' },
  { query: 'lactel', pages: 3, fallbackCategory: 'Milk & Dairy' },
  { query: 'candia', pages: 2, fallbackCategory: 'Milk & Dairy' },
  { query: 'anchor milk', pages: 2, fallbackCategory: 'Milk & Dairy' },
  { query: 'devondale', pages: 2, fallbackCategory: 'Milk & Dairy' },
  { query: 'pauls milk', pages: 1, fallbackCategory: 'Milk & Dairy' },
  { query: 'meiji milk', pages: 2, fallbackCategory: 'Milk & Dairy' },
  { query: 'muller', pages: 3, fallbackCategory: 'Milk & Dairy' },
  { query: 'oatly', pages: 3, fallbackCategory: 'Milk & Dairy' },
  { query: 'alpro', pages: 4, fallbackCategory: 'Milk & Dairy' },
  { query: 'silk milk', pages: 2, fallbackCategory: 'Milk & Dairy' },
  { query: 'danone', pages: 6, fallbackCategory: 'Milk & Dairy' },
  { query: 'chobani', pages: 3, fallbackCategory: 'Milk & Dairy' },
  { query: 'yoplait', pages: 4, fallbackCategory: 'Milk & Dairy' },
  { query: 'fage', pages: 2, fallbackCategory: 'Milk & Dairy' },
  { query: 'president butter', pages: 2, fallbackCategory: 'Milk & Dairy' },
  { query: 'kerrygold', pages: 2, fallbackCategory: 'Milk & Dairy' },
  { query: 'lurpak', pages: 1, fallbackCategory: 'Milk & Dairy' },
  { query: 'bega', pages: 2, fallbackCategory: 'Milk & Dairy' },
  { query: 'stonyfield', pages: 2, fallbackCategory: 'Milk & Dairy' },
  { query: 'califia', pages: 2, fallbackCategory: 'Milk & Dairy' },
  { query: 'tillamook', pages: 3, fallbackCategory: 'Milk & Dairy' },
  { query: 'lactalis', pages: 2, fallbackCategory: 'Milk & Dairy' },
  { query: 'milk', pages: 25, fallbackCategory: 'Milk & Dairy' },
  { query: 'yogurt', pages: 18, fallbackCategory: 'Milk & Dairy' },
  { query: 'cheese', pages: 18, fallbackCategory: 'Milk & Dairy' },
  { query: 'butter', pages: 12, fallbackCategory: 'Milk & Dairy' },
  { query: 'paneer', pages: 2, fallbackCategory: 'Milk & Dairy', countryOverride: 'India' },

  // Daily-Use Packaged Foods Across All Remaining Categories
  { query: 'haldiram', pages: 3, fallbackCategory: 'Chips & Snacks', countryOverride: 'India' },
  { query: 'lays', pages: 5, fallbackCategory: 'Chips & Snacks' },
  { query: 'kurkure', pages: 2, fallbackCategory: 'Chips & Snacks', countryOverride: 'India' },
  { query: 'pringles', pages: 4, fallbackCategory: 'Chips & Snacks' },
  { query: 'doritos', pages: 4, fallbackCategory: 'Chips & Snacks' },
  { query: 'chips', pages: 22, fallbackCategory: 'Chips & Snacks' },
  { query: 'snacks', pages: 20, fallbackCategory: 'Chips & Snacks' },

  { query: 'maggi', pages: 4, fallbackCategory: 'Noodles & Pasta' },
  { query: 'noodles', pages: 16, fallbackCategory: 'Noodles & Pasta' },
  { query: 'pasta', pages: 18, fallbackCategory: 'Noodles & Pasta' },
  { query: 'barilla', pages: 4, fallbackCategory: 'Noodles & Pasta' },

  { query: 'cadbury', pages: 6, fallbackCategory: 'Chocolates & Confectionery' },
  { query: 'kitkat', pages: 3, fallbackCategory: 'Chocolates & Confectionery' },
  { query: 'snickers', pages: 2, fallbackCategory: 'Chocolates & Confectionery' },
  { query: 'lindt', pages: 5, fallbackCategory: 'Chocolates & Confectionery' },
  { query: 'chocolate', pages: 22, fallbackCategory: 'Chocolates & Confectionery' },

  { query: 'coca cola', pages: 4, fallbackCategory: 'Juices & Beverages' },
  { query: 'pepsi', pages: 3, fallbackCategory: 'Juices & Beverages' },
  { query: 'tropicana', pages: 3, fallbackCategory: 'Juices & Beverages' },
  { query: 'juice', pages: 20, fallbackCategory: 'Juices & Beverages' },
  { query: 'soda', pages: 14, fallbackCategory: 'Juices & Beverages' },
  { query: 'tea', pages: 12, fallbackCategory: 'Juices & Beverages' },
  { query: 'coffee', pages: 12, fallbackCategory: 'Juices & Beverages' },

  { query: 'kellogg', pages: 5, fallbackCategory: 'Breakfast Cereals' },
  { query: 'quaker', pages: 4, fallbackCategory: 'Breakfast Cereals' },
  { query: 'cereal', pages: 16, fallbackCategory: 'Breakfast Cereals' },
  { query: 'oats', pages: 12, fallbackCategory: 'Breakfast Cereals' },
  { query: 'granola', pages: 10, fallbackCategory: 'Breakfast Cereals' },

  { query: 'bread', pages: 20, fallbackCategory: 'Bread & Bakery' },
  { query: 'toast', pages: 8, fallbackCategory: 'Bread & Bakery' },
  { query: 'croissant', pages: 8, fallbackCategory: 'Bread & Bakery' },

  { query: 'kissan', pages: 2, fallbackCategory: 'Condiments & Spices', countryOverride: 'India' },
  { query: 'heinz', pages: 5, fallbackCategory: 'Condiments & Spices' },
  { query: 'ketchup', pages: 6, fallbackCategory: 'Condiments & Spices' },
  { query: 'sauce', pages: 16, fallbackCategory: 'Condiments & Spices' },
  { query: 'masala', pages: 4, fallbackCategory: 'Condiments & Spices', countryOverride: 'India' },
  { query: 'spices', pages: 12, fallbackCategory: 'Condiments & Spices' },

  { query: 'nutella', pages: 2, fallbackCategory: 'Sauces & Spreads' },
  { query: 'peanut butter', pages: 10, fallbackCategory: 'Sauces & Spreads' },
  { query: 'jam', pages: 12, fallbackCategory: 'Sauces & Spreads' },
  { query: 'honey', pages: 10, fallbackCategory: 'Sauces & Spreads' },

  { query: 'protein bar', pages: 12, fallbackCategory: 'Protein & Bars' },
  { query: 'granola bar', pages: 8, fallbackCategory: 'Protein & Bars' },
];

async function fetchSearchAliciousPage(query: string, page: number): Promise<any[]> {
  const fields = [
    'code',
    'product_name',
    'product_name_en',
    'brands',
    'categories',
    'countries',
    'ingredients_text',
    'ingredients_text_en',
    'nutriments',
    'serving_size',
    'quantity',
    'allergens_tags',
    'additives_tags',
    'image_front_small_url',
    'last_modified_t',
  ].join(',');

  const url = `https://search.openfoodfacts.org/search?q=${encodeURIComponent(
    query
  )}&page_size=100&page=${page}&sort_by=-unique_scans_n&fields=${fields}`;

  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'NutriScan-AI-DatasetPipeline/3.0 (academic)' },
      });
      if (!res.ok) continue;
      const json: any = await res.json();
      return Array.isArray(json?.hits) ? json.hits : [];
    } catch {
      // retry once
    } finally {
      clearTimeout(timer);
    }
  }
  return [];
}

function cleanTaggedListField(val: unknown): string {
  if (Array.isArray(val)) {
    return val
      .map((s) => String(s).replace(/^[a-z]{2}:/i, '').trim())
      .filter(Boolean)
      .join(', ');
  }
  return String(val || '')
    .replace(/^[a-z]{2}:/i, '')
    .trim();
}

function mapSearchAliciousHit(
  p: any,
  spec: SearchAliciousSpec
): { product: CatalogProduct | null; reason?: string } {
  const rawCode = cleanBarcodeDigits(p?.code || '');
  if (!rawCode || rawCode.length < 8 || rawCode.length > 14) {
    return { product: null, reason: 'invalid_barcode_length' };
  }
  if (!isValidGS1Barcode(rawCode)) {
    return { product: null, reason: 'invalid_gs1_checksum' };
  }

  const productName = String(p.product_name_en || p.product_name || '').trim();
  if (!productName || productName.length < 2 || /^\d+$/.test(productName)) {
    return { product: null, reason: 'missing_name' };
  }

  const nut = p.nutriments || {};
  const parseNum = (v: unknown): number | null => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 && n <= 10000 ? n : null;
  };

  const kcalDirect = parseNum(nut['energy-kcal_100g'] ?? nut['energy-kcal']);
  const kj = parseNum(nut['energy-kj_100g']);
  const kcal = kcalDirect !== null ? kcalDirect : kj !== null ? Math.round(kj / 4.184) : null;
  const proteins = parseNum(nut.proteins_100g ?? nut.proteins);
  const fat = parseNum(nut.fat_100g ?? nut.fat);
  const satFat = parseNum(nut['saturated-fat_100g'] ?? nut['saturated-fat']);
  const carbs = parseNum(nut.carbohydrates_100g ?? nut.carbohydrates);
  const sugars = parseNum(nut.sugars_100g ?? nut.sugars);
  const fiber = parseNum(nut.fiber_100g ?? nut.fiber);
  const salt = parseNum(nut.salt_100g ?? nut.salt);
  const sodiumG = parseNum(nut.sodium_100g);
  const ingredientsText = String(p.ingredients_text_en || p.ingredients_text || '').trim();

  const nutrientCount = [kcal, proteins, fat, carbs, sugars, salt].filter((x) => x !== null).length;
  if (nutrientCount < 2 && !ingredientsText) {
    return { product: null, reason: 'insufficient_metadata' };
  }

  const brandRaw = cleanTaggedListField(p.brands).split(',')[0].trim();
  const brand = brandRaw || 'Unknown Brand';

  const categoriesText = cleanTaggedListField(p.categories);
  const resolvedCategory = categoriesText
    ? standardizeCategory(`${categoriesText} ${productName}`)
    : spec.fallbackCategory || standardizeCategory(productName);

  const countryList = cleanTaggedListField(p.countries)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const countryRaw =
    spec.countryOverride ||
    (countryList.find((c) => /india/i.test(c))
      ? 'India'
      : countryList[0]
          ? countryList[0].charAt(0).toUpperCase() + countryList[0].slice(1)
          : 'International');

  const additives: string[] = Array.isArray(p.additives_tags)
    ? p.additives_tags
        .map((t: string) => String(t).replace(/^[a-z]{2}:/i, '').toUpperCase())
        .filter((t: string) => /^E\d+/i.test(t))
    : [];

  const allergens: string[] = Array.isArray(p.allergens_tags)
    ? p.allergens_tags.map((t: string) => String(t).replace(/^[a-z]{2}:/i, ''))
    : [];

  const modTs = Number(p.last_modified_t);
  const clampedMs =
    Number.isFinite(modTs) && modTs > 1_000_000_000 ? Math.min(Date.now(), modTs * 1000) : Date.now();

  const normalized = normalizeCatalogProduct({
    barcode: rawCode,
    productName: productName.slice(0, 120),
    brand: brand.slice(0, 80),
    manufacturer: brand.slice(0, 80),
    category: resolvedCategory,
    country: countryRaw.slice(0, 40),
    variant: '',
    imageUrl: String(p.image_front_small_url || ''),
    ingredientsText: ingredientsText.slice(0, 800),
    nutrition: {
      caloriesKcal: kcal,
      proteinG: proteins,
      fatG: fat,
      saturatedFatG: satFat,
      carbohydratesG: carbs,
      sugarG: sugars,
      fiberG: fiber,
      saltG: salt,
      sodiumMg: sodiumG !== null ? Math.round(sodiumG * 1000) : null,
    },
    servingSize: String(p.serving_size || '100g').slice(0, 32),
    netQuantity: String(p.quantity || '').slice(0, 32),
    allergens,
    additives,
    source: 'Open Food Facts (ODbL-1.0)',
    license: 'ODbL-1.0',
    lastUpdated: new Date(clampedMs).toISOString().split('T')[0],
  });

  return { product: normalized };
}

async function collectFromSearchAlicious(
  existingCodes: Set<string>,
  rejectedStats: Record<string, number>
): Promise<{ products: CatalogProduct[]; rawFetched: number }> {
  const products: CatalogProduct[] = [];
  let rawFetched = 0;

  const tasks: Array<{ spec: SearchAliciousSpec; page: number }> = [];
  for (const spec of SEARCH_ALICIOUS_QUERIES) {
    for (let page = 1; page <= spec.pages; page++) {
      tasks.push({ spec, page });
    }
  }

  console.log(`[Pipeline] Harvesting daily-use brands & categories via ${tasks.length} Open Food Facts search pages...`);

  for (let i = 0; i < tasks.length; i += 4) {
    const batch = tasks.slice(i, i + 4);
    const results = await Promise.all(
      batch.map((t) => fetchSearchAliciousPage(t.spec.query, t.page))
    );
    results.forEach((hits, idx) => {
      const spec = batch[idx].spec;
      rawFetched += hits.length;
      for (const hit of hits) {
        const { product, reason } = mapSearchAliciousHit(hit, spec);
        if (product) {
          const canonical = cleanBarcodeDigits(product.barcode);
          if (!existingCodes.has(canonical)) {
            existingCodes.add(canonical);
            products.push(product);
          }
        } else if (reason) {
          rejectedStats[reason] = (rejectedStats[reason] || 0) + 1;
        }
      }
    });
    if ((i / 4) % 20 === 0 && i > 0) {
      console.log(`[Pipeline] Search harvest progress: ${i}/${tasks.length} pages -> ${products.length} unique products collected`);
    }
  }

  console.log(`[Pipeline] Search harvest finished: ${products.length} unique daily-use products from ${rawFetched} raw hits.`);
  return { products, rawFetched };
}

async function streamOpenFoodFactsDump(
  existingBarcodes: Set<string>,
  targetAdditional: number,
  initialCategoryCounts: Record<string, number>
): Promise<{
  products: CatalogProduct[];
  rowsScanned: number;
  rejected: Record<string, number>;
}> {
  const { default: zlib } = await import('zlib');
  const { default: readline } = await import('readline');
  const { Readable } = await import('stream');

  const dumpUrl = 'https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz';
  console.log(`[Pipeline] Streaming Open Food Facts ODbL-1.0 archive for ${targetAdditional} additional unique valid products...`);

  const products: CatalogProduct[] = [];
  const seen = new Set<string>(existingBarcodes);
  const rejected: Record<string, number> = {
    invalid_barcode: 0,
    duplicate: 0,
    missing_name: 0,
    insufficient_metadata: 0,
  };
  let rowsScanned = 0;

  const controller = new AbortController();
  const res = await fetch(dumpUrl, {
    signal: controller.signal,
    headers: { 'User-Agent': 'NutriScan-AI-DatasetPipeline/2.0 (academic-project)' },
  });

  if (!res.ok || !res.body) {
    console.warn(`[Pipeline] Dump fetch returned HTTP ${res.status}; skipping bulk stream.`);
    return { products, rowsScanned, rejected };
  }

  const nodeStream = Readable.fromWeb(res.body as any);
  const gunzip = zlib.createGunzip();
  const rl = readline.createInterface({
    input: nodeStream.pipe(gunzip),
    crlfDelay: Infinity,
  });

  let colIdx: Record<string, number> | null = null;
  const parseNum = (val: string | undefined): number | null => {
    if (!val) return null;
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 && n <= 10000 ? n : null;
  };

  try {
    for await (const line of rl) {
      if (!colIdx) {
        const headers = line.split('\t');
        colIdx = {};
        headers.forEach((h, i) => {
          colIdx![h.trim()] = i;
        });
        continue;
      }

      rowsScanned++;
      const cols = line.split('\t');
      const rawCode = cleanBarcodeDigits(cols[colIdx['code']] || '');
      if (!rawCode || rawCode.length < 8 || rawCode.length > 14 || !isValidGS1Barcode(rawCode)) {
        rejected.invalid_barcode++;
        continue;
      }
      if (seen.has(rawCode)) {
        rejected.duplicate++;
        continue;
      }

      const productName = String(cols[colIdx['product_name']] || '').trim();
      if (!productName || productName.length < 2 || /^\d+$/.test(productName)) {
        rejected.missing_name++;
        continue;
      }

      const kcalDirect = parseNum(cols[colIdx['energy-kcal_100g']]);
      const kj = parseNum(cols[colIdx['energy-kj_100g']]);
      const kcal = kcalDirect !== null ? kcalDirect : kj !== null ? Math.round(kj / 4.184) : null;
      const proteins = parseNum(cols[colIdx['proteins_100g']]);
      const fat = parseNum(cols[colIdx['fat_100g']]);
      const satFat = parseNum(cols[colIdx['saturated-fat_100g']]);
      const carbs = parseNum(cols[colIdx['carbohydrates_100g']]);
      const sugars = parseNum(cols[colIdx['sugars_100g']]);
      const fiber = parseNum(cols[colIdx['fiber_100g']]);
      const salt = parseNum(cols[colIdx['salt_100g']]);
      const sodiumG = parseNum(cols[colIdx['sodium_100g']]);
      const ingredientsText = String(cols[colIdx['ingredients_text']] || '').trim();

      const nutrientCount = [kcal, proteins, fat, carbs, sugars, salt].filter((x) => x !== null).length;
      if (nutrientCount < 3 && !ingredientsText) {
        rejected.insufficient_metadata++;
        continue;
      }

      const brand =
        String(cols[colIdx['brands']] || '')
          .split(',')[0]
          .trim() || 'Unknown Brand';

      const categoriesRaw = String(cols[colIdx['categories_en']] || cols[colIdx['categories']] || '');
      const countryRaw =
        String(cols[colIdx['countries_en']] || cols[colIdx['countries']] || 'USA')
          .split(',')[0]
          .replace(/^en:/i, '')
          .trim() || 'International';

      const additivesRaw = String(cols[colIdx['additives_tags']] || '');
      const additives = additivesRaw
        ? additivesRaw
            .split(',')
            .map((t) => t.replace(/^en:/i, '').trim().toUpperCase())
            .filter((t) => /^E\d+/i.test(t))
        : [];

      const allergensRaw = String(cols[colIdx['allergens_en']] || cols[colIdx['allergens']] || '');
      const allergens = allergensRaw
        ? allergensRaw
            .split(',')
            .map((t) => t.replace(/^en:/i, '').trim())
            .filter(Boolean)
        : [];

      const modTs = Number(cols[colIdx['last_modified_t']]);
      const clampedMs =
        Number.isFinite(modTs) && modTs > 1_000_000_000 ? Math.min(Date.now(), modTs * 1000) : Date.now();
      const resolvedCat = standardizeCategory(`${categoriesRaw} ${productName}`);

      // Keep category distribution balanced (avoid filling the whole catalog with generic Pantry Staples)
      const currentCatCount = initialCategoryCounts[resolvedCat] || 0;
      const categoryCap = resolvedCat === 'Pantry Staples' ? 5000 : 12000;
      if (currentCatCount >= categoryCap) {
        continue;
      }

      const normalized = normalizeCatalogProduct({
        barcode: rawCode,
        productName: productName.slice(0, 120),
        brand: brand.slice(0, 80),
        manufacturer:
          String(cols[colIdx['manufacturing_places']] || '')
            .split(',')[0]
            .trim() || brand.slice(0, 80),
        category: resolvedCat,
        country: countryRaw.slice(0, 40),
        variant: '',
        imageUrl: String(cols[colIdx['image_small_url']] || ''),
        ingredientsText: ingredientsText.slice(0, 800),
        nutrition: {
          caloriesKcal: kcal,
          proteinG: proteins,
          fatG: fat,
          saturatedFatG: satFat,
          carbohydratesG: carbs,
          sugarG: sugars,
          fiberG: fiber,
          saltG: salt,
          sodiumMg: sodiumG !== null ? Math.round(sodiumG * 1000) : null,
        },
        servingSize: String(cols[colIdx['serving_size']] || '100g').slice(0, 32),
        netQuantity: String(cols[colIdx['quantity']] || '').slice(0, 32),
        allergens,
        additives,
        source: 'Open Food Facts (ODbL-1.0)',
        license: 'ODbL-1.0',
        lastUpdated: new Date(clampedMs).toISOString().split('T')[0],
      });

      seen.add(rawCode);
      initialCategoryCounts[resolvedCat] = currentCatCount + 1;
      products.push(normalized);

      if (products.length % 5000 === 0) {
        console.log(`[Pipeline] Collected ${products.length} streamed products (scanned ${rowsScanned} rows)...`);
      }
      if (products.length >= targetAdditional) {
        break;
      }
    }
  } catch (err: any) {
    if (err?.name !== 'AbortError') {
      console.warn('[Pipeline] Stream interrupted cleanly at', products.length, 'products:', err?.message);
    }
  } finally {
    rl.close();
    controller.abort();
    nodeStream.destroy();
    gunzip.destroy();
  }

  return { products, rowsScanned, rejected };
}

async function main() {
  const TARGET_CATALOG_SIZE = 50200;
  console.log(`[Pipeline] Starting NutriScan-AI packaged-food catalog build (target >= ${TARGET_CATALOG_SIZE} products)...`);

  const collected: CatalogProduct[] = [];
  const existingCodes = new Set<string>();
  const rejectedStats: Record<string, number> = {
    invalid_barcode_length: 0,
    invalid_gs1_checksum: 0,
    missing_name: 0,
    insufficient_metadata: 0,
  };

  // 1. Add curated verified benchmark + daily Indian biscuit & milk packet records
  for (const seed of CURATED_VERIFIED_PRODUCTS) {
    if (!isValidGS1Barcode(seed.barcode)) continue;
    const normalized = normalizeCatalogProduct({
      barcode: seed.barcode,
      productName: seed.productName,
      brand: seed.brand,
      manufacturer: seed.manufacturer,
      category: seed.category,
      country: seed.country,
      variant: seed.variant,
      servingSize: seed.servingSize,
      netQuantity: seed.netQuantity,
      ingredientsText: seed.ingredientsText,
      nutrition: {
        caloriesKcal: seed.caloriesKcal,
        proteinG: seed.proteinG,
        fatG: seed.fatG,
        saturatedFatG: seed.saturatedFatG,
        carbohydratesG: seed.carbohydratesG,
        sugarG: seed.sugarG,
        fiberG: seed.fiberG,
        saltG: seed.saltG,
      },
      allergens: seed.allergens || [],
      additives: seed.additives || [],
      source: seed.source || 'Curated Verified Dataset',
      license: 'ODbL-1.0 / Manufacturer Label',
      verificationStatus: 'verified',
    });
    const code = cleanBarcodeDigits(normalized.barcode);
    if (!existingCodes.has(code)) {
      existingCodes.add(code);
      collected.push(normalized);
    }
  }

  // 2. Harvest popular daily-use products, biscuits, & 60+ milk/dairy brands via Open Food Facts Search API
  const searchRes = await collectFromSearchAlicious(existingCodes, rejectedStats);
  collected.push(...searchRes.products);

  // 3. Preserve/fetch any existing OFF API v2 regional queries if needed
  let rawOffFetched = searchRes.rawFetched;
  for (let i = 0; i < OFF_QUERIES.length; i += 4) {
    const batch = OFF_QUERIES.slice(i, i + 4);
    const batchResults = await Promise.all(batch.map((spec) => fetchOffQuery(spec)));
    batchResults.forEach((products, idx) => {
      const spec = batch[idx];
      rawOffFetched += products.length;
      for (const p of products) {
        const { product, reason } = mapOffProductToCatalog(p, spec);
        if (product) {
          const code = cleanBarcodeDigits(product.barcode);
          if (!existingCodes.has(code)) {
            existingCodes.add(code);
            collected.push(product);
          }
        } else if (reason) {
          rejectedStats[reason] = (rejectedStats[reason] || 0) + 1;
        }
      }
    });
  }

  // 4. Stream Open Food Facts ODbL-1.0 bulk TSV archive until we exceed 50,000 unique clean products
  const categoryCounts: Record<string, number> = {};
  for (const item of collected) {
    categoryCounts[item.category] = (categoryCounts[item.category] || 0) + 1;
  }

  const remainingNeeded = Math.max(0, TARGET_CATALOG_SIZE - collected.length);
  let streamedRows = 0;
  if (remainingNeeded > 0) {
    const dumpRes = await streamOpenFoodFactsDump(existingCodes, remainingNeeded, categoryCounts);
    streamedRows = dumpRes.rowsScanned;
    collected.push(...dumpRes.products);
    rejectedStats.invalid_gs1_checksum += dumpRes.rejected.invalid_barcode;
    rejectedStats.missing_name += dumpRes.rejected.missing_name;
    rejectedStats.insufficient_metadata += dumpRes.rejected.insufficient_metadata;
  }

  // 5. Deduplicate & sort by dataQualityScore desc
  const { deduplicated, duplicatesRemoved } = deduplicateCatalogProducts(collected);
  deduplicated.sort((a, b) => b.dataQualityScore - a.dataQualityScore);

  // 6. Compute category, country & dairy-brand statistics
  const byCategory: Record<string, number> = {};
  const byCountry: Record<string, number> = {};
  const dairyBrands = new Set<string>();
  let verifiedCount = 0;
  let totalQuality = 0;

  for (const item of deduplicated) {
    byCategory[item.category] = (byCategory[item.category] || 0) + 1;
    byCountry[item.country] = (byCountry[item.country] || 0) + 1;
    if (item.category === 'Milk & Dairy' && item.brand && item.brand !== 'Unknown Brand') {
      dairyBrands.add(item.brand.toLowerCase());
    }
    if (item.verificationStatus === 'verified') verifiedCount++;
    totalQuality += item.dataQualityScore;
  }

  const outDir = path.join(process.cwd(), 'public', 'data');
  const shardsDir = path.join(outDir, 'shards');
  fs.rmSync(shardsDir, { recursive: true, force: true });
  fs.mkdirSync(shardsDir, { recursive: true });

  // Split into 2,500-item shards (~2.4 MB each) so Workbox & IndexedDB handle 50,000+ products reliably
  const SHARD_SIZE = 2500;
  const shardPaths: string[] = [];
  for (let offset = 0, sIdx = 0; offset < deduplicated.length; offset += SHARD_SIZE, sIdx++) {
    const slice = deduplicated.slice(offset, offset + SHARD_SIZE);
    const relPath = `/data/shards/catalog-${sIdx}.json`;
    fs.writeFileSync(path.join(shardsDir, `catalog-${sIdx}.json`), JSON.stringify(slice), 'utf8');
    shardPaths.push(relPath);
  }

  const catalogVersion = '2026.12.3';
  const manifest = {
    version: catalogVersion,
    generatedAt: new Date().toISOString(),
    totalProducts: deduplicated.length,
    verifiedProducts: verifiedCount,
    distinctDairyBrands: dairyBrands.size,
    averageQualityScore: Math.round(totalQuality / Math.max(1, deduplicated.length)),
    shards: shardPaths,
    categories: byCategory,
    countries: byCountry,
    sources: [
      {
        name: 'Open Food Facts (ODbL-1.0 Search-a-licious & Bulk Archive)',
        license: 'Open Database License (ODbL-1.0)',
        url: 'https://world.openfoodfacts.org/',
        attribution: 'Product data sourced from Open Food Facts contributors under ODbL-1.0.',
      },
      {
        name: 'Verified Manufacturer Labels',
        license: 'Factual Nutrition Facts',
        attribution: 'Standardized benchmark product labels verified for accuracy.',
      },
    ],
  };

  fs.writeFileSync(
    path.join(outDir, 'products-catalog.json'),
    JSON.stringify(deduplicated),
    'utf8'
  );
  fs.writeFileSync(
    path.join(outDir, 'catalog-manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf8'
  );

  const docsDir = path.join(process.cwd(), 'docs');
  fs.mkdirSync(docsDir, { recursive: true });
  const pipelineReport = {
    generatedAt: manifest.generatedAt,
    catalogVersion,
    curatedSeedCount: CURATED_VERIFIED_PRODUCTS.length,
    rawOpenFoodFactsFetched: rawOffFetched,
    bulkArchiveRowsScanned: streamedRows,
    rejectedDuringCleaning: rejectedStats,
    duplicatesRemoved,
    finalCatalogSize: deduplicated.length,
    shardCount: shardPaths.length,
    verifiedProducts: verifiedCount,
    distinctDairyBrands: dairyBrands.size,
    averageQualityScore: manifest.averageQualityScore,
    categoryDistribution: byCategory,
    countryCount: Object.keys(byCountry).length,
    topCountries: Object.entries(byCountry)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20),
  };
  fs.writeFileSync(
    path.join(docsDir, 'DATASET_PIPELINE_REPORT.json'),
    JSON.stringify(pipelineReport, null, 2),
    'utf8'
  );

  console.log('[Pipeline] Catalog build complete:', JSON.stringify(pipelineReport, null, 2));
}

main().catch((err) => {
  console.error('[Pipeline] Failed:', err);
  process.exit(1);
});
