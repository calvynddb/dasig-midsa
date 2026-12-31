import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  addDays,
  hashPassword,
  manilaToday,
  randomToken,
  slugify,
} from './helpers.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const ACADEMIC_YEAR = '2026–2027';
export const COHORTS = [
  ['Seniors', 244],
  ['Juniors', 209],
  ['Sophomores', 205],
  ['Freshies', 139],
];
export const SCHOLAR_TOTAL = COHORTS.reduce((acc, [, n]) => acc + n, 0);

export const PROGRAMS_MAP = {
  dungawisko: 'DungawIsko MIDSA Tutorials',
  midsaccelerate: 'MIDSAccelerate',
  bisig: 'BISIG',
  leadership: 'Leadership Development Opportunities',
  midsakuna: 'MIDSAkuna',
  midsagakay: 'MIDSAgakay',
  midserbisyo: 'MIDSerbisyo',
  'organization-fair': 'Organization Fair',
  'general-assembly': 'General Assembly',
  'alay-sa-graduates': 'Alay sa Graduates',
  midsapparel: 'MIDSApparel',
};

export const PROGRAM_META = {
  dungawisko: {
    category: 'Academic support',
    fullDescription:
      'Scholars lead review sessions on difficult subjects before major exams.',
    sampleQuestion: 'Is a DungawIsko review planned for [subject]?',
  },
  midsaccelerate: {
    category: 'Academic support',
    fullDescription:
      'Aspiring DOST-SEI scholars prepare for the qualifying exam with practice sessions, mentoring and wellness guidance.',
    sampleQuestion: '',
  },
  bisig: {
    category: 'Scholar development',
    fullDescription:
      'Bridging Interventions to Strengthen Individuals with Guidance offers webinars and symposiums on finances, health, productivity, stress management and youth leadership.',
    sampleQuestion: '',
  },
  leadership: {
    category: 'Scholar development',
    fullDescription:
      'MIDSA encourages scholars to join DOST-SEI’s Scholars’ Leadership Camp, National Patriot Scholars Congress and Scholars Technopreneurship Training Program.',
    sampleQuestion: '',
  },
  midsakuna: {
    category: 'Service and community',
    fullDescription:
      'Scholars learn disaster preparedness and response skills. MIDSA also provides financial and material aid during disasters.',
    sampleQuestion: '',
  },
  midsagakay: {
    category: 'Service and community',
    fullDescription:
      'Volunteers organize donation drives, literacy activities and educational support for underserved communities.',
    sampleQuestion: 'How can I help with a MIDSAgakay activity?',
  },
  midserbisyo: {
    category: 'Service and community',
    fullDescription:
      'MIDSerbisyo covers printing, free water refills and school supplies.',
    sampleQuestion: 'Is printing available, and where should I go?',
  },
  'organization-fair': {
    category: 'Community and scholar identity',
    fullDescription:
      'Scholars introduce MIDSA to the campus community at the Institute’s annual fair.',
    sampleQuestion: '',
  },
  'general-assembly': {
    category: 'Community and scholar identity',
    fullDescription:
      'Members raise concerns, discuss policies and make decisions together.',
    sampleQuestion: '',
  },
  'alay-sa-graduates': {
    category: 'Community and scholar identity',
    fullDescription:
      'MIDSA honors graduating scholars for their academic achievements and service.',
    sampleQuestion: '',
  },
  midsapparel: {
    category: 'Community and scholar identity',
    fullDescription:
      'Shirts, lanyards and accessories celebrate scholar identity and support future activities.',
    sampleQuestion: '',
  },
};

const SEED_PROGRAMS = [
  {
    title: 'DungawIsko MIDSA Tutorials',
    target: 'dungawisko',
    description: 'Scholars lead review sessions on challenging subjects before major exams.',
  },
  {
    title: 'BISIG',
    target: 'bisig',
    description: 'Webinars cover stress management, finance, leadership and health.',
  },
  {
    title: 'MIDSAkuna',
    target: 'midsakuna',
    description: 'Scholars learn disaster preparedness and practical response skills.',
  },
  {
    title: 'MIDSAccelerate',
    target: 'midsaccelerate',
    description: 'Mentoring and review for aspiring DOST-SEI scholars.',
  },
  {
    title: 'MIDSerbisyo',
    target: 'midserbisyo',
    description: 'Printing, water refills and supplies for scholars.',
  },
];

