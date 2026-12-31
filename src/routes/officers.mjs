import express from 'express';
import multer from 'multer';
import * as helpers from '../helpers.mjs';
import {
  ALL_ROLES,
  PROGRAMS_MAP,
  ROLE_LABELS,
  claimInitialOfficerPassword,
  createSession,
  getCategory,
  getNextId,
  needsInitialOfficerSetup,
  revokeUserSessions,
  store,
  userHasRole,
} from '../store.mjs';

export const officersRouter = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5_000_000 } });

function setOfficerSessionCookie(req, res, sid) {
  const isHttps = req.secure || req.get('x-forwarded-proto') === 'https';
  res.cookie('midsa_session', sid, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    ...(isHttps ? { partitioned: true } : {}),
  });
}

// Verify Origin matches Host on cookie-authenticated officer mutations
officersRouter.use((req, res, next) => {
  if (req.method !== 'POST' && req.method !== 'PUT' && req.method !== 'PATCH' && req.method !== 'DELETE') {
    return next();
  }
  const origin = req.get('origin');
  if (origin) {
    const expectedHost = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
    try {
      const originHost = new URL(origin).host;
      if (expectedHost && originHost !== expectedHost) {
        return res.status(403).send('Cross-origin form submission blocked.');
      }
    } catch {
      return res.status(403).send('Invalid request origin.');
    }
  }
  return next();
});

function requireOfficer(req, res, next) {
  if (!req.user) {
    return res.redirect(`/officers/login/?next=${encodeURIComponent(req.originalUrl)}`);
  }
  return next();
}

function requireAnyRole(roles, label) {
  return (req, res, next) => {
    if (!req.user) {
      return res.redirect(`/officers/login/?next=${encodeURIComponent(req.originalUrl)}`);
    }
    if (!roles.some((r) => userHasRole(req.user, r))) {
      return res.status(403).render('officers/access', {
        title: 'Access restricted',
        heading: 'Access restricted',
        detail: `Your account does not hold the ${label} role.`,
        claim: false,
        ready: false,
        error: null,
        nextUrl: '',
        username: '',
      });
    }
    return next();
  };
}

function computeArticleStage(article) {
  const today = helpers.manilaToday();
  if (article.stage === 'review' || article.stage === 'archived') return article.stage;
  if (article.status === 'published') {
    return article.publishedAt > today ? 'scheduled' : 'published';
  }
  return 'draft';
}

officersRouter.get('/admin.html', (req, res) => {
  res.redirect('/officers/');
});

officersRouter.get('/officers/login/', (req, res) => {
  if (req.user) return res.redirect('/officers/');
  res.render('officers/access', {
    title: 'Officer login',
    heading: null,
    detail: null,
    claim: false,
    bootstrap: needsInitialOfficerSetup(),
    ready: Boolean(req.query.ready),
    error: null,
    nextUrl: String(req.query.next || ''),
    username: '',
  });
});

officersRouter.post('/officers/bootstrap/', (req, res) => {
  if (!needsInitialOfficerSetup()) {
    return res.redirect('/officers/login/');
  }
  const password = String(req.body.password ?? '');
  const nextUrl = String(req.body.next ?? '');
  if (password.length < 12) {
    return res.status(400).render('officers/access', {
      title: 'Set up officer account',
      heading: null,
      detail: null,
      claim: false,
      bootstrap: true,
      ready: false,
      error: 'Choose an officer password of at least 12 characters.',
      nextUrl,
      username: 'officer',
    });
  }
  const user = claimInitialOfficerPassword(password);
  if (!user) {
    return res.redirect('/officers/login/');
  }
  const sid = createSession(user.id);
  setOfficerSessionCookie(req, res, sid);
  const safeNext = nextUrl.startsWith('/') && !nextUrl.startsWith('//') ? nextUrl : '/officers/';
  return res.redirect(safeNext);
});

