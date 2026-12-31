const assert = require('node:assert/strict');
const review = require('./label_review.cjs');
for (const [name, expected] of [
  ['Cookies & Cream Protein Bar','Protein & Bars'],
  ['Peanut Butter Flavour Microwavable Oats','Breakfast Cereals'],
  ['Cadbury Dairy Milk Chocolate','Chocolates & Confectionery'],
  ['Pringles Sour Cream & Onion','Chips & Snacks'],
  ['Oreo','Biscuits & Cookies'],
  ['Oreo frozen dessert','unchanged'],
  ['Pringles pasta sauce','unchanged'],
  ['Snickers ice cream','unchanged'],
  ['Oatmeal cookies','unchanged'],
  ['KitKat protein shake','unchanged'],
]) assert.equal(review(name,'unchanged'),expected,name);
