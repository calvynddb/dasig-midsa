const menu = document.querySelector('.menu');
const nav = document.querySelector('#navigation');
const small = matchMedia('(max-width: 75rem)');
function toggleMenu(open) {
  menu.hidden = !small.matches;
  nav.hidden = small.matches && !open;
  menu.setAttribute('aria-expanded', String(open));
}
toggleMenu(false);
small.addEventListener('change', () => toggleMenu(false));
menu.addEventListener('click', () => toggleMenu(nav.hidden));
nav.addEventListener('click', event => {
  // Keep the current menu and keyboard focus when opening another tab or window.
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  if (event.target.closest('a')) toggleMenu(false);
});
document.addEventListener('click', event => {
  if (small.matches && !event.target.closest('.menu, #navigation')) toggleMenu(false);
});
document.addEventListener('focusin', event => {
  if (small.matches && !event.target.closest('.menu, #navigation')) toggleMenu(false);
});
function markSection() {
  if (!document.body.classList.contains('home')) return;
  const links = [...nav.querySelectorAll('a:not(.login)')];
  const active = links.find(link => link.hash && link.hash === location.hash);
  links.forEach(link => link.removeAttribute('aria-current'));
  (active || links[0]).setAttribute('aria-current', active ? 'location' : 'page');
}
// Both home routes render these targets. Keep navigation in this document.
if (document.body.classList.contains('home')) {
  for (const link of document.querySelectorAll('a[href^="/midsa.html#"]')) {
    if (document.getElementById(link.hash.slice(1))) link.setAttribute('href', link.hash);
  }
}
markSection();
window.addEventListener('hashchange', markSection);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && small.matches && !nav.hidden) {
    toggleMenu(false);
    menu.focus();
  }
});

// Keep non-image placeholders and text-only stories intact.
for (const image of document.querySelectorAll('img.ph, img.cover')) {
  const fallback = () => {
    if (image.alt && image.matches('.cover')) image.replaceWith(document.createTextNode(image.alt));
    else image.hidden = true;
  };
  image.addEventListener('error', fallback, {once:true});
  if (image.complete && !image.naturalWidth) fallback();
}

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
// Let native fragments handle focus, history and positioning whenever possible.
function revealProgram() {
  const term = document.getElementById(location.hash.slice(1));
  if (!term?.matches('#programs dt')) return;
  const group = term.closest('details');
  if (!group.open) {
    group.open = true;
    term.focus({preventScroll:true});
    term.scrollIntoView({behavior:'instant'});
  }
}
window.addEventListener('hashchange', revealProgram);
window.addEventListener('pageshow', revealProgram);
revealProgram();

