import { Capacitor } from '@capacitor/core';
import { prepareLabel,logoLine } from './ocrImage';
import { readRegions, type LabelLine } from './lineReader';
import { ProductNutrition } from '../types';
import { isValidGS1Barcode, parseIngredientsList } from '../utils/catalogUtils';

export interface ParsedOCRLabel {
  rawText: string;
  detectedBarcode: string | null;
  servingSize: string | null;
  nutrition: ProductNutrition;
  ingredients: string[];
  ingredientsText: string;
  keywords: string[];
  extractedNutrientCount: number;
}

function matchNumberAfter(text: string, regex: RegExp): number | null {
  const m = text.match(regex);
  if (!m || !m[1]) return null;
  const val = parseFloat(m[1].replace(',', '.'));
  return Number.isFinite(val) && val >= 0 ? Math.round(val * 100) / 100 : null;
}

/**
 * Deterministic parser for printed packaged-food nutrition facts and ingredient lists
 * extracted via offline OCR (Tesseract.js). Never invents missing fields.
 */
export function parseNutritionAndIngredientsFromOCR(rawText: string): ParsedOCRLabel {
  const normalized = String(rawText || '')
    .replace(/\r/g, '\n')
    .replace(/[|]/g, ' ')
    .replace(/\u00a0/g, ' ');

  const lower = normalized.toLowerCase();

  // 1. Detect valid GS1 barcode digits printed on label
  let detectedBarcode: string | null = null;
  const digitRuns = normalized.match(/\b\d{8,14}\b/g) || [];
  for (const run of digitRuns) {
    if (isValidGS1Barcode(run)) {
      detectedBarcode = run;
      break;
    }
  }

  // 2. Serving size
  let servingSize: string | null = null;
  const servingMatch = normalized.match(/serving\s*size\s*[:\-]?\s*([^\n]{2,30})/i) ||
    normalized.match(/per\s*(100\s*g|100\s*ml|\d+\s*g|\d+\s*ml)/i);
  if (servingMatch && servingMatch[1]) {
    servingSize = servingMatch[1].trim().slice(0, 32);
  }

  // 3. Nutrition values
  let caloriesKcal =
    matchNumberAfter(lower, /(?:calories|energy)\s*[:\-]?\s*(\d{1,4}(?:[.,]\d+)?)\s*kcal/i);
  if (caloriesKcal === null) {
    const kj = matchNumberAfter(lower, /(?:calories|energy)\s*[:\-]?\s*(\d{2,4}(?:[.,]\d+)?)\s*kj/i);
    if (kj !== null) caloriesKcal = Math.round(kj / 4.184);
  }
  if (caloriesKcal === null) {
    caloriesKcal = matchNumberAfter(lower, /calories\s*[:\-]?\s*(\d{1,4}(?:[.,]\d+)?)/i);
  }

  const proteinG = matchNumberAfter(lower, /protein[s]?\s*[:\-]?\s*(\d{1,3}(?:[.,]\d+)?)\s*g?/i);
  const fatG = matchNumberAfter(lower, /(?:total\s*fat|fat)\s*[:\-]?\s*(\d{1,3}(?:[.,]\d+)?)\s*g?/i);
  const saturatedFatG = matchNumberAfter(lower, /(?:saturated\s*fat|saturates)\s*[:\-]?\s*(\d{1,3}(?:[.,]\d+)?)\s*g?/i);
  const carbohydratesG = matchNumberAfter(lower, /(?:total\s*carbohydrate[s]?|carbohydrates?)\s*[:\-]?\s*(\d{1,3}(?:[.,]\d+)?)\s*g?/i);
  const sugarG = matchNumberAfter(lower, /(?:total\s*sugars?|of\s*which\s*sugars?|sugars?)\s*[:\-]?\s*(\d{1,3}(?:[.,]\d+)?)\s*g?/i);
  const fiberG = matchNumberAfter(lower, /(?:dietary\s*fib(?:er|re)|fib(?:er|re))\s*[:\-]?\s*(\d{1,3}(?:[.,]\d+)?)\s*g?/i);

  let saltG = matchNumberAfter(lower, /\bsalt\s*[:\-]?\s*(\d{1,2}(?:[.,]\d+)?)\s*g?/i);
  const sodiumMg = matchNumberAfter(lower, /\bsodium\s*[:\-]?\s*(\d{1,4}(?:[.,]\d+)?)\s*(?:mg)?/i);
  if (saltG === null && sodiumMg !== null) {
    saltG = Math.round((sodiumMg * 2.5) / 10) / 100;
  }

  const nutrition: ProductNutrition = {
    caloriesKcal,
    proteinG,
    fatG,
    saturatedFatG,
    carbohydratesG,
    sugarG,
    fiberG,
    saltG,
    sodiumMg: sodiumMg ?? (saltG !== null ? Math.round(saltG * 400) : null),
  };

  const extractedNutrientCount = [
    caloriesKcal,
    proteinG,
    fatG,
    saturatedFatG,
    carbohydratesG,
    sugarG,
    fiberG,
    saltG,
  ].filter((v) => v !== null).length;

  // 4. Ingredients block extraction
  let ingredientsText = '';
  const ingMatch = normalized.match(/ingredients?\s*[:\-]\s*([\s\S]{5,800})/i);
  if (ingMatch && ingMatch[1]) {
    ingredientsText = ingMatch[1]
      .split(/\n(?:nutrition|allergen|storage|manufactured|best\s*before|net\s*w)/i)[0]
      .replace(/\n+/g, ' ')
      .trim();
  }
  const ingredients = parseIngredientsList(ingredientsText);

  // 5. Keyword tokens for catalog matching
  const stop = new Set([
    'nutrition', 'facts', 'ingredients', 'serving', 'size', 'calories', 'energy',
    'protein', 'carbohydrate', 'carbohydrates', 'sugars', 'total', 'fat', 'saturated',
    'sodium', 'salt', 'fiber', 'fibre', 'contains', 'manufactured', 'packed',
  ]);
  // Logos often mix letter O with zero, or space out individual letters.
  const labels = lower.replace(/\b(?:[a-z0]\s+){3,}[a-z0]\b/g, s => s.replace(/\s/g, ''))
    .replace(/\b[a-z0]{3,20}\b/g, s => /[a-z]/.test(s) ? s.replace(/0/g, 'o') : s);
  const words = labels.match(/[a-z]{3,20}/g) || [];
  const keywords = Array.from(new Set(words.filter((w) => !stop.has(w)))).slice(0, 30);

  return {
    rawText: normalized,
    detectedBarcode,
    servingSize,
    nutrition,
    ingredients,
    ingredientsText,
    keywords,
    extractedNutrientCount,
  };
}

