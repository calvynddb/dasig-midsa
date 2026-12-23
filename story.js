(async () => {
  const params = new URLSearchParams(location.search);
  const box = document.querySelector('#article');
  const slug = params.get('slug');
  params.delete('slug');
  const back = document.querySelector('#back');
  if (params.has('category') || params.has('q')) {
    back.href = 'news.html?' + params;
    back.textContent = '← Back to results';
  }
  box.textContent = 'Loading story…';
  const data = await loadNews();
  if (!data) {
    document.title = 'Story unavailable | MIDSA';
    newsError(box);
    return;
  }
  const a = data.articles.find(a => a.slug === slug);
  if (!a) {
    document.title = 'Story not found | MIDSA';
    box.innerHTML = '<h1>Story not found</h1><p>Check the link or <a href="news.html">browse the news archive</a>.</p>';
    return;
  }
  if (data.sample) showSampleNotice(box);
  document.title = a.title + ' | MIDSA';
  const cats = categoryNames(data);
  const caption = [a.caption, a.credit && 'Photo: ' + a.credit].filter(Boolean).join(' — ');
  box.innerHTML =
    '<div class="meta">' + esc(cats[a.category]) + '</div><h1>' + esc(a.title) + '</h1>' +
    (a.excerpt && !a.body.trim().startsWith(a.excerpt.trim()) ? '<p class="summary">' + esc(a.excerpt) + '</p>' : '') +
    '<p class="byline">' + (a.author ? 'By ' + esc(a.author) + '<br>' : '') + dateHTML(a) + '</p>' +
    (a.cover ? '<figure><img class="cover" src="' + esc(a.cover) + '" alt="' + esc(a.alt) + '">' +
      (caption ? '<figcaption>' + esc(caption) + '</figcaption>' : '') + '</figure>' : placeholderHTML(a, 'cover')) +
    '<div class="prose">' + renderBody(a.body) + '</div>';
  const image = box.querySelector('img');
  if (image) image.addEventListener('error', () => {
    image.replaceWith(document.createTextNode(image.alt || 'Image unavailable.'));
  });
  const related = data.articles.filter(x => x.slug !== slug)
    .sort((x,y) => Number(y.category === a.category) - Number(x.category === a.category)
      || y.publishedAt.localeCompare(x.publishedAt)).slice(0,3);
  if (related.length) {
    document.querySelector('#more').hidden = false;
    document.querySelector('#grid').innerHTML = related.map(item => cardHTML(item,cats)).join('');
  }
})();
