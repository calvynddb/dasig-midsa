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
