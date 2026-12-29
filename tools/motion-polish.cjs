const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {chromium} = require('playwright');

async function main() {
  const server = spawn(process.env.PYTHON || 'python', ['-B','server.py'], {
    env:{...process.env, HOST:'127.0.0.1', PORT:'0', MIDSA_DEMO:'1', MIDSA_PRODUCTION:'',
      DATABASE_URL:'', VERCEL:'', VERCEL_ENV:'', MIDSA_ALLOWED_HOSTS:'127.0.0.1',
      MIDSA_HTTPS:'0', MIDSA_HELP_PROVIDER:'', MIDSA_SECRET_KEY:'synthetic'}
  });
  let browser;
  try {
    server.stderr.on('data', data => { if (!data.toString().includes('GET /')) process.stderr.write(data); });
    const [line] = await Promise.race([once(server.stdout,'data'), once(server,'exit')]);
    const baseURL = line.toString().trim().split(' ').pop();
    assert.match(baseURL,/^http:\/\/127\.0\.0\.1:\d+$/);
    browser = await chromium.launch({channel:'chrome',args:['--no-proxy-server',
      '--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
    console.log('Chrome', browser.version());
    const errors = [];
    for (const [width,height] of [[1440,900],[390,844],[320,640]]) {
      const mobile = width < 1200;
      const page = await browser.newPage({baseURL, viewport:{width,height},isMobile:mobile,hasTouch:mobile});
      page.setDefaultTimeout(9000);
      page.on('pageerror', e => errors.push(e.message));
      await page.context().route('**/*', route => {
        const req = route.request();
        if (req.method() === 'GET' && new URL(req.url()).origin === baseURL) return route.continue();
        errors.push(req.method()+' blocked');
        return route.abort();
      });
      await exercise(page,width,mobile);
      await page.close();
    }
    assert.deepEqual(errors,[]);
  } finally {
    server.kill();
    await browser?.close();
  }
}
const frames = (page,n=3) => page.evaluate(async n => {
  while (n--) await new Promise(requestAnimationFrame);
},n);
async function exercise(page,width,mobile) {
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),width);
  const seam = await page.evaluate(async () => {
    const mast = document.querySelector('.mast');
    const hero = document.querySelector('.hero');
    const top = hero.getBoundingClientRect().bottom - mast.offsetHeight / 2;
    scrollTo({top,behavior:'instant'});
    await new Promise(requestAnimationFrame);
    return {cut:parseFloat(mast.style.getPropertyValue('--cut')),edge:hero.getBoundingClientRect().bottom};
  });
  assert.ok(Math.abs(seam.cut-seam.edge)<1);
  assert.equal(await page.locator('.mast.split-tone:not(.inverse)').count(),1);
  const dots = page.locator('.dots');
  const total = await dots.locator('i').count();
  if (mobile) {
    await dots.evaluate(el => scrollBy({top:el.getBoundingClientRect().top-innerHeight+80,behavior:'instant'}));
    await frames(page);
    const partial = await dots.locator('i[style]').count();
    assert.ok(partial>0 && partial<total,'partial chart reveal');
  }
  const rail = page.locator('.program-grid');
  await rail.evaluate(el => el.scrollIntoView({block:'center',behavior:'instant'}));
  await frames(page,5);
  assert.equal(await page.locator('.count').textContent(),String(total));
  assert.ok(await dots.evaluate(el => [...el.querySelectorAll('i')].every(dot =>
    getComputedStyle(dot).opacity === '1' && getComputedStyle(dot).transform === 'none')));
  if (!mobile) assert.equal(await dots.locator('i[style]').count(),0,'direct jump');
  const movement = await rail.evaluate(async el => {
    const x = () => new DOMMatrix(getComputedStyle(el.firstElementChild).transform).m41;
    const start = x();
    let visible=0, outside=0;
    const observer = new MutationObserver(records => {
      for (const {target} of records) {
        const box = target.getBoundingClientRect();
        if (box.right < -50 || box.left > innerWidth+50) outside++;
        else visible++;
      }
    });
    observer.observe(el,{subtree:true,attributes:true,attributeFilter:['style']});
    for (let i=0;i<12;i++) await new Promise(requestAnimationFrame);
    observer.disconnect();
    return {visible,outside,travel:start-x()};
  });
  console.log(width,seam,total,'dots',movement);
  assert.ok(movement.travel>0 && movement.visible>0);
  assert.equal(movement.outside,0);
  const first = rail.locator('article').first();
  const x = () => first.evaluate(el => new DOMMatrix(getComputedStyle(el).transform).m41);
  if (!mobile) {
    await rail.hover();
    await page.waitForTimeout(950);
    const stopped = await x();
    await frames(page,8);
    assert.equal(await x(),stopped,'hover settled');
    await page.mouse.move(5,5);
    await frames(page,10);
    assert.ok(await x()<stopped,'resumed');
    await page.getByRole('button',{name:'Pause programs'}).click();
    await page.waitForTimeout(950);
    const paused = await x();
    await frames(page,8);
    assert.equal(await x(),paused,'manual pause');
    await page.getByRole('button',{name:'Play programs'}).click();
    await frames(page,10);
    assert.ok(await x()<paused,'manual play');
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await frames(page);
  const still = await x();
  await frames(page,8);
  assert.equal(await x(),still);
  if (mobile) {
    const cdp = await page.context().newCDPSession(page);
    const swipe = async (offsets,end='touchEnd') => {
      const box = await rail.boundingBox();
      const touch = (type,dx,dy) => cdp.send('Input.dispatchTouchEvent',{type,
        touchPoints:type==='touchEnd'||type==='touchCancel'?[]:[{x:width/2+dx,y:box.y+box.height/2+dy}]});
      await touch('touchStart',0,0);
      for (const [dx,dy] of offsets) await touch('touchMove',dx,dy);
      await touch(end);
      await frames(page);
    };
    const y = await page.evaluate(()=>scrollY);
    await swipe([[-8,-10],[-10,-44],[-13,-70]]);
    assert.ok(await page.evaluate(()=>scrollY)>y,'native vertical pan');
    assert.equal(await x(),still,'vertical pan retained card');
    await swipe([[-16,0],[-65,1]],'touchCancel');
    assert.equal(await x(),still,'cancelled drag restored card');
    await swipe([[-15,0],[-60,1],[-105,2]]);
    assert.ok(await x()<still-200,'horizontal swipe advanced');
  }
  await first.locator('a').focus();
  await page.keyboard.press('ArrowRight');
  const centered = () => page.evaluate(() => {
    const rect = document.activeElement.closest('article').getBoundingClientRect();
    return Math.abs(rect.left+rect.width/2-innerWidth/2)<1;
  });
  assert.ok(await centered(),'arrow focus');
  if (!mobile) {
    const next = page.locator('.controls button').last();
    const count = await rail.locator('article:not([aria-hidden])').count();
    for (let i=1;i<count;i++) await next.click();
    await next.focus();
    await page.keyboard.press('Tab');
    assert.ok(await centered(),'wrapped Tab focus');
  } else {
    await page.locator('.menu').tap();
    const news = page.locator('#navigation a[href="/news.html"]');
    await news.focus();
    const [tab] = await Promise.all([
      page.context().waitForEvent('page',{timeout:9000}),
      page.keyboard.press('ControlOrMeta+Enter')
    ]);
    await tab.waitForURL('**/news.html',{waitUntil:'networkidle',timeout:9000});
    await tab.close();
    assert.equal(await page.locator('.menu').getAttribute('aria-expanded'),'true','new tab keeps menu open');
    assert.ok(await news.evaluate(el=>el===document.activeElement),'original tab retains focus');
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('.menu').evaluate(el=>el===document.activeElement));
    await page.locator('.menu').tap();
  }
  await page.emulateMedia({reducedMotion:'no-preference'});
  // Hold the real slide so even a slow runner can switch preference mid-animation.
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded',()=>{
    const slide = document.querySelector('#navigation .route-line')?.getAnimations()[0];
    if (slide) slide.pause();
  }));
  await page.locator('#navigation a[href="/news.html"]').click();
  const animations = () => page.locator('#navigation .route-line').evaluate(el=>el.getAnimations().length);
  assert.equal(await animations(),mobile?0:1);
  if (!mobile) {
    await page.goto('/midsa.html');
    await page.locator('#navigation a[href="/news.html"]').click();
    assert.equal(await animations(),1,'alternate Home URL slides to News');
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await frames(page);
  assert.equal(await animations(),0);
  await page.locator('#grid .card').first().press('Enter');
  await page.waitForURL('**/article.html?slug=*');
  if (!mobile) {
    await page.emulateMedia({reducedMotion:'no-preference'});
    const card = page.locator('#more a.card').first();
    await card.evaluate(el=>el.scrollIntoView({behavior:'instant',block:'center'}));
    await frames(page);
    const title = card.locator('.story-heading');
    const box = await title.boundingBox();
    await card.hover({position:{x:20,y:20}});
    await page.waitForFunction(()=>gsap.getProperty('#more .ph','rotationY')>.1);
    assert.deepEqual(await title.boundingBox(),box);
    await page.mouse.down();
    await page.waitForFunction(()=>gsap.getProperty('#more .ph','z')<0);
    await page.mouse.move(3,3);
    await page.mouse.up();
    await page.waitForFunction(()=>!document.querySelector('.card.tracking'));
    assert.equal(await card.locator('.ph').first().evaluate(el=>el.style.transform),'');
  }
  await page.goBack();
  assert.equal(await page.locator('#grid .card').count(),4);
  if (!mobile) {
    await page.route('**/assets/gsap-*.js',route=>route.abort());
    await page.goto('/');
    assert.ok(await page.evaluate(()=>!window.gsap));
    await dots.evaluate(el=>scrollBy({top:el.getBoundingClientRect().top-innerHeight+100,behavior:'instant'}));
    await frames(page);
    assert.equal(await page.locator('.dots.forming').count(),1);
    await page.emulateMedia({reducedMotion:'reduce'});
    await frames(page);
    assert.equal(await page.locator('.dots.forming').count(),0);
    assert.equal(await page.locator('.count').textContent(),String(total));
    await page.locator('#navigation a[href="/about/"]').click();
    assert.equal(await animations(),0);
    assert.equal(new URL(page.url()).pathname,'/about/');
  }
  console.log(width,'passed');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
