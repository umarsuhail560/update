import { DatabaseSync } from 'node:sqlite';
import { expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import coverage from '../data/catalogCoverage.json';
import { fetchUserScans, saveScanToFirestore, toggleFavoriteScan, deleteScanFromFirestore } from '../services/scanService';
import { searchProductsOffline, upsertCatalogProduct } from '../db/localFoodDb';
import type { FoodScan } from '../types';

test('Android catalog contains unique products, full-word search and exact barcode lookup',()=>{
  const db=new DatabaseSync('android/app/src/main/assets/products.db',{readOnly:true});
  try {
    const count=Object.values(coverage.counts).reduce((a,b)=>a+b,0);
    expect(db.prepare('SELECT count(distinct code) n FROM products').get()?.n).toBe(count);
    const sql='SELECT p.* FROM names JOIN products p ON names.rowid=p.rowid WHERE names MATCH ? ORDER BY (lower(p.title)=?) DESC,(lower(p.brand)=?) DESC,length(p.title),p.code LIMIT 80';
    const find=db.prepare(sql);
    const rows=find.all('"oreo" "chocolate"','oreo chocolate','oreo chocolate');
    expect(rows.length).toBeGreaterThan(0);
    for(const item of rows){
      const text=item.title+' '+item.brand;
      expect(text).toMatch(/\boreo\b/i);
      expect(text).toMatch(/\bchocolate\b/i);
    }
    expect(find.all('"oreo" "zzznosuchproduct"','','')).toHaveLength(0);
    expect(db.prepare('SELECT * FROM products WHERE code=?').get(rows[0].code)).toEqual(rows[0]);
  } finally {db.close()}
},30000);

test('guest history persists through reload, supports favorites and deletion, and cannot access a signed-in user',async()=>{
  const storage=new Map<string,string>();
  vi.stubGlobal('localStorage',{getItem:(k:string)=>storage.get(k),setItem:(k:string,v:string)=>storage.set(k,v)});
  try {
    const scan=await saveScanToFirestore({productName:'Oats'} as FoodScan,'guest');
    await toggleFavoriteScan(scan.id!,true,'guest');
    vi.resetModules();
    const reload=await import('../services/scanService');
    expect((await reload.fetchUserScans('guest'))[0].isFavorite).toBe(true);
    await expect(fetchUserScans('different-user')).rejects.toThrow();
    await deleteScanFromFirestore(scan.id!,'guest');
    expect(await reload.fetchUserScans('guest')).toEqual([]);
  } finally {vi.unstubAllGlobals()}
});

test('unmatched brand and product combinations do not return partial or ingredient matches',async()=>{
  const sample=JSON.parse(readFileSync('public/data/shards/catalog-0.json','utf8'))[0];
  await upsertCatalogProduct(sample,false);
  expect(await searchProductsOffline('Nutella missingword')).toHaveLength(0);
  expect(await searchProductsOffline('palm oil')).toHaveLength(0);
  expect((await searchProductsOffline('Ferrero Nutella'))[0].barcode).toBe(sample.barcode);
});