export async function runOfflineOCR(imageDataUrl: string, signal?: AbortSignal): Promise<{
  lines?: LabelLine[];
  text: string;
  confidence: number;
  parsed: ParsedOCRLabel;
}> {
  const { createWorker, PSM } = await import('tesseract.js');
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const hasOrigin = origin.startsWith('http');

  const workerOptions = hasOrigin
    ? {
        workerPath: `${origin}/tesseract/worker.min.js`,
        workerBlobURL: false,
        corePath: `${origin}/tesseract/tesseract-core-lstm.wasm.js`,
        langPath: `${origin}/tesseract`,
        // Android's asset merger expands .gz files and drops the suffix.
        gzip: Capacitor.getPlatform() !== 'android',
      }
    : undefined;

  signal?.throwIfAborted();
  const ctx=await prepareLabel(imageDataUrl);
  signal?.throwIfAborted();
  try {
    const lines=await readRegions(ctx.canvas,signal);
    const text=lines.map(l=>l.text).join('\n');
    if (lines.length && usefulRead(text)) {
      const reliable=lines.filter(l=>l.confidence>=75).map(l=>l.text).join('\n');
      const parsed=parseNutritionAndIngredientsFromOCR(reliable);
      return {text,lines,parsed,confidence:Math.round(lines.reduce((sum,l)=>sum+l.confidence,0)/lines.length)};
    }
  }catch(error){
    console.warn('Line recognition unavailable, using Tesseract',error);
  }
  signal?.throwIfAborted();
  const worker = await createWorker('eng', 1, workerOptions);
  const stop = () => { void worker.terminate().catch(()=>{}); };
  signal?.addEventListener('abort',stop,{once:true});
  try {
    if(signal?.aborted) { stop(); signal.throwIfAborted(); }
    const reads:{text:string;confidence:number}[]=[];
    async function read(input:HTMLCanvasElement,mode:typeof PSM[keyof typeof PSM]){
      await worker.setParameters({tessedit_pageseg_mode:mode});
      const logo=mode===PSM.SINGLE_LINE;
      const {data}=await worker.recognize(input,{},{blocks:true});
      const text=logo ? data.text.trim() : (data.blocks||[]).flatMap(b=>b.paragraphs.flatMap(p=>p.lines))
        .map(l=>l.words.filter(w=>w.confidence>=55).map(w=>w.text).join(' ')).filter(Boolean).join('\n');
      if (usefulRead(text)) reads.push({text,confidence:data.confidence});
    }
    await read(ctx.canvas,PSM.AUTO);
    if(!reads.length || reads[0].confidence<65 || reads[0].text.length<50){
      const line=logoLine(ctx);
      if(line) {
        await worker.setParameters({tessedit_char_whitelist:'ABCDEFGHIJKLMNOPQRSTUVWXYZ'});
        await read(line,PSM.SINGLE_LINE);
        await worker.setParameters({tessedit_char_whitelist:''});
      }
      ctx.filter='grayscale(1) contrast(155%)';
      ctx.drawImage(ctx.canvas,0,0);
      await read(ctx.canvas,PSM.SPARSE_TEXT);
    }
    const {text,confidence}=combineReads(reads);
    // Keep nutrient values and their confidence from one pass.
    const best = reads.filter(r=>r.confidence>=25).map(r=>({...r,parsed:parseNutritionAndIngredientsFromOCR(r.text)}))
      .sort((a,b)=>Number(!!b.parsed.detectedBarcode)-Number(!!a.parsed.detectedBarcode) ||
        b.parsed.extractedNutrientCount-a.parsed.extractedNutrientCount || b.confidence-a.confidence)[0];
    const parsed=best?.parsed || parseNutritionAndIngredientsFromOCR('');
    parsed.keywords=parseNutritionAndIngredientsFromOCR(text).keywords;
    return { text, confidence:best?.confidence ?? confidence, parsed };
  } finally {
    signal?.removeEventListener('abort',stop);
    if(!signal?.aborted) await worker.terminate();
  }
}

export function usefulRead(text:string){
  return /[a-z]{3,}|\d{4,}|\d+\s*(?:mg|kg|kcal|ml)\b/i.test(text);
}

export function combineReads(reads:{text:string;confidence:number}[]){
  const lines=new Map<string,string>();
  let confidence=0;
  for(const read of reads.filter(r=>usefulRead(r.text)).sort((a,b)=>b.confidence-a.confidence)){
    if(read.confidence<25)continue;
    for(const line of read.text.split(/\n/)){
      const key=line.toLowerCase().replace(/\W/g,'');
      if(!lines.has(key)&&(usefulRead(line)||(/\d/.test(line)&&read.text.length>50)))lines.set(key,line.trim());
    }
    confidence=Math.max(confidence,read.confidence);
  }
  return {text:[...lines.values()].join('\n'),confidence:lines.size?confidence:0};
}
