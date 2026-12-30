import { expect, test } from 'vitest';
import { packageWarning } from '../ml/packageGuard';

test('rejects laptop and browser signals even when food text appears on screen',()=>{
  expect(packageWarning([{className:'laptop, laptop computer',probability:.8}], 'Milk',4,3)).toMatch(/screen/);
  expect(packageWarning([], 'New tab https github Sign in',0,0)).toMatch(/screen/);
  expect(packageWarning([{className:'computer keyboard',probability:.12}], 'Windows',0,0)).toBeTruthy();
});
test('weak signals on a package are insufficient and a strong unrelated object is blocked',()=>{
  expect(packageWarning([{className:'monitor',probability:.03}], 'www.example.com milk',3,2)).toBeNull();
  expect(packageWarning([{className:'running shoe',probability:.87}], '',0,0)).toBeTruthy();
});

test('a printed web address does not count as multiple interface controls',()=>{
  expect(packageWarning([], 'Download https://www.example.com/search',0,0)).toBeNull();
});
