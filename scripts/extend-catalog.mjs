import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';

const root='android/app/src/main/assets/';
fs.mkdirSync(root,{recursive:true});
const known=new Set();
for(const path of JSON.parse(fs.readFileSync('public/data/catalog-manifest.json')).shards) {
  for(const product of JSON.parse(fs.readFileSync('public'+path))) known.add(product.barcode.padStart(14,'0'));
}
const db=new DatabaseSync('.tools/extended.sqlite');
db.exec(`PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF;
DROP TABLE IF EXISTS products; DROP TABLE IF EXISTS names;
CREATE TABLE products(code TEXT UNIQUE,title TEXT, brand TEXT, country TEXT, source TEXT, kcal REAL, protein REAL, carbs REAL, fat REAL, fiber REAL, sugar REAL, sat REAL, sodium REAL);
CREATE VIRTUAL TABLE names USING fts4(title,brand,content='products',tokenize=unicode61);
BEGIN;`);
const add=db.prepare('INSERT INTO products VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)');
const files=JSON.parse(fs.readFileSync('.tools/catalog.json')).files;
const counts={};
const valid=code=>/^(?:\d{8}|\d{12,14})$/.test(code) && !/^0{6}/.test(code) &&
 [...code].reverse().reduce((s,n,i)=>s+Number(n)*(i%2?3:1),0)%10===0;
const clean=s=>String(s||'').normalize('NFC').replace(/\s+/g,' ').trim();
for(const cc of ['GB','US','DE','FR']){
 const file='.tools/foods-'+cc+'.db';
 const meta=files.find(f=>f.country===cc);
 if(createHash('md5').update(fs.readFileSync(file)).digest('hex')!==meta.md5)throw Error(file);
 const src=new DatabaseSync(file,{readOnly:true});
 counts[cc]=0;
 const q=src.prepare(`SELECT barcode,name,brand,source,n1008,n1003,n1005,n1004,n1079,n2000,n1258,n1093 FROM foods
 WHERE n1008 BETWEEN 1 AND 910 AND n1003 BETWEEN 0 AND 100 AND n1005 BETWEEN 0 AND 100
 AND n1004 BETWEEN 0 AND 100 AND n1079 BETWEEN 0 AND 100 AND n2000 BETWEEN 0 AND n1005+1
 AND n1258 BETWEEN 0 AND n1004+1 AND n1093 BETWEEN 0 AND 40000 AND n1003+n1004+n1005 <= 104
 AND abs(n1008-4*n1003-4*n1005-9*n1004)<max(35,0.25*n1008)
 AND brand IS NOT NULL AND barcode IS NOT NULL AND source IN ('off','usda_branded')
 ORDER BY (id*7919)%100003`);
 for(const row of q.iterate()){
   const {barcode:code,name,brand,source,...values}=row;
   if(!valid(code)||known.has(code.padStart(14,'0')))continue;
   const title=clean(name),maker=clean(brand);
   if(!/\p{L}/u.test(title)||title.length>150||!maker||maker.length>90||/^(unknown|test|undefined|n\/a|null)$/i.test(title))continue;
   known.add(code.padStart(14,'0'));
   add.run(code.padStart(14,'0'),title,maker,cc,source,...Object.values(values).map(v=>Math.round(v*100)/100));
   if(++counts[cc]>=120000)break;
 }
 src.close();
 console.log(cc,counts[cc]);
}
db.exec("INSERT INTO names(names) VALUES('rebuild'); COMMIT;");
console.log(db.prepare("select count(*) from names where names match 'oreo'").get());
db.close();
fs.copyFileSync('.tools/extended.sqlite',root+'products.db');
fs.writeFileSync('src/data/catalogCoverage.json',JSON.stringify({counts,source:'https://github.com/codejetnet/food-data/releases/tag/data-20261019-7',license:'Open Food Facts ODbL 1.0 and USDA public domain'},null,2));
console.log(fs.statSync(root+'products.db').size);