officersRouter.post('/officers/login/', (req, res) => {
  const username = String(req.body.username ?? '').trim();
  const password = String(req.body.password ?? '');
  const nextUrl = String(req.body.next ?? '');
  const today = helpers.manilaToday();

  const user = store.users.find((u) => u.username === username);
  const envOverride =
    user && user.username === 'officer' && (process.env.MIDSA_OFFICER_PASSWORD || '').trim()
      ? (process.env.MIDSA_OFFICER_PASSWORD || '').trim()
      : user && user.username === 'publisher' && (process.env.MIDSA_PUBLISHER_PASSWORD || '').trim()
        ? (process.env.MIDSA_PUBLISHER_PASSWORD || '').trim()
        : '';

  const passwordMatches = envOverride
    ? helpers.verifyPassword(password, helpers.hashPassword(envOverride))
    : Boolean(user && helpers.verifyPassword(password, user.passwordHash));

  if (!user || !user.isActive || user.termEndsOn < today || !passwordMatches) {
    return res.status(401).render('officers/access', {
      title: 'Officer login',
      heading: null,
      detail: null,
      claim: false,
      bootstrap: needsInitialOfficerSetup(),
      ready: false,
      error: 'Invalid username, password, or expired officer term.',
      nextUrl,
      username,
    });
  }

  const sid = createSession(user.id);
  setOfficerSessionCookie(req, res, sid);
  const safeNext = nextUrl.startsWith('/') && !nextUrl.startsWith('//') ? nextUrl : '/officers/';
  return res.redirect(safeNext);
});

officersRouter.post('/officers/logout/', (req, res) => {
  const sid = req.cookies?.midsa_session;
  if (sid) store.sessions.delete(sid);
  const isHttps = req.secure || req.get('x-forwarded-proto') === 'https';
  res.clearCookie('midsa_session', {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    ...(isHttps ? { partitioned: true } : {}),
  });
  return res.redirect('/officers/login/');
});

officersRouter.get('/officers/activate/', (req, res) => {
  res.render('officers/access', {
    title: 'Set your password',
    heading: null,
    detail: null,
    claim: true,
    ready: false,
    error: null,
    nextUrl: '',
    username: '',
  });
});

officersRouter.post('/officers/activate/', (req, res) => {
  const username = String(req.body.username ?? '').trim();
  const code = String(req.body.code ?? '').trim();
  const password = String(req.body.password ?? '');
  const user = store.users.find((u) => u.username === username);

  if (!user || !user.inviteCode || user.inviteCode !== code || Date.now() > user.inviteUntil) {
    return res.status(400).render('officers/access', {
      title: 'Set your password',
      heading: null,
      detail: null,
      claim: true,
      ready: false,
      error: 'Invalid or expired one-time code.',
      nextUrl: '',
      username,
    });
  }
  if (password.length < 12) {
    return res.status(400).render('officers/access', {
      title: 'Set your password',
      heading: null,
      detail: null,
      claim: true,
      ready: false,
      error: 'Password must be at least 12 characters.',
      nextUrl: '',
      username,
    });
  }

  user.passwordHash = helpers.hashPassword(password);
  user.inviteCode = null;
  user.inviteUntil = null;
  user.isActive = true;
  return res.redirect('/officers/login/?ready=1');
});

