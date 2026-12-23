import json, os, re, threading
from datetime import date, datetime, timedelta, timezone
from django.conf import settings

ROOT = settings.BASE_DIR
DB, UP = os.path.join(ROOT, 'news.json'), os.path.join(ROOT, 'uploads')
lock = threading.Lock()
SLUG, DATE = re.compile(r'^[a-z0-9]+(-[a-z0-9]+)*$'), re.compile(r'^\d{4}-\d{2}-\d{2}$')
SIGS = {b'\xff\xd8\xff': 'jpg', b'\x89PNG': 'png', b'GIF8': 'gif'}

def today():
    return datetime.now(timezone(timedelta(hours=8))).date().isoformat()

def load():
    if not os.path.exists(DB):
        return {'categories': [{'slug': s, 'name': n} for s, n in
                (('announcements', 'Announcements'), ('events', 'Events'), ('community', 'Community'))],
                'articles': []}
    with open(DB, encoding='utf-8') as f:
        return json.load(f)

def save(d):
    with open(DB + '.tmp', 'w', encoding='utf-8') as f:
        json.dump(d, f, ensure_ascii=False, indent=2)
    os.replace(DB + '.tmp', DB)

def live(a):
    return a.get('status') == 'published' and a['publishedAt'] <= today()

def clean(b, d, old=None):
    title = str(b.get('title', '')).strip()[:200]
    if not title: raise ValueError('Title is required.')
    slug = str(b.get('slug') or '').strip().lower() or re.sub(r'[^a-z0-9]+', '-', title.lower()).strip('-')[:80]
    if not SLUG.match(slug): raise ValueError('Slug can use lowercase letters, numbers and hyphens only.')
    if any(a['slug'] == slug and a['slug'] != old for a in d['articles']): raise ValueError('That slug is already used.')
    if b.get('category') not in [c['slug'] for c in d['categories']]: raise ValueError('Choose a category.')
    cover = str(b.get('cover') or '').strip()
    if cover and not re.match(r'^(/uploads/[\w.-]+|https://\S+)$', cover):
        raise ValueError('Cover must be an uploaded image or an https:// link.')
    if old and slug != old: raise ValueError('Existing story addresses cannot change.')
    pub = str(b.get('publishedAt') or today())
    if not DATE.match(pub): raise ValueError('Invalid date.')
    date.fromisoformat(pub)
    return {'slug': slug, 'title': title, 'category': b['category'], 'cover': cover,
            'alt': str(b.get('alt', ''))[:240].strip(),
            'caption': str(b.get('caption', ''))[:240].strip(),
            'credit': str(b.get('credit', ''))[:200].strip(),
            'featured': bool(b.get('featured')), 'publishedAt': pub,
            'excerpt': str(b.get('excerpt', ''))[:300].strip(), 'author': str(b.get('author', ''))[:100].strip(),
            'body': str(b.get('body', ''))[:100000],
            'status': 'published' if b.get('status') == 'published' else 'draft'}
