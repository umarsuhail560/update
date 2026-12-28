const fs=require('node:fs');
const isOreo=p=>/\boreo\b/i.test(p.brand+' '+p.productName);
const biscuit=p=>isOreo(p) && !/milka|cornetto|frosting|ice cream|cadbury dairy|bar\b|spread|yogurt|philadelphia|cake|milkshake|cereal|brownie|mousse|chocolate block|easter|donut|doughnut/i.test(p.productName);
exports.select=(pool,rows)=>{
  const positives=pool.filter(biscuit).sort((a,b)=>Number(/india/i.test(b.country))-Number(/india/i.test(a.country))).slice(0,300);
  const negatives=pool.filter(x=>!isOreo(x)&&/biscuit|cookie|cracker|wafer/i.test(x.productName)).slice(0,140);
  return [...new Map([...rows,...[...positives,...negatives].map(x=>[x.barcode,x.imageUrl])].map(row=>[row[1],row])).values()];
};
exports.train=(samples,catalog)=>{
  const products=new Map(catalog.map(p=>[p.barcode,p]));
  const data=samples.filter(s=>products.has(s.barcode)).map(s=>{
    const p=products.get(s.barcode);
    return {...s,y:biscuit(p)?1:-1,holdout:Number(s.barcode.slice(-3))%5===0};
  }).filter(s=>s.y===1||!isOreo(products.get(s.barcode)));
  const fit=data.filter(s=>!s.holdout), test=data.filter(s=>s.holdout);
  const positive=fit.filter(x=>x.y===1).length;
  if(positive<100) throw Error('insufficient wrappers');
  const w=new Float64Array(fit[0].vector.length);
  let bias=0;
  function predict(x){
    let z=bias;
    for(let j=0;j<w.length;j++) z+=w[j]*x[j]/4096;
    return z;
  }
  // L2 regularized binary logistic regression on frozen image embeddings.
  for(let epoch=0;epoch<350;epoch++){
    const grad=new Float64Array(w.length);
    let db=0;
    for(const {vector,y} of fit){
      const d=y/(1+Math.exp(y*predict(vector)))/(y>0?positive:fit.length-positive);
      db+=d;
      for(let j=0;j<w.length;j++) grad[j]+=d*vector[j]/4096;
    }
    bias+=db;
    for(let j=0;j<w.length;j++) w[j]+=10*(grad[j]-0.0007*w[j]);
  }
  const report=test.map(s=>({code:s.barcode,score:predict(s.vector),positive:s.y===1}));
  fs.writeFileSync('.tools/oreo-validation.json',JSON.stringify(report));
  console.log('fit',positive,fit.length-positive,'held out',test.length);
  for(const t of [0,0.5,1,1.5,2,2.5]) console.log(t,report.filter(x=>x.positive&&x.score>=t).length,report.filter(x=>!x.positive&&x.score>=t).length,report.filter(x=>x.positive).length);
  fs.writeFileSync('src/ml/oreoWeights.json',JSON.stringify({bias,weights:Array.from(w,x=>+x.toFixed(6))}));
  fs.writeFileSync('ml_training/package_sources.json',JSON.stringify(fit.map(s=>s.url)));
};
