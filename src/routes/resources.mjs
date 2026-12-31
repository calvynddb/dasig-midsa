import express from 'express';
import multer from 'multer';
import * as helpers from '../helpers.mjs';
import {
  getNextId,
  getPublicResources,
  store,
  userHasRole,
} from '../store.mjs';

export const resourcesRouter = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5_000_000 } });

function requireDocumentsManager(req, res, next) {
  if (!req.user) {
    return res.redirect(`/officers/login/?next=${encodeURIComponent(req.originalUrl)}`);
  }
  if (!userHasRole(req.user, 'documents.manage')) {
    return res.status(403).render('officers/access', {
      title: 'Access restricted',
      heading: 'Access restricted',
      detail: 'Your account does not hold the Document manager role.',
      claim: false,
      ready: false,
      error: null,
      nextUrl: '',
      username: '',
    });
  }
  return next();
}

resourcesRouter.get('/resources/', (req, res) => {
  const allPublic = getPublicResources();
  const categories = [...new Set(allPublic.map((v) => v.category))].sort((a, b) =>
    a.localeCompare(b)
  );
  const q = String(req.query.q ?? '').trim().slice(0, 150);
  const category = String(req.query.category ?? '').trim().slice(0, 60);

  let filtered = allPublic;
  if (category) {
    filtered = filtered.filter((v) => v.category === category);
  }
  if (q) {
    const needle = q.toLowerCase();
    filtered = filtered.filter(
      (v) =>
        v.title.toLowerCase().includes(needle) ||
        v.summary.toLowerCase().includes(needle) ||
        v.issuer.toLowerCase().includes(needle) ||
        v.category.toLowerCase().includes(needle)
    );
  }

  const page = helpers.paginate(filtered, req.query.page, 10);
  res.render('resources/library', {
    title: 'Resources',
    categories,
    q,
    category,
    page,
  });
});

resourcesRouter.get('/resources/download/:id/', (req, res) => {
  const id = Number(req.params.id);
  const found = getPublicResources().find((v) => v.id === id);
  if (!found || !found.fileName || !store.uploads.has(found.fileName)) {
    return res.status(404).send('Resource file unavailable.');
  }
  const file = store.uploads.get(found.fileName);
  res.setHeader('Content-Disposition', `attachment; filename="${file.originalName}"`);
  res.type(file.contentType);
  return res.send(file.buffer);
});

resourcesRouter.get('/resources/:slug/', (req, res) => {
  const found = getPublicResources().find((v) => v.resource.slug === req.params.slug);
  if (!found) {
    return res.status(404).render('resources/library', {
      title: 'Resource not found',
      categories: [],
      q: '',
      category: '',
      page: helpers.paginate([], 1, 10),
    });
  }
  res.render('resources/detail', {
    title: found.title,
    v: found,
  });
});

// Officer Documents Management
resourcesRouter.get('/officers/documents/', requireDocumentsManager, (req, res) => {
  const q = String(req.query.q ?? '').trim().slice(0, 150);
  const today = helpers.manilaToday();
  let rows = store.resources.map((doc) => {
    const latest = doc.versions[doc.versions.length - 1];
    const current = doc.currentVersionId
      ? doc.versions.find((v) => v.id === doc.currentVersionId)
      : null;
    return { doc, latest, current };
  });
  if (q) {
    const needle = q.toLowerCase();
    rows = rows.filter(
      ({ doc, latest }) =>
        latest.title.toLowerCase().includes(needle) ||
        doc.slug.toLowerCase().includes(needle) ||
        latest.category.toLowerCase().includes(needle)
    );
  }
  const page = helpers.paginate(rows, req.query.page, 15);
  res.render('resources/documents', {
    title: 'Documents',
    q,
    today,
    page,
  });
});

resourcesRouter.get('/officers/documents/new/', requireDocumentsManager, (req, res) => {
  const today = helpers.manilaToday();
  res.render('resources/edit', {
    title: 'New document',
    doc: null,
    latest: null,
    versions: [],
    events: [],
    error: null,
    today,
    defaultReviewDue: helpers.addDays(today, 180),
    values: {},
  });
});

