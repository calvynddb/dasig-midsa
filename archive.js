(async () => {
  const grid = document.querySelector('#grid');
  const count = document.querySelector('#count');
  const filters = document.querySelector('#filters');
  const q = document.querySelector('#q');
  count.textContent = 'Loading news…';
  const data = await loadNews();
  count.textContent = '';
  if (!data) return newsError(grid);
  if (data.sample) showSampleNotice(document.querySelector('#controls'));
  const all = data.articles.slice().sort((a,b) => b.publishedAt.localeCompare(a.publishedAt));
  if (!all.length) {
    count.textContent = 'No news has been posted yet.';
    return;
  }
  const names = categoryNames(data);
  const categories = [{slug:'', name:'All'}, ...data.categories.filter(c => all.some(a => a.category === c.slug))];
  document.querySelector('#controls').hidden = false;
  for (const c of categories) {
    const button = document.createElement('button');
    button.dataset.cat = c.slug;
    button.textContent = c.name;
    filters.append(button);
  }
  let cat;
  function draw(notice = '') {
    const term = q.value.trim().toLowerCase();
    for (const button of filters.children) {
      button.setAttribute('aria-pressed', String(button.dataset.cat === cat));
    }
    const list = all.filter(a => (!cat || a.category === cat)
      && (a.title + ' ' + (a.excerpt || '')).toLowerCase().includes(term));
    count.textContent = notice + (list.length ? list.length + (list.length === 1 ? ' story' : ' stories') : 'No stories match your search. Try clearing the filters.');
    grid.innerHTML = list.map(a => cardHTML(a, names, location.search, 'h2')).join('');
  }
  function update(push = false, notice = '') {
    const url = new URL(location.href);
    for (const [key,value] of [['category',cat],['q',q.value.trim()]]) {
      if (value) url.searchParams.set(key,value);
      else url.searchParams.delete(key);
    }
    if (url.href !== location.href) history[push ? 'pushState' : 'replaceState'](null,'',url);
    draw(notice);
  }
  function restore() {
    const params = new URLSearchParams(location.search);
    cat = params.get('category') || '';
    q.value = params.get('q') || '';
    if (!categories.some(c => c.slug === cat)) {
      cat = '';
      update(false, 'That category is unavailable. Showing all categories. ');
    } else draw();
  }
  filters.addEventListener('click', e => {
    if (!e.target.matches('button')) return;
    cat = e.target.dataset.cat;
    update(true);
  });
  q.addEventListener('input', () => update());
  document.querySelector('#clear').addEventListener('click', () => {
    cat = q.value = '';
    update(true);
    q.focus();
  });
  window.addEventListener('popstate',restore);
  restore();
})();