const SEED_REFERENCES = [
  {
    slug: 'dost-sei-helpdesk',
    issuer: 'DOST-SEI',
    title: 'DOST-SEI Helpdesk',
    url: 'https://helpdesk.sei.dost.gov.ph/',
    question: 'Where can scholars ask about scholarship benefits?',
    passage: 'Contact the DOST-SEI Helpdesk for scholarship requirements and benefit inquiries.',
  },
  {
    slug: 'msu-iit-admissions',
    issuer: 'MSU-IIT',
    title: 'MSU-IIT Admissions, Scholarships and Grants',
    url: 'https://msuiit.edu.ph/offices/admissions/index.php',
    question: 'Where can students find MSU-IIT admissions information?',
    passage: 'Visit the MSU-IIT admissions page for information about admissions, scholarships and grants.',
  },
];

export const ALL_ROLES = [
  'accounts.manage',
  'news.edit',
  'news.publish',
  'documents.manage',
  'knowledge.manage',
  'support.handle',
];

export const ROLE_LABELS = {
  'accounts.manage': 'Account administrator',
  'news.edit': 'News editor',
  'news.publish': 'News publisher',
  'documents.manage': 'Document manager',
  'knowledge.manage': 'Knowledge reviewer',
  'support.handle': 'Support officer',
};

let nextIds = {
  user: 1,
  category: 1,
  article: 1,
  highlight: 1,
  resource: 1,
  resourceVersion: 1,
  source: 1,
  ticket: 1,
  event: 1,
};

export const store = {
  users: [],
  sessions: new Map(), // sessionId -> { userId, expiresAt }
  accessEvents: [],
  categories: [],
  articles: [],
  highlights: [],
  uploads: new Map(), // filename -> { buffer, contentType, originalName, size }
  resources: [],
  resourceEvents: [],
  sources: [],
  tickets: [],
};

