// Fit a regularized linear category head on the on-device MobileNet embeddings.
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const category=require('../src/utils/packageCategory.js').default;
const products=new Map(require('../public/data/catalog-manifest.json').shards.flatMap(s=>require('../public'+s))
  .map(p=>[p.barcode,p]));
const categories=require('../src/ml/labelWeights.json').categories;
const review=require('./label_review.cjs');
const corrections=[];
const seen=new Set(), rows=[];
const source=fs.readFileSync('.tools/package-features.jsonl','utf8').split('\n');
source.pop(); // the last record may still be writing
for(const line of source){
  const {barcode,vector}=JSON.parse(line);
  const p=products.get(barcode);
  if(!p || barcode==='7622210449283' || vector.length!==256) continue;
  const key=createHash('sha256').update(vector.join(',')).digest('hex');
  if(seen.has(key)) continue;
  seen.add(key);
  const y=categories.indexOf(category(p.productName,p.category));
  if(y<0) continue;
  rows.push({barcode,x:Float64Array.from(vector,v=>v/4096),y,test:parseInt(key.slice(0,6),16)%5===0});
}
if(rows.length<1000) throw Error('insufficient feature data');
const n=256,k=categories.length;
if(process.argv.includes('--export')){
  if(process.argv.includes('--review')){
    for(const row of rows){
      if(row.test) continue;
      const title=products.get(row.barcode).productName;
      const before=categories[row.y], after=review(title,before);
      if(before===after) continue;
      if(!categories.includes(after)) throw Error(after);
      corrections.push({barcode:row.barcode,title,before,after});
      row.y=categories.indexOf(after);
    }
    fs.writeFileSync('.tools/review.json',JSON.stringify(corrections));
    console.log('Training labels changed:',corrections.length);
  }
  const data=new Float32Array(rows.length*(n+2));
  rows.forEach(({x,y,test},i)=>data.set([...x,y,Number(test)],i*(n+2)));
  fs.writeFileSync('.tools/category-training.bin',data);
  fs.writeFileSync('.tools/training-codes.json',JSON.stringify(rows.map(r=>r.barcode)));
  process.exit(0);
}
function fit(data){
  const a=Array.from({length:n},()=>new Float64Array(n+k));
  for(const {x,y} of data){
    for(let i=0;i<n;i++){
      if(!x[i]) continue;
      const row=a[i];
      for(let j=0;j<=i;j++) row[j]+=x[i]*x[j];
      row[n+y]+=x[i];
    }
  }
  for(let i=0;i<n;i++){
    a[i][i]+=1;
    for(let j=0;j<i;j++) a[j][i]=a[i][j];
  }
  for(let i=0;i<n;i++){
    const pivot=a[i][i];
    for(let j=i;j<n+k;j++)a[i][j]/=pivot;
    for(let r=0;r<n;r++){
      if(i===r)continue;
      const f=a[r][i];
      for(let j=i;j<n+k;j++) a[r][j]-=f*a[i][j];
    }
  }
  return categories.map((_,c)=>a.map(row=>+row[n+c].toFixed(6)));
}
const train=rows.filter(x=>!x.test),test=rows.filter(x=>x.test);
const head=fit(train);
let hits=0,confident=0,correct=0;
for(const {x,y} of test){
  const [first,second]=head.map((w,i)=>({i,v:w.reduce((a,b,j)=>a+b*x[j],0)})).sort((a,b)=>b.v-a.v);
  if(first.i===y) hits++;
  if(first.v>=.38 && first.v-second.v>=.15){
    confident++;
    if(first.i===y) correct++;
  }
}
const report={total:rows.length,train:train.length,test:test.length,hits,confident,correct,
  categories:categories.map((name,i)=>[name,rows.filter(r=>r.y===i).length])};
console.log(JSON.stringify(report));
fs.writeFileSync('ml_training/catalog-evaluation.json',JSON.stringify(report,null,2));
// Refit after validation. Quantize each example relative to its maximum.
fs.writeFileSync('src/ml/visualCategories.json',JSON.stringify({categories,weights:fit(rows)}));
const batch=8000, chunks=[];
for(let start=0;start<rows.length;start+=batch){
  const slice=rows.slice(start,start+batch), bytes=Buffer.alloc(slice.length*n);
  slice.forEach(({x},i)=>{
    const scale=255/Math.max(...x);
    for(let j=0;j<n;j++) bytes[i*n+j]=Math.round(x[j]*scale);
  });
  const file='package-vectors-'+chunks.length+'.bin';
  fs.writeFileSync('public/models/'+file,bytes);
  chunks.push({file,codes:slice.map(x=>x.barcode)});
}
fs.writeFileSync('public/models/vector-index.json',JSON.stringify({chunks,source:'Open Food Facts contributors CC BY-SA 3.0'}));
