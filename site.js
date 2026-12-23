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
document.querySelector('[data-year]').textContent = new Date().getFullYear();

// Match a news tile to its article cover without delaying navigation for the feed.
function transitionCover(cover, transition) {
  if (!transition || !cover?.getClientRects().length) return;
  cover.style.viewTransitionName = 'story-cover';
  transition.finished.finally(() => cover.style.removeProperty('view-transition-name'));
}
window.addEventListener('pageswap', event => {
  if (!event.viewTransition || !event.activation) return;
  const card = Array.from(document.querySelectorAll('a.card')).find(a => a.href === event.activation.entry.url);
  transitionCover(card?.querySelector('.ph'), event.viewTransition);
});
window.addEventListener('pagereveal', event => {
  transitionCover(document.querySelector('#article .cover'), event.viewTransition);
});

// Keep each link's hit area still while its printed face tilts toward the pointer.
const headlines = document.querySelector('#featured, .headlines');
const tilt = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
headlines?.addEventListener('pointermove', event => {
  const link = event.target.closest('.card');
  if (!link || !tilt.matches || event.pointerType === 'touch') return;
  const rect = link.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width - .5;
  const y = (event.clientY - rect.top) / rect.height - .5;
  link.style.setProperty('--pitch', (y * 9).toFixed(2) + 'deg');
  link.style.setProperty('--yaw', (-x * 9).toFixed(2) + 'deg');
});
