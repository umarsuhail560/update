export type GradeType = 'A+' | 'A' | 'B' | 'C' | 'D' | 'E';
export type RiskLevelType = 'Very Healthy' | 'Healthy' | 'Moderate' | 'Unhealthy' | 'Avoid Frequently';
export type ScanMode = 'photo' | 'upload' | 'barcode';

export type FoodCategory =
  | 'Biscuits & Cookies'
  | 'Chips & Snacks'
  | 'Chocolates & Confectionery'
  | 'Ice Cream & Frozen Desserts'
  | 'Milk & Dairy'
  | 'Juices & Beverages'
  | 'Noodles & Pasta'
  | 'Breakfast Cereals'
  | 'Sauces & Spreads'
  | 'Protein & Bars'
  | 'Bread & Bakery'
  | 'Condiments & Spices'
  | 'Pantry Staples';

export interface ProductNutrition {
  caloriesKcal: number | null;
  proteinG: number | null;
  fatG: number | null;
  saturatedFatG: number | null;
  carbohydratesG: number | null;
  sugarG: number | null;
  fiberG: number | null;
  saltG: number | null;
  sodiumMg: number | null;
}

export interface CatalogProduct {
  id: string;
  barcode: string;
  barcodeAliases: string[];
  productName: string;
  brand: string;
  manufacturer: string;
  category: FoodCategory;
  country: string;
  variant: string;
  imageUrl: string;
  ingredients: string[];
  ingredientsText: string;
  nutrition: ProductNutrition;
  servingSize: string;
  netQuantity: string;
  allergens: string[];
  additives: string[];
  dietaryTags: string[];
  source: string;
  license: string;
  verificationStatus: 'verified' | 'community' | 'user_submitted' | 'partial';
  dataQualityScore: number;
  missingFields: string[];
  lastUpdated: string;
}

export interface HealthScoreBreakdown {
  score: number;
  grade: GradeType;
  riskLevel: RiskLevelType;
  baseScore: number;
  negativePoints: {
    sugar: number;
    saturatedFat: number;
    sodium: number;
    calories: number;
    total: number;
  };
  positivePoints: {
    protein: number;
    fiber: number;
    wholeFoodBonus: number;
    total: number;
  };
  additivePenalty: {
    count: number;
    penalty: number;
    flaggedAdditives: string[];
  };
  completeness: {
    percent: number;
    missingFields: string[];
    insufficientData: boolean;
  };
  explanation: string[];
  formulaVersion: string;
}

export interface AnalyzedIngredientEntry {
  name: string;
  role: string;
  riskTier: 'safe' | 'moderate_caution' | 'high_concern' | 'unclassified';
  note: string;
  isAdditive: boolean;
  eNumber?: string;
}

export interface PersonalAllergyAlert {
  allergen: string;
  matchedIn: string;
  source: 'confirmed_allergen' | 'ingredient_text';
}

export interface IngredientAnalysisReport {
  analyzedIngredients: AnalyzedIngredientEntry[];
  confirmedAllergens: string[];
  personalAllergyAlerts: PersonalAllergyAlert[];
  potentialIngredientConcerns: string[];
  nutritionalConcerns: string[];
  generalWarnings: string[];
  missingInfoNotices: string[];
  dietarySummary: string[];
}

export interface MLPredictionSummary {
  predictedCategory: FoodCategory | null;
  categoryConfidence: number;
  topCategories: Array<{ category: FoodCategory; confidence: number }>;
  exactMatchConfidence: number;
  matchedProductId?: string;
  ocrUsed: boolean;
  ocrConfidence?: number;
  inferenceTimeMs: number;
  modelUsed: string;
  honestNote: string;
}

export interface PopulationSuitability {
  forChildren: boolean;
  childrenNotes: string;
  forDiabetics: boolean;
  diabeticNotes: string;
  forPregnant: boolean;
  pregnantNotes: string;
  forElderly: boolean;
  elderlyNotes: string;
  forGym: boolean;
  gymNotes: string;
}

export interface FoodAlternative {
  name: string;
  reason: string;
}

export interface FoodScan {
  id?: string;
  userId: string;
  productName: string;
  brand: string;
  barcode?: string;
  category?: FoodCategory | string;
  country?: string;
  healthScore: number;
  grade: GradeType;
  riskLevel: RiskLevelType;
  calories: string;
  protein: string;
  fat: string;
  saturatedFat?: string;
  sugar: string;
  salt: string;
  fiber: string;
  carbohydrates: string;
  servingSize: string;
  netQuantity?: string;
  ingredients: string[];
  artificialColors: string[];
  preservatives: string[];
  artificialSweeteners: string[];
  additives: string[];
  allergens: string[];
  suitability: PopulationSuitability;
  goodPoints: string[];
  badPoints: string[];
  warnings: string[];
  benefits: string[];
  dailyAdvice: string;
  alternatives: FoodAlternative[];
  summary: string;
  imageUrl?: string;
  createdAt: string;
  isFavorite: boolean;
  dataSource?: string;
  verificationStatus?: string;
  analysisSource?: 'local_database' | 'offline_ocr' | 'offline_ml' | 'cloud_ai' | 'user_submitted';
  scoreBreakdown?: HealthScoreBreakdown;
  ingredientReport?: IngredientAnalysisReport;
  mlPrediction?: MLPredictionSummary;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  iconName: string;
  unlocked: boolean;
  unlockedAt?: string;
}

export interface UserProfile {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
  totalScans: number;
  healthyScansCount: number;
  unhealthyScansCount: number;
  dietaryPreferences?: string[];
  allergyPreferences?: string[];
  achievements?: Achievement[];
  createdAt: string;
}

export interface FeedbackItem {
  id: string;
  senderUid: string;
  senderName: string;
  senderEmail: string;
  senderType: 'google' | 'email' | 'guest';
  message: string;
  status: 'pending' | 'replied';
  adminReply: string | null;
  repliedAt: string | null;
  createdAt: string;
}

export interface RegisteredAccountSummary {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string | null;
  provider: 'google' | 'email' | 'unknown';
  totalScans: number;
  healthyScansCount: number;
  unhealthyScansCount: number;
  createdAt: string;
  lastActiveAt: string;
}
