const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const sharp=require('sharp');
const assert=require('node:assert/strict');
async function main(){
 const server=spawn(process.env.PYTHON||'python',['server.py'],{env:{...process.env,
   HOST:'127.0.0.1',PORT:'0',MIDSA_DEMO:'1',MIDSA_PRODUCTION:'',DATABASE_URL:'',VERCEL:'',VERCEL_ENV:'',
   MIDSA_ALLOWED_HOSTS:'127.0.0.1',MIDSA_HTTPS:'0',MIDSA_HELP_PROVIDER:'',MIDSA_SECRET_KEY:'synthetic'}});
 let browser;
 try {
   server.stderr.resume();
   const [line]=await once(server.stdout,'data');
   const base=line.toString().trim().split(' ').pop();
   assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
   browser=await chromium.launch({channel:'chrome',args:['--no-proxy-server','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
   console.log(browser.version(),base);
   await check(browser,base);
 } finally {server.kill();await browser?.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1});

// Inspect composited frames in memory. Count neutral dark pixels separately
// from saturated MIDSA blue, and measure contiguous gaps in a 16x10 grid.
async function measure(data) {
 const {data:rgb,info:{width:w,height:h}}=await sharp(Buffer.from(data,'base64')).removeAlpha().raw().toBuffer({resolveWithObject:true});
 const dark=new Uint32Array(160), count=new Uint32Array(160);
 let full=0,center=0,n=0,white=0;
 for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=3){
   const tile=Math.floor(10*y/h)*16+Math.floor(16*x/w);
   const low=Math.max(rgb[i],rgb[i+1],rgb[i+2])<64;
   count[tile]++;dark[tile]+=low;full+=low;
   white+=Math.min(rgb[i],rgb[i+1],rgb[i+2])>248;
   if(x>w*.15&&x<w*.85&&y>h*.2&&y<h*.85){center+=low;n++;}
 }
 let run=0,gap=0,vertical=0;
 const columns=new Uint8Array(16);
 for(let k=0;k<160;k++){
   if(k%16===0)run=0;
   run=dark[k]>.96*count[k]?run+1:0;
   gap=Math.max(run,gap);
   columns[k%16]=run?columns[k%16]+1:0;
   vertical=Math.max(vertical,columns[k%16]);
 }
 return {full:full/(w*h),center:center/n,gap,vertical,white:white/(w*h)};
}
async function check(browser,base){
 await Promise.all(['light','dark'].flatMap(scheme=>[false,true].map(slow=>exercise(browser,base,scheme,slow))));
}
async function exercise(browser,base,colorScheme,slow){
 const page=await browser.newPage({colorScheme,viewport:{width:1366,height:800}});
 const cdp=await page.context().newCDPSession(page);
 const errors=[];
 await page.addInitScript(()=>{
   document.addEventListener('DOMContentLoaded',()=>{
     window.underlineMoved=!!document.querySelector('#navigation .route-line')?.getAnimations().length;
   });
 });
 page.on('pageerror',e=>errors.push(e.message));
 await cdp.send('Network.enable');
 let cached=0;
 cdp.on('Network.requestServedFromCache',()=>cached++);
 if(slow) await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:100,downloadThroughput:3500000,uploadThroughput:1000000});
 const samples=[];
 let step='first';
 cdp.on('Page.screencastFrame',({sessionId,data,metadata})=>{
   cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{});
   samples.push({step,time:metadata.timestamp*1000,pixels:measure(data)});
 });
 await cdp.send('Page.startScreencast',{format:'png',maxWidth:480,maxHeight:320});
 await page.waitForTimeout(150);
 samples.length=0;
 const click=path=>page.locator('#navigation a[href="'+path+'"]').click();
 for(const mode of ['cold','warm','disabled']){
   await cdp.send('Network.setCacheDisabled',{cacheDisabled:mode==='disabled'});
   const hits=cached;
   const steps=[
     ['home',()=>page.goto(base)],['reload',()=>page.reload()],['news',()=>click('/news.html')],
     ['article',()=>page.locator('#grid a.card').first().click()],['back',()=>page.goBack()],
     ['forward',()=>page.goForward()],['about',()=>click('/about/')],['help',()=>click('/help/')],
     ['home2',()=>click('/')],['rapidNews',()=>click('/news.html')],['rapidAbout',()=>click('/about/')],
     ['rapidHelp',()=>click('/help/')],['rapidReturn',()=>click('/')]];
   const start=samples.length;
   let firstPaint=0;
   for(const [name,action] of steps){
     step=name;
     await action();
     await page.waitForLoadState('domcontentloaded');
     await page.waitForTimeout(name.startsWith('rapid')?35:260);
     assert.ok(await page.locator('main').count(),name);
     if(name==='news'){
       assert.ok(await page.evaluate(()=>window.underlineMoved),'active underline');
       assert.equal(await page.locator('#grid .card').count(),4);
     }
     if(name==='article') {
       assert.equal(await page.locator('#article .cover').count(),1);
       assert.equal(await page.locator('#more .card').count(),3);
     }
     if(mode==='cold'&&name==='home'){
       firstPaint=await page.evaluate(()=>performance.timeOrigin+performance.getEntriesByName('first-paint')[0].startTime);
     }
   }
   await page.waitForTimeout(400);
   const captured=samples.slice(start);
   const startup=captured.filter(frame=>frame.time<firstPaint);
   for(const frame of startup) console.log('pre-paint',colorScheme,slow,Math.round(frame.time-firstPaint),await frame.pixels);
   const frames=captured.filter(frame=>frame.time>=firstPaint);
   const results=await Promise.all(frames.map(s=>s.pixels));
   const max=key=>+Math.max(...results.map(r=>r[key])).toFixed(3);
   const issues=results.flatMap((r,i)=>r.full>.9||r.center>.9||r.gap>=4||r.vertical>=4||r.white>.998?[frames[i].step]:[]);
   console.log(colorScheme,slow?'slow':'normal',mode,JSON.stringify({frames:frames.length,cacheHits:cached-hits,
     dark:max('full'),centralDark:max('center'),gap:max('gap'),vertical:max('vertical'),issues:[...new Set(issues)],missing:steps.filter(([name])=>!frames.some(f=>f.step===name)).map(([name])=>name)}));
   if(issues.length||!frames.length||steps.some(([name])=>!frames.some(f=>f.step===name)))process.exitCode=1;
 }
 await cdp.send('Page.stopScreencast');
 await page.close();
 assert.deepEqual(errors,[]);
}
