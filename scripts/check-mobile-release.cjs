// Run after npm run build with playwright-core installed and Chrome available.
const {chromium}=require('playwright-core');
(async()=>{
const srv=await (await import('vite')).preview({preview:{host:'127.0.0.1',port:5482,strictPort:true}});
const b=await chromium.launch({channel:'chrome',headless:true});
try {
const p=await b.newPage({isMobile:true,hasTouch:true,viewport:{width:360,height:800},deviceScaleFactor:1});
p.setDefaultTimeout(90000);
const errors=[];
p.on('pageerror',e=>errors.push(e.message));
const url='http://127.0.0.1:5482';
async function check(id){
 const overflow=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
 console.log(id,overflow);
 if(overflow>1)throw Error(id);
}
await p.goto(url,{waitUntil:'domcontentloaded'});
await p.locator('.pantry-card').first().waitFor();
await check('dashboard');
const languages=p.locator('header .header-shortcut select');
if(await languages.locator('option').count()!==6) throw Error('Language options missing');
for (const [width,language,code] of [[320,'Arabic','ar'],[390,'Hindi','hi'],[360,'English','en']]) {
  await p.setViewportSize({width,height:800});
  await languages.selectOption(language);
  await p.waitForFunction(lang=>document.documentElement.lang===lang,code);
  await check('header '+code);
  const fits=await p.locator('.header-tools').evaluate(el=>{
    const box=el.getBoundingClientRect();
    return box.left>=0 && box.right<=innerWidth && el.offsetHeight<=48;
  });
  if(!fits)throw Error('Header overflow');
  if(code==='hi'){
    await Promise.all([p.waitForEvent('domcontentloaded'),p.locator('button.header-shortcut').click()]);
    await languages.waitFor();
    if(await languages.inputValue()!==language) throw Error('Language lost after refresh');
  }
}
const search=p.locator('.home-search input');
await search.fill('test');
p.once('dialog',dialog=>dialog.dismiss());
await p.getByRole('button',{name:'Refresh',exact:true}).click();
if(await search.inputValue()!=='test') throw Error('Refresh lost unsaved text');
await search.fill('');
console.log('Header language, refresh and cancellation passed');
await p.waitForTimeout(800);
await p.screenshot({path:'.tools/home150.png'});
await p.locator('.pantry-card').first().click();
await p.locator('.report-links').waitFor();
await check('result');
await p.waitForTimeout(1200);
await p.screenshot({path:'.tools/report150.png'});
await p.getByText('Label details',{exact:true}).click();
await p.locator('.insight-label').waitFor();
await check('label');
await p.locator('.insight-toggle button').first().click();
await p.locator('.insight-facts').waitFor();
const chart=p.locator('.macro-studio');
await chart.scrollIntoViewIfNeeded();
await chart.getByRole('button',{name:'Ring chart'}).click();
await chart.locator('.macro-row').nth(1).click();
await chart.locator('.macro-orbit').waitFor();
await p.waitForTimeout(400);
await chart.screenshot({path:'.tools/macros160.png'});
await chart.getByRole('button',{name:'Bar chart'}).click();
await chart.locator('.macro-row b').first().waitFor();
if(await chart.locator('.macro-row').count()!==3)throw Error('Macro double counting');
await check('bars');
await p.getByText('Show all details',{exact:true}).click();
if(await p.locator('.report-content:visible').count()!==7) throw Error('Missing report detail');
await check('expanded');
await p.getByText('Hide all details',{exact:true}).click();
if(await p.locator('.report-content:visible').count())throw Error('Details still visible');
await p.locator('.report-heading').evaluate(el=>el.scrollIntoView({block:'center'}));
await p.waitForTimeout(400);
await p.screenshot({path:'.tools/details160.png'});
await p.locator('#report-facts>button').click();
await p.locator('#body-facts').waitFor();
await p.locator('#report-facts>button').click();
await p.locator('#body-facts').waitFor({state:'hidden'});
console.log('Ring, bar, individual panels, show and hide all passed');
await p.locator('.report-links button').nth(1).click();
await p.locator('#report-ingredients button[aria-expanded=true]').first().waitFor();
async function back(){
 const consumed=await p.evaluate(()=>!window.dispatchEvent(new Event('nutriscan-back',{cancelable:true})));
 if(!consumed) throw Error('Back would leave the app');
}
const firstName=await p.locator('.insight-main h1').innerText();
await p.locator('nav[aria-label="Mobile navigation"]').getByText('Search',{exact:true}).click();
const query=p.locator('input[type=search]').first();
await query.fill('Oreo');
await p.locator('#directory-products button').filter({hasText:/oreo/i}).first().click();
await p.locator('.insight-main h1').waitFor();
if((await p.locator('.insight-main h1').innerText())===firstName) throw Error('Wrong second report');
await back();
await p.waitForURL('**/search',{timeout:10000});
if(await query.inputValue()!=='Oreo') throw Error('Search was lost');
await back();
await p.waitForURL('**/result',{timeout:10000});
if(await p.locator('.insight-main h1').innerText()!==firstName) throw Error('Wrong report on Back');
await p.reload({waitUntil:'domcontentloaded'});
if(await p.locator('.insight-main h1').innerText()!==firstName) throw Error('Wrong report on reload');
console.log('Two reports, single Back, search restoration and reload passed');
await p.locator('nav[aria-label="Mobile navigation"]').getByText('Settings',{exact:true}).click();
await p.getByText('Send Feedback & Suggestions',{exact:true}).click();
await p.locator('button[data-back-dismiss]').last().waitFor();
await back();
await p.locator('button[data-back-dismiss]').waitFor({state:'hidden'});
await p.waitForURL('**/settings');
await back();
await p.waitForURL('**/result');
await back();
await p.waitForURL(url+'/');
await p.goto(url+'/settings',{waitUntil:'domcontentloaded'});
await p.getByText('App version '+require('../src/release.json').version).waitFor();
await check('settings');
await back();
await p.waitForURL(url+'/');
console.log('Feedback, Settings, result, home and direct entry Back checks passed');
await p.goto(url+'/scan',{waitUntil:'domcontentloaded'});
await p.locator('#scan-category').selectOption('Milk & Dairy');
await check('scan');
await p.getByText('Upload',{exact:true}).first().click();
const buffer=await p.evaluate(()=>{
 const c=document.createElement('canvas'); c.width=900;c.height=600;
 const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,900,600);
 ctx.fillStyle='black';ctx.font='44px Arial';
 ['New tab    Windows    Search','Chrome     Settings    Download','GitHub    Sign in    Password','Browser   File Explorer'].forEach((l,i)=>ctx.fillText(l,45,100+100*i));
 return c.toDataURL().split(',')[1];
});
await p.locator('input[type=file]').first().setInputFiles({name:'screen.png',mimeType:'image/png',buffer:Buffer.from(buffer,'base64')});
await p.getByText('Analyze Offline',{exact:true}).click();
await p.locator('.scan-light').waitFor();
await p.locator('#scan-warning').waitFor();
if(await p.locator('.report-links').count())throw Error('Unexpected food report');
console.log(await p.locator('#scan-warning').innerText());
if(!/screen|package/.test(await p.locator('#scan-warning').innerText())||errors.length)throw Error(errors.join(' '));
}finally{await b.close();srv.httpServer.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
