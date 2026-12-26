// Isolated end-to-end checks. Never start a writer against the working data directory.
process.env.PLAYWRIGHT_BROWSERS_PATH ||= '0';
const {chromium, firefox, webkit} = require('playwright');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {randomUUID} = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');

const password = randomUUID();
const snapshot = process.argv.includes('--screenshots');
const sizes = [[320,640],[360,800],[390,844],[768,1024],[1024,768],[1366,768],[1440,900],[667,375]];
async function geometry(page, waitForFonts = true) {
  if (waitForFonts) await page.waitForFunction(() => document.fonts.status === 'loaded');
  const result = await page.locator('body').evaluate(el => {
    const width = document.documentElement.clientWidth;
    const overflow = [...el.querySelectorAll('a,button,h1,h2,h3,input,textarea,p,.prose')].filter(n => {
      const box = n.getBoundingClientRect();
      return box.width && !n.closest('.skip') && (box.left < -1 || box.right > width+1);
    }).map(n => n.outerHTML.slice(0,65));
    return {width, scroll:document.documentElement.scrollWidth, overflow};
  });
  assert.deepEqual(result, {width:result.width,scroll:result.width,overflow:[]}, page.url()+' '+JSON.stringify(result));
}
async function run(browser, base, capture) {
  console.log(browser.browserType().name(), 'checking public layouts');
  const page = await browser.newPage({baseURL:base,reducedMotion:'reduce'});
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  async function snap(name) {
    if(capture) {
      fs.mkdirSync('docs/screenshots',{recursive:true});
      await page.screenshot({path:'docs/screenshots/'+name+'.png',fullPage:true});
    }
  }
  for(const [width,height] of sizes) {
    await page.setViewportSize({width,height});
    await page.goto('/');
    await page.locator('#stories .card').first().waitFor();
    assert.equal(await page.locator('#stories .card').count(),3);
    assert.deepEqual(await page.locator('#stories .ph').allTextContents(), Array(3).fill('[placeholder]'));
    assert.ok(await page.locator('#stories .ph').evaluateAll(slots => slots.every(slot => slot.offsetHeight >= 80)));
    assert.deepEqual(await page.locator('#panels .ph').allTextContents(), Array(6).fill('[placeholder]'));
    const compact = width <= 704 || (width <= 960 && height <= 512);
    assert.equal(await page.locator('#featured .card:visible').count(),compact ? 3 : 9);
    assert.equal(await page.locator('.more-news').isVisible(),compact);
    assert.equal(await page.locator('#featured .heading .arrow').isVisible(),!compact);
    assert.equal(await page.locator('#identity').textContent(),'MIDSA');
    assert.ok(await page.locator('.motion').isHidden());
    assert.equal(await page.locator('.tiles').evaluateAll(grids => grids.flatMap(grid=>grid.getAnimations({subtree:true})).length),0);
    assert.equal(await page.locator('#stories .card:visible').count(),3);
    assert.ok(await page.locator('.tiles').evaluate(grid => {
      const hero = grid.parentElement.getBoundingClientRect();
      const cells = [...grid.children].filter(cell=>cell.offsetWidth);
      const last = cells.at(-1).getBoundingClientRect();
      const first = cells[0].getBoundingClientRect();
      return Math.abs(first.left-hero.left) < 1 && Math.abs(first.top-hero.top) < 1
        && Math.abs(last.right-hero.right) < 1 && Math.abs(last.bottom-hero.bottom) < 1
        && cells.every(c=>getComputedStyle(c).boxShadow==='none')
        && cells.length===20 && cells.filter(c=>c.children.length===1).length===7
        && new Set(cells.map(c=>c.offsetLeft)).size===5 && new Set(cells.map(c=>c.offsetTop)).size===4;
    }));
    await geometry(page);
    const metrics = await page.evaluate(() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      return [rect('.identity img').bottom <= rect('#identity').top, rect('.quick a[href=\"news.html\"]').top < innerHeight,
        Math.round(rect('#join').top-rect('#programs').bottom), document.querySelector('.identity img').naturalWidth];
    });
    assert.deepEqual(metrics,[true,true,compact?32:48,480],JSON.stringify({width,metrics}));
    if ([390,1440].includes(width)) await snap('home-'+width);
    if (width === 390) {
      await page.click('.menu');
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(()=>document.activeElement.className),'menu');
      await page.click('.menu');
      await page.click('#navigation a[href$="#help"]');
      await page.waitForURL('**/#help');
      await page.waitForSelector('#navigation a[href="#help"][aria-current="location"]',{state:'attached'});
      assert.ok(await page.locator('#help').evaluate(e=>e.getBoundingClientRect().top>=-1));
    }
  }
  for (const [width,height] of sizes.filter(([w]) => [320,390,768,1024,1440].includes(w))) {
    await page.setViewportSize({width,height});
    for (const url of ['/news.html','/article.html?slug=missing','/admin.html']) {
      await page.goto(url);
      // WebKit skips links by default unless full keyboard access is enabled.
      if (browser.browserType() === webkit) await page.locator('.skip').focus();
      else await page.keyboard.press('Tab');
      assert.equal(await page.locator('.skip:focus').count(),1,url+' skip link');
      await page.keyboard.press('Enter');
      await page.locator('#main:focus').waitFor();
      if (url === '/admin.html') {
        await page.keyboard.press('Tab');
        assert.equal(await page.locator('#pw:focus').count(),1);
        assert.notEqual(await page.locator('#pw').evaluate(el=>getComputedStyle(el).outlineStyle),'none');
      } else {
        if (width <= 896) await page.click('.menu');
        assert.deepEqual(await page.locator('#navigation a:visible').allTextContents(),
          ['Home','News','Resources','Help Desk','About MIDSA','Officer login']);
      }
      await geometry(page);
    }
  }
  await page.setViewportSize({width:390,height:844});
  await page.route('**/*.woff2', route => route.abort());
  await page.goto('/');
  await geometry(page);
  await page.addStyleTag({content:':root { font-size: 200% }'});
  assert.ok(await page.locator('.quick').evaluate(el=>el.offsetHeight < innerHeight / 4));
  await geometry(page);
  await page.unroute('**/*.woff2');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.goto('/');
  const animationState = () => page.locator('.tiles').first().evaluate(el => el.getAnimations({subtree:true}).map(a=>a.playState));
  const playing = await animationState();
  assert.ok(playing.length === 7 && playing.every(s=>s==='running'));
  assert.ok(await page.locator('.tiles b').evaluateAll(tiles => tiles.every(tile =>
    getComputedStyle(tile,'::before').content === '""' &&
    getComputedStyle(tile,'::after').content === '"[placeholder]"')));
  await page.click('.motion');
  assert.ok((await animationState()).every(s=>s==='paused'));
  const faces = await page.locator('.tiles b').first().evaluate(tile => {
    const [animation] = tile.getAnimations();
    const front = getComputedStyle(tile,'::before'), back = getComputedStyle(tile,'::after');
    const blue = getComputedStyle(tile.closest('.hero')).backgroundColor;
    const orientations = [0,2000].map(time => {
      animation.currentTime = time;
      return Math.round(new DOMMatrix(getComputedStyle(tile).transform).m33);
    });
    return [front.backgroundColor === blue && back.backgroundColor === blue,
      front.boxShadow,back.boxShadow,
      front.backfaceVisibility,back.backfaceVisibility,...orientations];
  });
  assert.deepEqual(faces,[true,'none','none','hidden','hidden',1,-1]);
  await page.click('.motion');
  assert.ok((await animationState()).every(s=>s==='running'));
  assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).scrollBehavior),'smooth');
  await page.setViewportSize({width:1280,height:850});
  const lead = page.locator('#stories .card').first();
  const second = page.locator('#stories .card').nth(1);
  assert.ok((await lead.boundingBox()).width > (await second.boundingBox()).width);
  await lead.hover();
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('#stories .card .sheet')).transform.startsWith('matrix3d('));
  await page.mouse.move(0,0);
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('#stories .card .sheet')).transform === 'none');
  const panel = page.locator('#panels .card').first();
  const tile = await panel.boundingBox();
  assert.ok(tile.width >= 250 && tile.height >= 300);
  assert.ok(await page.locator('#stories .card').evaluateAll(cards =>
    cards.every(card=>card.querySelector('.card-body').offsetHeight < card.querySelector('.ph').offsetHeight)));
  assert.ok(tile.x < (await lead.boundingBox()).x);
  assert.ok((await page.locator('#panels .card').last().boundingBox()).y >= tile.y + tile.height);
  const details = panel.locator('.card-body');
  assert.equal(await details.evaluate(el=>getComputedStyle(el).opacity),'0');
  await panel.hover();
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('#panels .card-body')).opacity === '1');
  assert.equal((await panel.boundingBox()).height,tile.height);
  await page.mouse.move(0,0);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('#stories .card').last().focus();
  await page.keyboard.press('Tab');
  // Windows WebKit skips links in its default Tab order. Focus the panel in keyboard mode.
  if (browser.browserType().name() === 'webkit') await panel.focus();
  assert.ok(await panel.evaluate(el=>el === document.activeElement));
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('#panels .card-body')).opacity === '1');
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('#panels .card-body')).opacity === '0');
  const phone = await browser.newPage({baseURL:base,viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'});
  await phone.goto('/');
  await phone.locator('#stories .card').first().waitFor();
  assert.equal(await phone.locator('#featured .card:visible').count(),3);
  assert.ok(await phone.locator('#stories .card').evaluateAll(cards=>{
    const [lead, left, right] = cards.map(card=>card.getBoundingClientRect());
    return Math.abs(left.top-right.top) < 1 && Math.abs(left.right-right.left) < 1
      && Math.abs(lead.bottom-left.top) < 1 && Math.abs(lead.width-left.width-right.width) < 1;
  }));
  await phone.locator('.quick a[href="#help"]').tap();
  await phone.waitForURL('**/#help');
  assert.ok(await phone.locator('#help h2').evaluate(el=>el.getBoundingClientRect().top < innerHeight));
  await phone.locator('footer a[href="#top"]').tap();
  await phone.locator('.more-news').tap();
  await phone.waitForURL('**/news.html');
  await phone.locator('#grid .card').first().waitFor();
  assert.equal(await phone.locator('#grid .card').count(),9);
  await phone.setViewportSize({width:820,height:1180});
  await phone.goto('/');
  const cover = phone.locator('#panels .card').first();
  await cover.waitFor();
  await cover.tap();
  assert.equal(await phone.locator('#panels .open').count(),1);
  await cover.tap();
  await phone.waitForURL('**/article.html?slug=outreach-science');
  await phone.close();
  assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).scrollBehavior),'auto');
  await page.setViewportSize({width:390,height:844});
  await page.goto('/news.html');
  await page.locator('.demo').waitFor();
  assert.equal(await page.locator('#grid .card').count(),9);
  assert.deepEqual(await page.locator('#grid .ph').allTextContents(), Array(9).fill('[placeholder]'));
  await snap('news-390');
  await page.fill('#q','calculus');
  await page.click('.card');
  await page.locator('.article .prose').waitFor();
  assert.equal(await page.locator('.article .cover').textContent(),'[placeholder]');
  assert.equal(await page.locator('#grid .placeholder').count(),3);
  assert.match(await page.title(),/calculus click .* MIDSA/);
  await page.click('#back');
  await page.locator('.card').waitFor();
  assert.equal(await page.inputValue('#q'),'calculus');
  await page.goto('/news.html?empty');
  await page.getByText('No news has been posted yet.').waitFor();
  await page.goto('/article.html?slug=missing');
  await page.getByText('Story not found').waitFor();
  await page.route('**/api/news',route => route.fulfill({status:503,body:'Unavailable'}));
  for(const url of ['/','/news.html','/article.html?slug=missing']) {
    await page.goto(url);
    await page.locator('.retry').waitFor();
  }
  await page.unroute('**/api/news');
  console.log(browser.browserType().name(), 'checking editor and archive');
  await page.goto('/admin.html');
  await snap('editor-login');
  await page.fill('#pw',password);
  await page.click('#signIn');
  await page.click('#newBtn');
  await page.locator('#title').waitFor();
  await snap('editor-form');
  await page.fill('#title','Synthetic bulletin');
  await page.fill('#body','## Test section\n\n**Example** <em>literal</em>');
  await page.selectOption('#category','events');
  await page.setInputFiles('#file','assets/logo.png');
  await page.waitForFunction(()=>document.querySelector('#cover').value.startsWith('/uploads/'));
  await page.locator('#coverCrop').waitFor();
  assert.equal((await page.request.get(await page.inputValue('#cover'))).status(),404);
  await page.fill('#alt','Test mark');
  await page.fill('#caption','Caption');
  await page.fill('#credit','Fixture');
  await page.selectOption('#status','published');
  await page.fill('#publishedAt','2099-12-31');
  await page.getByText(/Scheduled for/).first().waitFor();
  await geometry(page);
  await page.click('#saveBtn');
  await page.locator('#rows li').first().waitFor();
  const feed = async () => (await (await page.request.get('/api/news')).json()).articles;
  assert.equal((await feed()).length,0);
  const headers = {'X-Admin-Token':await page.evaluate(()=>sessionStorage.getItem('midsa_token'))};
  const admin = await (await page.request.get('/api/admin/news',{headers})).json();
  const article = admin.articles[0];
  assert.equal((await page.request.get(article.cover)).status(),404);
  assert.equal((await page.request.get(article.cover,{headers})).status(),200);
  assert.equal(article.caption,'Caption');
  assert.equal(article.slug,'synthetic-bulletin');
  const edit = '/api/admin/articles/'+article.slug;
  assert.equal((await page.request.put(edit,{headers,data:{...article,slug:'changed'}})).status(),400);
  assert.equal((await page.request.put(edit,{headers,data:{...article,publishedAt:'2026-02-31'}})).status(),400);
  assert.ok((await page.request.put(edit,{headers,data:{...article,publishedAt:admin.today}})).ok());
  assert.equal((await feed()).length,1);
  assert.equal((await page.request.get(article.cover)).status(),200);
  await page.goto('/news.html?category=retired');
  assert.equal(await page.locator('.demo').count(),0);
  await page.getByText(/That category is unavailable/).waitFor();
  const events = page.locator('button[data-cat="events"]');
  await events.focus();
  await page.keyboard.press('Enter');
  assert.equal(await events.getAttribute('aria-pressed'),'true');
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.cat),'events');
  await page.fill('#q','BULLETIN');
  await page.click('.card');
  await page.locator('.article .prose strong').waitFor();
  assert.equal(await page.locator('.prose em').count(),0);
  assert.equal(await page.locator('.cover').getAttribute('alt'),'Test mark');
  assert.match(await page.textContent('figcaption'),/Fixture/);
  await page.click('#back');
  await page.locator('.card').waitFor();
  assert.equal(await page.inputValue('#q'),'BULLETIN');
  await page.click('#clear');
  assert.equal(await page.inputValue('#q'),'');
  const long = {...article,title:'X'.repeat(200),body:'https://example.invalid/'+'a'.repeat(500),excerpt:'Z'.repeat(300),publishedAt:admin.today};
  assert.ok((await page.request.put(edit,{headers,data:long})).ok());
  for (const url of ['/','/news.html','/article.html?slug='+article.slug,'/admin.html']) {
    await page.goto(url);
    await page.locator(url==='/'||url==='/news.html'?'.card':url==='/admin.html'?'#rows li':'.prose').first().waitFor();
    for (const [width,height] of sizes) {
      await page.setViewportSize({width,height});
      await geometry(page);
    }
  }
  assert.ok((await page.request.delete(edit,{headers})).ok());
  assert.equal((await feed()).length,0);
  assert.equal((await page.request.head(article.cover)).status(),404);
  const fixtures = [1,2,3,4].map(i => ({...article,slug:'item-'+i,title:'Item '+i,
    publishedAt:'2020-01-0'+i,featured:i===1,cover:i%2 ? article.cover : ''}));
  for (const data of fixtures) {
    assert.ok((await page.request.post('/api/admin/articles',{headers,data})).ok());
    await page.goto('/');
    await page.locator('.card').first().waitFor();
    assert.equal(await page.locator('.card').count(),Math.min(3,fixtures.indexOf(data)+1));
    await geometry(page);
  }
  assert.deepEqual(await page.locator('.card h3').allTextContents(),['Item 1','Item 4','Item 3']);
  for(const item of fixtures) {
    assert.ok((await page.request.delete('/api/admin/articles/'+item.slug,{headers})).ok());
  }
  for (const url of ['/news.json','/server.py','/package.json','/node_modules/playwright/package.json']) {
    assert.equal((await page.request.get(url)).status(),404);
  }
  assert.equal((await page.request.get('/api/admin/news')).status(),401);
  console.log(browser.browserType().name(), 'checking script-free navigation');
  const simple = await browser.newPage({baseURL:base,javaScriptEnabled:false,viewport:{width:320,height:640}});
  await simple.goto('/');
  assert.ok(await simple.isVisible('#navigation a'));
  await geometry(simple, false);
  assert.deepEqual(errors,[]);
  console.log(browser.browserType().name(),browser.version(),'passed');
}
async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'midsa-test-'));
  let server;
  try {
    for(const file of fs.readdirSync('.').filter(n => /\.(html|css|js)$/.test(n)||n==='manage.py'||n==='server.py'||n==='assets'||n==='portal')) {
      fs.cpSync(file,path.join(tmp,file),{recursive:true});
    }
    const env = {...process.env,MIDSA_ADMIN_PASSWORD:password,MIDSA_DATA_DIR:path.join(tmp,'var')};
    require('node:child_process').execFileSync(process.env.PYTHON || 'python',
      ['-B','manage.py','migrate','--noinput'],{cwd:tmp,env});
    const launch = 'import server,sys,threading; http=server.make_server("127.0.0.1",0); threading.Thread(target=http.serve_forever,daemon=True).start(); print(http.server_port,flush=True); sys.stdin.read(); http.shutdown(); http.server_close()';
    server = spawn(process.env.PYTHON || 'python',['-B','-c',launch],
      {cwd:tmp, env,stdio:['pipe','pipe','ignore']});
    const port = await new Promise((resolve,reject) => {
      server.once('error',reject);
      server.once('exit',code => reject(new Error('Test server exited before startup with code '+code)));
      server.stdout.once('data',data => resolve(Number(data.toString())));
    });
    const browsers = process.argv.includes('--all') ? [chromium,firefox,webkit] : [chromium];
    for(const type of browsers) {
      const browser = await type.launch(type===chromium ? {channel:'chrome'} : {});
      try {await run(browser,'http://127.0.0.1:'+port,snapshot && type===chromium);}
      finally {await browser.close();}
    }
  } finally {
    if(server && server.exitCode===null && server.pid) {server.stdin.end();await once(server,'exit');}
    fs.rmSync(tmp,{recursive:true,force:true,maxRetries:3});
  }
}
main().catch(error=>{console.error(error);process.exitCode=1});
