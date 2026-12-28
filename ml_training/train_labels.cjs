// Fit word-category likelihoods on labeled packages. Use the second database
// only for document frequency because it has no reliable category labels.
const fs=require('node:fs');
const packageCategory=require('../src/utils/packageCategory.js').default;
const {DatabaseSync}=require('node:sqlite');
const db=new DatabaseSync('android/app/src/main/assets/products.db',{readOnly:true});
const products=require('../public/data/catalog-manifest.json').shards.flatMap(s=>require('../public'+s))
  .filter(p=>p.id!=='prod_7622210449283');
const categories=[...new Set(products.map(p=>packageCategory(p.productName,p.category)))];
const frequencies=new Map(), terms=new Map(), totals=categories.map(()=>0);
function tokens(name,brand){
  const words=(name+' '+brand).toLowerCase().match(/[\p{L}]{3,25}/gu)||[];
  return new Set([...words,...words.slice(1).map((w,i)=>words[i]+' '+w)]);
}
let documents=0;
function count(words){
  documents++;
  for(const w of words) frequencies.set(w,(frequencies.get(w)||0)+1);
}
for(const row of db.prepare('SELECT title,brand FROM products').iterate()) count(tokens(row.title,row.brand));
for(const p of products){
  const words=tokens(p.productName,p.brand), i=categories.indexOf(packageCategory(p.productName,p.category));
  count(words);
  totals[i]++;
  for(const w of words){
    if(!terms.has(w)) terms.set(w,categories.map(()=>0));
    terms.get(w)[i]++;
  }
}
const weights=Object.create(null);
for(const [word,counts] of terms){
  const observations=counts.reduce((a,b)=>a+b,0);
  if(observations<3) continue;
  const likelihood=counts.map((n,i)=>(n+0.1)/Math.sqrt(totals[i]+1));
  const sum=likelihood.reduce((a,b)=>a+b,0);
  const idf=Math.log(documents/frequencies.get(word));
  weights[word]=likelihood.map(x=>Math.round(100*idf*x/sum));
}
console.log(documents,products.length,Object.keys(weights).length);
fs.writeFileSync('src/ml/labelWeights.json',JSON.stringify({documents,labeled:products.length,categories,weights}));
