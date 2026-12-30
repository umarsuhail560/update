import {expect,it} from 'vitest';
import {visualCategory} from '../ml/packageNeighbors';

it('rejects invalid image embeddings',()=>{
  expect(visualCategory(new Float32Array(256))).toBeNull();
  expect(visualCategory(new Float32Array([1]))).toBeNull();
  expect(visualCategory(new Float32Array(256).fill(NaN))).toBeNull();
});