// Officer Work Queue
officersRouter.get('/officers/', requireOfficer, (req, res) => {
  const today = helpers.manilaToday();
  const newsCounts = {
    drafts: store.articles.filter((a) => computeArticleStage(a) === 'draft').length,
    review: store.articles.filter((a) => computeArticleStage(a) === 'review').length,
    scheduled: store.articles.filter((a) => computeArticleStage(a) === 'scheduled').length,
  };
  const pendingDocs = store.resources.filter((d) => {
    const latest = d.versions[d.versions.length - 1];
    return latest && !latest.approvedAt;
  }).length;
  const openTickets = store.tickets.filter((t) => t.status !== 'Resolved').length;
  const draftSources = store.sources.filter((s) => s.status === 'draft').length;
  const activeOfficers = store.users.filter((u) => u.isActive && u.termEndsOn >= today).length;

  const queue = [];
  if (userHasRole(req.user, 'news.edit') || userHasRole(req.user, 'news.publish')) {
    queue.push({
      section: 'news',
      label: 'News desk',
      url: '/officers/news/',
      action: 'Open news desk',
      pending: newsCounts.review > 0 || newsCounts.drafts > 0,
    });
  }
  if (userHasRole(req.user, 'documents.manage')) {
    queue.push({
      section: 'documents',
      label: 'Documents',
      url: '/officers/documents/',
      action: 'Manage documents',
      pending: pendingDocs > 0,
      summary: pendingDocs
        ? `${pendingDocs} version${pendingDocs === 1 ? '' : 's'} awaiting approval.`
        : `${store.resources.length} managed document${store.resources.length === 1 ? '' : 's'}.`,
    });
  }
  if (userHasRole(req.user, 'support.handle')) {
    queue.push({
      section: 'help',
      label: 'Help requests',
      url: '/officers/help/',
      action: 'Open inbox',
      pending: openTickets > 0,
      summary: openTickets
        ? `${openTickets} open help request${openTickets === 1 ? '' : 's'}.`
        : 'No open help requests.',
    });
  }
  if (userHasRole(req.user, 'knowledge.manage')) {
    queue.push({
      section: 'knowledge',
      label: 'Knowledge review',
      url: '/officers/help/knowledge/',
      action: 'Review answers',
      pending: draftSources > 0,
      summary: draftSources
        ? `${draftSources} draft answer${draftSources === 1 ? '' : 's'} awaiting review.`
        : `${store.sources.filter((s) => s.status === 'approved').length} approved FAQ entries.`,
    });
  }
  if (userHasRole(req.user, 'accounts.manage')) {
    queue.push({
      section: 'accounts',
      label: 'Officer accounts',
      url: '/officers/accounts/',
      action: 'Manage accounts',
      pending: false,
      summary: `${activeOfficers} active officer account${activeOfficers === 1 ? '' : 's'}.`,
    });
  }

  res.render('officers/workspace', {
    title: 'Work queue',
    queue,
    newsCounts,
  });
});

// Officer Accounts
function renderAccounts(req, res, targetId = null, extras = {}) {
  const today = helpers.manilaToday();
  const target = targetId ? store.users.find((u) => u.id === targetId) : null;
  const roster = store.users.filter((u) => u.id !== req.user.id);
  res.render('officers/accounts', {
    title: 'Officer accounts',
    target,
    roster,
    events: [...store.accessEvents].reverse().slice(0, 20),
    allRoles: ALL_ROLES,
    roleLabels: ROLE_LABELS,
    today,
    defaultTermEnd: helpers.addDays(today, 365),
    updated: Boolean(req.query.updated),
    issuedCode: extras.issuedCode || null,
    issuedUser: extras.issuedUser || null,
    error: extras.error || null,
  });
}

officersRouter.get(
  '/officers/accounts/',
  requireAnyRole(['accounts.manage'], 'Account administrator'),
  (req, res) => renderAccounts(req, res)
);

officersRouter.get(
  '/officers/accounts/:id/',
  requireAnyRole(['accounts.manage'], 'Account administrator'),
  (req, res, next) => {
    if (!/^\d+$/.test(req.params.id)) return next();
    return renderAccounts(req, res, Number(req.params.id));
  }
);

