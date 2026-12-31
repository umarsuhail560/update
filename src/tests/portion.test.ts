import {test,expect} from 'vitest';
import {portionAmount} from '../utils/portion';
test('scales a labeled portion without changing units or bounds',()=>{
  expect(portionAmount('100ml',1.5)).toBe('150 ml');
  expect(portionAmount('58 kcal',.5)).toBe('29 kcal');
  expect(portionAmount('4,8g',1.5)).toBe('7.2 g');
  expect(portionAmount('<0.1 mg',.5)).toBe('<0.05 mg');
  expect(portionAmount('0g',2)).toBe('0 g');
});
test('rejects uncertain quantities and invalid factors',()=>{
  for(const raw of ['Not listed','1 pack (30g)','5–10 g','',undefined]) expect(portionAmount(raw,2)).toBeNull();
  expect(portionAmount('2g',0)).toBeNull();
});
