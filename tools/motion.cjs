const assert = require('node:assert/strict');

// Run against check.cjs's isolated published fixture, without editor cookies.
module.exports = async function motion(page, geometry) {
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => {
    if (/content security policy/i.test(msg.text())) errors.push(msg.text());
  });
  await page.context().addInitScript(() => {
    window.addEventListener('pagereveal', event => {
      window.revealStatus = [!!event.viewTransition,document.readyState,!!window.gsap];
      event.viewTransition?.ready.then(() => {
        const cover = document.querySelector('#article .cover');
        if (cover) window.shared = getComputedStyle(cover).viewTransitionName;
        window.transitions = document.getAnimations().map(a => a.animationName);
      }, error => window.revealStatus.push(error.message));
    });
  });
  const control = page.locator('.motion');
  const tile = page.locator('.tiles span').first();
  const state = value => page.waitForFunction(value =>
    window.gsap?.getById('mosaic')?.paused() === (value === 'paused'), value);
  for (const width of [320,1440]) {
    await page.setViewportSize({width,height:width === 320 ? 640 : 900});
    await page.goto('/');
    await geometry(page);
    await state('running');
    assert.deepEqual(await page.evaluate(() => [gsap.version,ScrollTrigger.version,
      gsap.getById('mosaic').duration(),document.querySelector('.tiles').getAnimations({subtree:true}).length]),
      ['3.15.1','3.15.1',14,0]);
    const box = await control.boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44);
    const frames = await page.evaluate(async () => {
      const tiles = [...document.querySelectorAll('.tiles span')].filter(t => t.offsetWidth);
      const transforms = tiles.map(() => new Set());
      const bounds = new Set();
      const button = document.querySelector('.motion').getBoundingClientRect();
      const start = performance.now();
      do {
        await new Promise(requestAnimationFrame);
        tiles.forEach((t,i) => transforms[i].add(getComputedStyle(t).transform));
        const identity = [...document.querySelector('.identity').children].map(n => n.getBoundingClientRect());
        if (identity.some(r => r.bottom > button.top && r.right > button.left)) throw Error('Control overlaps identity');
        bounds.add(JSON.stringify(identity));
      } while (performance.now() - start < 1100);
      return {width:innerWidth, transforms:transforms.map(s => s.size), identity:bounds.size};
    });
    console.log('Motion',JSON.stringify(frames));
    assert.equal(frames.identity,1);
    assert.equal(frames.transforms.length,width === 320 ? 4 : 8);
    assert.ok(frames.transforms.some(n => n > 1) && frames.transforms.includes(1));
    await control.press('Space');
    await state('paused');
    assert.equal(await control.getAttribute('aria-label'),'Play tile animation');
    const time = () => tile.evaluate(() => gsap.getById('mosaic').time());
    const frozen = await time();
    await page.waitForTimeout(180);
    assert.equal(await time(),frozen);
    await control.press('Enter');
    await state('running');
    await page.evaluate(() => scrollTo(0,document.body.scrollHeight));
    await state('paused');
    await page.evaluate(() => scrollTo(0,0));
    await state('running');
    // Headless tabs can remain visible. Exercise the real handler with a synthetic signal.
    await page.evaluate(() => {
      Object.defineProperty(document,'hidden',{configurable:true,value:true});
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await state('paused');
    await page.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await state('running');
    await page.emulateMedia({reducedMotion:'reduce'});
    await control.waitFor({state:'hidden'});
    assert.ok(await page.evaluate(() => !gsap.getById('mosaic') && !ScrollTrigger.getAll().length));
    assert.equal(await page.locator('.hero').evaluate(h => h.getAnimations({subtree:true}).length),0);
    await page.emulateMedia({reducedMotion:null});
    await state('running');
  }
  await page.locator('#programs').scrollIntoViewIfNeeded();
  await page.waitForFunction(() => gsap.getProperty('#programs details','opacity') < 1);
  console.log('Scroll entrance opacity',await page.evaluate(() => gsap.getProperty('#programs details','opacity')));
  await page.goto('/news.html?q=BULLETIN&category=events');
  const card = page.locator('.card').first();
  await card.scrollIntoViewIfNeeded();
  const rect = await card.boundingBox();
  if (await page.evaluate(() => matchMedia('(hover:hover) and (pointer:fine)').matches)) {
    await card.hover({position:{x:24,y:24}});
    await page.waitForFunction(() => gsap.getProperty('.sheet','rotationY') > .1);
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.sheet')).transform !== 'none');
    assert.deepEqual(await card.boundingBox(),rect);
    await page.mouse.down();
    await page.waitForFunction(() => gsap.getProperty('.sheet','z') < 0);
    await card.evaluate(link => link.addEventListener("click", event => event.preventDefault(), {once:true}));
    await page.mouse.up();
    await page.mouse.move(0,0);
    await page.waitForFunction(() => !document.querySelector('.card.tracking'));
  }
  await card.press('Enter');
  await page.waitForURL('**/article.html?slug=synthetic-bulletin**');
  await page.locator('.cover').waitFor();
  if (await page.evaluate(() => 'onpagereveal' in window && 'navigation' in window && CSS.supports('view-transition-name:test'))) {
    await page.waitForFunction(() => window.revealStatus);
    // Browsers may skip a transition entirely. Exercise the ordinary click path too.
    if (!await page.evaluate(() => window.revealStatus[0])) {
      console.log('Browser skipped keyboard transition, checking click');
      await page.goto('/news.html?q=BULLETIN&category=events');
      await card.click();
      await page.waitForURL('**/article.html?slug=synthetic-bulletin**');
      await page.locator('.cover').waitFor();
      await page.waitForFunction(() => window.revealStatus);
    }
    const offered = await page.evaluate(() => window.revealStatus[0]);
    assert.equal(await page.locator('.cover').evaluate(img => getComputedStyle(img).viewTransitionName),'story-cover');
    if (offered) {
      await page.waitForFunction(() => window.shared === 'story-cover' && window.transitions.includes('page-in'));
      console.log('Article transition',await page.evaluate(() => [window.shared,window.transitions]));
    } else {
      // Native cross-document transitions are discretionary, even with both pages opted in.
      assert.ok(await page.evaluate(() => [...document.styleSheets].some(sheet =>
        [...sheet.cssRules].some(rule => /@view-transition\s*\{\s*navigation:\s*auto/.test(rule.cssText)))));
      console.log('Browser declined both transitions. Verified CSS opt-in and article cover name.');
    }
  }
  await page.click('#back');
  await page.waitForURL('**/news.html?*');
  assert.equal(await page.inputValue('#q'),'BULLETIN');
  await page.route('**/assets/*-3.15.1.min.js',route => route.abort());
  await page.goto('/');
  await page.waitForFunction(() => document.querySelector('.tiles span').getAnimations()[0]?.playState === 'running');
  assert.ok(await page.evaluate(() => !window.gsap));
  await control.click();
  await page.waitForFunction(() => document.querySelector('.tiles span').getAnimations()[0]?.playState === 'paused');
  console.log('Native fallback passed');
  assert.deepEqual(errors,[]);
  await page.close();
};