// Register navigation before first paint. Initialize motion after deferred scripts settle.
document.addEventListener('DOMContentLoaded', () => {
  const engine = window.gsap;
  // Keep the headline and focus outline fixed while the image responds.
  const tilt = matchMedia('(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)');
  for (const card of document.querySelectorAll('.detail a.card')) {
    let frame, x, y;
    const image = card.querySelector('.ph:not([src^="/assets/edition-"])');
    if (!image) continue;
    function settle() {
      if (!card.classList.contains('tracking')) return;
      engine.to(image, {rotationX:0,rotationY:0,z:0,duration:reduced.matches ? 0 : .32,
        overwrite:true, ease:'power3.out',clearProps:'transform',
        onComplete:() => card.classList.remove('tracking')});
    }
    tilt.addEventListener('change', settle);
    card.addEventListener('pointerdown', event => {
      if (!engine || !tilt.matches || event.pointerType === 'touch' || event.button !== 0) return;
      card.classList.add('tracking');
      engine.to(image,{rotationX:0,rotationY:0,z:-2,duration:.11,overwrite:true});
    });
    card.addEventListener('pointerup', settle);
    card.addEventListener('pointercancel', settle);
    card.addEventListener('pointermove', event => {
      if (!tilt.matches || event.pointerType === 'touch') return;
      x = event.clientX;
      y = event.clientY;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        const rect = card.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const pitch = ((y - rect.top) / rect.height - .5) * 5;
        const yaw = (.5 - (x - rect.left) / rect.width) * 5;
        if (engine) {
          if (!tilt.matches || card.matches(':active')) return;
          card.classList.add('tracking');
          engine.to(image, {rotationX:pitch,rotationY:yaw,z:10,transformPerspective:950,
            duration:.34,ease:'power3.out',overwrite:true});
        } else {
          card.style.setProperty('--pitch',pitch+'deg');
          card.style.setProperty('--yaw',yaw+'deg');
        }
      });
    });
    card.addEventListener('pointerleave', () => {
      settle();
      cancelAnimationFrame(frame);
      frame = null;
      card.style.removeProperty('--pitch');
      card.style.removeProperty('--yaw');
    });
  }

  if (reduced.matches) return;
  const count = document.querySelector('.count');
  const dots = document.querySelector('.dots');
  const total = Number(count?.textContent);
  const grains = dots ? [...dots.querySelectorAll('i')] : [];
  const pending = new Map();
  const items = document.querySelectorAll(
    '#featured > .heading, a.card, .snapshot #about, .total strong, .dots, .highlights > *, ' +
    '.directory > header, .directory > div, #join .split, #help .desk-heading, #help .split > *, ' +
    '#resources > div, .foot-grid > div, .public-library > section, .desk > section, .article .prose > p'
  );
  for (const item of items) {
    if (item.getBoundingClientRect().top < innerHeight || item.matches(':focus-within')) continue;
    pending.set(item, {
      progress:0, shift:0,
      section:item.closest('section, footer'),
      block:item.closest('#about, .cohort-chart') || item
    });
  }

  // The offscreen visuals start empty. The accessible number remains unchanged.
  if (pending.has(count?.parentElement)) count.textContent = '0';
  if (pending.has(dots)) dots.classList.add('forming');

  // Only touch grains passing through the narrow advancing front.
  function fill(progress, previous) {
    const front = progress * (grains.length + 140);
    const prior = previous * (grains.length + 140);
    const first = Math.max(0, Math.floor(prior) - 140);
    // Removing .forming reveals untouched grains on jumps and preference
    // changes. Only the previous moving edge needs its inline styles settled.
    const end = Math.min(grains.length, progress === 1 ? prior : front);
    for (let i = first; i < end; i++) {
      // Keep the last grain moving until the whole reveal is complete.
      const delay = i === grains.length - 1 ? 49 : i * 37 % 48;
      const start = i + delay;
      if (front <= start || prior >= start + 92) continue;
      // These decorative dots have no other inline styles. Commit both
      // properties together and skip dots still hidden or already settled.
      const t = Math.min(1, (front - start) / 92);
      grains[i].style.cssText = t === 1 ? 'opacity:1' :
        'opacity:' + t + ';transform:translateY(' + (-18 * (1 - t) ** 2) + 'px)';
    }
    dots.classList.toggle('forming', progress < 1);
  }
  function render(item, state, progress) {
    if (progress <= state.progress) return;
    if (item === dots) fill(progress, state.progress);
    else if (item === count?.parentElement) {
      const value = String(progress === 1 ? total : Math.floor(total * progress));
      if (count.textContent !== value) count.textContent = value;
    } else {
      state.shift = 20 * (1 - progress);
      item.style.translate = progress === 1 ? '' : '0 ' + state.shift + 'px';
      item.style.opacity = progress === 1 ? '' : progress;
    }
    state.progress = progress;
    if (progress === 1) pending.delete(item);
  }
  let frame;
  function update() {
    frame = 0;
    const changes = [];
    const bottom = innerHeight;
    const available = bottom - mast.getBoundingClientRect().bottom;
    if (available <= 0) return;

    // Read layout once per element before writing. Exclude entry translation
    // on both the item and its ancestors (the number moves with #about).
    const boxes = new Map();
    function bounds(element) {
      if (!boxes.has(element)) {
        const rect = element.getBoundingClientRect();
        let top = rect.top;
        for (let node = element; node; node = node.parentElement) {
          top -= pending.get(node)?.shift || 0;
        }
        boxes.set(element, {top, height:rect.height, bottom:top + rect.height});
      }
      return boxes.get(element);
    }
    for (const [item, state] of pending) {
      const visual = bounds(item);
      if (visual.top >= bottom) continue;
      const section = state.section && bounds(state.section);
      const block = bounds(state.block);
      // Start at the visual itself. Wait for the containing section to fit,
      // falling back to its logical block and then maximum viewport coverage.
      const scope = section && section.height <= available ? section :
        block.height <= available ? block : visual;
      const travel = Math.min(scope.bottom - visual.top, available);
      if (travel <= 0) continue;
      const progress = Math.min(1, (bottom - visual.top) / travel);
      if (progress > state.progress) changes.push([item, state, progress]);
    }
    for (const change of changes) render(...change);
  }
  function schedule() {
    if (!frame && pending.size) frame = requestAnimationFrame(update);
  }
  function finish(target) {
    for (const [item, state] of pending) {
      if (item.contains(target) || target.contains(item)) render(item, state, 1);
    }
  }
  document.addEventListener('focusin', e => finish(e.target.closest('.snapshot') || e.target));
  window.addEventListener('scroll', schedule, {passive:true});
  window.addEventListener('resize', schedule);
  window.addEventListener('pageshow', schedule);
  new ResizeObserver(schedule).observe(document.body);
  reduced.addEventListener('change', () => finish(document.body), {once:true});
});

