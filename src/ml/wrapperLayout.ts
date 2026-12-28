// Inspect the relative positions of the family banner, logo, biscuit and filling.
// Coordinates are relative to the printed panel between the crimped ends.
export function chocoFamilyPanel(data: Uint8ClampedArray, width: number, height: number) {
  const blue=1, yellow=2, white=3, dark=4, cocoa=5;
  const mask=new Uint8Array(width*height);
  for(let i=0;i<mask.length;i++){
    const r=data[4*i],g=data[4*i+1],b=data[4*i+2];
    if(data[4*i+3]<125) continue;
    mask[i]=b>100 && b>r*1.45 && b>g*1.12 ? blue :
      r>165 && g>128 && b<105 && g>b*1.8 ? yellow :
      Math.min(r,g,b)>177 ? white :
      r>61 && r>g*1.28 && r>b*1.44 && g<140 ? cocoa :
      Math.max(r,g,b)<82 ? dark : 0;
  }
  for(let s=Math.round(Math.min(width,height)*.35);s<=Math.min(width,height)*1.04;s+=Math.max(2,Math.round(s*.055))){
    const step=Math.max(1,Math.round(s*.03));
    for(let y=0;y+s*.95<height;y+=step) for(let x=0;x+s*.97<width;x+=step){
      function fraction(color:number,left:number,top:number,right:number,bottom:number){
        let hits=0;
        for(let i=0;i<8;i++) for(let j=0;j<8;j++){
          const px=Math.floor(x+s*(left+(right-left)*(i+.5)/8));
          const py=Math.floor(y+s*(top+(bottom-top)*(j+.5)/8));
          if(mask[py*width+px]===color) hits++;
        }
        return hits/64;
      }
      // The cricket edition has a shorter banner and cocoa on both sides.
      if(fraction(yellow,.02,.015,.15,.14)>.24 &&
         fraction(cocoa,.06,.76,.94,.91)>.54 &&
         fraction(white,.17,.16,.83,.37)>.21 &&
         fraction(blue,.17,.16,.83,.37)>.35 &&
         fraction(dark,.18,.57,.39,.78)>.45) return true;
      if(fraction(yellow,.02,.015,.26,.54)<.31) continue;
      if(fraction(blue,.02,.55,.21,.76)<.45) continue;
      if(fraction(white,.33,.08,.86,.26)<.14) continue;
      if(fraction(dark,.36,.4,.71,.73)<.49) continue;
      if(fraction(cocoa,.82,.35,.96,.80)<.29) continue;
      if(fraction(blue,.31,.015,.91,.30)<.19) continue;
      return true;
    }
  }
  return false;
}

export function hasChocoFamilyPanel(img:HTMLImageElement){
  const canvas=document.createElement('canvas');
  const scale=160/Math.max(img.naturalWidth,img.naturalHeight);
  canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
  canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const ctx=canvas.getContext('2d');
  if(!ctx) return false;
  ctx.drawImage(img,0,0,canvas.width,canvas.height);
  return chocoFamilyPanel(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height);
}
