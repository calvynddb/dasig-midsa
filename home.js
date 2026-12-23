// Keep the emblem stationary. Only the decorative layers move.
const hero = document.querySelector('.hero');
const motion = hero.querySelector('.motion');
const preference = matchMedia('(prefers-reduced-motion: reduce)');
function updateMotion() {
  motion.hidden = preference.matches;
  hero.classList.toggle('moving', !preference.matches);
}
motion.addEventListener('click', () => {
  const paused = hero.classList.toggle('paused');
  motion.title = paused ? 'Play tile animation' : 'Pause tile animation';
  motion.setAttribute('aria-label', motion.title);
});
preference.addEventListener('change', updateMotion);
updateMotion();
if ('IntersectionObserver' in window) {
  new IntersectionObserver(([entry]) => {
    hero.classList.toggle('out-of-view', !entry.isIntersecting);
  }).observe(hero);
}

(async () => {
  const list = document.querySelector('#stories');
  list.textContent = 'Loading news…';
  const data = await loadNews();
  if (!data) return newsError(list);
  const stories = data.articles.slice().sort((a,b) => Number(b.featured) - Number(a.featured)
    || b.publishedAt.localeCompare(a.publishedAt));
  const top = stories.slice(0,3);
  if (!top.length) {
    list.innerHTML = '<p>No news has been posted yet.</p>';
    return;
  }
  if (data.sample) showSampleNotice(document.querySelector('#news-title'));
  const cats = categoryNames(data);
  list.innerHTML = top.map(a => cardHTML(a,cats)).join('');
  const panels = document.querySelector('#panels');
  panels.innerHTML = stories.slice(3).filter(a => a.cover || a.placeholder).slice(0,6)
    .map(a => cardHTML(a,cats)).join('');

  // A touch opens the preview first. Its link remains available on the second tap.
  let preview;
  function show(card) {
    preview?.classList.remove('open');
    preview = card;
    preview?.classList.add('open');
  }
  for (const card of panels.children) {
    card.addEventListener('pointerenter', e => {
      if (e.pointerType !== 'touch') show(card);
    });
    card.addEventListener('pointerleave', e => {
      if (e.pointerType !== 'touch') show(null);
    });
    card.addEventListener('focus', () => {
      if (card.matches(':focus-visible')) show(card);
    });
    card.addEventListener('blur', () => { if (preview === card) show(null); });
    card.addEventListener('click', e => {
      if (e.detail && preview !== card && (e.pointerType === 'touch' || matchMedia('(hover:none)').matches)) {
        e.preventDefault();
        show(card);
      }
    });
  }
  document.addEventListener('pointerdown', e => {
    if (!panels.contains(e.target)) show(null);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') show(null);
  });
})();
