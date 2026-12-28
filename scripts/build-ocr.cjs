// Install @gutenye/ocr-browser@1.4.9 onnxruntime-web@1.20.1 in OCR_PREFIX first.
const fs=require('node:fs'),path=require('node:path');
const prefix=path.resolve(process.env.OCR_PREFIX||'.tools/scroll-test');
const modules=path.join(prefix,'node_modules');
const ort=path.join(modules,'onnxruntime-web/dist');
const out='public/line-ocr';
fs.mkdirSync(out,{recursive:true});
const assets=path.join(modules,'@gutenye/ocr-models/assets');
for(const file of ['ch_PP-OCRv4_det_infer.onnx','ch_PP-OCRv4_rec_infer.onnx','ppocr_keys_v1.txt'])
  fs.copyFileSync(path.join(assets,file),out+'/'+file);
for(const file of ['ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.wasm'])fs.copyFileSync(path.join(ort,file),out+'/'+file);
fs.copyFileSync(path.join(modules,'@techstark/opencv-js/LICENSE'),out+'/Apache-2.0.txt');
require('esbuild').build({
  stdin:{contents:`import OCR from '@gutenye/ocr-browser';
    import {env} from 'onnxruntime-web';
    const root=new URL('.',import.meta.url).href;
    env.wasm.numThreads=1;env.wasm.wasmPaths=root;
    export function create(){return OCR.create({models:{
      detectionPath:root+'ch_PP-OCRv4_det_infer.onnx',
      recognitionPath:root+'ch_PP-OCRv4_rec_infer.onnx',
      dictionaryPath:root+'ppocr_keys_v1.txt'
    },onnxOptions:{executionProviders:['wasm']}})}`,resolveDir:prefix},
  alias:{'onnxruntime-web':path.join(ort,'ort.wasm.min.mjs')},
  plugins:[{name:'preserve-lines',setup(build){
    build.onLoad({filter:/[\\/]Recognition\.js$/},({path})=>{
      const source=fs.readFileSync(path,'utf8');
      const group='mainLine = afAfRec(mainLine);';
      if(!source.includes(group))throw Error('Review recognition grouping after upgrading');
      return {contents:source.replace(group,'')};
    });
  }}],
  external:['fs','path'],bundle:true,minify:true,format:'esm',platform:'browser',outfile:out+'/reader.mjs'
}).catch(e=>{console.error(e);process.exitCode=1});
