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
  const barSegments = [...chart.querySelectorAll('.cohort-bar span')];
  const keys = [...chart.querySelectorAll('ul button')];
  const shareReadout = chart.querySelector('.cohort-share');
  const chartTotal = Number(chart.dataset.total) || keys.reduce((acc, k) => acc + Number(k.dataset.count || 0), 0);
  let selected = null;

  function show(active) {
    groups.forEach((group, i) => {
      group.classList.toggle('raised', active === keys[i]);
      group.classList.toggle('muted', !!active && active !== keys[i]);
      barSegments[i]?.classList.toggle('raised', active === keys[i]);
      barSegments[i]?.classList.toggle('muted', !!active && active !== keys[i]);
      keys[i].classList.toggle('active', active === keys[i]);
      keys[i].setAttribute('aria-pressed', String(selected === keys[i]));
    });
    if (shareReadout) {
      if (active) {
        const count = Number(active.dataset.count || 0);
        const pct = chartTotal ? ((count / chartTotal) * 100).toFixed(1) : '0.0';
        shareReadout.textContent = `${active.dataset.label} · ${pct}%`;
      } else {
        shareReadout.textContent = `${chartTotal} total`;
      }
    }
  }

  keys.forEach((key, i) => {
    function toggle() {
      selected = selected === key ? null : key;
      show(selected);
    }
    const targets = [key, groups[i], barSegments[i]].filter(Boolean);
    for (const target of targets) {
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
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const card = event.target.closest('article');
    if (!card) return;
    const original = originals[cards.indexOf(card) % count];
    if (openProgramDrawer(original, event.target.closest('a') || original)) {
      event.preventDefault();
      return;
    }
    if (!event.target.closest('a[href]')) {
      original.querySelector('a')?.click();
    }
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

function openProgramDrawer(card, returnFocusTo) {
  const drawer = document.getElementById('program-drawer');
  if (!drawer || typeof drawer.showModal !== 'function' || !card?.dataset?.programTitle) return false;
  const catEl = drawer.querySelector('[data-drawer-category]');
  const titleEl = drawer.querySelector('[data-drawer-title]');
  const summaryEl = drawer.querySelector('[data-drawer-summary]');
  const qWrap = drawer.querySelector('[data-drawer-question-wrap]');
  const qEl = drawer.querySelector('[data-drawer-question]');
  const primaryLink = drawer.querySelector('[data-drawer-primary]');

  if (catEl) catEl.textContent = card.dataset.programCategory || 'MIDSA Program';
  if (titleEl) titleEl.textContent = card.dataset.programTitle || '';
  if (summaryEl) summaryEl.textContent = card.dataset.programSummary || '';
  const sampleQ = (card.dataset.programQuestion || '').trim();
  if (qWrap && qEl) {
    qWrap.hidden = !sampleQ;
    qEl.textContent = sampleQ ? `“${sampleQ}”` : '';
  }
  if (primaryLink) {
    primaryLink.href = card.dataset.programUrl || '/about/#programs';
    primaryLink.textContent = card.dataset.programIsArticle === '1' ? 'Read story' : 'View on About MIDSA';
  }
  drawer._returnFocus = returnFocusTo || null;
  if (!drawer.open) drawer.showModal();
  drawer.querySelector('[data-drawer-close]')?.focus();
  return true;
}

(function setupProgramDrawer() {
  const drawer = document.getElementById('program-drawer');
  if (!drawer) return;
  const closeBtn = drawer.querySelector('[data-drawer-close]');
  closeBtn?.addEventListener('click', () => drawer.close());
  drawer.addEventListener('click', event => {
    if (event.target === drawer) drawer.close();
  });
  drawer.addEventListener('close', () => {
    const target = drawer._returnFocus;
    drawer._returnFocus = null;
    if (target && typeof target.focus === 'function' && target.isConnected) {
      target.focus({ preventScroll: true });
    }
  });
})();

const programs = document.querySelector('.program-grid');
if (programs) setupPrograms(programs);

// Article reading progress bar, text-size controls, and spread lightbox
(function setupReadingStudio() {
  const article = document.getElementById('article');
  const bar = document.querySelector('.read-progress span');
  if (article && bar) {
    let ticking = false;
    function syncProgress() {
      ticking = false;
      const rect = article.getBoundingClientRect();
      const total = Math.max(1, article.offsetHeight - window.innerHeight * 0.65);
      const passed = Math.max(0, -rect.top + window.innerHeight * 0.15);
      const ratio = Math.min(1, Math.max(0, passed / total));
      bar.style.transform = `scaleX(${ratio.toFixed(4)})`;
    }
    window.addEventListener('scroll', () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(syncProgress);
      }
    }, { passive: true });
    window.addEventListener('resize', syncProgress);
    syncProgress();
  }

  const tools = document.querySelector('.reading-tools');
  const prose = article?.querySelector('.prose');
  if (tools && prose) {
    tools.hidden = false;
    const status = tools.querySelector('[data-tool-status]');
    const sizes = [0.98, 1.05, 1.125, 1.24, 1.36];
    let sizeIdx = 2;
    try {
      const saved = Number(localStorage.getItem('midsa_prose_size_idx'));
      if (Number.isInteger(saved) && saved >= 0 && saved < sizes.length) sizeIdx = saved;
    } catch {}
    function applySize(announce) {
      prose.style.setProperty('--prose-size', sizes[sizeIdx] + 'rem');
      try { localStorage.setItem('midsa_prose_size_idx', String(sizeIdx)); } catch {}
      if (announce && status) status.textContent = `Text size set to ${Math.round(sizes[sizeIdx] * 100)} percent.`;
    }
    applySize(false);

    tools.querySelectorAll('[data-font-step]').forEach(btn => {
      btn.addEventListener('click', () => {
        const next = Math.min(sizes.length - 1, Math.max(0, sizeIdx + Number(btn.dataset.fontStep)));
        if (next !== sizeIdx) {
          sizeIdx = next;
          applySize(true);
        }
      });
    });
  }

  const dialog = document.getElementById('spread-lightbox');
  if (dialog && typeof dialog.showModal === 'function') {
    const img = dialog.querySelector('.lightbox-stage img');
    const titleEl = dialog.querySelector('.lightbox-title');
    const openLink = dialog.querySelector('.lightbox-open');
    const zoomBtn = dialog.querySelector('[data-lightbox-zoom]');
    const closeBtn = dialog.querySelector('[data-lightbox-close]');

    function setZoom(on) {
      dialog.classList.toggle('zoomed', on);
      zoomBtn?.setAttribute('aria-pressed', String(on));
      if (zoomBtn) zoomBtn.textContent = on ? 'Fit screen' : '100% zoom';
    }

    document.querySelectorAll('[data-lightbox-src]').forEach(link => {
      link.addEventListener('click', event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        const src = link.dataset.lightboxSrc;
        const alt = link.dataset.lightboxAlt || 'Publication spread';
        if (img) {
          img.src = src;
          img.alt = alt;
        }
        if (titleEl) titleEl.textContent = alt;
        if (openLink) openLink.href = src;
        setZoom(false);
        dialog.showModal();
      });
    });

    zoomBtn?.addEventListener('click', () => setZoom(!dialog.classList.contains('zoomed')));
    closeBtn?.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
      if (event.target === dialog) dialog.close();
    });

    // Touch gestures inside Spread Lightbox: swipe down to close (when fit), double-tap to zoom
    const stage = dialog.querySelector('.lightbox-stage');
    if (stage) {
      let touchStart = null;
      let lastTap = 0;
      stage.addEventListener('touchstart', event => {
        if (event.touches.length !== 1) return;
        const t = event.touches[0];
        touchStart = { x: t.clientX, y: t.clientY, time: Date.now() };
      }, { passive: true });
      stage.addEventListener('touchend', event => {
        if (!touchStart || event.changedTouches.length !== 1) return;
        const t = event.changedTouches[0];
        const dx = t.clientX - touchStart.x;
        const dy = t.clientY - touchStart.y;
        const elapsed = Date.now() - touchStart.time;
        touchStart = null;

        if (!dialog.classList.contains('zoomed') && dy > 76 && Math.abs(dy) > Math.abs(dx) * 1.4 && elapsed < 500) {
          dialog.close();
          return;
        }
        if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && elapsed < 260) {
          const now = Date.now();
          if (now - lastTap < 300) {
            setZoom(!dialog.classList.contains('zoomed'));
            lastTap = 0;
          } else {
            lastTap = now;
          }
        }
      }, { passive: true });
    }
  }

  // Horizontal swipe gesture between Panel 1 and Panel 2 on two-panel Bulletin articles
  const bulletin = document.querySelector('.bulletin');
  const firstPanel = document.getElementById('first-panel');
  const secondPanel = document.getElementById('second-panel');
  if (bulletin && firstPanel && secondPanel) {
    let swipeStart = null;
    bulletin.addEventListener('touchstart', event => {
      if (event.touches.length !== 1) return;
      swipeStart = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    }, { passive: true });
    bulletin.addEventListener('touchend', event => {
      if (!swipeStart || event.changedTouches.length !== 1) return;
      const dx = event.changedTouches[0].clientX - swipeStart.x;
      const dy = event.changedTouches[0].clientY - swipeStart.y;
      swipeStart = null;
      if (Math.abs(dx) < 48 || Math.abs(dx) <= Math.abs(dy) * 1.25) return;
      if (dx < 0 && firstPanel.checked) secondPanel.checked = true;
      else if (dx > 0 && secondPanel.checked) firstPanel.checked = true;
    }, { passive: true });
  }
})();

