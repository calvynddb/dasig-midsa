import express from 'express';
import * as helpers from '../helpers.mjs';
import {
  ACADEMIC_YEAR,
  COHORTS,
  PROGRAMS_MAP,
  SCHOLAR_TOTAL,
  getCategory,
  getLiveArticles,
  getPublicResources,
  getPublishedHighlights,
  store,
  userHasRole,
} from '../store.mjs';

export const publicRouter = express.Router();

function decorateStory(story) {
  const category = getCategory(story.categorySlug);
  return {
    ...story,
    category,
    headline: helpers.headlineHtml(story.title),
    firstAuthor: helpers.firstAuthor(story.author),
    preview: helpers.previewLead(story.excerpt),
  };
}

function buildAbsoluteUrl(req, pathStr) {
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000';
  return `${proto}://${host}${pathStr}`;
}

function renderHome(req, res) {
  const live = getLiveArticles();
  const featuredFirst = [...live].sort((a, b) => {
    if (a.featured !== b.featured) return a.featured ? -1 : 1;
    if (b.publishedAt !== a.publishedAt) return b.publishedAt.localeCompare(a.publishedAt);
    return b.id - a.id;
  });
  const stories = featuredFirst.slice(0, 4).map(decorateStory);
  const highlights = getPublishedHighlights();

  res.render('reading/home', {
    section: 'home',
    title: 'MSU-IIT DOST Scholars’ Association',
    description: 'MIDSA news, resources and help for MSU-IIT DOST scholars.',
    canonical: buildAbsoluteUrl(req, '/'),
    shareImage: buildAbsoluteUrl(req, '/assets/logo.png'),
    stories,
    highlights,
    cohorts: COHORTS,
    academicYear: ACADEMIC_YEAR,
    scholarTotal: SCHOLAR_TOTAL,
  });
}

publicRouter.get('/', renderHome);
publicRouter.get('/midsa.html', renderHome);

publicRouter.get('/about/', (req, res) => {
  res.render('reading/about', {
    section: 'about',
    title: 'About MIDSA',
    description:
      'Meet the MSU-IIT DOST Scholars’ Association, explore our Patriot Scholar values and programs, and contact us about tutoring, events or partnerships.',
    canonical: buildAbsoluteUrl(req, '/about/'),
    shareImage: buildAbsoluteUrl(req, '/assets/logo.png'),
    cohorts: COHORTS,
    academicYear: ACADEMIC_YEAR,
    scholarTotal: SCHOLAR_TOTAL,
  });
});

function parseArchiveFilters(query) {
  const limits = [
    ['q', 300],
    ['category', 50],
    ['year', 4],
    ['page', 8],
  ];
  const state = {};
  for (const [key, limit] of limits) {
    const val = String(query[key] ?? '').trim().slice(0, limit);
    if (val) state[key] = val;
  }
  return state;
}

publicRouter.get('/news.html', (req, res) => {
  const live = getLiveArticles();
  const state = parseArchiveFilters(req.query);

  const catEntries = new Map();
  for (const s of live) {
    const c = getCategory(s.categorySlug);
    catEntries.set(c.slug, c.name);
  }
  const categories = Object.fromEntries(
    [...catEntries.entries()].sort((a, b) => a[1].localeCompare(b[1]))
  );
  const years = [...new Set(live.map((s) => s.publishedAt.slice(0, 4)))].sort((a, b) =>
    b.localeCompare(a)
  );

  const notices = [];
  let results = live;

  if (state.category) {
    if (categories[state.category]) {
      results = results.filter((s) => s.categorySlug === state.category);
    } else {
      notices.push('That category is unavailable. Showing all categories.');
      delete state.category;
    }
  }
  if (state.year) {
    if (years.includes(state.year)) {
      results = results.filter((s) => s.publishedAt.startsWith(state.year));
    } else {
      notices.push('That year is unavailable. Showing all years.');
      delete state.year;
    }
  }
  if (state.q) {
    const needle = state.q.toLowerCase();
    results = results.filter(
      (s) =>
        s.title.toLowerCase().includes(needle) ||
        (s.excerpt || '').toLowerCase().includes(needle)
    );
  }

  const pageParam = state.page;
  delete state.page;
  const page = helpers.paginate(results, pageParam, 9);
  const queryParams = new URLSearchParams(state).toString();
  if (page.number > 1) state.page = String(page.number);
  const suffix = new URLSearchParams(state).toString();
  const pathStr = '/news.html' + (suffix ? `?${suffix}` : '');

  res.render('reading/archive', {
    section: 'archive',
    title: 'News archive',
    description: 'Search MIDSA news and announcements by category and year.',
    canonical: buildAbsoluteUrl(req, pathStr),
    shareImage: buildAbsoluteUrl(req, '/assets/logo.png'),
    categories,
    years,
    state,
    notices,
    page,
    activeCategory: state.category ? categories[state.category] : null,
    filterCount: (state.category ? 1 : 0) + (state.year ? 1 : 0),
    query: queryParams,
    suffix,
    stories: page.items.map(decorateStory),
  });
});

