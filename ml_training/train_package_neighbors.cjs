// Run from repo root with jpeg-js available on NODE_PATH. Images stay local.
const tf = require('@tensorflow/tfjs'), jpeg = require('jpeg-js'), fs = require('node:fs');
const catalog = require('../public/data/catalog-manifest.json').shards.flatMap(s=>require('../public'+s));
const dir = 'public/models/mobilenet/';
const config = require('../public/models/mobilenet/model.json');
const images = '.tools/package-photos';
fs.mkdirSync(images,{recursive:true});
async function main(){
  if(process.env.USE_WASM){
    require('@tensorflow/tfjs-backend-wasm');
    await tf.setBackend('wasm');
  }
  const weights = Buffer.concat(config.weightsManifest.flatMap(g=>g.paths.map(p=>fs.readFileSync(dir+p))));
  const model = await tf.loadLayersModel(tf.io.fromMemory({
    modelTopology:config.modelTopology,weightSpecs:config.weightsManifest.flatMap(g=>g.weights),
    weightData:weights.buffer.slice(weights.byteOffset,weights.byteOffset+weights.length)
  }));
  const features = tf.model({inputs:model.inputs, outputs:model.getLayer('global_average_pooling2d_1').output});
  const rows = [
    ...['de.436','fi.255','it.322','ro.231','sv.283'].map(id=>['7622300336738','https://images.openfoodfacts.org/images/products/762/230/033/6738/front_'+id+'.400.jpg']),
    ['7622300336738','https://images.openfoodfacts.org/images/products/762/230/033/6738/front_en.407.400.jpg'],
    ['3017620422003','https://images.openfoodfacts.org/images/products/301/762/042/2003/front_en.879.400.jpg']
  ];
  const counts = new Map(), brands=new Map();
  const priority=x=> /amul|maggi|parle|britannia|nestl|cadbury|kellogg|lays|lay's|pepsi|coca.cola|heinz|kissan|tata|quaker|oreo|kitkat|pringles|snickers|nutella|horlicks|haldiram|sunfeast|doritos|kinder|nescaf/i.test(x.brand+' '+x.productName)?2:/india/i.test(x.country)?1:0;
  const pool=catalog.filter(x=>x.imageUrl?.startsWith('https://images.openfoodfacts.org/') && x.barcode!=='7622300336738');
  if(process.env.FULL_CATALOG==='1'){
    const target='.tools/package-features.jsonl';
    const done=new Set(fs.existsSync(target)?fs.readFileSync(target,'utf8').trim().split('\n').filter(Boolean).map(l=>JSON.parse(l).barcode):[]);
    const pending=pool.filter(p=>!done.has(p.barcode));
    const priorityCache=new Map(pending.map(p=>[p,fs.existsSync(images+'/'+p.barcode+'-'+p.imageUrl.split('/').pop())?3:priority(p)]));
    pending.sort((a,b)=>priorityCache.get(b)-priorityCache.get(a)||Number(a.barcode.slice(-5))-Number(b.barcode.slice(-5)));
    let stopped=false,errors=0,consecutive=0;
    async function processNext(){
      while(pending.length&&!stopped){
        const {barcode,imageUrl:url}=pending.shift();
        try{
          const file=images+'/'+barcode+'-'+url.split('/').pop();
          let bytes;
          if(fs.existsSync(file)) bytes=fs.readFileSync(file);
          else{
            const r=await fetch(url,{signal:AbortSignal.timeout(12000),headers:{'User-Agent':'NutriScan/1.0 (food package recognition)'}});
            if([403,429].includes(r.status)) stopped=true;
            if(!r.ok) throw Error(String(r.status));
            bytes=Buffer.from(await r.arrayBuffer());
          }
          const {data,width,height}=jpeg.decode(bytes,{useTArray:true});
          const vector=tf.tidy(()=>{
            const input=tf.image.resizeBilinear(tf.browser.fromPixels({data,width,height}),[224,224],true).div(127.5).sub(1).expandDims();
            const v=features.predict(input).flatten();
            return Array.from(v.div(tf.norm(v)).mul(4096).round().dataSync());
          });
          fs.appendFileSync(target,JSON.stringify({barcode,vector})+'\n');
          done.add(barcode);
          consecutive=0;
          if(done.size%250===0) console.log(done.size,errors);
        } catch(e){errors++; consecutive++; if(errors<10) console.warn(barcode,e.message);if(consecutive>=20 || errors>100+done.size*.05) stopped=true;}
      }
    }
    await Promise.all(Array.from({length:5},processNext));
    console.log('Saved',done.size,'failed',errors,'remaining',pending.length);
    return;
  }
  for(const x of pool.sort((a,b)=>priority(b)-priority(a))){
    if(!x.imageUrl.startsWith('https://images.openfoodfacts.org/')) continue;
    const count = counts.get(x.category)||0;
    if(count>=55 || (brands.get(x.brand)||0)>=5) continue;
    brands.set(x.brand,(brands.get(x.brand)||0)+1);
    counts.set(x.category,count+1);
    rows.push([x.barcode,x.imageUrl]);
  }
  const samples=[];
  const testImage=process.argv[2];
  const family=process.env.PACKAGE_FAMILY==='oreo';
  const queue=testImage ? rows.slice(0,1) : family ? require('./train_family.cjs').select(pool,rows) : rows;
  async function fit([barcode,url]){
    const file=testImage || images+'/'+barcode+'-'+url.split('/').pop();
    if(testImage && !fs.existsSync(file)) throw Error('Missing test image');
    try{
      if(!fs.existsSync(file)){
        const res=await fetch(url,{signal:AbortSignal.timeout(8000),headers:{'User-Agent':'NutriScan/1.0 (package recognition training)'}});
        if(!res.ok) throw Error(String(res.status));
        fs.writeFileSync(file,Buffer.from(await res.arrayBuffer()));
      }
      const {data,width,height}=jpeg.decode(fs.readFileSync(file),{useTArray:true});
      const vector=tf.tidy(()=>{
        const pixels=tf.browser.fromPixels({data,width,height});
        const input=tf.image.resizeBilinear(pixels,[224,224],true).div(127.5).sub(1).expandDims();
        const v=features.predict(input).flatten();
        return Array.from(v.div(tf.norm(v)).mul(4096).round().dataSync());
      });
      if(testImage){
        const scores=require('../public/models/packages.json').samples.map(s=>({
          barcode:s.barcode, similarity:s.vector.reduce((a,x,i)=>a+x*vector[i],0)/(Math.hypot(...vector)*Math.hypot(...s.vector))
        })).sort((a,b)=>b.similarity-a.similarity);
        console.log(scores.slice(0,8));
        return;
      }
      samples.push({barcode,url,vector});
      if(samples.length%20===0) console.log(samples.length);
    }catch(e){console.warn(barcode,e.message);if(testImage || !samples.length) throw e}
  }
  for(let i=0;i<queue.length;i+=3) await Promise.all(queue.slice(i,i+3).map(fit));
  if(testImage) return;
  if(family) return require('./train_family.cjs').train(samples,catalog);
  if(samples.length<500) throw Error('Incomplete training run');
  samples.sort((a,b)=>a.url.localeCompare(b.url));
  console.log('Fitted package nearest neighbors:',samples.length);
  fs.writeFileSync('public/models/packages.json',JSON.stringify({source:'Open Food Facts contributors, CC BY-SA 3.0',samples}));
}
main().catch(e=>{console.error(e);process.exitCode=1});
