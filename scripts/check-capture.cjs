const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const srv=await (await import('vite')).preview({preview:{host:'127.0.0.1',port:5496,strictPort:true}});
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try {
  const page=await browser.newPage({viewport:{width:360,height:800},serviceWorkers:"block",isMobile:true,hasTouch:true});
  const problems=[];
  // Serve packaged assets locally while denying access to external services.
  await page.context().route(/^https?:/, route=>{
    const url=new URL(route.request().url());
    if (url.pathname.startsWith('/api/') || /openfoodfacts[.]org$|generativelanguage[.]googleapis[.]com$/.test(url.hostname)) {
      problems.push('Unexpected lookup at '+url.hostname+url.pathname);
      return route.abort();
    }
    return url.origin==='http://127.0.0.1:5496' ? route.continue() : route.abort();
  });
  page.on('pageerror',e=>problems.push(e.message));
  page.on('console',m=>{if(/Background reader unavailable|Line recognition unavailable/.test(m.text()))problems.push(m.text().slice(0,180))});
  await page.addInitScript(()=>{
    navigator.mediaDevices.getUserMedia=async()=>{
      const c=document.createElement('canvas');c.width=640;c.height=480;
      const ctx=c.getContext('2d');
      const draw=()=>{
        ctx.fillStyle='#123464';ctx.fillRect(0,0,640,480);
        ctx.fillStyle='white';ctx.fillRect(190,35,260,410);
        ctx.fillStyle='#238b88';ctx.fillRect(190,300,260,145);
        ctx.fillStyle='#122040';ctx.font='bold 44px Arial';ctx.fillText('MILK',265,175);
        for(let j=0;j<34;j++)ctx.fillRect(218+j*6,215,1+j%4,52);
      };
      draw();const stream=c.captureStream(10);
      const timer=setInterval(()=>stream.active?draw():clearInterval(timer),100);
      return stream;
    };
    window.BarcodeDetector=class {async detect(){await new Promise(r=>setTimeout(r,1450));return [{rawValue:'8901262260121'}]}};
    const timeout=window.setTimeout.bind(window);
    window.setTimeout=(fn,ms,...args)=>timeout(fn,ms===75000 && window.testTimeout?300:ms,...args);
  });
  await page.goto('http://127.0.0.1:5496/scan',{waitUntil:'domcontentloaded'});
  const capture=page.getByText('Snap Food Packaging Photo',{exact:true});
  async function snap(){
    await capture.waitFor();
    await page.waitForFunction(()=>document.querySelector('video')?.readyState>=2);
    await capture.click();
    await page.locator('.spectrum').waitFor({timeout:5000});
  }
  await snap();
  await page.locator('.spectrum').screenshot({path:'.tools/scan180.png'});
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.locator('.spectrum').waitFor({state:'hidden'});
  await page.waitForTimeout(1700);
  assert.equal(new URL(page.url()).pathname,'/scan');
  await page.evaluate(()=>window.testTimeout=true);
  await page.getByText('Analyze Offline',{exact:true}).click();
  await page.getByText(/This scan took too long/).waitFor({timeout:4000});
  await page.evaluate(()=>window.testTimeout=false);
  await page.getByText('Analyze Offline',{exact:true}).click();
  await page.waitForURL('**/result');
  await page.locator('.insight-main h1').waitFor();
  console.log('Cancel, timeout and retry passed');
  await page.goto('http://127.0.0.1:5496/scan',{waitUntil:'domcontentloaded'});
  await snap();
  await page.waitForURL('**/result');
  assert.match(await page.locator('.insight-main h1').innerText(),/milk/i);
  console.log('One tap capture to report passed');
  const lines=await page.evaluate(async()=>{
    const worker=new Worker('/scan-reader.js',{type:'module'});
    const c=document.createElement('canvas');c.width=520;c.height=180;
    const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,520,180);ctx.fillStyle='black';ctx.font='36px Arial';ctx.fillText('Milk 500 ml',40,85);
    try{return await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Reader timed out')),45000);
      worker.onmessage=({data})=>{clearTimeout(timer);if(data.error)reject(Error(data.error));else resolve(data.texts.map(t=>t.text))};
      worker.onerror=e=>reject(Error(e.message));
      worker.postMessage(ctx.getImageData(0,0,520,180));
    })}finally{worker.terminate()}
  });
  console.log('Worker result',lines);
  assert.match(lines.join(' '),/milk/i);
  assert.deepEqual(problems,[]);
 }finally{await browser.close();srv.httpServer.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
