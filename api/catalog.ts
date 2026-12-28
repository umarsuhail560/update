import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';

let db: DatabaseSync | undefined;
export default function catalog(req: any, res: any) {
  const term = new URL(req.url, 'https://localhost').searchParams.get('q')?.trim() || '';
  if (term.length < 2 || term.length > 100) return res.status(400).json({items:[]});
  const words = term.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.slice(0,8);
  if (!words?.length) return res.json({items:[]});
  db ??= new DatabaseSync(join(process.cwd(),'android/app/src/main/assets/products.db'),{readOnly:true});
  const digits = term.replace(/[ -]/g,'');
  const items = /^\d{8,14}$/.test(digits)
    ? db.prepare('SELECT * FROM products WHERE code=?').all(digits.padStart(14,'0'))
    : db.prepare(`SELECT * FROM products WHERE rowid IN
        (SELECT docid FROM names WHERE names MATCH ? LIMIT 800)
        ORDER BY (lower(title)=?) DESC, (lower(brand)=?) DESC, length(title),code LIMIT 80`)
      .all(words.map(w=>'"'+w+'"').join(' '),term.toLowerCase(),term.toLowerCase());
  res.setHeader('Cache-Control','public, s-maxage=86400');
  return res.json({items});
}