officersRouter.post(
  '/officers/accounts/',
  requireAnyRole(['accounts.manage'], 'Account administrator'),
  (req, res) => {
    const username = String(req.body.username ?? '').trim();
    const endsOn = String(req.body.ends_on ?? helpers.addDays(helpers.manilaToday(), 365));
    const rawRoles = req.body.roles;
    const roles = (Array.isArray(rawRoles) ? rawRoles : rawRoles ? [rawRoles] : []).filter((r) =>
      ALL_ROLES.includes(r)
    );
    if (!username || store.users.some((u) => u.username === username)) {
      return renderAccounts(req, res, null, {
        error: 'Provide a unique username for the new officer.',
      });
    }
    const code = helpers.randomToken(9);
    const member = {
      id: getNextId('user'),
      username,
      passwordHash: null,
      isActive: true,
      isSuperuser: false,
      roles,
      termEndsOn: endsOn,
      inviteCode: code,
      inviteUntil: Date.now() + 24 * 3600 * 1000,
    };
    store.users.push(member);
    store.accessEvents.push({
      actorId: req.user.id,
      targetId: member.id,
      action: 'invite',
      beforeRoles: '',
      afterRoles: roles.join(', '),
      createdAt: new Date(),
    });
    return renderAccounts(req, res, null, { issuedCode: code, issuedUser: username });
  }
);

officersRouter.post(
  '/officers/accounts/:id/',
  requireAnyRole(['accounts.manage'], 'Account administrator'),
  (req, res, next) => {
    if (!/^\d+$/.test(req.params.id)) return next();
    const target = store.users.find((u) => u.id === Number(req.params.id));
    if (!target || target.id === req.user.id) return res.redirect('/officers/accounts/');
    const action = req.body.action;
    const beforeRoles = target.roles.join(', ');

    if (action === 'assign') {
      const rawRoles = req.body.roles;
      target.roles = (Array.isArray(rawRoles) ? rawRoles : rawRoles ? [rawRoles] : []).filter((r) =>
        ALL_ROLES.includes(r)
      );
      target.termEndsOn = String(req.body.ends_on || target.termEndsOn);
      revokeUserSessions(target.id);
      store.accessEvents.push({
        actorId: req.user.id,
        targetId: target.id,
        action: 'assign',
        beforeRoles,
        afterRoles: target.roles.join(', '),
        createdAt: new Date(),
      });
      return res.redirect(`/officers/accounts/${target.id}/?updated=1`);
    }
    if (action === 'reset') {
      const code = helpers.randomToken(9);
      target.isActive = true;
      target.passwordHash = null;
      target.inviteCode = code;
      target.inviteUntil = Date.now() + 24 * 3600 * 1000;
      revokeUserSessions(target.id);
      store.accessEvents.push({
        actorId: req.user.id,
        targetId: target.id,
        action: 'reset',
        beforeRoles,
        afterRoles: beforeRoles,
        createdAt: new Date(),
      });
      return renderAccounts(req, res, target.id, { issuedCode: code, issuedUser: target.username });
    }
    if (action === 'revoke') {
      target.inviteCode = null;
      revokeUserSessions(target.id);
      store.accessEvents.push({
        actorId: req.user.id,
        targetId: target.id,
        action: 'revoke',
        beforeRoles,
        afterRoles: beforeRoles,
        createdAt: new Date(),
      });
      return res.redirect(`/officers/accounts/${target.id}/?updated=1`);
    }
    if (action === 'deactivate') {
      target.isActive = false;
      target.inviteCode = null;
      revokeUserSessions(target.id);
      store.accessEvents.push({
        actorId: req.user.id,
        targetId: target.id,
        action: 'deactivate',
        beforeRoles,
        afterRoles: beforeRoles,
        createdAt: new Date(),
      });
      return res.redirect(`/officers/accounts/${target.id}/?updated=1`);
    }
    return res.redirect(`/officers/accounts/${target.id}/`);
  }
);

// Officer News Desk & Highlights
officersRouter.get(
  '/officers/news/',
  requireAnyRole(['news.edit', 'news.publish'], 'News editor'),
  (req, res) => {
    const q = String(req.query.q ?? '').trim().slice(0, 200);
    const category = String(req.query.category ?? '').trim();
    let rows = store.articles.map((a) => {
      const last = a.revisions[a.revisions.length - 1];
      return {
        ...a,
        stage: computeArticleStage(a),
        lastActor: last ? last.actorName : a.ownerName,
      };
    });
    if (category) rows = rows.filter((r) => r.categorySlug === category);
    if (q) {
      const needle = q.toLowerCase();
      rows = rows.filter(
        (r) => r.title.toLowerCase().includes(needle) || r.slug.toLowerCase().includes(needle)
      );
    }
    rows.sort((a, b) => b.updatedAt - a.updatedAt);
    res.render('news/queue', {
      title: 'News desk',
      rows,
      categories: store.categories,
      q,
      category,
      canEdit: userHasRole(req.user, 'news.edit'),
    });
  }
);

