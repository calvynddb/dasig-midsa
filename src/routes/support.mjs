import express from 'express';
import multer from 'multer';
import { routeDestination, selectAnswer, suggestQuestions } from '../answers.mjs';
import * as helpers from '../helpers.mjs';
import { askPulse, checkPulseRateLimit, isPulseAiEnabled } from '../pulse_ai.mjs';
import {
  createTicket,
  getCurrentSources,
  getNextId,
  store,
  userHasRole,
} from '../store.mjs';

export const supportRouter = express.Router();
const formParser = multer();

function requireRole(role, label) {
  return (req, res, next) => {
    if (!req.user) {
      return res.redirect(`/officers/login/?next=${encodeURIComponent(req.originalUrl)}`);
    }
    if (!userHasRole(req.user, role)) {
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

function buildPrompts(candidates) {
  const prompts = [];
  for (const s of candidates.slice(0, 8)) {
    if (
      s.question.length <= 96 &&
      !prompts.includes(s.question) &&
      selectAnswer(s.question, candidates).answer
    ) {
      prompts.push(s.question);
      if (prompts.length === 3) break;
    }
  }
  return prompts;
}

supportRouter.get('/help/', (req, res) => {
  const candidates = getCurrentSources();
  const page = helpers.paginate(candidates, req.query.page, 10);
  res.render('support/help', {
    title: 'Ask Pulse · Help Desk',
    emptyDesk: candidates.length === 0,
    aiConfigured: isPulseAiEnabled(),
    prompts: buildPrompts(candidates),
    action: null,
    formError: null,
    questionValue: '',
    asked: '',
    answer: null,
    matchKind: '',
    reason: '',
    suggestions: [],
    destination: null,
    page,
  });
});

supportRouter.post('/api/help/chat', async (req, res) => {
  const ip = req.ip || req.socket?.remoteAddress || 'local';
  if (!checkPulseRateLimit(ip)) {
    return res.status(429).json({
      error: 'Too many requests. Please wait a minute before asking again.',
    });
  }
  const question = String(req.body?.question ?? '').trim();
  if (!question || question.length > 300) {
    return res.status(400).json({
      error: 'Enter a question of up to 300 characters.',
    });
  }
  const history = Array.isArray(req.body?.history) ? req.body.history : [];
  const result = await askPulse({ question, history });
  res.setHeader('Cache-Control', 'no-store');
  return res.json({ asked: question, ...result });
});

supportRouter.post('/help/', formParser.none(), (req, res) => {
  const candidates = getCurrentSources();
  const question = String(req.body.question ?? '').trim();
  const action = req.body.action === 'search' ? 'search' : 'ask';
  const isTurnAjax = req.get('X-Ask-MIDSA') === 'turn';

  if (!question || question.length > 300) {
    if (isTurnAjax) return res.status(400).send('Invalid question.');
    const page = helpers.paginate(candidates, 1, 10);
    return res.status(400).render('support/help', {
      title: 'Ask Pulse · Help Desk',
      emptyDesk: candidates.length === 0,
      aiConfigured: isPulseAiEnabled(),
      prompts: buildPrompts(candidates),
      action: null,
      formError: 'Enter a question of up to 300 characters.',
      questionValue: question,
      asked: '',
      answer: null,
      matchKind: '',
      reason: '',
      suggestions: [],
      destination: null,
      page,
    });
  }

  if (action === 'ask') {
    const { answer, reason, matchKind } = selectAnswer(question, candidates);
    const suggestions = answer ? [] : suggestQuestions(question, candidates);
    const destination = answer ? null : routeDestination(question);
    const turnCtx = {
      asked: question,
      answer,
      matchKind: matchKind || '',
      reason,
      suggestions,
      destination,
    };
    if (isTurnAjax) {
      return res.render('support/turn', turnCtx);
    }
    return res.render('support/help', {
      title: 'Ask Pulse · Help Desk',
      emptyDesk: candidates.length === 0,
      aiConfigured: isPulseAiEnabled(),
      prompts: [],
      action: 'ask',
      formError: null,
      questionValue: '',
      ...turnCtx,
      page: helpers.paginate(candidates, 1, 10),
    });
  }

  // Search FAQs
  const tokens = [...new Set(question.split(/\s+/).filter(Boolean))];
  if (tokens.length > 16) {
    return res.status(400).render('support/help', {
      title: 'Ask Pulse · Help Desk',
      emptyDesk: candidates.length === 0,
      aiConfigured: isPulseAiEnabled(),
      prompts: buildPrompts(candidates),
      action: null,
      formError: 'Use up to 16 keywords or choose Send.',
      questionValue: question,
      asked: '',
      answer: null,
      reason: '',
      suggestions: [],
      destination: null,
      page: helpers.paginate(candidates, 1, 10),
    });
  }

  const matched = candidates.filter((s) =>
    tokens.every((t) => {
      const needle = t.toLowerCase();
      return (
        s.question.toLowerCase().includes(needle) ||
        s.passage.toLowerCase().includes(needle) ||
        s.authority.toLowerCase().includes(needle) ||
        s.title.toLowerCase().includes(needle)
      );
    })
  );
  const page = helpers.paginate(matched, req.body.page || 1, 10);
  return res.render('support/help', {
    title: 'Ask Pulse · Help Desk',
    emptyDesk: candidates.length === 0,
    aiConfigured: isPulseAiEnabled(),
    prompts: [],
    action: 'search',
    formError: null,
    questionValue: question,
    asked: '',
    answer: null,
    matchKind: '',
    reason: '',
    suggestions: [],
    destination: null,
    page,
  });
});

// Public Support Tickets
supportRouter.get('/help/contact/', (req, res) => {
  res.render('support/ticket_contact', {
    title: 'Ask an officer',
    reference: null,
    expires: null,
    error: null,
    values: {},
  });
});

supportRouter.post('/help/contact/', (req, res) => {
  const message = String(req.body.message ?? '').trim();
  const contact = String(req.body.contact ?? '').trim();
  const consent = Boolean(req.body.consent);
  if (!message || !consent) {
    return res.status(400).render('support/ticket_contact', {
      title: 'Ask an officer',
      reference: null,
      expires: null,
      error: 'Enter your message and confirm retention consent before sending.',
      values: { message, contact },
    });
  }
  const ticket = createTicket({ message, contact });
  return res.render('support/ticket_contact', {
    title: 'Request received',
    reference: ticket.reference,
    expires: ticket.expiresAt,
    error: null,
    values: {},
  });
});

supportRouter.get('/help/status/', (req, res) => {
  res.render('support/ticket_status', {
    title: 'Check a request',
    ticket: null,
    reference: '',
    missing: false,
    error: null,
  });
});

supportRouter.post('/help/status/', (req, res) => {
  const reference = String(req.body.reference ?? '').trim();
  const ticket = store.tickets.find((t) => t.reference === reference);
  if (!ticket) {
    return res.status(404).render('support/ticket_status', {
      title: 'Check a request',
      ticket: null,
      reference: '',
      missing: true,
      error: null,
    });
  }

  if (req.body.action === 'reply' && ticket.status !== 'Resolved') {
    const message = String(req.body.message ?? '').trim();
    if (!message) {
      return res.status(400).render('support/ticket_status', {
        title: 'Your request',
        ticket,
        reference,
        missing: false,
        error: 'Enter a reply before sending.',
      });
    }
    ticket.status = 'Open';
    ticket.revision += 1;
    ticket.events.push({
      action: 'Requester replied',
      status: ticket.status,
      priority: ticket.priority,
      actorId: null,
      actorName: null,
      message,
      createdAt: new Date(),
    });
  }

  return res.render('support/ticket_status', {
    title: 'Your request',
    ticket,
    reference,
    missing: false,
    error: null,
  });
});

// Officer Help Inbox
supportRouter.get(
  '/officers/help/',
  requireRole('support.handle', 'Support officer'),
  (req, res) => {
    const queue = ['open', 'unclaimed', 'mine', 'closed'].includes(req.query.queue)
      ? req.query.queue
      : 'open';
    let tickets = [...store.tickets].reverse();
    if (queue === 'open') {
      tickets = tickets.filter((t) => t.status !== 'Resolved');
    } else if (queue === 'unclaimed') {
      tickets = tickets.filter((t) => t.status !== 'Resolved' && !t.assigneeId);
    } else if (queue === 'mine') {
      tickets = tickets.filter((t) => t.assigneeId === req.user.id);
    } else if (queue === 'closed') {
      tickets = tickets.filter((t) => t.assigneeId === req.user.id && t.status === 'Resolved');
    }
    res.render('support/ticket_inbox', {
      title: 'Help requests',
      queue,
      tickets,
    });
  }
);

supportRouter.get(
  '/officers/help/:id/',
  requireRole('support.handle', 'Support officer'),
  (req, res, next) => {
    if (!/^\d+$/.test(req.params.id)) return next();
    const ticket = store.tickets.find((t) => t.id === Number(req.params.id));
    if (!ticket) return res.status(404).send('Request not found');
    if (ticket.assigneeId !== req.user.id) {
      return res.redirect('/officers/help/');
    }
    res.render('support/ticket_manage', {
      title: `Request ${ticket.id}`,
      ticket,
    });
  }
);

supportRouter.post(
  '/officers/help/:id/',
  requireRole('support.handle', 'Support officer'),
  (req, res, next) => {
    if (!/^\d+$/.test(req.params.id)) return next();
    const ticket = store.tickets.find((t) => t.id === Number(req.params.id));
    if (!ticket) return res.status(404).send('Request not found');
    const action = req.body.action;

    if (action === 'claim' && ticket.status !== 'Resolved') {
      ticket.assigneeId = req.user.id;
      ticket.assigneeName = req.user.username;
      ticket.status = 'Assigned';
      ticket.revision += 1;
      ticket.events.push({
        action: 'Assigned to officer',
        status: ticket.status,
        priority: ticket.priority,
        actorId: req.user.id,
        actorName: req.user.username,
        message: '',
        createdAt: new Date(),
      });
      return res.redirect(`/officers/help/${ticket.id}/`);
    }

    if (ticket.assigneeId !== req.user.id) {
      return res.redirect('/officers/help/');
    }

    if (action === 'reply') {
      const message = String(req.body.message ?? '').trim();
      if (message) {
        ticket.status = 'Waiting for requester';
        ticket.revision += 1;
        ticket.events.push({
          action: 'Officer replied',
          status: ticket.status,
          priority: ticket.priority,
          actorId: req.user.id,
          actorName: req.user.username,
          message,
          createdAt: new Date(),
        });
      }
      return res.redirect(`/officers/help/${ticket.id}/`);
    }

    if (action === 'priority') {
      ticket.priority = req.body.priority === 'High' ? 'High' : 'Normal';
      ticket.revision += 1;
      ticket.events.push({
        action: 'Priority updated',
        status: ticket.status,
        priority: ticket.priority,
        actorId: req.user.id,
        actorName: req.user.username,
        message: '',
        createdAt: new Date(),
      });
      return res.redirect(`/officers/help/${ticket.id}/`);
    }

    if (action === 'close') {
      ticket.status = 'Resolved';
      ticket.revision += 1;
      ticket.events.push({
        action: 'Request resolved',
        status: ticket.status,
        priority: ticket.priority,
        actorId: req.user.id,
        actorName: req.user.username,
        message: '',
        createdAt: new Date(),
      });
      return res.redirect(`/officers/help/${ticket.id}/`);
    }

    if (action === 'release') {
      ticket.assigneeId = null;
      ticket.assigneeName = null;
      ticket.status = 'Open';
      ticket.revision += 1;
      ticket.events.push({
        action: 'Returned to queue',
        status: ticket.status,
        priority: ticket.priority,
        actorId: req.user.id,
        actorName: req.user.username,
        message: '',
        createdAt: new Date(),
      });
      return res.redirect('/officers/help/');
    }

    return res.redirect(`/officers/help/${ticket.id}/`);
  }
);

// Officer Knowledge Review
supportRouter.get(
  '/officers/help/knowledge/',
  requireRole('knowledge.manage', 'Knowledge reviewer'),
  (req, res) => {
    const today = helpers.manilaToday();
    res.render('support/knowledge', {
      title: 'Knowledge review',
      entries: [...store.sources].reverse(),
      previous: null,
      error: null,
      today,
      defaultExpiry: helpers.addDays(today, 180),
      values: {},
    });
  }
);

supportRouter.get(
  '/officers/help/knowledge/:id/replace/',
  requireRole('knowledge.manage', 'Knowledge reviewer'),
  (req, res) => {
    const previous = store.sources.find((s) => s.id === Number(req.params.id));
    if (!previous) return res.redirect('/officers/help/knowledge/');
    const today = helpers.manilaToday();
    res.render('support/knowledge', {
      title: 'Knowledge review',
      entries: [...store.sources].reverse(),
      previous,
      error: null,
      today,
      defaultExpiry: helpers.addDays(today, 180),
      values: { ...previous },
    });
  }
);

function handleKnowledgeDraft(req, res, replacesId = null) {
  const today = helpers.manilaToday();
  const question = String(req.body.question ?? '').trim();
  const passage = String(req.body.passage ?? '').trim();
  const title = String(req.body.title ?? '').trim();
  const authority = String(req.body.authority ?? '').trim();
  const version = String(req.body.version ?? 'v1').trim();
  const section = String(req.body.section ?? 'General').trim();
  const url = String(req.body.url ?? '').trim();
  const effectiveOn = String(req.body.effective_on ?? today).trim();
  const expiresOn = String(req.body.expires_on ?? helpers.addDays(today, 180)).trim();
  const isPublic = Boolean(req.body.public);

  if (!question || !passage || !title || !url.startsWith('https://')) {
    return res.status(400).render('support/knowledge', {
      title: 'Knowledge review',
      entries: [...store.sources].reverse(),
      previous: replacesId ? store.sources.find((s) => s.id === replacesId) : null,
      error: 'Complete all fields and supply a valid HTTPS URL.',
      today,
      defaultExpiry: helpers.addDays(today, 180),
      values: {
        question,
        passage,
        title,
        authority,
        version,
        section,
        url,
        effectiveOn,
        expiresOn,
        public: isPublic,
      },
    });
  }

  store.sources.push({
    id: getNextId('source'),
    question,
    passage,
    title,
    authority,
    version,
    section,
    url,
    reviewedOn: today,
    effectiveOn,
    expiresOn,
    status: 'draft',
    public: isPublic,
    stewardId: req.user.id,
    stewardName: req.user.username,
    reviewerId: null,
    reviewerName: null,
    approvedAt: null,
    withdrawnById: null,
    withdrawnByName: null,
    withdrawnAt: null,
    replacesId,
  });
  return res.redirect('/officers/help/knowledge/');
}

supportRouter.post(
  '/officers/help/knowledge/',
  requireRole('knowledge.manage', 'Knowledge reviewer'),
  (req, res) => handleKnowledgeDraft(req, res, null)
);

supportRouter.post(
  '/officers/help/knowledge/:id/replace/',
  requireRole('knowledge.manage', 'Knowledge reviewer'),
  (req, res) => handleKnowledgeDraft(req, res, Number(req.params.id))
);

supportRouter.post(
  '/officers/help/knowledge/:id/approve/',
  requireRole('knowledge.manage', 'Knowledge reviewer'),
  (req, res) => {
    const entry = store.sources.find((s) => s.id === Number(req.params.id));
    if (entry && entry.status === 'draft' && entry.stewardId !== req.user.id) {
      entry.status = 'approved';
      entry.reviewerId = req.user.id;
      entry.reviewerName = req.user.username;
      entry.approvedAt = new Date();
      entry.reviewedOn = helpers.manilaToday();
      if (entry.replacesId) {
        const old = store.sources.find((s) => s.id === entry.replacesId);
        if (old && old.status === 'approved') {
          old.status = 'withdrawn';
          old.withdrawnById = req.user.id;
          old.withdrawnByName = req.user.username;
          old.withdrawnAt = new Date();
        }
      }
    }
    return res.redirect('/officers/help/knowledge/');
  }
);

supportRouter.post(
  '/officers/help/knowledge/:id/withdraw/',
  requireRole('knowledge.manage', 'Knowledge reviewer'),
  (req, res) => {
    const entry = store.sources.find((s) => s.id === Number(req.params.id));
    if (entry && (entry.status === 'draft' || entry.status === 'approved')) {
      entry.status = 'withdrawn';
      entry.withdrawnById = req.user.id;
      entry.withdrawnByName = req.user.username;
      entry.withdrawnAt = new Date();
    }
    return res.redirect('/officers/help/knowledge/');
  }
);
