import crypto from 'node:crypto';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function slugify(text) {
  return String(text ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function manilaToday() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year').value;
  const m = parts.find((p) => p.type === 'month').value;
  const d = parts.find((p) => p.type === 'day').value;
  return `${y}-${m}-${d}`;
}

export function addDays(isoDate, days) {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function formatLongDate(isoDate) {
  if (!isoDate) return '';
  const dt = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return isoDate;
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatShortDate(isoDate) {
  if (!isoDate) return '';
  const dt = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return isoDate;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatDayMonthYear(isoDate) {
  if (!isoDate) return '';
  const dt = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return isoDate;
  const parts = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).formatToParts(dt);
  const d = parts.find((p) => p.type === 'day').value;
  const m = parts.find((p) => p.type === 'month').value;
  const y = parts.find((p) => p.type === 'year').value;
  return `${d} ${m} ${y}`;
}

export function formatManilaDateTime(dateInput) {
  const dt = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(dt.getTime())) return String(dateInput || '');
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(dt);
}

export function headlineHtml(title) {
  const text = String(title ?? '');
  if (!text.includes('-')) return escapeHtml(text);
  return text
    .match(/\s+|\S+/g)
    .map((part) => (part.includes('-') ? `<span>${escapeHtml(part)}</span>` : escapeHtml(part)))
    .join('');
}

export function firstAuthor(byline) {
  if (!byline) return '';
  const cleaned = String(byline).trim().replace(/^\/\/\s*/, '').split(',')[0].trim();
  return cleaned.replace(/\s+via\s+MIDSA\s*Bulletin$/i, '').trim();
}

export function previewLead(text) {
  if (!text) return '';
  const words = [...String(text).matchAll(/\S+/g)];
  if (!words.length) return '';
  const idx = Math.min(words.length, 35) - 1;
  const end = words[idx].index + words[idx][0].length;
  return String(text).slice(0, end).replace(/[.,;:!?…—–\-\s]+$/, '') + '....';
}

export function truncateWords(text, limit = 36) {
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length <= limit) return words.join(' ');
  return words.slice(0, limit).join(' ') + ' …';
}

export function bodyHtml(body) {
  const normalized = String(body ?? '').replace(/\r\n/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const out = [];
  for (const raw of blocks) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    let escaped = escapeHtml(trimmed);
    if (escaped.startsWith('## ')) {
      out.push(`<h2>${escaped.slice(3)}</h2>`);
    } else {
      escaped = escaped.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
      out.push(`<p>${escaped.replace(/\n/g, '<br>')}</p>`);
    }
  }
  return out.join('');
}

export function linebreaksHtml(text) {
  const normalized = String(text ?? '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return '';
  return normalized
    .split(/\n{2,}/)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

export function formatFileSize(bytes) {
  if (!bytes || bytes < 0) return '0 bytes';
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function paginate(items, pageParam, perPage = 10) {
  const totalCount = items.length;
  const numPages = Math.max(1, Math.ceil(totalCount / perPage));
  let number = Number.parseInt(String(pageParam || '1'), 10);
  if (!Number.isFinite(number) || number < 1) number = 1;
  if (number > numPages) number = numPages;
  const start = (number - 1) * perPage;
  const objectList = items.slice(start, start + perPage);
  return {
    items: objectList,
    number,
    numPages,
    totalCount,
    hasOtherPages: numPages > 1,
    hasPrevious: number > 1,
    hasNext: number < numPages,
    previousPageNumber: Math.max(1, number - 1),
    nextPageNumber: Math.min(numPages, number + 1),
  };
}

export function randomToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, expected] = stored.split(':');
  const actual = crypto.scryptSync(String(password ?? ''), salt, 32).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expected, 'hex'));
}