export function createStore() {
  const today = manilaToday();
  const termEnd = addDays(today, 365);
  const reviewDue = addDays(today, 180);
  const now = new Date();

  // Seed officer accounts using server-side environment passwords (never hardcoded literals).
  // When MIDSA_OFFICER_PASSWORD is unset, the one-time setup form on /officers/login/ claims the initial password.
  const officerEnvPass = (process.env.MIDSA_OFFICER_PASSWORD || '').trim();
  const publisherEnvPass = (process.env.MIDSA_PUBLISHER_PASSWORD || '').trim();
  const custodian = {
    id: nextIds.user++,
    username: 'officer',
    passwordHash: officerEnvPass ? hashPassword(officerEnvPass) : null,
    isActive: true,
    isSuperuser: true,
    roles: [...ALL_ROLES],
    termEndsOn: termEnd,
    inviteCode: null,
    inviteUntil: null,
  };
  const reviewer = {
    id: nextIds.user++,
    username: 'publisher',
    passwordHash: publisherEnvPass ? hashPassword(publisherEnvPass) : null,
    isActive: true,
    isSuperuser: false,
    roles: ['news.edit', 'news.publish', 'documents.manage', 'knowledge.manage', 'support.handle'],
    termEndsOn: termEnd,
    inviteCode: null,
    inviteUntil: null,
  };
  store.users.push(custodian, reviewer);

  // Default categories
  const defaultCategories = [
    { slug: 'academic-support', name: 'Academic support' },
    { slug: 'community-service', name: 'Community service' },
    { slug: 'announcements', name: 'Announcements' },
    { slug: 'scholar-welfare', name: 'Scholar welfare' },
  ];
  for (const cat of defaultCategories) {
    store.categories.push({ id: nextIds.category++, ...cat });
  }

  // Load bulletin stories from data/bulletin.json
  const moduleBulletinPath = path.resolve(__dirname, '..', 'data', 'bulletin.json');
  const cwdBulletinPath = path.resolve(process.cwd(), 'data', 'bulletin.json');
  const bulletinPath = fs.existsSync(moduleBulletinPath) ? moduleBulletinPath : cwdBulletinPath;
  if (fs.existsSync(bulletinPath)) {
    const raw = fs.readFileSync(bulletinPath, 'utf-8').replace(/^\uFEFF/, '');
    const reports = JSON.parse(raw);
    for (const report of reports) {
      const catSlug = slugify(report.category);
      let cat = store.categories.find((c) => c.slug === catSlug);
      if (!cat) {
        cat = { id: nextIds.category++, slug: catSlug, name: report.category };
        store.categories.push(cat);
      }
      const paragraphs = report.paragraphs || [];
      const excerptWords = (paragraphs[0] || '').split(/\s+/).slice(0, 35).join(' ');
      const body = paragraphs.join('\n\n');
      const id = nextIds.article++;
      const publishedAt = report.eventDate;
      const article = {
        id,
        slug: report.slug,
        title: report.title,
        categorySlug: cat.slug,
        author: report.byline || '',
        excerpt: excerptWords,
        body,
        status: 'published',
        stage: 'published',
        publishedAt,
        featured: id === 1,
        image: `/assets/${report.slug}.webp`,
        previewPath: `/assets/${report.slug}`,
        externalCover: '',
        alt: `MIDSA Bulletin spread for ${report.title}`,
        caption: '',
        credit: 'MIDSA Bulletin',
        secondImage: '',
        secondAlt: '',
        source: report.source || '',
        hashtags: report.hashtags || '',
        ownerId: custodian.id,
        ownerName: custodian.username,
        createdAt: now,
        updatedAt: now,
        version: 1,
        revisions: [
          {
            number: 1,
            actorId: custodian.id,
            actorName: 'Public catalog',
            action: 'published',
            state: 'published',
            createdAt: now,
            snapshot: {
              title: report.title,
              categorySlug: cat.slug,
              publishedAt,
              featured: id === 1,
              author: report.byline || '',
              excerpt: excerptWords,
              body,
              cover: `/assets/${report.slug}.webp`,
              alt: `MIDSA Bulletin spread for ${report.title}`,
              caption: '',
              credit: 'MIDSA Bulletin',
            },
          },
        ],
      };
      store.articles.push(article);
    }
  }

  // Seed Program Highlights
  SEED_PROGRAMS.forEach((prog, idx) => {
    const id = nextIds.highlight++;
    const rev = {
      number: 1,
      actorId: custodian.id,
      actorName: 'Public catalog',
      action: 'seed_public',
      state: 'published',
      live: true,
      title: prog.title,
      description: prog.description,
      target: prog.target,
      articleId: null,
      position: idx + 1,
      image: '',
      alt: '',
      credit: '',
      createdAt: now,
    };
    store.highlights.push({
      id,
      createdAt: now,
      revisions: [rev],
    });
  });

  // Seed Resources & Help Desk Knowledge Base
  for (const ref of SEED_REFERENCES) {
    const sourceId = nextIds.source++;
    store.sources.push({
      id: sourceId,
      question: ref.question,
      passage: ref.passage,
      title: ref.title,
      authority: ref.issuer,
      version: 'Public directory v1',
      section: 'Contact and guidance',
      url: ref.url,
      reviewedOn: today,
      effectiveOn: today,
      expiresOn: reviewDue,
      status: 'approved',
      public: true,
      stewardId: custodian.id,
      stewardName: custodian.username,
      reviewerId: reviewer.id,
      reviewerName: reviewer.username,
      approvedAt: now,
      withdrawnById: null,
      withdrawnByName: null,
      withdrawnAt: null,
      replacesId: null,
    });

    const resId = nextIds.resource++;
    const verId = nextIds.resourceVersion++;
    const version = {
      id: verId,
      resourceId: resId,
      number: 1,
      title: ref.title,
      category: 'Scholarships',
      summary: ref.passage,
      issuer: ref.issuer,
      sourceUrl: ref.url,
      audience: 'public',
      effective: today,
      reviewDue,
      expires: '',
      fileName: '',
      fileFormat: '',
      size: 0,
      createdById: custodian.id,
      createdByName: custodian.username,
      createdAt: now,
      approvedById: reviewer.id,
      approvedByName: reviewer.username,
      approvedAt: now,
    };
    store.resources.push({
      id: resId,
      slug: ref.slug,
      generation: 1,
      currentVersionId: verId,
      versions: [version],
    });
    store.resourceEvents.push({
      id: nextIds.event++,
      resourceId: resId,
      versionNumber: 1,
      actorName: reviewer.username,
      action: 'approve',
      createdAt: now,
    });
  }
}

export function getNextId(kind) {
  return nextIds[kind]++;
}

export function getCategory(slug) {
  return store.categories.find((c) => c.slug === slug) || { slug: slug || '', name: slug || 'General' };
}

export function getLiveArticles() {
  const today = manilaToday();
  return store.articles
    .filter((a) => a.status === 'published' && a.publishedAt <= today)
    .sort((a, b) => {
      if (b.publishedAt !== a.publishedAt) return b.publishedAt.localeCompare(a.publishedAt);
      return b.id - a.id;
    });
}