officersRouter.post(
  '/officers/news/categories/',
  requireAnyRole(['news.edit'], 'News editor'),
  (req, res) => {
    const name = String(req.body.name ?? '').trim().slice(0, 40);
    const slug = helpers.slugify(name);
    if (name && slug && !store.categories.some((c) => c.slug === slug)) {
      store.categories.push({ id: getNextId('category'), slug, name });
    }
    return res.redirect('/officers/news/');
  }
);

officersRouter.get(
  '/officers/news/new/',
  requireAnyRole(['news.edit'], 'News editor'),
  (req, res) => {
    const today = helpers.manilaToday();
    res.render('news/editor', {
      title: 'New article',
      story: null,
      stage: 'draft',
      latestRev: null,
      categoryName: '',
      categories: store.categories,
      today,
      notice: null,
      buttons: { save: 'Save draft', submit: 'Send for review' },
      values: { publishedAt: today, categorySlug: store.categories[0]?.slug || '' },
    });
  }
);

officersRouter.post(
  '/officers/news/new/',
  requireAnyRole(['news.edit'], 'News editor'),
  upload.single('cover'),
  (req, res) => {
    const today = helpers.manilaToday();
    const title = String(req.body.title ?? '').trim();
    const slugBase = helpers.slugify(req.body.slug || title) || `story-${Date.now()}`;
    let slug = slugBase;
    let suffix = 2;
    while (store.articles.some((a) => a.slug === slug)) {
      slug = `${slugBase}-${suffix++}`;
    }
    const categorySlug = String(req.body.category ?? store.categories[0]?.slug ?? '');
    const publishedAt = String(req.body.published_at ?? today);
    const featured = Boolean(req.body.featured);
    const author = String(req.body.author ?? '').trim();
    const excerpt = String(req.body.excerpt ?? '').trim();
    const body = String(req.body.body ?? '').trim();
    const alt = String(req.body.alt ?? '').trim();
    const caption = String(req.body.caption ?? '').trim();
    const credit = String(req.body.credit ?? '').trim();
    const action = req.body.action === 'submit' ? 'submit' : 'save';

    if (!title || !body) {
      return res.status(400).render('news/editor', {
        title: 'New article',
        story: null,
        stage: 'draft',
        latestRev: null,
        categoryName: '',
        categories: store.categories,
        today,
        notice: 'Provide a headline and story body.',
        buttons: { save: 'Save draft', submit: 'Send for review' },
        values: { title, slug: req.body.slug, categorySlug, publishedAt, featured, author, excerpt, body, alt, caption, credit },
      });
    }

    let image = '';
    if (req.file) {
      const name = `cover-${Date.now()}-${helpers.slugify(req.file.originalname)}.webp`;
      store.uploads.set(name, {
        buffer: req.file.buffer,
        contentType: req.file.mimetype,
        originalName: req.file.originalname,
        size: req.file.size,
      });
      image = `/uploads/${name}`;
    }

    const id = getNextId('article');
    const now = new Date();
    const stage = action === 'submit' ? 'review' : 'draft';
    const article = {
      id,
      slug,
      title,
      categorySlug,
      author,
      excerpt: excerpt || body.slice(0, 200),
      body,
      status: 'draft',
      stage,
      publishedAt,
      featured,
      image,
      previewPath: '',
      externalCover: '',
      alt,
      caption,
      credit,
      secondImage: '',
      secondAlt: '',
      source: '',
      hashtags: '',
      ownerId: req.user.id,
      ownerName: req.user.username,
      createdAt: now,
      updatedAt: now,
      version: 1,
      revisions: [
        {
          number: 1,
          actorId: req.user.id,
          actorName: req.user.username,
          action: action === 'submit' ? 'submitted for review' : 'saved draft',
          state: stage,
          createdAt: now,
          snapshot: { title, categorySlug, publishedAt, featured, author, excerpt, body },
        },
      ],
    };
    store.articles.push(article);
    return res.redirect(`/officers/news/${id}/`);
  }
);

