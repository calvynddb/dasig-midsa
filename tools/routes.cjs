const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const sharp = require('sharp');
const origin = 'http://127.0.0.1:18780';

const {execFileSync} = require('node:child_process');
const fixtures = JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-'], {
  maxBuffer: 16000000, input: `import base64, json, tempfile, os
data = tempfile.TemporaryDirectory()
os.environ.update(MIDSA_DATA_DIR=data.name, MIDSA_ALLOWED_HOSTS="127.0.0.1", MIDSA_SECRET_KEY="synthetic",
                  MIDSA_HELP_PROVIDER="", MIDSA_HTTPS="0", DJANGO_SETTINGS_MODULE="portal.settings",
                  VERCEL="", VERCEL_ENV="", MIDSA_PRODUCTION="", DATABASE_URL="")
from server import application
from django.core.management import call_command
from django.test import RequestFactory
call_command("migrate", interactive=False, verbosity=0)

def get(path):
    headers = {}
    def start(status, fields):
        assert status.startswith("200"), (path, status)
        headers.update(fields)
    response = application(RequestFactory().get(path, HTTP_HOST="127.0.0.1:18780").environ, start)
    try:
        data = b"".join(response)
    finally:
        response.close()
    return dict(headers=headers, body=base64.b64encode(data).decode())

paths = ["/", "/news.html", "/resources/", "/help/", "/about/", "/site.css", "/site.js",
         "/workspace.css", "/workspace.js", "/help/style.css", "/help/ask.js", "/assets/manrope.woff2",
         "/assets/montserrat.woff2", "/assets/gsap-3.15.1.min.js", "/assets/logo.png"]
print(json.dumps({p:get(p) for p in paths}))
from django.db import connections
connections.close_all()
data.cleanup()
`}));
async function check(engine, width, reducedMotion) {
  const browser = await engine.launch({channel:'chrome',args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  try {
    const mobile = width < 1200;
    const page = await browser.newPage({viewport:{width,height:800}, isMobile:mobile, hasTouch:mobile, reducedMotion});
    const errors = [];
    const assets = new Set();
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => {
      const path = new URL(response.url()).pathname;
      if (response.status() >= 400) errors.push(path);
      if (/\.(css|js|woff2)$/.test(path)) assets.add(path);
    });
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      const delay = url.pathname === '/site.js' ? 650 : url.pathname.endsWith('.woff2') ? 400 : 160;
      await new Promise(resolve => setTimeout(resolve,delay));
      const entry = fixtures[url.pathname];
      if (!entry) {
        errors.push(url.pathname);
        return route.abort();
      }
      await route.fulfill({headers:entry.headers,body:Buffer.from(entry.body,'base64')});
    });
    await page.addInitScript(() => {
      window.framesSeen = new Set();
      window.addEventListener('pagereveal', e => {
        window.transitionOffered = !!e.viewTransition;
        window.effects = [];
        e.viewTransition?.ready.then(() => {
          window.effects = document.getAnimations().filter(a => a.effect.pseudoElement === '::view-transition-new(root)')
            .flatMap(a => a.effect.getKeyframes().map(frame => frame.opacity ?? '1'));
        }, () => {});
      });
      function sample() {
        const mast = document.querySelector('.mast');
        if (mast && document.querySelector('main') && getComputedStyle(mast).position === 'sticky') {
          const box = mast.getBoundingClientRect();
          framesSeen.add([box.height, Math.round(document.querySelector('.brand').offsetWidth),
            document.querySelector('.menu').offsetWidth, getComputedStyle(mast).backgroundColor,
            getComputedStyle(document.body).opacity].join('/'));
        }
        requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    });
    await page.goto(origin);
    // Sample composited frames as well as DOM geometry. Never save screenshots.
    const session = await page.context().newCDPSession(page);
    const samples = [];
    session.on('Page.screencastFrame', ({data,sessionId}) => {
      session.send('Page.screencastFrameAck',{sessionId}).catch(() => {});
      samples.push(sharp(Buffer.from(data,'base64')).resize(160).removeAlpha().raw().toBuffer()
        .then(pixels => pixels.some(channel => channel < 200)));
    });
    await session.send('Page.startScreencast',{format:'png',maxWidth:400,maxHeight:400});
    for (const path of ['/news.html','/resources/','/help/','/about/','back','forward','/']) {
      const start = samples.length;
      if (path === 'back') await page.goBack();
      else if (path === 'forward') await page.goForward();
      else {
        if (mobile) await page.tap('.menu');
        await page[mobile ? 'tap' : 'click']('#navigation a[href="'+path+'"]');
      }
      if (path.startsWith("/")) await page.waitForURL(origin + path);
      await page.waitForLoadState();
      await page.waitForFunction(() => window.framesSeen?.size > 0);
      await page.waitForTimeout(500);
      const expected = path === 'back' ? '/help/' : path === 'forward' ? '/about/' : path;
      assert.equal(new URL(page.url()).pathname,expected);
      assert.equal(await page.locator('#navigation [aria-current]').getAttribute('href'),expected);
      const report = await page.evaluate(() => [window.transitionOffered,window.effects,...framesSeen]);
            const frames = await Promise.all(samples.slice(start));
      console.log(engine.name(),width,reducedMotion,path,JSON.stringify(report),frames.length,'frames');
      assert.ok(frames.length && frames.every(Boolean), 'missing frames or all-white frame');
      assert.equal(report.length,3, 'mast changed between frames');
      assert.ok(report[1].every(opacity => Number(opacity) === 1), 'root faded');
      if (reducedMotion === 'reduce') assert.ok(!report[0]);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
    }
    await session.send('Page.stopScreencast');
    for (const path of ['/site.css','/site.js','/workspace.css','/help/style.css','/assets/manrope.woff2']) assert.ok(assets.has(path),path);
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
}
Promise.all([check(chromium,1366,'no-preference'),check(chromium,390,'no-preference'),
  check(chromium,390,'reduce')]).catch(error => {console.error(error);process.exitCode=1;});