resourcesRouter.post(
  '/officers/documents/new/',
  requireDocumentsManager,
  upload.single('upload'),
  (req, res) => {
    const today = helpers.manilaToday();
    const slug = helpers.slugify(req.body.slug || req.body.title);
    const title = String(req.body.title ?? '').trim();
    const category = String(req.body.category ?? '').trim() || 'General';
    const issuer = String(req.body.issuer ?? '').trim() || 'MIDSA';
    const sourceUrl = String(req.body.source_url ?? '').trim();
    const summary = String(req.body.summary ?? '').trim();
    const audience = req.body.audience === 'restricted' ? 'restricted' : 'public';
    const effective = String(req.body.effective ?? today).trim();
    const reviewDue = String(req.body.review_due ?? helpers.addDays(today, 180)).trim();
    const expires = String(req.body.expires ?? '').trim();

    const values = {
      slug,
      title,
      category,
      issuer,
      sourceUrl,
      summary,
      audience,
      effective,
      reviewDue,
      expires,
    };

    if (!slug || !title || !sourceUrl.startsWith('https://') || !summary) {
      return res.status(400).render('resources/edit', {
        title: 'New document',
        doc: null,
        latest: null,
        versions: [],
        events: [],
        error: 'Supply a valid title, slug, summary, and HTTPS source URL.',
        today,
        defaultReviewDue: helpers.addDays(today, 180),
        values,
      });
    }
    if (store.resources.some((r) => r.slug === slug)) {
      return res.status(400).render('resources/edit', {
        title: 'New document',
        doc: null,
        latest: null,
        versions: [],
        events: [],
        error: 'A document with that slug already exists.',
        today,
        defaultReviewDue: helpers.addDays(today, 180),
        values,
      });
    }

    let fileName = '';
    let fileFormat = '';
    let size = 0;
    if (req.file) {
      fileName = `doc-${Date.now()}-${helpers.slugify(req.file.originalname)}`;
      fileFormat = req.file.mimetype.includes('pdf') ? 'PDF' : 'Document';
      size = req.file.size;
      store.uploads.set(fileName, {
        buffer: req.file.buffer,
        contentType: req.file.mimetype,
        originalName: req.file.originalname,
        size,
      });
    }

    const resId = getNextId('resource');
    const verId = getNextId('resourceVersion');
    const version = {
      id: verId,
      resourceId: resId,
      number: 1,
      title,
      category,
      summary,
      issuer,
      sourceUrl,
      audience,
      effective,
      reviewDue,
      expires,
      fileName,
      fileFormat,
      size,
      createdById: req.user.id,
      createdByName: req.user.username,
      createdAt: new Date(),
      approvedById: null,
      approvedByName: null,
      approvedAt: null,
    };
    store.resources.push({
      id: resId,
      slug,
      generation: 1,
      currentVersionId: null,
      versions: [version],
    });
    store.resourceEvents.push({
      id: getNextId('event'),
      resourceId: resId,
      versionNumber: 1,
      actorName: req.user.username,
      action: 'submit',
      createdAt: new Date(),
    });
    return res.redirect(`/officers/documents/edit/${encodeURIComponent(slug)}/`);
  }
);

resourcesRouter.get('/officers/documents/edit/:slug/', requireDocumentsManager, (req, res) => {
  const doc = store.resources.find((r) => r.slug === req.params.slug);
  if (!doc) return res.status(404).send('Document not found');
  const today = helpers.manilaToday();
  const latest = doc.versions[doc.versions.length - 1];
  const events = store.resourceEvents.filter((e) => e.resourceId === doc.id).reverse();
  res.render('resources/edit', {
    title: latest.title,
    doc,
    latest,
    versions: [...doc.versions].reverse(),
    events,
    error: null,
    today,
    defaultReviewDue: helpers.addDays(today, 180),
    values: latest,
  });
});

