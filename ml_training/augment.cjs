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
  const folder='.tools/package-photos/';
  const seen=new Set();
  const output=fs.createWriteStream(process.env.ANGLES ? '.tools/angles.jsonl' : '.tools/augmented.jsonl');
  for(const file of fs.readdirSync(folder).sort()){
    const barcode=file.match(/^(\d{8,14})-front_.*\.jpg$/)?.[1];
    if(!barcode||seen.has(barcode))continue;
    const {data,width,height}=jpeg.decode(fs.readFileSync(folder+file),{useTArray:true});
    const vectors=tf.tidy(()=>{
      const a=tf.image.resizeBilinear(tf.browser.fromPixels({data,width,height}),[224,224],true).div(127.5).sub(1);
      if(process.env.ANGLES){
        const [w,h]=[224,224];
        const pixels=a.dataSync(),batch=new Float32Array(w*h*3*2);
        for(const [i,theta] of [0.105,-0.14].entries()){
          const cos=Math.cos(theta),sin=Math.sin(theta);
          for(let y=0;y<h;y++)for(let x=0;x<w;x++){
            const xx=Math.round((x-112)*cos-(y-112)*sin+112);
            const yy=Math.round((x-112)*sin+(y-112)*cos+112);
            for(let ch=0;ch<3;ch++){
              const v=xx<0||xx>=w||yy<0||yy>=h?0:pixels[(yy*w+xx)*3+ch];
              batch[((i*h+y)*w+x)*3+ch]=Math.max(-1,Math.min(1,v*.9+(x-112)*.001+(i?-.08:.08)));
            }
          }
        }
        return encoder.predict(tf.tensor4d(batch,[2,h,w,3])).unstack().map(v=>Array.from(v.div(tf.norm(v)).mul(4096).round().dataSync()));
      }
      const b=tf.image.resizeBilinear(a.slice([12,10,0],[200,200,3]),[224,224],true).mul(.8).sub(.18);
      const c=tf.pad(tf.image.resizeBilinear(a,[190,190],true),[[16,18],[14,20],[0,0]],.65);
      return encoder.predict(tf.stack([b,c])).unstack().map(v=>Array.from(v.div(tf.norm(v)).mul(4096).round().dataSync()));
    });
    seen.add(barcode);
    output.write(JSON.stringify({barcode,vectors})+'\n');
  }
  output.end();
  console.log(seen.size);
}
run().catch(e=>{console.error(e);process.exitCode=1});
