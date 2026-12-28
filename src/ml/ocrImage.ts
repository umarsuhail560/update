// Extract a line of light letters against colored packaging without assuming
// a particular brand. Connected regions retain counters inside letters.
export function logoLine(ctx:CanvasRenderingContext2D) {
  const {width:w,height:h}=ctx.canvas;
  const rgba=ctx.getImageData(0,0,w,h).data;
  const labels=new Int32Array(w*h),stack=new Int32Array(w*h);
  for(let i=0;i<labels.length;i++){
    const k=i*4;
    if(Math.min(rgba[k],rgba[k+1],rgba[k+2])>194) labels[i]=-1;
  }
  let id=0;
  const boxes=[];
  for(let i=0;i<labels.length;i++){
    if(labels[i]!==-1) continue;
    labels[i]=++id;
    let n=1,left=w,right=0,top=h,bottom=0,area=0;
    stack[0]=i;
    while(n){
      const p=stack[--n],x=p%w,y=Math.floor(p/w);
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);area++;
      for(const q of [p-w,p+w,p-1,p+1]){
        if(labels[q]===-1){labels[q]=id;stack[n++]=q}
      }
    }
    const height=bottom-top+1,width=right-left+1;
    if(height>=Math.max(10,h*.016)&&height<h*.35&&width>height*.17&&width<height*2.6&&area>height*width*.2)
      boxes.push({id,height,width,x:(left+right)/2,y:(top+bottom)/2,left,right,top,bottom,area});
  }
  boxes.sort((a,b)=>a.left-b.left);
  let best:typeof boxes=[],score=0;
  for(const a of boxes.slice(0,500)){
    const row=[a];
    for(const b of boxes){
      const last=row[row.length-1];
      if(b.left<last.right-last.width*.2||b.left-last.right>a.height*.95)continue;
      if(Math.abs(b.y-last.y)>last.height*.48||b.height<a.height*.43||b.height>a.height*1.9)continue;
      row.push(b);
    }
    const size=row.reduce((s,b)=>s+b.area,0);
    if(row.length>=3 && size>score){best=row;score=size}
  }
  if(!best.length)return null;
  const out=document.createElement('canvas');
  const H=Math.min(60,Math.floor(1000/best.length));
  const widths=best.map(b=>Math.round(H*Math.min(1,b.width/b.height*.8)));
  out.width=widths.reduce((s,x)=>s+x+9,40);out.height=H+36;
  const dst=out.getContext('2d')!;
  dst.fillStyle='white';dst.fillRect(0,0,out.width,out.height);dst.fillStyle='black';
  let offset=20;
  for(const [i,b] of best.entries()){
    const sx=widths[i]/b.width,sy=H/b.height;
    for(let y=b.top;y<=b.bottom;y++)for(let x=b.left;x<=b.right;x++){
      if(labels[y*w+x]===b.id)dst.fillRect(offset+(x-b.left)*sx,18+(y-b.top)*sy,sx+.6,sy+.6);
    }
    offset+=widths[i]+9;
  }
  return out;
}

export async function prepareLabel(src:string){
  const img=new Image();img.src=src;await img.decode();
  const scale=Math.min(2,1600/Math.max(img.naturalWidth,img.naturalHeight));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
  canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const ctx=canvas.getContext('2d',{willReadFrequently:true})!;
  ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(img,0,0,canvas.width,canvas.height);
  return ctx;
}
