import { expect, it } from 'vitest';
import { labelConflicts } from '../ml/productIdentity';

const milk = { productName: 'Chocolate milk', netQuantity: '0.5 L' };

it('compares declared pack quantities in equivalent units', () => {
  expect(labelConflicts('Net vol. 500 ml')(milk)).toBe(false);
  expect(labelConflicts('NET QUANTITY: 250ml')(milk)).toBe(true);
  expect(labelConflicts('500g')({...milk, netQuantity: '0,5 kg'})).toBe(false);
});

it('ignores per-serving amounts, multipacks and ambiguous sizes', () => {
  for (const text of ['Per 100 ml', 'Protein 10g', '6 x 250ml', '250 ml\n500 ml', 'Serving size 200 ml', 'Serving size\n200 ml']) {
    expect(labelConflicts(text)(milk)).toBe(false);
  }
});

it('demotes a conflicting flavor without treating ingredients as flavors', () => {
  expect(labelConflicts('Strawberry milk')(milk)).toBe(true);
  expect(labelConflicts('Choco milk\nIngredients: vanilla')(milk)).toBe(false);
  expect(labelConflicts('Ingredients: vanilla')(milk)).toBe(false);
  expect(labelConflicts('Vanilla and strawberry')(milk)).toBe(false);
});