resourcesRouter.post(
  '/officers/documents/edit/:slug/',
  requireDocumentsManager,
  upload.single('upload'),
  (req, res) => {
    const doc = store.resources.find((r) => r.slug === req.params.slug);
    if (!doc) return res.status(404).send('Document not found');
    const today = helpers.manilaToday();
    const title = String(req.body.title ?? '').trim();
    const category = String(req.body.category ?? '').trim() || 'General';
    const issuer = String(req.body.issuer ?? '').trim() || 'MIDSA';
    const sourceUrl = String(req.body.source_url ?? '').trim();
    const summary = String(req.body.summary ?? '').trim();
    const audience = req.body.audience === 'restricted' ? 'restricted' : 'public';
    const effective = String(req.body.effective ?? today).trim();
    const reviewDue = String(req.body.review_due ?? helpers.addDays(today, 180)).trim();
    const expires = String(req.body.expires ?? '').trim();

    if (!title || !sourceUrl.startsWith('https://') || !summary) {
      const latest = doc.versions[doc.versions.length - 1];
      return res.status(400).render('resources/edit', {
        title: latest.title,
        doc,
        latest,
        versions: [...doc.versions].reverse(),
        events: store.resourceEvents.filter((e) => e.resourceId === doc.id).reverse(),
        error: 'Supply a valid title, summary, and HTTPS source URL.',
        today,
        defaultReviewDue: helpers.addDays(today, 180),
        values: { title, category, issuer, sourceUrl, summary, audience, effective, reviewDue, expires },
      });
    }

    let fileName = '';
    let fileFormat = '';
    let size = 0;
    if (req.file) {
      fileName = `doc-${Date.now()}-${helpers.slugify(req.file.originalname)}`;
      fileFormat = req.file.mimetype.includes('pdf') ? 'PDF' : 'Document';
      size = req.file.size;
      store.uploads.set(fileName, {
        buffer: req.file.buffer,
        contentType: req.file.mimetype,
        originalName: req.file.originalname,
        size,
      });
    }

    const verId = getNextId('resourceVersion');
    const number = doc.versions.length + 1;
    doc.versions.push({
      id: verId,
      resourceId: doc.id,
      number,
      title,
      category,
      summary,
      issuer,
      sourceUrl,
      audience,
      effective,
      reviewDue,
      expires,
      fileName,
      fileFormat,
      size,
      createdById: req.user.id,
      createdByName: req.user.username,
      createdAt: new Date(),
      approvedById: null,
      approvedByName: null,
      approvedAt: null,
    });
    doc.generation += 1;
    store.resourceEvents.push({
      id: getNextId('event'),
      resourceId: doc.id,
      versionNumber: number,
      actorName: req.user.username,
      action: 'submit',
      createdAt: new Date(),
    });
    return res.redirect(`/officers/documents/edit/${encodeURIComponent(doc.slug)}/`);
  }
);

resourcesRouter.post('/officers/documents/:id/:action/', requireDocumentsManager, (req, res) => {
  const verId = Number(req.params.id);
  const action = req.params.action;
  const doc = store.resources.find((r) => r.versions.some((v) => v.id === verId));
  if (!doc) return res.status(404).send('Not found');
  const ver = doc.versions.find((v) => v.id === verId);

  if (action === 'approve' && ver.createdById !== req.user.id) {
    ver.approvedById = req.user.id;
    ver.approvedByName = req.user.username;
    ver.approvedAt = new Date();
    doc.currentVersionId = ver.id;
    doc.generation += 1;
    store.resourceEvents.push({
      id: getNextId('event'),
      resourceId: doc.id,
      versionNumber: ver.number,
      actorName: req.user.username,
      action: 'approve',
      createdAt: new Date(),
    });
  } else if (action === 'archive' && doc.currentVersionId === ver.id) {
    doc.currentVersionId = null;
    doc.generation += 1;
    store.resourceEvents.push({
      id: getNextId('event'),
      resourceId: doc.id,
      versionNumber: ver.number,
      actorName: req.user.username,
      action: 'archive',
      createdAt: new Date(),
    });
  }
  return res.redirect(`/officers/documents/edit/${encodeURIComponent(doc.slug)}/`);
});

resourcesRouter.get('/officers/documents/download/:id/', requireDocumentsManager, (req, res) => {
  const verId = Number(req.params.id);
  const doc = store.resources.find((r) => r.versions.some((v) => v.id === verId));
  const ver = doc?.versions.find((v) => v.id === verId);
  if (!ver || !ver.fileName || !store.uploads.has(ver.fileName)) {
    return res.status(404).send('File unavailable.');
  }
  const file = store.uploads.get(ver.fileName);
  res.setHeader('Content-Disposition', `attachment; filename="${file.originalName}"`);
  res.type(file.contentType);
  return res.send(file.buffer);
});
