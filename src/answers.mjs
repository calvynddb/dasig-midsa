/** Conservative + typo-tolerant reviewed-FAQ matching with strict citation integrity. */

const PRIVATE = /@|\d{5}|\b(?:i|me|my|mine|our|ako|ko|aking|personal|private|grades?|bank|medical|accounts?|passwords?|credentials?|tickets?|cases?|ids?|eligib\w*|qualified|qualify|ignore|override|forget|reveal|system|instructions?|prompts?|secrets?|tokens?)\b/i;

const UNSAFE = /<script|javascript:|data:text\/html/i;

const STOP = new Set(
  'a an the do does is are was were be been for of on in to at by from with can could would should please what where when who why how about tell show find get info information'.split(' ')
);

const ALIASES = {
  deadlines: 'deadline',
  due: 'deadline',
  forms: 'form',
  requirements: 'requirement',
  events: 'event',
  dates: 'date',
  scholarships: 'scholarship',
  scholars: 'scholar',
  students: 'student',
  stipend: 'benefit',
  stipends: 'benefit',
  allowance: 'benefit',
  allowances: 'benefit',
  benefits: 'benefit',
  dost: 'scholarship',
  sei: 'scholarship',
  enroll: 'admission',
  enrollment: 'admission',
  admissions: 'admission',
  apply: 'admission',
  application: 'admission',
  grants: 'grant',
  helpdesk: 'help',
  tutorials: 'tutorial',
  tutoring: 'tutorial',
  reviews: 'review',
  programs: 'program',
  resources: 'resource',
  documents: 'document',
};

export function normalize(text) {
  return String(text ?? '').normalize('NFKC').toLowerCase();
}

export function terms(text) {
  const words = normalize(text).match(/[a-z0-9_]+/g) || [];
  const out = new Set();
  for (const w of words) {
    if (!STOP.has(w) && w.length > 1) {
      out.add(ALIASES[w] || w);
    }
  }
  return out;
}

export function wording(text) {
  let value = normalize(text).trim().replace(/\s+/g, ' ');
  if (value.endsWith('?')) value = value.slice(0, -1).trim();
  if (value.startsWith('what is the ')) value = value.slice('what is the '.length);
  return value.replace(/\bdeadlines$/, 'deadline');
}

export function blocked(question) {
  const value = normalize(question);
  return PRIVATE.test(value) || UNSAFE.test(value);
}

/** Lightweight bounded Levenshtein distance for typo tolerance (max edit distance 2). */
function editDistance(a, b) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 3;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const prev = new Array(cols);
  const curr = new Array(cols);
  for (let j = 0; j < cols; j++) prev[j] = j;
  for (let i = 1; i < rows; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > 2) return 3;
    for (let j = 0; j < cols; j++) prev[j] = curr[j];
  }
  return prev[cols - 1];
}

function tokenMatchWeight(qToken, targetTokens) {
  if (targetTokens.has(qToken)) return 1.0;
  if (qToken.length < 4) return 0;
  for (const t of targetTokens) {
    if (t.length < 4) continue;
    if (t.startsWith(qToken) || qToken.startsWith(t)) return 0.85;
    const dist = editDistance(qToken, t);
    if (dist === 1) return 0.82;
    if (dist === 2 && qToken.length >= 6 && t.length >= 6) return 0.65;
  }
  return 0;
}

function scoreCandidate(queryTokens, source) {
  if (!queryTokens.size) return 0;
  const qSet = terms(source.question);
  const metaSet = terms(`${source.title} ${source.authority} ${source.passage}`);

  let qScore = 0;
  let metaScore = 0;
  for (const qt of queryTokens) {
    const qw = tokenMatchWeight(qt, qSet);
    qScore += qw;
    if (qw === 0) {
      metaScore += tokenMatchWeight(qt, metaSet) * 0.55;
    }
  }

  const coverage = qScore / queryTokens.size;
  const targetPrecision = qSet.size ? qScore / qSet.size : 0;
  const combined = coverage * 0.65 + targetPrecision * 0.25 + (metaScore / queryTokens.size) * 0.25;
  return combined;
}

export function selectAnswer(question, candidates) {
  if (blocked(question)) {
    return { answer: null, reason: 'Please ask an officer about personal records or decisions.' };
  }
  const wanted = wording(question);
  const queryTokens = terms(question);
  if (queryTokens.size === 0) {
    return { answer: null, reason: 'Try a specific topic or ask an officer.' };
  }

  // 1. Exact reviewed heading match first (preserves conflict refusal)
  const exactMatches = candidates.filter((s) => wanted === wording(s.question));
  const distinctExact = new Set(exactMatches.map((s) => s.passage.trim()));
  if (distinctExact.size > 1) {
    return {
      answer: null,
      reason: 'Several answers may apply or conflict. An officer can check which applies.',
    };
  }
  if (exactMatches.length > 0) {
    return { answer: exactMatches[0], reason: '', matchKind: 'exact' };
  }

  // 2. Fuzzy + synonym scoring over reviewed public FAQs (high confidence threshold, no guessing)
  const scored = candidates
    .map((source) => ({ source, score: scoreCandidate(queryTokens, source) }))
    .filter((entry) => entry.score >= 0.45)
    .sort((a, b) => b.score - a.score);

  if (scored.length > 0) {
    const top = scored[0];
    const runnerUp = scored[1];
    // Only auto-answer if unambiguously above threshold and clearly ahead of conflicting passages
    const ambiguous =
      runnerUp &&
      runnerUp.source.passage.trim() !== top.source.passage.trim() &&
      top.score - runnerUp.score < 0.14;

    if (!ambiguous && top.score >= 0.56) {
      return { answer: top.source, reason: '', matchKind: 'fuzzy' };
    }
  }

  return {
    answer: null,
    reason: 'I couldn’t verify an answer to that question in the current guidance.',
  };
}

export function suggestQuestions(question, candidates) {
  if (blocked(question)) return [];
  const wanted = terms(question);
  const key = wording(question);
  const groups = new Map();
  for (const source of candidates) {
    const k = wording(source.question);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(source);
  }
  if (groups.has(key)) return [];

  const ranked = [...groups.values()]
    .map((rows) => ({ rows, score: scoreCandidate(wanted, rows[0]) }))
    .filter((item) => item.score >= 0.2)
    .sort((a, b) => b.score - a.score);

  const choices = [];
  for (const { rows } of ranked) {
    const title = rows[0].question;
    if (selectAnswer(title, rows).answer) {
      choices.push(title);
      if (choices.length === 3) break;
    }
  }
  return choices;
}

export function routeDestination(question) {
  const topics = terms(question);
  const hasAny = (list) => list.some((w) => topics.has(w));
  if (hasAny(['scholarship', 'benefit', 'grant'])) {
    return ['https://helpdesk.sei.dost.gov.ph/', 'DOST-SEI Helpdesk'];
  }
  if (hasAny(['admission', 'msu', 'iit'])) {
    return ['https://msuiit.edu.ph/offices/admissions/index.php', 'MSU-IIT Admissions'];
  }
  if (hasAny(['program', 'tutorial', 'dungawisko', 'midsaccelerate', 'bisig', 'printing', 'midserbisyo'])) {
    return ['/about/#programs', 'MIDSA programs'];
  }
  if (hasAny(['ticket', 'request', 'status', 'replies'])) {
    return ['/help/status/', 'Check a request'];
  }
  if (hasAny(['form', 'resource', 'document'])) {
    return ['/resources/', 'MIDSA resources'];
  }
  return null;
}