// Track the physical seam inside the mast, including the initial hero boundary.
const mast = document.querySelector('.mast');
if (mast) {
  const bands = [...document.querySelectorAll('.hero, .community, .highlights, .home #help, footer')];
  function syncMast() {
    const height = mast.getBoundingClientRect().height;
    let whiteStart = height, whiteEnd = height;
    for (const band of bands) {
      const {top, bottom} = band.getBoundingClientRect();
      const start = band.matches('.hero') ? 0 : top;
      if (start >= height) break; // Remaining bands are farther down the page.
      if (bottom > 0) {
        whiteStart = Math.min(whiteStart, Math.max(0, start));
        whiteEnd = Math.min(height, bottom);
        if (whiteStart === 0 && whiteEnd === height) break;
      }
    }
    const whiteTop = whiteStart === 0;
    const cut = whiteTop ? whiteEnd : whiteStart;
    mast.classList.toggle('inverse', !whiteTop);
    mast.classList.toggle('split-tone', cut > 0 && cut < height);
    mast.style.setProperty('--cut', cut + 'px');
  }
  window.addEventListener('scroll', syncMast, {passive:true});
  window.addEventListener('resize', syncMast);
  window.addEventListener('pageshow', syncMast);
  new ResizeObserver(syncMast).observe(document.body);
  syncMast();
}

// Real links keep native navigation, including history and modifier keys.
function trackCurrent(container) {
  if (!container) return;
  const line = document.createElement('i');
  line.className = 'route-line';
  line.setAttribute('aria-hidden', 'true');
  let slide;
  reduced.addEventListener('change', () => {
    if (reduced.matches) slide?.cancel();
  });
  function place(previous) {
    const active = container.querySelector('a[aria-current]');
    if (!active) return line.remove();
    if (active === line.parentElement) return;
    const before = (line.isConnected ? line : previous)?.getBoundingClientRect();
    slide?.cancel();
    active.append(line);
    if (!before?.width || reduced.matches || !line.animate) return;
    const after = line.getBoundingClientRect();
    if (after.width) slide = line.animate([
      {transform:'translateX(' + (before.left - after.left) + 'px) scaleX(' + before.width / after.width + ')'},
      {transform:'none'}
    ], {duration:360,easing:'cubic-bezier(.2,.7,.25,1)'});
  }
  // Measure the previous tab in this document. No snapshot, storage or click interception.
  const from = window.navigation?.activation?.from?.url || document.referrer;
  const previous = from && new URL(from);
  let path = previous?.pathname;
  if (path === '/midsa.html') path = '/';
  if (path === '/article.html') path = '/news.html';
  const link = previous?.origin === location.origin &&
    [...container.querySelectorAll('a:not([aria-current])')].find(a => a.pathname === path);
  place(link || null);
  new MutationObserver(() => place()).observe(container, {subtree:true,attributes:true,attributeFilter:['aria-current']});
}
trackCurrent(nav);
trackCurrent(document.querySelector('.desk-links'));
const chart = document.querySelector('.cohort-chart');
if (chart) {
  const groups = [...chart.querySelectorAll('.dots span')];
  const keys = [...chart.querySelectorAll('button')];
  let selected = null;
  function show(active) {
    groups.forEach((group, i) => {
      group.classList.toggle('raised', active === keys[i]);
      group.classList.toggle('muted', !!active && active !== keys[i]);
      keys[i].classList.toggle('active', active === keys[i]);
      keys[i].setAttribute('aria-pressed', String(selected === keys[i]));
    });
  }
  keys.forEach((key, i) => {
    function toggle() {
      selected = selected === key ? null : key;
      show(selected);
    }
    for (const target of [key, groups[i]]) {
      target.addEventListener('pointerenter', event => {
        if (event.pointerType !== 'touch') show(key);
      });
      target.addEventListener('pointerleave', () => show(selected));
      target.addEventListener('click', toggle);
    }
    key.addEventListener('focus', () => show(key));
    key.addEventListener('blur', () => show(selected));
  });
}

