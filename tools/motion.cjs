const assert = require('node:assert/strict');

// Run against check.cjs's isolated published fixture, without editor cookies.
module.exports = async function motion(page, geometry) {
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => {
    if (/content security policy/i.test(msg.text())) errors.push(msg.text());
  });
  const control = page.locator('.launch');
  for (const [width,height] of [[320,640],[390,844],[1440,900]]) {
    await page.setViewportSize({width,height});
    await page.goto('/');
    await geometry(page);
    assert.equal(await page.evaluate(() => gsap.version),'3.15.1');
    const box = await control.boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44);
    const identity = await page.locator('.identity').boundingBox();
    assert.ok(identity.y + identity.height <= box.y + 1);
    await control.press('Space');
    const particle = page.locator('.charged i');
    // Sample two points on the actual CSS path independently of renderer load.
    const distance = await particle.evaluate(el => {
      const flight = el.getAnimations().find(a => a.animationName === 'launch');
      flight.pause();
      flight.currentTime = 0;
      const a = el.getBoundingClientRect();
      flight.currentTime = 360;
      const b = el.getBoundingClientRect();
      return Math.hypot(a.x-b.x,a.y-b.y);
    });
    assert.ok(distance > 50);
    await page.emulateMedia({reducedMotion:'reduce'});
    await control.press('Enter');
    assert.equal(await page.locator('.charged').count(),2);
    await page.waitForTimeout(600);
    assert.equal(await page.locator('.hero').evaluate(h => h.getAnimations({subtree:true}).length),0);
    await page.emulateMedia({reducedMotion:'no-preference'});
  }
  // A live reduced-motion change disconnects the one-shot observer.
  await page.goto('/');
  const showHighlights = () => page.evaluate(() =>
    document.querySelector('.highlights').scrollIntoView({behavior:'instant'}));
  await showHighlights();
  await page.waitForFunction(() => gsap.isTweening('.showcase'));
  await page.waitForFunction(() => !gsap.isTweening('.showcase'));
  await page.evaluate(() => scrollTo({top:0,behavior:'instant'}));
  await page.waitForTimeout(150);
  await showHighlights();
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => gsap.isTweening('.showcase')),false);
  await page.goto('/about/');
  const group = page.locator('#programs > div > details').nth(1);
  await group.locator('summary').press('Enter');
  assert.ok(await group.locator('dl').isVisible());
  await page.goto('/news.html?q=BULLETIN&category=events');
  const card = page.locator('.card').first();
  await card.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => !gsap.isTweening('.story-heading'));
  const heading = card.locator('.story-heading');
  const titleBox = await heading.boundingBox();
  const rect = await card.boundingBox();
  if (await page.evaluate(() => matchMedia('(hover:hover) and (pointer:fine)').matches)) {
    await card.hover({position:{x:24,y:24}});
    await page.waitForFunction(() => gsap.getProperty('.ph','rotationY') > .1);
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.ph')).transform !== 'none');
    assert.deepEqual(await card.boundingBox(),rect);
    assert.deepEqual(await heading.boundingBox(),titleBox);
    await page.mouse.down();
    await page.waitForFunction(() => gsap.getProperty('.ph','z') < 0);
    await card.evaluate(link => link.addEventListener("click", event => event.preventDefault(), {once:true}));
    await page.mouse.up();
    await page.mouse.move(0,0);
    await page.waitForFunction(() => !document.querySelector('.card.tracking'));
  }
  await card.press('Enter');
  await page.waitForURL('**/article.html?slug=synthetic-bulletin**');
  await page.locator('.cover').waitFor();
  assert.equal(await page.locator('.cover').evaluate(img => getComputedStyle(img).viewTransitionName || 'none'),'none');
  await page.click('#back');
  await page.waitForURL('**/news.html?*');
  assert.equal(await page.inputValue('#q'),'BULLETIN');

  await page.route('**/assets/*-3.15.1.min.js',route => route.abort());
  await page.goto('/');
  await control.waitFor();
  assert.ok(await page.evaluate(() => !window.gsap));
  await control.click();
  assert.equal(await page.locator('.charged').count(),1);
  console.log('Native fallback passed');
  assert.deepEqual(errors,[]);
  await page.close();
};
