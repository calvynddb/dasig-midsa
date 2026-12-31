import cookieParser from 'cookie-parser';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as helpers from './src/helpers.mjs';
import { officersRouter } from './src/routes/officers.mjs';
import { publicRouter } from './src/routes/public.mjs';
import { resourcesRouter } from './src/routes/resources.mjs';
import { supportRouter } from './src/routes/support.mjs';
import { ROLE_LABELS, getSessionUser, userHasRole } from './src/store.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.set('trust proxy', true);

app.use(cookieParser());
app.use(express.urlencoded({ extended: true, limit: '5mb' }));
app.use(express.json({ limit: '5mb' }));

// Security headers (preserve CSP while allowing AI Studio iframe preview)
app.use((req, res, next) => {
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; img-src 'self' https: data: blob:"
  );
  next();
});

// Allowlisted root static assets
const ROOT_ASSETS = new Set([
  'officers.css',
  'site.css',
  'editor.css',
  'workspace.css',
  'workspace.js',
  'site.js',
]);

for (const asset of ROOT_ASSETS) {
  app.get(`/${asset}`, (req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(__dirname, asset));
  });
}

app.use(
  '/assets',
  express.static(path.join(__dirname, 'assets'), {
    maxAge: '1h',
    fallthrough: false,
  })
);

app.get('/help/style.css', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'public', 'help', 'style.css'));
});

app.get('/help/ask.js', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'public', 'help', 'ask.js'));
});

app.get('/news-editor.js', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'public', 'news-editor.js'));
});

// Session + template context middleware
app.use((req, res, next) => {
  const user = getSessionUser(req.cookies?.midsa_session);
  req.user = user;

  const officerLinks = [];
  if (user) {
    if (userHasRole(user, 'news.edit') || userHasRole(user, 'news.publish')) {
      officerLinks.push({
        label: 'News desk',
        url: '/officers/news/',
        current: req.path.startsWith('/officers/news/'),
      });
    }
    if (userHasRole(user, 'documents.manage')) {
      officerLinks.push({
        label: 'Documents',
        url: '/officers/documents/',
        current: req.path.startsWith('/officers/documents/'),
      });
    }
    if (userHasRole(user, 'support.handle')) {
      officerLinks.push({
        label: 'Help requests',
        url: '/officers/help/',
        current:
          req.path.startsWith('/officers/help/') &&
          !req.path.startsWith('/officers/help/knowledge/'),
      });
    }
    if (userHasRole(user, 'knowledge.manage')) {
      officerLinks.push({
        label: 'Knowledge review',
        url: '/officers/help/knowledge/',
        current: req.path.startsWith('/officers/help/knowledge/'),
      });
    }
    if (userHasRole(user, 'accounts.manage')) {
      officerLinks.push({
        label: 'Officer accounts',
        url: '/officers/accounts/',
        current: req.path.startsWith('/officers/accounts/'),
      });
    }
  }

  res.locals.user = user;
  res.locals.reqPath = req.path;
  res.locals.section = '';
  res.locals.helpers = helpers;
  res.locals.currentYear = new Date().getFullYear();
  res.locals.officerLinks = officerLinks;
  res.locals.officerSection = officerLinks.find((l) => l.current) || null;
  res.locals.officerRoles = user
    ? user.roles.map((r) => ROLE_LABELS[r] || r)
    : [];
  next();
});

app.use(publicRouter);
app.use(resourcesRouter);
app.use(supportRouter);
app.use(officersRouter);

// 404 fallback
app.use((req, res) => {
  res.status(404).render('reading/article', {
    section: 'article',
    status: 404,
    title: 'Page not found',
    story: null,
    content: '',
    suffix: '',
    stories: [],
  });
});

// Error handler
app.use((err, req, res, _next) => {
  console.error(err);
  res.status(500).send('Something went wrong. Please try again.');
});

const HOST = process.env.HOST || '0.0.0.0';
const PORT = Number(process.env.PORT || 3000);

if (!process.env.VERCEL) {
  app.listen(PORT, HOST, () => {
    console.log(`MIDSA server listening on http://${HOST}:${PORT}`);
  });
}

export default app;