officersRouter.get(
  '/officers/news/:id/',
  requireAnyRole(['news.edit', 'news.publish'], 'News editor'),
  (req, res, next) => {
    if (!/^\d+$/.test(req.params.id)) return next();
    const story = store.articles.find((a) => a.id === Number(req.params.id));
    if (!story) return res.status(404).send('Article not found');
    const stage = computeArticleStage(story);
    const latestRev = story.revisions[story.revisions.length - 1];
    const canEdit = userHasRole(req.user, 'news.edit') && stage !== 'review';
    const canPublish = userHasRole(req.user, 'news.publish');
    const buttons = {
      save: canEdit ? 'Save draft' : null,
      submit: canEdit ? 'Send for review' : null,
      approve:
        canPublish && stage === 'review' && latestRev?.actorId !== req.user.id
          ? 'Approve and publish'
          : null,
      returnDraft: canPublish && stage === 'review' ? 'Return to draft' : null,
      archive: canPublish && story.status === 'published' ? 'Withdraw story' : null,
    };
    res.render('news/editor', {
      title: story.title,
      story,
      stage,
      latestRev,
      categoryName: getCategory(story.categorySlug).name,
      categories: store.categories,
      today: helpers.manilaToday(),
      notice: null,
      buttons,
      values: story,
    });
  }
);

officersRouter.post(
  '/officers/news/:id/',
  requireAnyRole(['news.edit', 'news.publish'], 'News editor'),
  upload.single('cover'),
  (req, res, next) => {
    if (!/^\d+$/.test(req.params.id)) return next();
    const story = store.articles.find((a) => a.id === Number(req.params.id));
    if (!story) return res.status(404).send('Article not found');
    const action = req.body.action;
    const latestRev = story.revisions[story.revisions.length - 1];
    const now = new Date();

    if (action === 'approve' && userHasRole(req.user, 'news.publish') && latestRev?.actorId !== req.user.id) {
      story.status = 'published';
      story.stage = 'published';
      story.version += 1;
      story.updatedAt = now;
      story.revisions.push({
        number: story.version,
        actorId: req.user.id,
        actorName: req.user.username,
        action: 'approved',
        state: 'published',
        createdAt: now,
        snapshot: { title: story.title },
      });
      return res.redirect(`/officers/news/${story.id}/`);
    }
    if (action === 'return_draft' && userHasRole(req.user, 'news.publish')) {
      story.stage = 'draft';
      story.version += 1;
      story.updatedAt = now;
      story.revisions.push({
        number: story.version,
        actorId: req.user.id,
        actorName: req.user.username,
        action: 'returned to draft',
        state: 'draft',
        createdAt: now,
        snapshot: { title: story.title },
      });
      return res.redirect(`/officers/news/${story.id}/`);
    }
    if (action === 'archive' && userHasRole(req.user, 'news.publish')) {
      story.status = 'draft';
      story.stage = 'archived';
      story.version += 1;
      story.updatedAt = now;
      story.revisions.push({
        number: story.version,
        actorId: req.user.id,
        actorName: req.user.username,
        action: 'withdrawn',
        state: 'archived',
        createdAt: now,
        snapshot: { title: story.title },
      });
      return res.redirect(`/officers/news/${story.id}/`);
    }

    if ((action === 'save' || action === 'submit') && userHasRole(req.user, 'news.edit')) {
      story.title = String(req.body.title ?? story.title).trim();
      story.categorySlug = String(req.body.category ?? story.categorySlug);
      story.publishedAt = String(req.body.published_at ?? story.publishedAt);
      story.featured = Boolean(req.body.featured);
      story.author = String(req.body.author ?? '').trim();
      story.excerpt = String(req.body.excerpt ?? '').trim();
      story.body = String(req.body.body ?? story.body).trim();
      story.alt = String(req.body.alt ?? '').trim();
      story.caption = String(req.body.caption ?? '').trim();
      story.credit = String(req.body.credit ?? '').trim();
      if (req.file) {
        const name = `cover-${Date.now()}-${helpers.slugify(req.file.originalname)}.webp`;
        store.uploads.set(name, {
          buffer: req.file.buffer,
          contentType: req.file.mimetype,
          originalName: req.file.originalname,
          size: req.file.size,
        });
        story.image = `/uploads/${name}`;
      }
      story.stage = action === 'submit' ? 'review' : 'draft';
      story.version += 1;
      story.updatedAt = now;
      story.revisions.push({
        number: story.version,
        actorId: req.user.id,
        actorName: req.user.username,
        action: action === 'submit' ? 'submitted for review' : 'saved draft',
        state: story.stage,
        createdAt: now,
        snapshot: { title: story.title },
      });
    }
    return res.redirect(`/officers/news/${story.id}/`);
  }
);

