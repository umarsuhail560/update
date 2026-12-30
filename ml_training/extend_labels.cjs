// Fit word-category likelihoods on labeled packages. Use the second database
// only for document frequency because it has no reliable category labels.
const fs=require('node:fs');
const packageCategory=require('../src/utils/packageCategory.js').default;
const {DatabaseSync}=require('node:sqlite');
const db=new DatabaseSync('android/app/src/main/assets/products.db',{readOnly:true});
const products=require('../public/data/catalog-manifest.json').shards.flatMap(s=>require('../public'+s))
  .filter(p=>p.id!=='prod_7622210449283');
const categories=[...new Set(products.map(p=>packageCategory(p.productName,p.category)))];
const patterns=require("./package_patterns.cjs");
function tokens(name,brand){
  const words=(name+' '+brand).toLowerCase().match(/[\p{L}]{3,25}/gu)||[];
  return new Set([...words,...words.slice(1).map((w,i)=>words[i]+' '+w)]);
}

const seenNames=new Set(products.map(p=>p.productName.toLowerCase().trim()));
const seenCodes=new Set(products.map(p=>p.barcode.padStart(14,'0')));
const external=[];
const frequencies=new Map();
let documents=0;
function count(words){
  documents++;
  for(const w of words) frequencies.set(w,(frequencies.get(w)||0)+1);
}
for(const row of db.prepare('SELECT title,brand,code,country FROM products').iterate()){
  count(tokens(row.title,row.brand));
  const name=row.title.toLowerCase().trim();
  if(!['GB','US'].includes(row.country)||seenCodes.has(row.code)||seenNames.has(name))continue;
  if(/trail mix|electrolytes|mix\b|flavou?red|seasoned|sandwich filling|soup|meal deal|sea salt|squash|powdered|coated|scented|with |style|dressing|chips? ahoy/i.test(name))continue;
  const hits=patterns.flatMap((pattern,i)=>pattern.test(name)?[i]:[]);
  if(hits.length!==1)continue;
  seenNames.add(name);
  external.push({productName:row.title,brand:row.brand,category:categories[hits[0]]});
}
for(const p of products)count(tokens(p.productName,p.brand));
function fit(rows){
 const terms=new Map(),totals=categories.map(()=>0);
 for(const p of rows){
   const words=tokens(p.productName,p.brand),i=categories.indexOf(packageCategory(p.productName,p.category));
   totals[i]++;
   for(const word of words){
     if(!terms.has(word)) terms.set(word,categories.map(()=>0));
     terms.get(word)[i]++;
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

 return {documents,labeled:rows.length,categories,weights};
}
const split=p=>require('node:crypto').createHash('sha256').update(p.productName.toLowerCase().trim()).digest().readUInt32LE(0)%5;
const train=products.filter(split),test=products.filter(p=>!split(p));
function evaluate(model,backup){
 let accepted=0,correct=0;
 for(const p of test){
    const scores=categories.map(()=>0);
    for(const word of tokens(p.productName,p.brand)){
      model.weights[word]?.forEach((n,i)=>scores[i]+=n);
    }
    const best=Math.max(...scores),total=scores.reduce((a,b)=>a+b,0);
    if(best<250||best<total*.55){
      if(!backup)continue;
      scores.fill(0);
      for(const word of tokens(p.productName,p.brand)){
        backup.weights[word]?.forEach((n,i)=>scores[i]+=n);
      }
      const next=Math.max(...scores);
      if(next<350||next<scores.reduce((a,b)=>a+b,0)*.75)continue;
      accepted++;
      if(categories[scores.indexOf(next)]===packageCategory(p.productName,p.category))correct++;
      continue;
    }
    accepted++;
    if(categories[scores.indexOf(best)]===packageCategory(p.productName,p.category))correct++;
 }
 return {accepted,correct};
}
const original=fit(train),expanded=fit(train.concat(external)),backup=fit(external);
const before=evaluate(original),after=evaluate(expanded),fallback=evaluate(original,backup);
const report={train:train.length,test:test.length,extra:external.length,before,after,fallback};
console.log(report);
fs.writeFileSync('ml_training/text-evaluation.json',JSON.stringify(report,null,2));
fs.writeFileSync('.tools/extra-labelWeights.json',JSON.stringify(backup));
