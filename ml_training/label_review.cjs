// Only unambiguous product forms override a category inferred from a flavor.
module.exports = function reviewedLabel(title, original) {
  const name = title.toLowerCase().trim();
  if (/\b(ice cream|frozen|shake|flavou?red|yog[h]?urt|cake|sandwich|whey|powder|drink|smoothie|mix)\b/.test(name)) return original;
  if (/\b(protein|energy|granola|cereal) bars?\b/.test(name)) return 'Protein & Bars';
  if (/\b(overnight oats|microwavable oats|porridge oats|rolled oats|oatmeal|corn flakes|muesli)\b/.test(name)
      && !/\b(cookie|biscuit|bar|bread|milk)s?\b/.test(name)) return 'Breakfast Cereals';
  if (/\b(lay'?s stax|pringles)\b/.test(name) && !/pasta|noodles|sauce/.test(name)) return 'Chips & Snacks';
  if (/^(?:oreo|oreo original|original oreo|oreo limited edition oreo|oreo limited edition|oreolimited edition oreo)$/.test(name)) return 'Biscuits & Cookies';
  if (/^(?:cadbury'?s? dairy milk|milka oreo|dairy milk egg.n. spoon|cadbury'?s? milk chocolate|kitkat|snickers)\b/.test(name)
      && !/\b(biscuit|spread|barista|cookies?|cereal|oats|protein|cream|muffin)s?\b/.test(name)) return 'Chocolates & Confectionery';
  return original;
};