// Program Highlights
officersRouter.get(
  '/officers/news/highlights/',
  requireAnyRole(['news.edit', 'news.publish'], 'News editor'),
  (req, res) => {
    const rows = store.highlights.map((h) => {
      const latest = h.revisions[h.revisions.length - 1];
      const live = h.revisions.find((r) => r.live && r.state === 'published');
      return {
        highlightId: h.id,
        title: latest.title,
        destinationLabel: PROGRAMS_MAP[latest.target] || 'No link',
        position: latest.position,
        state: latest.state,
        live: Boolean(latest.live),
        visible: Boolean(live),
      };
    });
    res.render('news/highlights', {
      title: 'Program highlights',
      rows,
    });
  }
);

officersRouter.get(
  '/officers/news/highlights/new/',
  requireAnyRole(['news.edit'], 'News editor'),
  (req, res) => {
    res.render('news/highlight', {
      title: 'New highlight',
      latest: null,
      live: null,
      destinationLabel: '',
      programsMap: PROGRAMS_MAP,
      notice: null,
      buttons: { save: true },
      values: {},
    });
  }
);

officersRouter.post(
  '/officers/news/highlights/new/',
  requireAnyRole(['news.edit'], 'News editor'),
  (req, res) => {
    const title = String(req.body.title ?? '').trim();
    const description = String(req.body.description ?? '').trim();
    const target = PROGRAMS_MAP[req.body.target] ? req.body.target : '';
    const position = req.body.position ? Number(req.body.position) : null;
    const action = req.body.action === 'submit' ? 'submit' : 'save';
    if (!title || !description) {
      return res.status(400).render('news/highlight', {
        title: 'New highlight',
        latest: null,
        live: null,
        destinationLabel: '',
        programsMap: PROGRAMS_MAP,
        notice: 'Provide a title and description.',
        buttons: { save: true },
        values: { title, description, target, position },
      });
    }
    const id = getNextId('highlight');
    const state = action === 'submit' ? 'review' : 'draft';
    store.highlights.push({
      id,
      createdAt: new Date(),
      revisions: [
        {
          number: 1,
          actorId: req.user.id,
          actorName: req.user.username,
          action: action === 'submit' ? 'submit' : 'save',
          state,
          live: false,
          title,
          description,
          target,
          articleId: null,
          position,
          image: '',
          alt: '',
          credit: '',
          createdAt: new Date(),
        },
      ],
    });
    return res.redirect(`/officers/news/highlights/${id}/`);
  }
);

