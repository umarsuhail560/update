export type LabelLine={text:string;confidence:number};
type Region={text:string;mean:number;box:number[][]};
type Reader={detect(image:ImageData):Promise<{texts:Region[]}>};
let reader:Promise<Reader>|undefined;

export function orderLines(regions:Region[]):LabelLine[]{
  const boxes=regions.filter(r=>r.mean>=.50 && r.text.trim() && r.box?.length===4)
    .map(r=>({
      text:r.text.trim(),confidence:Math.round(r.mean*100),
      left:Math.min(...r.box.map(p=>p[0])),top:Math.min(...r.box.map(p=>p[1])),
      bottom:Math.max(...r.box.map(p=>p[1]))
    })).sort((a,b)=>a.top-b.top||a.left-b.left);
  const lines:LabelLine[]=[];
  // Align slight skew on the same row without concatenating adjacent boxes.
  for(let i=0;i<boxes.length;){
    const anchor=boxes[i],row=[anchor];
    i++;
    while(i<boxes.length && boxes[i].top-anchor.top<.22*(anchor.bottom-anchor.top))row.push(boxes[i++]);
    for(const {text,confidence} of row.sort((a,b)=>a.left-b.left))lines.push({text,confidence});
  }
  return lines;
}

function detectInWorker(image:ImageData, signal?:AbortSignal):Promise<Region[]> {
  return new Promise((resolve,reject)=>{
    const worker=new Worker('/scan-reader.js',{type:'module'});
    const cleanup=()=>{
      signal?.removeEventListener('abort',cancel);
      worker.terminate();
    };
    function cancel(){
      cleanup();
      reject(new DOMException('Scan canceled','AbortError'));
    }
    signal?.addEventListener('abort',cancel,{once:true});
    worker.onmessage=({data})=>{
      cleanup();
      if(data.error) reject(Error(data.error));
      else resolve(data.texts);
    };
    worker.onerror=event=>{cleanup();reject(Error(event.message));};
    try {worker.postMessage(image,[image.data.buffer]);}
    catch(error){cleanup();reject(error);}
  });
}

export async function readRegions(source:HTMLCanvasElement,signal?:AbortSignal){
  const c=document.createElement('canvas');
  const scale=Math.min(1.5,1152/Math.max(source.width,source.height));
  c.width=Math.max(1,Math.round(source.width*scale));
  c.height=Math.max(1,Math.round(source.height*scale));
  const ctx=c.getContext('2d')!;
  ctx.drawImage(source,0,0,c.width,c.height);
  signal?.throwIfAborted();
  if(typeof Worker!=='undefined' && typeof OffscreenCanvas!=='undefined'){
    try {
      return orderLines(await detectInWorker(ctx.getImageData(0,0,c.width,c.height),signal));
    } catch(error) {
      signal?.throwIfAborted();
      console.warn('Background reader unavailable',error);
    }
  }
  const path='/line-ocr/reader.mjs';
  reader??=import(/* @vite-ignore */path).then(m=>m.create()).catch(e=>{reader=undefined;throw e});
  const engine=await reader;
  signal?.throwIfAborted();
  const result=await engine.detect(ctx.getImageData(0,0,c.width,c.height));
  return orderLines(result.texts);
}

export function isFrozenLabel(text:string){
  const compact=text.toLowerCase().replace(/[^a-z]/g,'');
  if(/icecream|frozendessert|popsicle|kulfi|gelato|chocobar/.test(compact))return true;
  // Decorative script can confuse a single character in the middle of a word.
  return /choc[oaec][bg]ar/.test(compact);
}
