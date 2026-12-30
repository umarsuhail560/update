import {readFileSync} from 'node:fs';
import {expect,test} from 'vitest';
import {loadCategoryKernel} from '../ml/categoryKernel';
import {visualCategory} from '../ml/packageNeighbors';
import model from '../ml/visualNetwork.json';

test('offline classifier validates the packaged gallery and rejects stale or incomplete models',()=>{
  const root='public/models/';
  const index=JSON.parse(readFileSync(root+'vector-index.json','utf8'));
  const chunks=index.chunks.map(({file,codes}:{file:string;codes:string[]})=>({codes,bytes:readFileSync(root+file)}));
  const kernel=Uint8Array.from(readFileSync(root+'category-kernel.bin')).buffer;
  const classify=loadCategoryKernel(kernel,chunks,model.categories.length);
  expect(classify(new Float32Array(256))).toBeNull();
  const query=Float32Array.from(chunks[0].bytes.subarray(0,256));
  const votes=classify(query)!;
  expect(votes.reduce((a,b)=>a+b,0)).toBeCloseTo(1);
  expect(model.categories).toContain(visualCategory(query,votes));
  expect(()=>loadCategoryKernel(kernel.slice(0,-1),chunks,13)).toThrow();
  expect(()=>loadCategoryKernel(kernel,chunks.reverse(),13)).toThrow();
});
