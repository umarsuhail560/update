const fs=require('node:fs');
const tf=require('@tensorflow/tfjs');
require('@tensorflow/tfjs-backend-wasm');
const jpeg=require('jpeg-js');
const dir='public/models/mobilenet/';
const config=require('../'+dir+'model.json');
async function run(){
  await tf.setBackend('wasm');
  const weights=Buffer.concat(config.weightsManifest.flatMap(g=>g.paths.map(p=>fs.readFileSync(dir+p))));
  const net=await tf.loadLayersModel(tf.io.fromMemory({
    modelTopology:config.modelTopology,weightSpecs:config.weightsManifest.flatMap(g=>g.weights),
    weightData:weights.buffer.slice(weights.byteOffset,weights.byteOffset+weights.length)
  }));
  const encoder=tf.model({inputs:net.inputs,outputs:net.getLayer('global_average_pooling2d_1').output});
  // Open Food Facts contributors, CC BY-SA. First submitted photo, not always front.
  const {DatabaseSync}=require('node:sqlite');
  const db=new DatabaseSync('android/app/src/main/assets/products.db',{readOnly:true});
  const labels=require('../src/ml/labelWeights.json').categories;
  const patterns=require('./package_patterns.cjs');
  const international=[
    /\b(confiture|erdnussbutter|marmelade|p\u00e2te ? tartiner|fruchtaufstrich)\b/i,
    /\b(jus de|jus d'|apfelsaft|orangensaft|fruchtsaft|limonade|eistee|n\u00e9ctar)\b/i,
    /\b(nudeln|sp\u00e4tzle|p\u00e2tes|nouilles|tortellini|tagliatelle)\b/i,
    /\b(kekse|butterkekse|galettes bretonnes|sabl\u00e9s|biscuits|waffeln)\b/i,
    /\b(yaourt|fromage blanc|joghurt|vollmilch|lait demi|quark|emmental|gouda|camembert)\b/i,
    /\b(kartoffelchips|chips de pommes de terre|tortilla chips|chips nature|salzstangen|erdnussflips)\b/i,
    /\b(m\u00fcsli|haferflocken|flocons d'avoine|cornflakes|c\u00e9r\u00e9ales)\b/i,
    /\b(schokolade|vollmilchschokolade|zartbitterschokolade|chocolat noir|chocolat au lait|pralinen|bonbons)\b/i,
    /\b(proteinriegel|m\u00fcsliriegel|eiwei\u00dfriegel|barre prot\u00e9in\u00e9e|barres de c\u00e9r\u00e9ales)\b/i,
    /\b(poivre|\u00e9pices|moutarde|vinaigre|senf|pfeffer|gew\u00fcrzmischung|zimt|cannelle|curcuma)\b/i,
    /\b(vollkornbrot|toastbrot|brot|br\u00f6tchen|pain de mie|pain complet|brioche|pain au levain)\b/i,
    /\b(cr\u00e8me glac\u00e9e|eiscreme|vanilleeis|speiseeis|glace \u00e0|glace vanille|glace au)\b/i,
    /\b(farine de|riz basmati|riz long|huile d'olive|oliven\u00f6l|sonnenblumen\u00f6l|weizenmehl|basmatireis|linsen)\b/i
  ];
  const file='.tools/extra-packages.jsonl';
  const known=new Set(require('../.tools/training-codes.json').map(c=>c.padStart(14,'0')));
  const counts=labels.map(()=>0),groups=labels.map(()=>[]);
  if(fs.existsSync(file))for(const line of fs.readFileSync(file,'utf8').trim().split('\n').filter(Boolean)){
    const r=JSON.parse(line);known.add(r.code);counts[labels.indexOf(r.label)]++;
  }
  for(const row of db.prepare("SELECT code,title,country FROM products WHERE source='off' AND country IN ('GB','US','FR','DE') AND code LIKE '0%' AND code NOT LIKE '0000%'").iterate()){
    if(known.has(row.code))continue;
    const hits=patterns.flatMap((p,i)=>(p.test(row.title)||international[i].test(row.title))?[i]:[]);
    if(hits.length!==1 || /flavou?red|seasoned|sandwich filling|soup|meal deal/i.test(row.title))continue;
    if(/ar\u00f4me|go\u00fbt|saveur|soupe|sandwich|pizza|dessert lact\u00e9|geschmack|gew\u00fcrzt|trail mix|electrolytes|biscuit mix|seasoning mix/i.test(row.title))continue;
    groups[hits[0]].push(row);
  }
  // Spread requests across the remaining products instead of retrying the last batch.
  for(const group of groups)group.sort((a,b)=>Number(a.code.slice(-5))-Number(b.code.slice(-5)));
  for(const group of groups)group.sort((a,b)=>Number(['FR','DE'].includes(a.country))-Number(['FR','DE'].includes(b.country)));
  let stopped=false,total=0,attempts=0;
  async function next(){
    while(!stopped && attempts<2600){
      const i=counts.map((c,j)=>j).filter(j=>counts[j]<250&&groups[j].length).sort((a,b)=>counts[a]-counts[b])[0];
      if(i===undefined)return;
      const {code,title,country}=groups[i].pop();
      const path=code.slice(1).match(/^(...)(...)(...)(.*)$/).slice(1).join('/');
      const url='https://images.openfoodfacts.org/images/products/'+path+'/1.400.jpg';
      attempts++;
      try{
        const res=await fetch(url,{headers:{'User-Agent':'NutriScan/1.3 (package classification)'},signal:AbortSignal.timeout(6000)});
        if(!res.ok){if([403,429].includes(res.status))stopped=true;await res.body?.cancel();continue}
        const {data,width,height}=jpeg.decode(Buffer.from(await res.arrayBuffer()),{useTArray:true});
        const vector=tf.tidy(()=>{
          const a=tf.image.resizeBilinear(tf.browser.fromPixels({data,width,height}),[224,224],true).div(127.5).sub(1);
          const v=encoder.predict(a.expandDims()).flatten();
          return Array.from(v.div(tf.norm(v)).mul(4096).round().dataSync());
        });
        if(counts[i]>=250)continue;
        fs.appendFileSync(file,JSON.stringify({code,title,country,label:labels[i],url,vector})+'\n');
        counts[i]++;if(++total%100===0)console.log(total,attempts);
      }catch(e){if(attempts<10)console.warn(e.message)}
    }
  }
  await Promise.all(Array.from({length:5},next));
  console.log(counts,attempts);
}
run().catch(e=>{console.error(e);process.exitCode=1});
