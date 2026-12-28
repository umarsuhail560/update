import {test,expect} from 'vitest';
import {nearestPackage,matchQuantized} from '../ml/packageNeighbors';
test('compare all chunks and reject ambiguous package matches',()=>{
  const target=new Float32Array(256); target[0]=1;
  const a=new Uint8Array(256); a[1]=255;
  const b=new Uint8Array(256); b[0]=255;
  const chunks=[{bytes:a,codes:['other']},{bytes:b,codes:['right']}];
  expect(matchQuantized(target,chunks)).toBe('right');
  expect(matchQuantized(target,[...chunks,{bytes:b,codes:['twin']}])).toBeNull();
});
import {labelCategory} from '../ml/labelClassifier';
import {combineReads} from '../ml/ocrLabelParser';
test('a high-confidence fragment cannot hide useful packaging text',()=>{
  expect(combineReads([{text:'Lo',confidence:99}])).toEqual({text:'',confidence:0});
  expect(combineReads([{text:'Lo',confidence:99},{text:'OREO',confidence:78},{text:'FAMILY\nPACK',confidence:60}]).text).toBe('OREO\nFAMILY\nPACK');
});
import {parseNutritionAndIngredientsFromOCR} from '../ml/ocrLabelParser';

test('multiple wrappers for one barcode agree while ambiguous products abstain',()=>{
  const input = Float32Array.of(1,0);
  const samples = [{barcode:'a',vector:[10,1]}, {barcode:'a',vector:[10,2]}];
  expect(nearestPackage(input,samples)).toBe('a');
  expect(nearestPackage(input,[...samples,{barcode:'b',vector:[10,1]}])).toBeNull();
  expect(nearestPackage(Float32Array.of(0,1),samples)).toBeNull();
});
test('recover letter spacing and zero substitutions in labels',()=>{
  expect(parseNutritionAndIngredientsFromOCR('0 R E 0 Original').keywords).toContain('oreo');
  expect(parseNutritionAndIngredientsFromOCR('C0CA C0LA').keywords).toContain('cola');
});
test('label model categorizes everyday foods and abstains on unreadable labels',()=>{
  expect(labelCategory('biscuits')).toBe('Biscuits & Cookies');
  expect(labelCategory('potato chips')).toBe('Chips & Snacks');
  expect(labelCategory('xyzxyz')).toBeNull();
});
