import visual from './visualCategories.json';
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

export function visualCategory(features:Float32Array):FoodCategory|null {
  const norm=Math.hypot(...features);
  if(!norm || features.length!==256)return null;
  const [first,second]=visual.weights.map((w,i)=>({i,v:w.reduce((s,x,j)=>s+x*features[j],0)/norm}))
    .sort((a,b)=>b.v-a.v);
  return first.v>=.38 && first.v-second.v>=.15 ? visual.categories[first.i] as FoodCategory : null;
}

export async function catalogVisualMatch(features:Float32Array):Promise<string|null>{
  indexPromise ??= loadIndex().catch(e=>{indexPromise=undefined;throw e});
  return matchQuantized(features,await indexPromise);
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
