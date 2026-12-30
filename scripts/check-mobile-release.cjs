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