function setupPrograms(rail) {
  const originals = [...rail.querySelectorAll('article')];
  const count = originals.length;
  if (count < 2) return;
  const controls = rail.previousElementSibling.querySelector('.controls');
  const [previous, pause, next] = controls.querySelectorAll('button');
  const status = controls.querySelector('span');
  let cards = originals.slice();
  let step, halfWidth, position = rail.clientWidth > 760 ? .5 : 0, speed = 0, goal = null, last = 0, frame;
  let fromSpeed = 0, targetSpeed = 0, elapsed = 0;
  let visible = false, hovering = false, focused = false, paused = false;
  let drag = null, moved = false;
  const wrap = (n, length) => ((n % length) + length) % length;
  rail.classList.add('running');
  controls.hidden = false;

  // A card changes ends only after it is entirely outside the viewport.
  const clipped = new Set();
  const photos = originals.map(card => !!card.querySelector('.print:not(.program-placeholder) img'));
  function draw() {
    const half = cards.length / 2;
    const clear = Math.min(step * .55, halfWidth * .42);
    cards.forEach((card, i) => {
      const distance = wrap(i - position + half, cards.length) - half;
      const x = distance * step;
      // Leave a margin for the outline and shadow before skipping writes.
      if (Math.abs(x) > halfWidth + step / 2 + 32) {
        if (clipped.has(card)) return;
        clipped.add(card);
      } else clipped.delete(card);
      card.style.transform = 'translateX(' + x + 'px)';
      if (!photos[i % count]) return;
      // Soften only the photo, leaving the text and square geometry unchanged.
      const t = Math.max(0, Math.min(1, (Math.abs(x) - clear) / (halfWidth - clear)));
      const edge = t * t * (3 - 2 * t);
      card.style.setProperty('--softness', (edge * 1.6).toFixed(2) + 'px');
      card.style.setProperty('--photo-opacity', (1 - edge * .24).toFixed(3));
    });
  }
  function size() {
    clipped.clear();
    halfWidth = rail.clientWidth / 2;
    step = originals[0].getBoundingClientRect().width + 14;
    const needed = Math.ceil((rail.clientWidth / step + 2) / count) * count;
    while (cards.length > needed) cards.pop().remove();
    while (cards.length < needed) {
      const copy = originals[cards.length % count].cloneNode(true);
      copy.setAttribute('aria-hidden', 'true');
      copy.removeAttribute('tabindex');
      copy.querySelector('a')?.removeAttribute('href');
      cards.push(copy);
      rail.append(copy);
    }
    draw();
  }
  function wake() {
    if (visible && !frame && !document.hidden) frame = requestAnimationFrame(tick);
  }
  function tick(now) {
    frame = null;
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    if (!visible || document.hidden || drag) return;
    // A frame can observe a preference change before the media query event.
    if (pause.hidden !== reduced.matches) preference();
    if (goal !== null) {
      position += (goal - position) * (1 - Math.exp(-14 * dt));
      if (Math.abs(goal - position) < .001) {
        position = goal;
        goal = null;
      }
    } else {
      const target = hovering || focused || paused || reduced.matches ? 0 : 48;
      if (target !== targetSpeed) {
        fromSpeed = speed;
        targetSpeed = target;
        elapsed = 0;
      }
      elapsed += dt;
      const t = Math.min(1, elapsed / .68);
      speed = fromSpeed + (target - fromSpeed) * t * t * (3 - 2 * t);
      position += speed * dt / step;
    }
    draw();
    if (goal !== null || speed || (!hovering && !focused && !paused && !reduced.matches)) wake();
  }
  function go(index) {
    speed = fromSpeed = targetSpeed = 0;
    if (reduced.matches) {
      position = index;
      goal = null;
      draw();
    } else {
      goal = index;
      wake();
    }
    const i = wrap(index, count);
    status.textContent = (i + 1) + ' of ' + count + ' · ' + originals[i].querySelector('h3').textContent;
  }
  function shift(by) {
    go(Math.round(goal ?? position) + by);
  }
  previous.onclick = () => shift(-1);
  next.onclick = () => shift(1);
  pause.onclick = () => {
    paused = !paused;
    pause.textContent = paused ? '▶' : 'Ⅱ';
    pause.setAttribute('aria-label', paused ? 'Play programs' : 'Pause programs');
    wake();
  };
  function preference() {
    pause.hidden = reduced.matches;
    if (reduced.matches) go(Math.round(goal ?? position));
    wake();
  }
  reduced.addEventListener('change', preference);
  rail.addEventListener('pointerenter', event => {
    if (event.pointerType === 'mouse') hovering = true;
  });
  rail.addEventListener('pointerleave', () => {
    hovering = false;
    wake();
  });
  const section = rail.parentElement;
  section.addEventListener('focusin', event => {
    focused = event.target.matches(':focus-visible');
    const card = event.target.closest('article');
    if (card && focused) {
      const index = originals.indexOf(card);
      // Rebase by whole cycles so the focused original, not a hidden copy,
      // occupies the nearest matching slot even after wrapping.
      position -= count * Math.round((position - index) / count);
      go(index);
    }
  });
  section.addEventListener('focusout', () => {
    focused = false;
    wake();
  });
  section.addEventListener('keydown', event => {
    if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const by = event.key === 'ArrowRight' ? 1 : -1;
    const card = event.target.closest('article');
    if (!card) return shift(by);
    const item = originals[wrap(originals.indexOf(card) + by, count)];
    (item.querySelector('a') || item).focus({preventScroll:true});
  });
  rail.addEventListener('dragstart', event => event.preventDefault());
  rail.addEventListener('pointerdown', event => {
    if (event.button || !event.isPrimary) return;
    drag = {x:event.clientX, y:event.clientY, position, id:event.pointerId};
    moved = false;
    goal = null;
    speed = fromSpeed = targetSpeed = 0;
  });
  rail.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const dx = drag.x - event.clientX;
    if (!moved && (Math.abs(dx) < 6 || Math.abs(dx) <= Math.abs(event.clientY - drag.y))) return;
    moved = true;
    rail.setPointerCapture(event.pointerId);
    position = drag.position + dx / step;
    draw();
  });
  function release(event) {
    if (drag?.id !== event.pointerId) return;
    const delta = position - drag.position;
    if (moved && event.type === 'pointercancel') {
      position = drag.position;
      draw();
    } else if (moved) go(Math.round(drag.position) + (Math.round(delta) || Math.sign(delta)));
    drag = null;
    wake();
  }
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  rail.addEventListener('click', event => {
    if (moved && event.detail) return event.preventDefault();
    const card = event.target.closest('article');
    if (!card || event.target.closest('a[href]')) return;
    originals[cards.indexOf(card) % count].querySelector('a')?.click();
  });
  new ResizeObserver(size).observe(rail);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  }).observe(rail);
  document.addEventListener('visibilitychange', wake);
  size();
  preference();
}
const programs = document.querySelector('.program-grid');
if (programs) setupPrograms(programs);
