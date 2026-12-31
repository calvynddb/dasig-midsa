// Isolated end-to-end checks. Never start a writer against the working data directory.
process.env.PLAYWRIGHT_BROWSERS_PATH ||= '0';
const {chromium, firefox, webkit} = require('playwright');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {randomUUID} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const username = 'synthetic-editor';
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
async function run(browser, base, capture, pdf) {
  console.log(browser.browserType().name(), 'checking public layouts');
  async function localPage(options) {
    const page = await browser.newPage({baseURL:base,serviceWorkers:'block',...options});
    await page.context().route('**/*', route =>
      new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    return page;
  }
  const page = await localPage({reducedMotion:'reduce'});
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => {
    if (msg.type()==='error' && /content security policy/i.test(msg.text())) errors.push(msg.text());
  });
  // Playwright's WebKit screenshot sync injects an inline style. Keep the strict CSP check on every engine.
  async function snap(name) {
    if(capture) {
      fs.mkdirSync(capture,{recursive:true});
      await page.screenshot({path:capture+'/'+name+'.png',fullPage:true,caret:"initial"});
    }
  }
  for(const [width,height] of sizes) {
    await page.setViewportSize({width,height});
    for(const url of ['/','/news.html','/article.html?slug=missing']) {
      const response = await page.goto(url);
      assert.equal(response.status(),url.startsWith('/article') ? 404 : 200);
      await geometry(page);
      assert.equal(await page.locator('.card').count(),0);
      assert.equal(await page.locator('main').getByText(/\[placeholder\]/).count(),0);
      if (url==='/') {
        assert.equal(await page.locator('#identity').textContent(),'MIDSA');
        assert.equal(await page.locator('.identity img').evaluate(img=>img.naturalWidth),480);
        assert.equal(await page.locator('.orbit').count(),3);
        assert.equal(await page.evaluate(()=>document.getAnimations().length),0);
        assert.ok(await page.getByText(/No news has been posted/).isVisible());
        for (const path of ['/resources/','/help/','/officers/']) {
          assert.equal(await page.locator('#navigation a[href="'+path+'"]').count(),1);
        }
      }
      if (width===320 || width===390 || width===1440) await snap((url==='/'?'home':url.split('.')[0].slice(1))+'-'+width);
      if (await page.locator('.menu').isVisible()) {
        await page.locator('.menu').focus();
        await page.keyboard.press('Enter');
        assert.equal(await page.locator('.menu').getAttribute('aria-expanded'),'true');
        await geometry(page);
        await page.keyboard.press('Escape');
        assert.equal(await page.evaluate(()=>document.activeElement.className),'menu');
      }
    }
  }
  await page.goto('/');
  console.log(browser.browserType().name(), 'checking breakpoints and direct anchors');
  for (const width of [699,701,799,801,895,897,899,901,1099,1101,320]) {
    await page.setViewportSize({width,height:width%4===1 ? 759 : 761});
    await page.evaluate(()=>scrollTo(0,document.body.scrollHeight/2));
    await geometry(page);
    if (await page.locator('.menu').isVisible()) await page.click('.menu');
    const fits = await page.locator('.mast').evaluate(header=>{
      const bounds = header.getBoundingClientRect();
      const links = [...header.querySelectorAll('a,button')].map(a=>a.getBoundingClientRect()).filter(r=>r.width);
      return links.every((r,i)=>r.top>=bounds.top-1 && r.bottom<=Math.max(bounds.bottom,header.querySelector("nav").getBoundingClientRect().bottom)+1 &&
        links.slice(i+1).every(s=>r.right<=s.left || s.right<=r.left || r.bottom<=s.top || s.bottom<=r.top));
    });
    assert.ok(fits,'Header controls at '+width);
    await page.keyboard.press('Escape');
  }
  for (const id of ['about','programs','join','help','resources','contact','top']) {
    await page.goto('/midsa.html#'+id);
    await page.waitForFunction(id=>{
      const rect = document.getElementById(id).getBoundingClientRect();
      return rect.top>=-1 && rect.top<innerHeight;
    },id);
  }
  await page.evaluate(()=>document.documentElement.style.fontSize='200%');
  await geometry(page);
  await page.route('**/*.woff2',route=>route.abort());
  await page.goto('/news.html');
  await geometry(page);
  await page.unroute('**/*.woff2');
  console.log(browser.browserType().name(), 'checking editor and archive');
  await page.goto('/admin.html');
  await snap('editor-login');
  assert.equal(new URL(page.url()).pathname,'/officers/login/');
  assert.equal(new URL(page.url()).searchParams.get('next'),'/admin.html');
  await page.fill('[name=username]',username);
  await page.fill('[name=password]',password);
  await page.press('[name=password]','Enter');
  await page.waitForURL('**/officers/news/');
  const originalSize = page.viewportSize();
  for (const width of [320, 1440]) {
    await page.setViewportSize({width,height:800});
    for (const section of ['', 'accounts/', 'activate/']) {
      assert.equal((await page.goto('/officers/'+section)).status(),200,section);
      await geometry(page);
      await snap('officer-'+(section.slice(0,-1)||'queue')+'-'+width);
    }
  }
  await page.setViewportSize(originalSize);
  await page.goto('/officers/');
  await page.locator('main a[href="/officers/news/"]').last().click();
  assert.equal((await page.request.get('/api/admin/news')).status(),200);
  assert.equal((await page.request.post('/officers/news/categories/',{data:{name:'No CSRF'}})).status(),403);
  const reader = await browser.newContext({baseURL:base});
  assert.equal((await reader.request.get('/officers/news/')).status(),403);
  const submit = async action => {
    const [response] = await Promise.all([page.waitForNavigation(), page.click('button[value="'+action+'"]')]);
    assert.ok(response.ok(), action + "" + response.status() + (await page.locator("body").innerText()).slice(0,700));
  };
  const reviewer = await localPage();
  await reviewer.goto('/officers/login/');
  await reviewer.fill('[name=username]','synthetic-reviewer');
  await reviewer.fill('[name=password]',password);
  await reviewer.press('[name=password]','Enter');
  await reviewer.waitForURL('**/officers/');
  const approve = async () => {
    await submit('submit');
    assert.equal(await page.locator('button[value=approve]').count(),0);
    await page.getByText('A different publisher must approve this submission.').waitFor();
    await reviewer.goto(page.url());
    const [response] = await Promise.all([reviewer.waitForNavigation(),reviewer.click('button[value=approve]')]);
    assert.ok(response.ok());
    await page.reload();
    await page.locator('#id_title').waitFor();
  };
  const archive = async url => {
    await page.goto(url);
    await page.getByText('Archive options').click();
    await submit('archive');
  };
  const feed = async () => (await (await reader.request.get('/api/news')).json()).articles;
  for (const path of ['/officers/documents/', '/officers/documents/new/', '/resources/', '/officers/help/',
                      '/officers/help/knowledge/', '/officers/news/new/']) {
    assert.equal((await page.goto(path)).status(),200,path);
    if (path === '/resources/') {
      assert.equal(await page.locator('footer small').evaluate(el=>getComputedStyle(el).color),'rgb(255, 255, 255)');
      await page.locator('.library-status').waitFor();
    }
    for (const width of [320,390,1440]) {
      await page.setViewportSize({width,height:844});
      await geometry(page);
      await snap(path.split('/').filter(Boolean).join('-')+'-'+width);
    }
  }
  const today = await page.inputValue('#id_publishedAt');
  await page.fill('#id_title','Synthetic bulletin');
  await page.fill('#id_body','## Test section\n\n**Example** <em>literal</em>');
  await page.selectOption('#id_category','events');
  await page.setInputFiles('#id_image','assets/logo.png');
  await page.fill('#id_alt','Test mark');
  await page.fill('#id_caption','Caption');
  await page.fill('#id_credit','Fixture');
  await page.fill('#id_publishedAt','2099-12-31');
  await approve();
  const edit = page.url();
  await page.getByText('scheduled',{exact:true}).waitFor();
  const savedCover = await page.locator('figure img').getAttribute('src');
  assert.equal((await feed()).length,0);
  assert.equal((await reader.request.get(savedCover)).status(),404);
  assert.equal((await page.request.get(savedCover)).status(),200);
  assert.ok(await page.isDisabled('#id_slug'));
  await page.fill('#id_publishedAt',today);
  await approve();
  const [article] = await feed();
  assert.equal(article.slug,'synthetic-bulletin');
  assert.equal(article.caption,'Caption');
  await require('./motion.cjs')(await localPage({reducedMotion:'no-preference'}), geometry);
  const phone = await localPage({viewport:{width:320,height:640},hasTouch:true,reducedMotion:'no-preference'});
  await phone.goto('/');
  await phone.tap('.launch');
  assert.equal(await phone.locator('.charged').count(),1);
  await phone.close();
  assert.equal((await reader.request.get(savedCover)).status(),200);
  assert.equal((await feed()).length,1);
  for (const width of [320,1440]) {
    await page.setViewportSize({width,height:900});
    await geometry(page);
    await snap('saved-preview-'+width);
  }
  const preview = await page.locator('.prose').innerText();
  await page.goto('/news.html?category=retired');
  assert.equal(await page.locator('#grid .card').count(),1);
  await page.getByText(/That category is unavailable/).waitFor();
  await page.locator('form[role=search] details:not([open]) summary').click();
  await page.selectOption('select[name=category]','events');
  await page.fill('#q','BULLETIN');
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await page.waitForURL(url=>url.searchParams.get('category')==='events' && url.searchParams.get('q')==='BULLETIN');
  assert.equal(await page.inputValue('select[name=category]'),'events');
  await page.click('.card');
  await page.locator('.article .prose strong').waitFor();
  assert.equal(await page.locator('.prose em').count(),0);
  assert.equal(await page.locator('.prose').innerText(),preview);
  assert.equal(await page.locator('.cover').getAttribute('alt'),'Test mark');
  assert.match(await page.textContent('figcaption'),/Fixture/);
  for (const width of [320,1440]) {
    await page.setViewportSize({width,height:900});
    await geometry(page);
    await snap('published-'+width);
  }
  await page.click('#back');
  await page.waitForURL('**/news.html?*');
  await page.locator('.card').waitFor();
  assert.equal(await page.inputValue('#q'),'BULLETIN');
  await page.click('#clear');
  await page.waitForURL('**/news.html');
  assert.equal(await page.inputValue('#q'),'');
  await page.goto(edit);
  await page.fill('#id_title','X'.repeat(200));
  await page.fill('#id_body','https://example.invalid/'+'a'.repeat(500));
  await page.fill('#id_excerpt','Z'.repeat(300));
  await approve();
  for (const url of ['/','/news.html','/article.html?slug='+article.slug,edit,'/officers/news/']) {
    await page.goto(url);
    await page.locator(url==='/'||url==='/news.html'?'.card':url==='/officers/news/'?'article':'.prose').first().waitFor();
    for (const [width,height] of sizes) {
      await page.setViewportSize({width,height});
      await geometry(page);
    }
  }
  await archive(edit);
  assert.equal((await feed()).length,0);
  assert.equal((await reader.request.head(savedCover)).status(),404);
  const fixtures = [];
  for (const i of [1,2,3,4]) {
    await page.goto('/officers/news/new/');
    await page.fill('#id_title','Item '+i);
    await page.fill('#id_body','Synthetic');
    await page.fill('#id_publishedAt','2020-01-0'+i);
    if (i===1) await page.check('#id_featured');
    if (i%2) {
      await page.setInputFiles('#id_image','assets/logo.png');
      await page.fill('#id_alt','Fixture');
      await page.fill('#id_credit','Fixture');
    }
    await approve();
    fixtures.push(page.url());
    await page.goto('/');
    await page.locator('.card').first().waitFor();
    assert.equal(await page.locator('.card').count(),Math.min(4,i));
    await geometry(page);
  }
  assert.deepEqual(await page.locator('.card h3').allTextContents(),['Item 1','Item 4','Item 3','Item 2']);
  for (const width of [320,1440]) {
    await page.setViewportSize({width,height:900});
    for (const route of ['/', '/news.html']) {
      await page.goto(route);
      await geometry(page);
      await snap((route==='/'?'home':'archive')+'-stories-'+width);
    }
  }
  for(const url of fixtures) await archive(url);
  for (const url of ['/news.json','/server.py','/package.json','/node_modules/playwright/package.json']) {
    assert.equal((await page.request.get(url)).status(),404);
  }
  console.log('Checking PDF review, download and withdrawal');
  await page.goto('/officers/documents/new/');
  for (const [key,value] of Object.entries({
    slug:'fixture',title:'Synthetic guide',category:'Guides',issuer:'Fixture office',
    source_url:'https://example.invalid/guide',summary:'Synthetic PDF review',
    effective:today,review_due:'2099-12-31'
  })) await page.fill('#id_'+key,value);
  await page.selectOption('#id_audience','public');
  await page.setInputFiles('#id_upload',{name:'test.pdf',mimeType:'application/pdf',buffer:pdf});
  await page.getByText('Submit for review',{exact:true}).click();
  await page.getByText('A different document manager must approve this version.').waitFor();
  const reviewPath = await page.getByText(/Download PDF for review/).getAttribute('href');
  const publicPath = reviewPath.replace('/officers/documents/','/resources/');
  assert.equal((await reader.request.get(reviewPath)).status(),403);
  assert.equal((await reader.request.get(publicPath)).status(),404);
  await reviewer.goto(page.url());
  assert.deepEqual(await (await reviewer.request.get(reviewPath)).body(),pdf);
  await reviewer.getByText('Approve for public access').click();
  await reviewer.getByText('Archive current version').waitFor();
  await page.goto('/resources/');
  await page.focus('[name=q]');
  assert.equal(await page.locator('[name=q]:focus').count(),1);
  assert.notEqual(await page.locator('[name=q]').evaluate(el=>getComputedStyle(el).outlineStyle),'none');
  await page.goto('/resources/fixture/');
  await geometry(page);
  await snap('approved-pdf');
  assert.equal(await page.getByText(/Download PDF/).getAttribute('href'),publicPath);
  const download = await reader.request.get(publicPath);
  assert.equal(download.headers()['content-type'],'application/pdf');
  assert.deepEqual(await download.body(),pdf);
  await reviewer.getByText('Archive current version').click();
  await reviewer.getByText('Archived',{exact:true}).waitFor();
  assert.equal((await reader.request.head(publicPath)).status(),404);
  await reader.close();
  await page.goto('/officers/');
  await page.locator('form[action="/officers/logout/"] button').click();
  await page.waitForURL('**/officers/login/**');
  assert.equal((await page.request.get('/api/admin/news')).status(),401);
  console.log(browser.browserType().name(), 'checking script-free navigation');
  const simple = await localPage({javaScriptEnabled:false,viewport:{width:320,height:640}});
  await simple.goto('/');
  assert.ok(await simple.isVisible('#navigation a'));
  assert.equal(await simple.isVisible('.launch'),false);
  await geometry(simple, false);
  await checkHelp(simple,capture,reviewer);
  assert.deepEqual(errors,[]);
  console.log(browser.browserType().name(),browser.version(),'passed');
}
async function checkHelp(simple,capture,reviewer) {
  console.log('Checking script-free Help Desk');
  simple.setDefaultTimeout(7500);
  await simple.locator('#help a[href="/help/"]').click();
  await simple.locator('#id_question').waitFor();
  for (const width of [320, 1440]) {
    await simple.setViewportSize({width, height: 850});
    await geometry(simple, false);
    if (capture) {
      fs.mkdirSync('.qa', {recursive:true});
      await simple.screenshot({path:capture+'/help-'+width+'.png', fullPage:true,caret:"initial"});
    }
  }
  await simple.setViewportSize({width:320,height:640});
  await simple.fill('#id_question','Synthetic missing topic');
  const [answer] = await Promise.all([
    simple.waitForResponse(r => r.url().endsWith('/help/') && r.request().method()==='POST'),
    simple.click('button[value=ask]')
  ]);
  assert.equal(answer.status(),200);
  await simple.locator('#answer').waitFor();
  assert.ok(!simple.url().includes('Synthetic'));
  await simple.locator('main a[href="/help/contact/"]').last().click();
  await simple.locator('#id_summary').waitFor();
  await geometry(simple, false);
  await simple.fill('#id_summary','Synthetic browser question');
  await simple.check('#id_consent');
  await simple.locator('button[type=submit]').press('Enter');
  const code = await simple.locator('main code').innerText();
  assert.equal(code.length,43);
  await geometry(simple, false);
  await simple.goto('/help/status/');
  await simple.fill('#reference',code);
  await simple.press('#reference','Enter');
  await simple.locator('#id_message').waitFor();
  assert.ok(!simple.url().includes(code));
  await geometry(simple, false);
  await simple.fill('#id_message','Synthetic follow-up');
  await simple.click('button[value=reply]');
  await simple.getByText('Synthetic follow-up',{exact:true}).waitFor();
  console.log('Checking private claim and officer reply');
  await reviewer.goto('/officers/help/');
  assert.equal(await reviewer.getByText('Synthetic browser question').count(),0);
  await reviewer.click('button[value=claim]');
  await reviewer.getByText('Synthetic follow-up',{exact:true}).waitFor();
  assert.equal((await simple.request.get(reviewer.url())).status(),403);
  await reviewer.fill('#id_message','Synthetic officer reply');
  await reviewer.click('button[value=reply]');
  await reviewer.getByText('Synthetic officer reply',{exact:true}).waitFor();
  await simple.goto('/help/status/');
  await simple.fill('#reference',code);
  await simple.press('#reference','Enter');
  await simple.getByText('Synthetic officer reply',{exact:true}).waitFor();
  assert.ok(!simple.url().includes(code));
  await geometry(simple,false);
}
async function checkBrowser(type) {
  fs.mkdirSync('.qa',{recursive:true});
  const tmp = fs.mkdtempSync(path.resolve('.qa','midsa-test-'));
  let server;
  try {
    for(const file of fs.readdirSync('.').filter(n => /\.(html|css|js)$/.test(n)||n==='manage.py'||n==='server.py'||n==='assets'||['portal','resources','support'].includes(n))) {
      fs.cpSync(file,path.join(tmp,file),{recursive:true});
    }
    const env = {...process.env,MIDSA_DATA_DIR:path.join(tmp,'var')};
    require('node:child_process').execFileSync(process.env.PYTHON || 'python',
      ['-B','manage.py','migrate','--noinput'],{cwd:tmp,env});
    require('node:child_process').execFileSync(process.env.PYTHON || 'python',
      ['-B','manage.py','createsuperuser','--noinput','--username',username,'--email','synthetic@example.invalid'],
      {cwd:tmp,env:{...env,DJANGO_SUPERUSER_PASSWORD:password}});
    require('node:child_process').execFileSync(process.env.PYTHON || 'python',
      ['-B','manage.py','shell','-c',
       "import os; from django.contrib.auth.models import User, Group; " +
       "u=User.objects.create_user('synthetic-reviewer',password=os.environ['FIXTURE_PASSWORD']); " +
       "u.groups.add(Group.objects.get_or_create(name='news.publish')[0],Group.objects.get_or_create(name='documents.manage')[0],Group.objects.get_or_create(name='helpdesk.manage')[0]); from django.utils import timezone; " +
       "from support.knowledge_models import Source; today=timezone.localdate(); " +
       "Source.objects.create(question='Where are tutorial schedules?',passage='Check the tutorial desk.'," +
       "title='Tutorials',authority='Fixture',version='One',section='Hours',url='https://example.invalid/tutorials'," +
       "reviewed_on=today,effective_on=today,expires_on='2099-12-31',approved_at=timezone.now(),public=True," +
       "status='approved',reviewer=u,steward=User.objects.get(is_superuser=True)); from resources.tests import fixture_pdf; open('sample.pdf','wb').write(fixture_pdf())"],
      {cwd:tmp,env:{...env,FIXTURE_PASSWORD:password}});
    const launch = 'import server,sys,threading; http=server.make_server("127.0.0.1",0); threading.Thread(target=http.serve_forever,daemon=True).start(); print(http.server_port,flush=True); sys.stdin.read(); http.shutdown(); http.server_close()';
    server = spawn(process.env.PYTHON || 'python',['-B','-c',launch],
      {cwd:tmp, env,stdio:['pipe','pipe','ignore']});
    const port = await new Promise((resolve,reject) => {
      server.once('error',reject);
      server.once('exit',code => reject(new Error('Test server exited before startup with code '+code)));
      server.stdout.once('data',data => resolve(Number(data.toString())));
    });
    const browser = await type.launch(type===chromium ? {channel:'chrome',args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']} : {});
    try {await run(browser,'http://127.0.0.1:'+port,snapshot && type===chromium && '.qa/polish-screenshots',fs.readFileSync(path.join(tmp,'sample.pdf')));}
    finally {await browser.close();}
  } finally {
    if(server && server.exitCode===null && server.pid) {server.stdin.end();await once(server,'exit');}
    fs.rmSync(tmp,{recursive:true,force:true,maxRetries:3});
  }
}
async function main() {
  const browsers = process.argv.includes('--all') ? [chromium,webkit,firefox] :
    process.argv.includes('--webkit') ? [webkit] : process.argv.includes('--firefox') ? [firefox] : [chromium];
  for (const type of browsers) await checkBrowser(type);
}
main().catch(error=>{console.error(error);process.exitCode=1});
