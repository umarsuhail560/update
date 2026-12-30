const {chromium}=require('playwright-core');
const [major,minor,patch]=require('../src/release.json').version.split('.').map(Number);
const tag='v'+[major,minor,patch+1].join('.')+'-android-test';
const assert=require('node:assert/strict');
(async()=>{
 const srv=await (await import('vite')).preview({preview:{host:'127.0.0.1',port:5491,strictPort:true}});
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try {
  const page=await browser.newPage({viewport:{width:360,height:800},isMobile:true});
  await page.addInitScript(()=>{window.androidBridge={};});
  let online=true;
  await page.route('https://api.github.com/repos/umarsuhail560/update/releases',route=>online?
    route.fulfill({json:[{tag_name:tag,draft:false,body:'Test notes',assets:[{name:'NutriScan.apk',state:'uploaded'}]}]}):route.abort());
  await page.goto('http://127.0.0.1:5491/',{waitUntil:'domcontentloaded'});
  await page.getByText(/Update available .*See/).click();
  const link=page.getByText('Download signed APK');
  await link.waitFor();
  await page.getByText('Test notes').waitFor();
  assert.equal(await link.getAttribute('href'),'https://github.com/umarsuhail560/update/releases/download/'+tag+'/NutriScan.apk?download=1');
  online=false;
  await page.reload({waitUntil:'domcontentloaded'});
  await page.getByText('Update check unavailable').waitFor();
  assert.equal(await page.getByText('Open Google Play').count(),0);
  online=true;
  await page.getByText('Check for updates',{exact:true}).click();
  await link.waitFor();
  console.log('Simulated Android update notification, release notes, pinned download and offline retry passed.');
 } finally {await browser.close();srv.httpServer.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
