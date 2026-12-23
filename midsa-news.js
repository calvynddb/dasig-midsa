// Shared helpers for news.html, article.html and admin.html
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = iso => new Date(iso + 'T00:00:00').toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' });

// Article body: blank line = new paragraph, "## " = subheading, **bold**. Text is escaped first, so it is safe.
function renderBody(text) {
  return esc(text).split(/\n{2,}/).map(b => {
    b = b.trim();
    if (!b) return '';
    if (b.startsWith('## ')) return '<h2>' + b.slice(3) + '</h2>';
    return '<p>' + b.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>') + '</p>';
  }).join('');
}

// Never mask an outage with sample data or mix examples with real stories.
async function loadNews() {
  if (location.protocol === 'file:') return MIDSA_NEWS;
  try {
    const r = await fetch('/api/news', {signal: AbortSignal.timeout(12000)});
    if (!r.ok) return null;
    const data = await r.json();
    if (!Array.isArray(data.categories) || !Array.isArray(data.articles)) return null;
    const local = ['127.0.0.1','localhost','[::1]'].includes(location.hostname);
    if (local && !data.articles.length && !new URLSearchParams(location.search).has('empty')) return MIDSA_NEWS;
    return data;
  } catch { return null; }
}

function showSampleNotice(before) {
  const note = document.createElement('p');
  note.className = 'demo';
  note.textContent = 'Sample articles';
  before.before(note);
}

const categoryNames = data => Object.fromEntries(data.categories.map(c => [c.slug,c.name]));
const dateHTML = a => `<time datetime="${esc(a.publishedAt)}">${fmtDate(a.publishedAt)}</time>`;
function newsError(element) {
  element.innerHTML = '<p role="alert">We couldn’t load the news. <button class="retry">Try again</button></p>';
  element.querySelector('button').addEventListener('click', () => location.reload());
}
document.addEventListener('error', event => {
  if (event.target.matches?.('.card img.ph')) event.target.remove();
}, true);
const placeholderHTML = (article, slot) => article.placeholder
  ? `<div class="${slot} placeholder" aria-hidden="true">[placeholder]</div>` : '';
const cardHTML = (a, cats, search = '', heading = 'h3') => `
  <a class="card" href="article.html?slug=${encodeURIComponent(a.slug)}${search ? '&amp;' + esc(search.slice(1)) : ''}">
    <div class="sheet">
      ${a.cover ? `<img class="ph" src="${esc(a.cover)}" alt="" loading="lazy">` : placeholderHTML(a, 'ph')}
      <div class="card-body">
        <div class="meta">${esc(cats[a.category] || '')} ${dateHTML(a)}</div>
        <${heading}>${esc(a.title)}</${heading}>
        ${a.excerpt ? `<p>${esc(a.excerpt)}</p>` : ''}
      </div>
    </div>
  </a>`;