officersRouter.get(
  '/officers/news/highlights/:id/',
  requireAnyRole(['news.edit', 'news.publish'], 'News editor'),
  (req, res, next) => {
    if (!/^\d+$/.test(req.params.id)) return next();
    const h = store.highlights.find((item) => item.id === Number(req.params.id));
    if (!h) return res.status(404).send('Highlight not found');
    const latest = h.revisions[h.revisions.length - 1];
    const live = h.revisions.find((r) => r.live && r.state === 'published') || null;
    const canEdit = userHasRole(req.user, 'news.edit') && latest.state !== 'review';
    const canPublish = userHasRole(req.user, 'news.publish');
    res.render('news/highlight', {
      title: latest.title,
      latest,
      live,
      destinationLabel: PROGRAMS_MAP[latest.target] || 'No link',
      programsMap: PROGRAMS_MAP,
      notice: null,
      buttons: {
        save: canEdit,
        approve: canPublish && latest.state === 'review' && latest.actorId !== req.user.id,
        returnDraft: canPublish && latest.state === 'review',
        archive: canPublish && Boolean(live),
      },
      values: latest,
    });
  }
);

officersRouter.post(
  '/officers/news/highlights/:id/',
  requireAnyRole(['news.edit', 'news.publish'], 'News editor'),
  (req, res, next) => {
    if (!/^\d+$/.test(req.params.id)) return next();
    const h = store.highlights.find((item) => item.id === Number(req.params.id));
    if (!h) return res.status(404).send('Highlight not found');
    const latest = h.revisions[h.revisions.length - 1];
    const action = req.body.action;

    if (action === 'approve' && userHasRole(req.user, 'news.publish') && latest.actorId !== req.user.id) {
      for (const r of h.revisions) r.live = false;
      h.revisions.push({
        ...latest,
        number: latest.number + 1,
        actorId: req.user.id,
        actorName: req.user.username,
        action: 'approve',
        state: 'published',
        live: true,
        createdAt: new Date(),
      });
    } else if (action === 'return_draft' && userHasRole(req.user, 'news.publish')) {
      h.revisions.push({
        ...latest,
        number: latest.number + 1,
        actorId: req.user.id,
        actorName: req.user.username,
        action: 'return_draft',
        state: 'draft',
        live: false,
        createdAt: new Date(),
      });
    } else if (action === 'archive' && userHasRole(req.user, 'news.publish')) {
      for (const r of h.revisions) r.live = false;
      h.revisions.push({
        ...latest,
        number: latest.number + 1,
        actorId: req.user.id,
        actorName: req.user.username,
        action: 'archive',
        state: 'archived',
        live: false,
        createdAt: new Date(),
      });
    } else if ((action === 'save' || action === 'submit') && userHasRole(req.user, 'news.edit')) {
      const state = action === 'submit' ? 'review' : 'draft';
      h.revisions.push({
        ...latest,
        number: latest.number + 1,
        actorId: req.user.id,
        actorName: req.user.username,
        action,
        state,
        live: false,
        title: String(req.body.title ?? latest.title).trim(),
        description: String(req.body.description ?? latest.description).trim(),
        target: PROGRAMS_MAP[req.body.target] ? req.body.target : '',
        position: req.body.position ? Number(req.body.position) : null,
        createdAt: new Date(),
      });
    }
    return res.redirect(`/officers/news/highlights/${h.id}/`);
  }
);

// Read-only officer news feed API
officersRouter.get('/api/admin/news', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
  if (!userHasRole(req.user, 'news.edit') && !userHasRole(req.user, 'news.publish')) {
    return res.status(403).json({ error: 'Insufficient permission.' });
  }
  res.setHeader('Cache-Control', 'no-store');
  return res.json({
    today: helpers.manilaToday(),
    categories: store.categories.map((c) => ({ slug: c.slug, name: c.name })),
    articles: store.articles.map((a) => ({
      id: a.id,
      slug: a.slug,
      title: a.title,
      category: a.categorySlug,
      status: a.status,
      stage: computeArticleStage(a),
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
