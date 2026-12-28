// Some imports classify "potato" as oats or use the flavor as the food group.
export default function packageCategory(name, fallback) {
  if (/\b(ice[ -]?cream|gelato|kulfi|frozen desserts?|chocobar|popsicles?|frozen yog[h]?urt)\b/i.test(name)) return 'Ice Cream & Frozen Desserts';
  if (/\b(?:potato|corn|tortilla|banana|plantain|cassava|kettle)\s+(?:chips|crisps)\b|\b(?:pretzels|popcorn|namkeen|bhujia)\b/i.test(name)) return 'Chips & Snacks';
  if (/\b(?:cookies|biscuits|crackers|rusks)\b/i.test(name) && !/\b(?:ice cream|milkshake|spread|flavou?red)\b/i.test(name)) return 'Biscuits & Cookies';
  if (/\b(?:instant noodles|spaghetti|macaroni|penne pasta|ramen noodles)\b/i.test(name) && !/sauce/i.test(name)) return 'Noodles & Pasta';
  return fallback;
};
