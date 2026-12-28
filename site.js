const menu = document.querySelector('.menu');
const nav = document.querySelector('#navigation');
const small = matchMedia('(max-width: 56rem)');
function toggleMenu(open) {
  menu.hidden = !small.matches;
  nav.hidden = small.matches && !open;
  menu.setAttribute('aria-expanded', String(open));
}
toggleMenu(false);
small.addEventListener('change', () => toggleMenu(false));
menu.addEventListener('click', () => toggleMenu(nav.hidden));
nav.addEventListener('click', event => {
  if (event.target.closest('a')) toggleMenu(false);
});
document.addEventListener('click', event => {
  if (small.matches && !event.target.closest('.mast')) toggleMenu(false);
});
function markSection() {
  if (!document.body.classList.contains('home')) return;
  const links = [...nav.querySelectorAll('a:not(.login)')];
  const active = links.find(link => link.hash && link.hash === location.hash);
  links.forEach(link => link.removeAttribute('aria-current'));
  (active || links[0]).setAttribute('aria-current', active ? 'location' : 'page');
}
markSection();
window.addEventListener('hashchange', markSection);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && small.matches && !nav.hidden) {
    toggleMenu(false);
    menu.focus();
  }
});

// A failed photo leaves the tonal tile or the text-only story intact.
for (const image of document.querySelectorAll('.tiles img, .ph, .cover')) {
  const fallback = () => {
    if (image.alt && image.matches('.cover')) image.replaceWith(document.createTextNode(image.alt));
    else image.hidden = true;
  };
  image.addEventListener('error', fallback, {once:true});
  if (image.complete && !image.naturalWidth) fallback();
}

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
// Match the stable slug in both directions, including filtered archive returns.
function shareCover(transition, otherURL) {
  if (!transition) return;
  // A destination can decline the transition while ordinary navigation succeeds.
  transition.ready.catch(() => {});
  if (reduced.matches || !otherURL) return;
  const other = new URL(otherURL);
  if (other.origin !== location.origin) return;
  const slug = other.searchParams.get('slug');
  const card = other.pathname === '/article.html' && slug &&
    [...document.querySelectorAll('a.card')].find(link => new URL(link.href).searchParams.get('slug') === slug);
  const image = card && card.querySelector('.ph');
  if (!image || !image.getClientRects().length) return;
  image.classList.add('shared-cover');
  const clear = () => image.classList.remove('shared-cover');
  transition.finished.then(clear, clear);
}
window.addEventListener('pageswap', event => shareCover(event.viewTransition, event.activation?.entry?.url));
window.addEventListener('pagereveal', event => shareCover(event.viewTransition, window.navigation?.activation?.from?.url));

// Register navigation before first paint. Initialize motion after deferred scripts settle.
document.addEventListener('DOMContentLoaded', () => {
  const engine = window.gsap;
  const hero = document.querySelector('.hero');
  const motion = hero?.querySelector('.motion');
  if (motion && 'IntersectionObserver' in window) {
    let visible = false;
    let cycle;
    const compact = matchMedia('(max-width:44rem), (max-height:32rem) and (orientation:landscape)');
    function composeTiles() {
      const position = cycle?.time() || 0;
      cycle?.revert();
      cycle = null;
      hero.classList.toggle('sequenced', !!engine && !reduced.matches);
      if (!engine || reduced.matches) return;

      // Start on the approved fronts. Pair opposite edges a fraction of a beat apart.
      cycle = engine.timeline({id:'mosaic', paused:true, repeat:-1,
        defaults:{duration:.98, ease:'power2.inOut'}});
      const offsets = [0,3.3,1.6,5.42,3.57,.28,5.7,1.9];
      hero.querySelectorAll('.tiles span').forEach((tile,i) => {
        if (compact.matches && i >= 4) return;
        const axis = i % 2 ? 'rotationX' : 'rotationY';
        cycle.to(tile, {[axis]:180}, offsets[i])
             .to(tile, {[axis]:360}, offsets[i]+7);
      });
      cycle.call(() => {}, null, 14).time(position);
    }
    function updateMotion() {
      motion.hidden = reduced.matches;
      hero.classList.toggle('moving', !reduced.matches);
      const suspended = !visible || document.hidden;
      hero.classList.toggle('suspended', suspended);
      cycle?.paused(suspended || hero.classList.contains('paused'));
    }
    motion.addEventListener('click', () => {
      const paused = hero.classList.toggle('paused');
      motion.title = paused ? 'Play tile animation' : 'Pause tile animation';
      motion.setAttribute('aria-label', motion.title);
      updateMotion();
    });
    function rebuild() {
      composeTiles();
      updateMotion();
    }
    reduced.addEventListener('change', rebuild);
    compact.addEventListener('change', rebuild);
    document.addEventListener('visibilitychange', updateMotion);
    new IntersectionObserver(entries => {
      visible = entries[entries.length - 1].isIntersecting;
      updateMotion();
    }).observe(hero);
    rebuild();
  }

  // Rotate the paper inside the fixed link. Read geometry at most once per frame.
  const tilt = matchMedia('(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)');
  for (const card of document.querySelectorAll('a.card')) {
    let frame, x, y;
    const sheet = card.querySelector('.sheet');
    function settle() {
      if (!card.classList.contains('tracking')) return;
      engine.to(sheet, {rotationX:0,rotationY:0,z:0,duration:reduced.matches ? 0 : .32,
        overwrite:true, ease:'power3.out',clearProps:'transform',
        onComplete:() => card.classList.remove('tracking')});
    }
    tilt.addEventListener('change', settle);
    card.addEventListener('pointerdown', event => {
      if (!engine || !tilt.matches || event.pointerType === 'touch' || event.button !== 0) return;
      card.classList.add('tracking');
      engine.to(sheet,{rotationX:0,rotationY:0,z:-5,duration:.11,overwrite:true});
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
          engine.to(sheet, {rotationX:pitch,rotationY:yaw,z:16,transformPerspective:1280,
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

  // Only introduce content arriving from below. Keep links and anchor targets fixed.
  if (engine && window.ScrollTrigger) {
    engine.registerPlugin(window.ScrollTrigger);
    engine.matchMedia().add('(prefers-reduced-motion:no-preference)', context => {
      const groups = document.querySelectorAll('#stories, .news-grid, #programs, #resources');
      for (const group of groups) {
        const items = [...group.querySelectorAll('.sheet > div, details, #resources > div')].filter(
          item => item.getBoundingClientRect().top >= innerHeight);
        if (!items.length) continue;
        ScrollTrigger.batch(items, {
          start:'top 98%', once:true, interval:.06, batchMax:3,
          onEnter: batch => {
            if (reduced.matches || document.hidden) return;
            const visible = batch.filter(item => !item.matches(':focus-within') &&
              item.getBoundingClientRect().bottom > 0);
            if (!visible.length) return;
            context.add(() => engine.from(visible, {
              y:(_,item) => item.closest('.sheet') ? 12 : 0,
              opacity:.78,duration:.48,stagger:.07,ease:'power3.out',
              clearProps:'transform,opacity'
            }));
          }
        });
      }
    });
  }
});