// Instant search & category filtering on News Archive and Resources Library
(function setupInstantFilters() {
  function highlightText(el, query) {
    if (!el) return;
    if (!el.dataset.origText) el.dataset.origText = el.textContent || '';
    const original = el.dataset.origText;
    const tokens = String(query || '').trim().split(/\s+/).filter(t => t.length >= 2);
    el.textContent = '';
    if (!tokens.length) {
      el.textContent = original;
      return;
    }
    const escaped = tokens.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const re = new RegExp(`(${escaped.join('|')})`, 'gi');
    let last = 0;
    let match;
    while ((match = re.exec(original)) !== null) {
      if (match.index > last) el.append(document.createTextNode(original.slice(last, match.index)));
      const mark = document.createElement('mark');
      mark.className = 'match-hl';
      mark.textContent = match[0];
      el.append(mark);
      last = match.index + match[0].length;
    }
    if (last < original.length) el.append(document.createTextNode(original.slice(last)));
  }

  // 1. News Archive instant filtering (single-page dataset only; paginated falls back to server)
  const newsRoot = document.querySelector('[data-instant-news]');
  if (newsRoot && newsRoot.dataset.paginated !== '1') {
    const form = document.querySelector('.archive-head form');
    const qInput = form?.querySelector('#q');
    const catSelect = form?.querySelector('select[name="category"]');
    const yearSelect = form?.querySelector('select[name="year"]');
    const grid = newsRoot.querySelector('#grid');
    const cards = grid ? [...grid.querySelectorAll('.card')] : [];
    const countEl = newsRoot.querySelector('#count');
    const clearLink = newsRoot.querySelector('#clear');
    const emptyEl = newsRoot.querySelector('[data-filter-empty]');
    const resetBtn = newsRoot.querySelector('[data-filter-reset]');
    const filterSummary = form?.querySelector('details summary');

    if (form && cards.length) {
      let timer = null;
      function applyNewsFilter(syncUrl) {
        const q = (qInput?.value || '').trim();
        const cat = (catSelect?.value || '').trim();
        const year = (yearSelect?.value || '').trim();
        const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);

        let visibleCount = 0;
        for (const card of cards) {
          const cardCat = card.dataset.cat || '';
          const cardYear = card.dataset.year || '';
          const hay = `${card.dataset.title || ''} ${card.dataset.excerpt || ''} ${card.dataset.catName || ''}`.toLowerCase();
          const ok =
            (!cat || cardCat === cat) &&
            (!year || cardYear === year) &&
            tokens.every(tok => hay.includes(tok));
          card.hidden = !ok;
          if (ok) visibleCount += 1;
          highlightText(card.querySelector('h2, h3'), q);
          highlightText(card.querySelector('p'), q);
        }

        const catLabel = cat && catSelect ? catSelect.options[catSelect.selectedIndex]?.textContent?.trim() : '';
        if (countEl) {
          let text = `${visibleCount} stor${visibleCount === 1 ? 'y' : 'ies'}`;
          if (q) text += ` for “${q}”`;
          if (catLabel) text += ` · ${catLabel}`;
          if (year) text += ` · ${year}`;
          countEl.textContent = text;
        }
        const activeFilterCount = (cat ? 1 : 0) + (year ? 1 : 0);
        if (filterSummary) {
          filterSummary.textContent = activeFilterCount ? `Filters (${activeFilterCount})` : 'Filters';
        }
        if (clearLink) clearLink.hidden = !(q || cat || year);
        if (emptyEl) emptyEl.hidden = visibleCount > 0;
        if (grid) grid.hidden = visibleCount === 0;

        if (syncUrl && window.history?.replaceState) {
          const params = new URLSearchParams();
          if (q) params.set('q', q);
          if (cat) params.set('category', cat);
          if (year) params.set('year', year);
          const qs = params.toString();
          history.replaceState(null, '', qs ? `/news.html?${qs}` : '/news.html');
        }
      }

      qInput?.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => applyNewsFilter(true), 120);
      });
      catSelect?.addEventListener('change', () => applyNewsFilter(true));
      yearSelect?.addEventListener('change', () => applyNewsFilter(true));
      form.addEventListener('submit', event => {
        event.preventDefault();
        clearTimeout(timer);
        applyNewsFilter(true);
        newsRoot.focus({ preventScroll: true });
      });
      const resetAll = event => {
        event.preventDefault();
        if (qInput) qInput.value = '';
        if (catSelect) catSelect.value = '';
        if (yearSelect) yearSelect.value = '';
        applyNewsFilter(true);
        qInput?.focus();
      };
      clearLink?.addEventListener('click', resetAll);
      resetBtn?.addEventListener('click', resetAll);
    }
  }

  // 2. Resources Library instant filtering (single-page dataset only)
  const libRoot = document.querySelector('[data-instant-resources]');
  if (libRoot && libRoot.dataset.paginated !== '1') {
    const form = libRoot.querySelector('.library-filters');
    const qInput = form?.querySelector('input[name="q"]');
    const catSelect = form?.querySelector('select[name="category"]');
    const clearLink = form?.querySelector('[data-lib-clear]');
    const listWrap = libRoot.querySelector('.library-list');
    const rows = listWrap ? [...listWrap.querySelectorAll('article')] : [];
    const countEl = libRoot.querySelector('[data-lib-count]');
    const emptyEl = libRoot.querySelector('[data-lib-empty]');
    const resetBtn = libRoot.querySelector('[data-lib-reset]');

    if (form && rows.length) {
      let timer = null;
      function applyLibFilter(syncUrl) {
        const q = (qInput?.value || '').trim();
        const cat = (catSelect?.value || '').trim();
        const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);

        let visibleCount = 0;
        for (const row of rows) {
          const rowCat = row.dataset.category || '';
          const hay = (row.dataset.search || '').toLowerCase();
          const ok = (!cat || rowCat === cat) && tokens.every(tok => hay.includes(tok));
          row.hidden = !ok;
          if (ok) visibleCount += 1;
          highlightText(row.querySelector('h2 a'), q);
          highlightText(row.querySelector('div > p'), q);
        }

        if (countEl) {
          let text = `${visibleCount} resource${visibleCount === 1 ? '' : 's'}`;
          if (q) text += ` for “${q}”`;
          if (cat) text += ` · ${cat}`;
          countEl.textContent = text;
        }
        if (clearLink) clearLink.hidden = !(q || cat);
        if (listWrap) listWrap.hidden = visibleCount === 0;
        if (emptyEl) emptyEl.hidden = visibleCount > 0;

        if (syncUrl && window.history?.replaceState) {
          const params = new URLSearchParams();
          if (q) params.set('q', q);
          if (cat) params.set('category', cat);
          const qs = params.toString();
          history.replaceState(null, '', qs ? `/resources/?${qs}` : '/resources/');
        }
      }

      qInput?.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => applyLibFilter(true), 120);
      });
      catSelect?.addEventListener('change', () => applyLibFilter(true));
      form.addEventListener('submit', event => {
        event.preventDefault();
        clearTimeout(timer);
        applyLibFilter(true);
      });
      const resetAll = event => {
        event.preventDefault();
        if (qInput) qInput.value = '';
        if (catSelect) catSelect.value = '';
        applyLibFilter(true);
        qInput?.focus();
      };
      clearLink?.addEventListener('click', resetAll);
      resetBtn?.addEventListener('click', resetAll);
    }
  }
})();