export function getPublishedHighlights() {
  const liveArticlesById = new Map(getLiveArticles().map((a) => [a.id, a]));
  const rows = [];
  for (const h of store.highlights) {
    const live = h.revisions.find((r) => r.live && r.state === 'published');
    if (!live) continue;
    let destination = '';
    if (live.target && PROGRAMS_MAP[live.target]) {
      destination = `/about/#${live.target}`;
    } else if (live.articleId && liveArticlesById.has(live.articleId)) {
      destination = `/article.html?slug=${encodeURIComponent(liveArticlesById.get(live.articleId).slug)}`;
    }
    const meta = live.target ? PROGRAM_META[live.target] : null;
    rows.push({
      ...live,
      highlightId: h.id,
      destination,
      destinationLabel: live.articleId
        ? liveArticlesById.get(live.articleId)?.slug || 'Article unavailable (no link)'
        : PROGRAMS_MAP[live.target] || 'No link',
      programCategory: meta ? meta.category : 'MIDSA Program',
      fullDescription: meta ? meta.fullDescription : live.description,
      sampleQuestion: meta ? meta.sampleQuestion : '',
    });
  }
  return rows.sort((a, b) => {
    const pa = a.position ?? Number.MAX_SAFE_INTEGER;
    const pb = b.position ?? Number.MAX_SAFE_INTEGER;
    if (pa !== pb) return pa - pb;
    return a.highlightId - b.highlightId;
  });
}

export function getPublicResources() {
  const today = manilaToday();
  const rows = [];
  for (const doc of store.resources) {
    if (!doc.currentVersionId) continue;
    const v = doc.versions.find((ver) => ver.id === doc.currentVersionId);
    if (!v || v.audience !== 'public' || !v.approvedAt) continue;
    if (v.effective > today) continue;
    if (v.reviewDue <= today) continue;
    if (v.expires && v.expires <= today) continue;
    rows.push({ ...v, resource: doc });
  }
  return rows.sort((a, b) => a.title.localeCompare(b.title));
}

export function getCurrentSources() {
  const today = manilaToday();
  return store.sources
    .filter(
      (s) =>
        s.status === 'approved' &&
        s.public &&
        s.effectiveOn <= today &&
        s.expiresOn > today
    )
    .sort((a, b) => {
      const cmp = a.question.localeCompare(b.question);
      return cmp !== 0 ? cmp : a.id - b.id;
    });
}

export function needsInitialOfficerSetup() {
  if ((process.env.MIDSA_OFFICER_PASSWORD || '').trim()) return false;
  const officer = store.users.find((u) => u.username === 'officer' && u.isSuperuser);
  return Boolean(officer && !officer.passwordHash);
}

export function claimInitialOfficerPassword(password) {
  if (!needsInitialOfficerSetup()) return null;
  const officer = store.users.find((u) => u.username === 'officer' && u.isSuperuser);
  if (!officer || officer.passwordHash) return null;
  officer.passwordHash = hashPassword(password);
  return officer;
}

export function userHasRole(user, role) {
  if (!user || !user.isActive) return false;
  if (user.termEndsOn < manilaToday()) return false;
  return user.isSuperuser || user.roles.includes(role);
}

export function createSession(userId) {
  const sid = randomToken(24);
  store.sessions.set(sid, {
    userId,
    expiresAt: Date.now() + 8 * 3600 * 1000,
  });
  return sid;
}

export function getSessionUser(sid) {
  if (!sid) return null;
  const entry = store.sessions.get(sid);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    store.sessions.delete(sid);
    return null;
  }
  const user = store.users.find((u) => u.id === entry.userId);
  if (!user || !user.isActive || user.termEndsOn < manilaToday()) {
    store.sessions.delete(sid);
    return null;
  }
  return user;
}

export function revokeUserSessions(userId) {
  for (const [sid, entry] of store.sessions.entries()) {
    if (entry.userId === userId) store.sessions.delete(sid);
  }
}

export function createTicket({ message, contact }) {
  const id = getNextId('ticket');
  const reference = randomToken(24);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 90 * 24 * 3600 * 1000);
  const ticket = {
    id,
    reference,
    contact: contact || '',
    status: 'New',
    priority: 'Normal',
    assigneeId: null,
    assigneeName: null,
    revision: 1,
    consentedAt: now,
    expiresAt,
    events: [
      {
        action: 'Request submitted',
        status: 'New',
        priority: 'Normal',
        actorId: null,
        actorName: null,
        message,
        createdAt: now,
      },
    ],
  };
  store.tickets.push(ticket);
  return ticket;
}

createStore();
