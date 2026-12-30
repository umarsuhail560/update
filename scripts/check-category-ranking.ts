// Catalog text only. This measures ranking with known categories, not photo accuracy.
import packageCategory from '../src/utils/packageCategory.js';
import {readFileSync} from 'node:fs';
import {identityTokens,matchCatalogProductsByVisualAndText as rank,upsertCatalogProduct} from '../src/db/localFoodDb';
import {FOOD_CATEGORIES} from '../src/utils/catalogUtils';
async function main(){
 const read=(name:string)=>JSON.parse(readFileSync(name,'utf8'));
 const products=read('public/data/catalog-manifest.json').shards.flatMap((file:string)=>read('public'+file));
 const examples=new Map();
 const partial=process.argv.includes('--partial');
 const skipped=new Map<string,number>();
 for(const p of products){
   const tokens=identityTokens((p.brand+' '+p.productName).toLowerCase().split(/[^a-z]+/));
   if(tokens.length<3||!p.brand||p.brand==='Unknown Brand')continue;
   p.category=packageCategory(p.productName,p.category);
   if(partial){
     const count=skipped.get(p.category)||0;
     skipped.set(p.category,count+1);
     if(count<15)continue;
     tokens.splice(Math.floor(tokens.length/2),1);
   }
   const list=examples.get(p.category)||[];
   if(list.length>=15)continue;
   const item=await upsertCatalogProduct(p,false);
   if(item.category!==p.category)continue;
   list.push({item,tokens});examples.set(p.category,list);
 }
 let tested=0,categoryMisses=0,first=0,unassisted=0,withHintTopSix=0,withoutHintTopSix=0;
 for(const cat of FOOD_CATEGORIES){
   const rows=examples.get(cat);
   if(!rows?.length)throw Error(cat);
   for(const {item,tokens} of rows){
     const result=await rank(tokens,cat,6,cat);
     const baseline=await rank(tokens,null,6);
     unassisted+=Number(baseline[0]?.product.barcode===item.barcode);
     withHintTopSix+=Number(result.some(m=>m.product.barcode===item.barcode));
     withoutHintTopSix+=Number(baseline.some(m=>m.product.barcode===item.barcode));
     if(result[0]?.product.category!==cat)categoryMisses++;
     first+=Number(result[0]?.product.barcode===item.barcode);tested++;
   }
 }
 console.log({partial,categoryMisses,tested,first,unassisted,withHintTopSix,withoutHintTopSix,categories:examples.size});
}
main();
