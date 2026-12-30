import {expect,test} from 'vitest';
import {matchCatalogProductsByVisualAndText as rank,upsertCatalogProduct,lookupProductByBarcodeOffline} from '../db/localFoodDb';
import {FOOD_CATEGORIES,standardizeCategory} from '../utils/catalogUtils';

test('all category selections survive catalog normalization',()=>{
  for(const category of FOOD_CATEGORIES)expect(standardizeCategory(category)).toBe(category);
});

test('category alone never supplies product identity', async()=>{
  for(const category of FOOD_CATEGORIES){
    expect(await rank([],category,6,category)).toEqual([]);
  }
});

test('rank ambiguous label text before limiting results, retain alternatives and exact barcode',async()=>{
  const brand='Northmill';
  await upsertCatalogProduct({barcode:'012345678905',brand,productName:'Northmill plain biscuits',category:'Biscuits & Cookies'},true);
  await upsertCatalogProduct({barcode:'3017620422003',brand,productName:'Fresh whole milk',category:'Milk & Dairy'},true);
  const words=['northmill','plain','biscuits'];
  expect((await rank(words,null,1))[0].product.category).toBe('Biscuits & Cookies');
  expect((await rank(words,'Milk & Dairy',1,'Milk & Dairy'))[0].product.category).toBe('Milk & Dairy');
  expect((await rank(words,'Sauces & Spreads',1,'Sauces & Spreads'))[0].product.category).toBe('Biscuits & Cookies');
  expect((await lookupProductByBarcodeOffline('012345678905'))?.category).toBe('Biscuits & Cookies');
});
test('break capped category scores using the flavor printed on the label',async()=>{
  const category='Biscuits & Cookies';
  const brand='Hilltop';
  await upsertCatalogProduct({barcode:'8901233027555',brand,productName:'Hilltop sandwich cookies vanilla',category},false);
  await upsertCatalogProduct({barcode:'7622202015366',brand,productName:'Hilltop sandwich cookies strawberry',category},false);
  const results=await rank(['hilltop','sandwich','cookies','strawberry'],category,2,category);
  expect(results[0].product.productName).toContain('strawberry');
});
