import {loadCategoryKernel} from './categoryKernel';
import visual from './visualNetwork.json';
import type {FoodCategory} from '../types';
type Sample = { barcode: string; vector: number[] };
type Chunk={file:string;codes:string[]};
type LoadedChunk={bytes:Uint8Array;codes:string[]};
let indexPromise: Promise<LoadedChunk[]> | undefined;

async function loadIndex(){
  const signal=AbortSignal.timeout(18000);
  const {chunks}:{chunks:Chunk[]}=await fetch('/models/vector-index.json',{signal}).then(r=>r.json());
  return Promise.all(chunks.map(async ({file,codes})=>{
    const response=await fetch('/models/'+file,{signal});
    if(!response.ok) throw new Error('Package index unavailable');
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(bytes.length!==codes.length*256) throw new Error('Incomplete package index');
    return {bytes,codes};
  }));
}

export function visualCategory(features:Float32Array, votes?:Float64Array|null):FoodCategory|null {
  const norm=Math.hypot(...features);
  if(!norm || features.length!==256)return null;
  const hidden=visual.hidden.map((weights,i)=>{
    let value=visual.bias[i];
    for(let j=0;j<features.length;j++)value+=weights[j]*features[j]/norm;
    return Math.max(0,value);
  });
  const logits=visual.output.map((weights,i)=>
    weights.reduce((sum,w,j)=>sum+w*hidden[j],visual.offset[i]));
  const max=Math.max(...logits);
  const weights=logits.map(value=>Math.exp(value-max));
  const sum=weights.reduce((a,b)=>a+b,0);
  const scores=weights.map((value,i)=>votes ? .3*value/sum+.7*votes[i] : value/sum);
  const best=Math.max(...scores);
  return best>=(votes ? .65 : .7) ? visual.categories[scores.indexOf(best)] as FoodCategory : null;
}

let kernelPromise: Promise<ReturnType<typeof loadCategoryKernel>> | undefined;
async function loadKernel(chunks:Promise<LoadedChunk[]>) {
  const response=await fetch('/models/category-kernel.bin',{signal:AbortSignal.timeout(18000)});
  if(!response.ok) throw Error('Category model unavailable');
  return loadCategoryKernel(await response.arrayBuffer(),await chunks,visual.categories.length);
}

export async function catalogVisualMatch(features:Float32Array) {
  indexPromise ??= loadIndex().catch(e=>{indexPromise=undefined;throw e});
  const gallery=indexPromise;
  kernelPromise ??= loadKernel(gallery);
  const [chunks,kernel]=await Promise.all([
    gallery, kernelPromise.catch(()=>{kernelPromise=undefined;return null})
  ]);
  return {code:matchQuantized(features,chunks),category:visualCategory(features,kernel?.(features))};
}

export function matchQuantized(features:Float32Array,chunks:LoadedChunk[]){
  const norm=Math.hypot(...features);
  if(!norm || features.length!==256)return null;
  let best=0,second=0,code='';
  for(const {bytes,codes} of chunks){
    if(bytes.length!==codes.length*256)return null;
    for(let i=0;i<codes.length;i++){
      let dot=0,squared=0;
      for(let j=0;j<256;j++){
        const value=bytes[i*256+j];
        squared+=value*value;
        dot+=features[j]*value;
      }
      const score=dot/(norm*Math.sqrt(squared));
      if(score>best){second=best;best=score;code=codes[i]}
      else if(score>second)second=score;
    }
  }
  return best>=.84 && best-second>=.035 ? code:null;
}

// Cosine similarity to quantized MobileNet embeddings. Never an exact SKU decision.
export function nearestPackage(features: Float32Array, samples: Sample[]) {
  const norm = Math.hypot(...features);
  if (!norm) return null;
  const byCode = new Map<string, number>();
  for (const sample of samples) {
    if (sample.vector.length !== features.length) continue;
    const dot = sample.vector.reduce((sum, x, i) => sum + x * features[i], 0);
    const score = dot / (norm * Math.hypot(...sample.vector));
    byCode.set(sample.barcode, Math.max(score, byCode.get(sample.barcode) || 0));
  }
  const [first, runnerUp] = [...byCode].sort((a,b) => b[1]-a[1]);
  return first && first[1] >= 0.70 && first[1] - (runnerUp?.[1] ?? 0) >= 0.04 ? first[0] : null;
}