publicRouter.get('/article.html', (req, res) => {
  const slug = String(req.query.slug ?? '').trim();
  const live = getLiveArticles();
  const rawStory = live.find((s) => s.slug === slug);
  if (!rawStory) {
    return res.status(404).render('reading/article', {
      section: 'article',
      status: 404,
      title: 'Story not found',
      story: null,
      content: '',
      suffix: '',
      stories: [],
    });
  }
  const story = decorateStory(rawStory);
  const related = live
    .filter((s) => s.id !== rawStory.id)
    .sort((a, b) => {
      const aSame = a.categorySlug === rawStory.categorySlug ? 0 : 1;
      const bSame = b.categorySlug === rawStory.categorySlug ? 0 : 1;
      if (aSame !== bSame) return aSame - bSame;
      if (b.publishedAt !== a.publishedAt) return b.publishedAt.localeCompare(a.publishedAt);
      return b.id - a.id;
    })
    .slice(0, 3)
    .map(decorateStory);

  const filterState = parseArchiveFilters(req.query);
  const suffix = new URLSearchParams(filterState).toString();
  const pathStr = `/article.html?slug=${encodeURIComponent(story.slug)}`;
  const description =
    story.excerpt || story.body.replace(/\*\*/g, '').replace(/## /g, '').slice(0, 180) || story.title;

  const plainWords = String(story.body || '')
    .replace(/\*\*|##/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  const readMinutes = Math.max(1, Math.round(plainWords / 200));

  res.render('reading/article', {
    section: 'article',
    status: 200,
    title: story.title,
    description,
    canonical: buildAbsoluteUrl(req, pathStr),
    shareImage: buildAbsoluteUrl(req, story.image || '/assets/logo.png'),
    story,
    readMinutes,
    wordCount: plainWords,
    content: helpers.bodyHtml(story.body),
    suffix,
    stories: related,
  });
});

publicRouter.get('/api/jump', (req, res) => {
  const articles = getLiveArticles().map((a) => ({
    title: a.title,
    meta: `${getCategory(a.categorySlug).name} · ${helpers.formatLongDate(a.publishedAt)}`,
    url: `/article.html?slug=${encodeURIComponent(a.slug)}`,
    group: 'News',
  }));
  const programs = Object.entries(PROGRAMS_MAP).map(([slug, name]) => ({
    title: name,
    meta: 'MIDSA Program',
    url: `/about/#${slug}`,
    group: 'Programs',
  }));
  const resources = getPublicResources().map((r) => ({
    title: r.title,
    meta: r.category,
    url: `/resources/${encodeURIComponent(r.resource.slug)}/`,
    group: 'Resources',
  }));
  const pages = [
    { title: 'Home', meta: 'MIDSA portal', url: '/', group: 'Navigate' },
    { title: 'News Archive', meta: 'Search & filter stories', url: '/news.html', group: 'Navigate' },
    { title: 'Resources Library', meta: 'Official forms & references', url: '/resources/', group: 'Navigate' },
    { title: 'Ask Pulse · Help Desk', meta: 'Search reviewed answers', url: '/help/', group: 'Navigate' },
    { title: 'Ask an Officer', meta: 'Submit a private support request', url: '/help/contact/', group: 'Navigate' },
    { title: 'Check a Request', meta: 'Track your help desk ticket', url: '/help/status/', group: 'Navigate' },
    { title: 'About MIDSA', meta: 'Mission, officers & programs', url: '/about/', group: 'Navigate' },
    { title: 'Officer Workspace', meta: 'Editorial & support desk', url: '/officers/', group: 'Navigate' },
  ];
  res.setHeader('Cache-Control', 'no-store');
  res.json({ items: [...articles, ...programs, ...resources, ...pages] });
});

publicRouter.get('/api/news', (req, res) => {
  const live = getLiveArticles();
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    categories: store.categories.map((c) => ({ slug: c.slug, name: c.name })),
    articles: live.map((a) => ({
      slug: a.slug,
      title: a.title,
      category: a.categorySlug,
      publishedAt: a.publishedAt,
      featured: Boolean(a.featured),
      author: a.author,
      excerpt: a.excerpt,
      body: a.body,
      cover: a.image || a.externalCover || '',
      alt: a.alt,
      caption: a.caption,
      credit: a.credit,
    })),
  });
});

publicRouter.get('/uploads/:name', (req, res) => {
  const name = req.params.name;
  const upload = store.uploads.get(name);
  if (!upload) return res.status(404).send('Not found');
  const urlPath = `/uploads/${name}`;
  const isPublic =
    getLiveArticles().some((a) => a.image === urlPath || a.secondImage === urlPath) ||
    getPublishedHighlights().some((h) => h.image === urlPath);
  const isNewsroom =
    userHasRole(req.user, 'news.edit') || userHasRole(req.user, 'news.publish');
  if (!isPublic && !isNewsroom) return res.status(404).send('Not found');
  res.setHeader('Cache-Control', 'no-store');
  res.type(upload.contentType);
  return res.send(upload.buffer);
});
