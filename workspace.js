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
