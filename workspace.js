// Keep unsaved text safe without making the forms depend on JavaScript.
for (const form of document.querySelectorAll('form[data-warn]')) {
  const warn = event => {
    event.preventDefault();
    event.returnValue = true;
  };
  form.addEventListener('input', () => window.addEventListener('beforeunload', warn));
  form.addEventListener('submit', () => window.removeEventListener('beforeunload', warn));
}
document.querySelector('[role="alert"][tabindex]')?.focus();

const refresh = document.querySelector('#refresh');
if (refresh) {
  const statusText = refresh.querySelector('[role=status]');
  refresh.addEventListener('submit', () => { statusText.textContent = refresh.dataset.loading; });
  window.addEventListener('pageshow', () => { statusText.textContent = ''; });
}

// Without scripting, every authorized section remains a visible link.
const sectionsToggle = document.querySelector('.officer-toggle');
if (sectionsToggle) {
  const sections = document.getElementById(sectionsToggle.getAttribute('aria-controls'));
  const compact = window.matchMedia('(max-width: 48rem)');
  function showSections(open) {
    sectionsToggle.setAttribute('aria-expanded', String(open));
    sections.hidden = !open;
  }
  function syncSections() {
    sectionsToggle.hidden = !compact.matches;
    showSections(!compact.matches || sections.contains(document.activeElement));
  }
  sectionsToggle.addEventListener('click', () => showSections(sections.hidden));
  sectionsToggle.closest('.officer-nav').addEventListener('keydown', event => {
    if (event.key === 'Escape' && compact.matches && !sections.hidden) {
      showSections(false);
      sectionsToggle.focus();
    }
  });
  compact.addEventListener('change', syncSections);
  syncSections();
}