// Compact floating Back-to-Top button on long public pages
(function setupFloatingBackToTop() {
  const btn = document.querySelector('[data-float-top]');
  if (!btn) return;
  const footer = document.querySelector('footer');
  let footerVisible = false;
  let ticking = false;

  function sync() {
    ticking = false;
    const pastThreshold = window.scrollY > window.innerHeight * 1.2;
    const show = pastThreshold && !footerVisible;
    btn.hidden = false;
    btn.classList.toggle('is-visible', show);
  }

  if (footer && 'IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      footerVisible = entry.isIntersecting;
      sync();
    }, { threshold: 0.05 }).observe(footer);
  }

  window.addEventListener('scroll', () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(sync);
    }
  }, { passive: true });

  btn.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: reduced.matches ? 'instant' : 'smooth' });
  });
  sync();
})();

// Ctrl+K / Cmd+K Quick Jump command palette with Recent Pages & Ask Pulse handoff
(function setupQuickJump() {
  const RECENT_KEY = 'midsa_recent_pages';
  const HANDOFF_KEY = 'midsa_pulse_handoff';

  // Record current public page visit (never record officer routes or search queries)
  (function recordRecent() {
    if (location.pathname.startsWith('/officers/')) return;
    try {
      const url = location.pathname + (location.pathname === '/article.html' ? location.search : '');
      const cleanTitle = (document.title || 'MIDSA').replace(/\s*·\s*MIDSA.*$/i, '').trim() || 'MIDSA';
      const existing = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      const list = Array.isArray(existing) ? existing.filter(x => x && x.url !== url) : [];
      list.unshift({ url, title: cleanTitle, meta: 'Visited recently' });
      localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 5)));
    } catch {}
  })();

  function getRecentPages() {
    try {
      const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      if (!Array.isArray(parsed)) return [];
      const current = location.pathname + (location.pathname === '/article.html' ? location.search : '');
      return parsed.filter(x => x && x.url && x.url !== current).slice(0, 4);
    } catch {
      return [];
    }
  }

  const dialog = document.getElementById('quick-jump');
  const triggers = [...document.querySelectorAll('[data-quick-jump]')];
  if (!dialog || typeof dialog.showModal !== 'function') return;

  const isMac = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
  triggers.forEach(btn => {
    btn.hidden = false;
    const kbd = btn.querySelector('[data-jump-key]');
    if (kbd) kbd.textContent = isMac ? '⌘K' : 'Ctrl K';
    btn.addEventListener('click', openJump);
  });

  const input = dialog.querySelector('#jump-input');
  const list = dialog.querySelector('.jump-list');
  const closeBtn = dialog.querySelector('[data-jump-close]');
  let items = null;
  let activeIdx = 0;

  async function ensureItems() {
    if (items) return items;
    try {
      const res = await fetch('/api/jump', { headers: { Accept: 'application/json' } });
      if (res.ok) {
        const data = await res.json();
        items = Array.isArray(data.items) ? data.items : [];
        return items;
      }
    } catch {}
    items = [];
    return items;
  }

  function renderList(query) {
    if (!list) return;
    const raw = String(query || '').trim();
    const needle = raw.toLowerCase();
    const filtered = (items || []).filter(item => {
      if (!needle) return true;
      const hay = `${item.title} ${item.meta} ${item.group}`.toLowerCase();
      return needle.split(/\s+/).every(tok => hay.includes(tok));
    });

    list.textContent = '';
    const groups = new Map();

    if (!needle) {
      const recents = getRecentPages();
      if (recents.length) groups.set('Recent', recents);
    }

    for (const item of filtered.slice(0, 18)) {
      if (!groups.has(item.group)) groups.set(item.group, []);
      groups.get(item.group).push(item);
    }

    const wordCount = raw ? raw.split(/\s+/).filter(Boolean).length : 0;
    const showPulseHandoff = raw.length >= 6 || wordCount >= 2;

    if (!groups.size && !showPulseHandoff) {
      const li = document.createElement('li');
      li.className = 'jump-empty';
      li.textContent = 'No matching MIDSA pages, stories, or programs.';
      list.append(li);
      return;
    }

    let flatIndex = 0;
    for (const [groupName, groupItems] of groups) {
      const head = document.createElement('li');
      head.className = 'jump-group';
      head.textContent = groupName;
      list.append(head);

      for (const item of groupItems) {
        const li = document.createElement('li');
        const a = document.createElement('a');
        a.href = item.url;
        a.dataset.jumpIdx = String(flatIndex++);
        const titleSpan = document.createElement('span');
        titleSpan.textContent = item.title;
        const metaSmall = document.createElement('small');
        metaSmall.textContent = item.meta;
        a.append(titleSpan, metaSmall);
        li.append(a);
        list.append(li);
      }
    }

    if (showPulseHandoff) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = '/help/#answer';
      a.className = 'jump-ask-pulse';
      a.dataset.jumpIdx = String(flatIndex++);
      const titleSpan = document.createElement('span');
      titleSpan.textContent = `Ask Pulse: “${raw.slice(0, 68)}” →`;
      const metaSmall = document.createElement('small');
      metaSmall.textContent = 'Help Desk AI';
      a.append(titleSpan, metaSmall);
      a.addEventListener('click', () => {
        try {
          sessionStorage.setItem(HANDOFF_KEY, raw.slice(0, 300));
        } catch {}
      });
      li.append(a);
      list.append(li);
    }

    activeIdx = 0;
    syncActive();
  }

  function syncActive() {
    const links = [...list.querySelectorAll('a')];
    if (!links.length) return;
    activeIdx = ((activeIdx % links.length) + links.length) % links.length;
    links.forEach((a, i) => {
      a.classList.toggle('active', i === activeIdx);
      if (i === activeIdx) a.scrollIntoView({ block: 'nearest' });
    });
  }

  async function openJump() {
    if (dialog.open) return;
    dialog.showModal();
    if (input) {
      input.value = '';
      input.focus();
    }
    await ensureItems();
    renderList('');
  }

  input?.addEventListener('input', () => renderList(input.value));
  input?.addEventListener('keydown', event => {
    const links = [...list.querySelectorAll('a')];
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      activeIdx++;
      syncActive();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      activeIdx--;
      syncActive();
    } else if (event.key === 'Enter' && links[activeIdx]) {
      event.preventDefault();
      links[activeIdx].click();
    }
  });

  closeBtn?.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });

  document.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (dialog.open) dialog.close();
      else openJump();
    }
  });
})();

