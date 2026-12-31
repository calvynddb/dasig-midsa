(() => {
  const studio = document.querySelector('[data-news-studio]');
  if (!studio) return;

  const titleEl = document.getElementById('id_title');
  const slugEl = document.getElementById('id_slug');
  const categoryEl = document.getElementById('id_category');
  const dateEl = document.getElementById('id_published_at');
  const featuredEl = studio.querySelector('input[name="featured"]');
  const authorEl = document.getElementById('id_author');
  const excerptEl = document.getElementById('id_excerpt');
  const bodyEl = document.getElementById('id_body');
  const coverEl = document.getElementById('id_cover');
  const altEl = document.getElementById('id_alt');
  const captionEl = document.getElementById('id_caption');
  const creditEl = document.getElementById('id_credit');

  const scheduleNote = studio.querySelector('[data-schedule-note]');
  const excerptCount = studio.querySelector('[data-excerpt-count]');
  const bodyStats = studio.querySelector('[data-body-stats]');
  const coverNote = studio.querySelector('[data-cover-note]');

  const pvTitle = studio.querySelector('[data-pv-title]');
  const pvCategory = studio.querySelector('[data-pv-category]');
  const pvByline = studio.querySelector('[data-pv-byline]');
  const pvExcerpt = studio.querySelector('[data-pv-excerpt]');
  const pvFigure = studio.querySelector('[data-pv-figure]');
  const pvImg = studio.querySelector('[data-pv-img]');
  const pvCaption = studio.querySelector('[data-pv-caption]');
  const pvBody = studio.querySelector('[data-pv-body]');

  const pvCardImg = studio.querySelector('[data-pv-card-img]');
  const pvCardPh = studio.querySelector('[data-pv-card-ph]');
  const pvCardCat = studio.querySelector('[data-pv-card-cat]');
  const pvCardDate = studio.querySelector('[data-pv-card-date]');
  const pvCardFeat = studio.querySelector('[data-pv-card-feat]');
  const pvCardTitle = studio.querySelector('[data-pv-card-title]');
  const pvCardExcerpt = studio.querySelector('[data-pv-card-excerpt]');

  const formEl = studio.querySelector('.studio-form');
  const draftBanner = studio.querySelector('[data-draft-banner]');
  const draftBannerText = studio.querySelector('[data-draft-banner-text]');
  const draftRestoreBtn = studio.querySelector('[data-draft-restore]');
  const draftDiscardBtn = studio.querySelector('[data-draft-discard]');
  const draftStateEl = studio.querySelector('[data-draft-state]');
  const readinessScoreEl = studio.querySelector('[data-readiness-score]');
  const readinessList = studio.querySelector('[data-readiness-list]');

  const today = studio.dataset.today || '';
  const isNew = studio.dataset.isNew === '1';
  const draftStorageKey = `midsa_news_draft_${studio.dataset.draftKey || 'new'}`;
  let slugTouched = !isNew || Boolean(slugEl && slugEl.value.trim());
  let objectUrl = null;
  let coverSrc = studio.dataset.initialCover || '';
  let saveTimer = null;
  let pendingDraft = null;

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function slugify(value) {
    return String(value ?? '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 120);
  }

  function formatLongDate(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '';
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }).format(dt);
  }

  function renderBodyHtml(raw) {
    const blocks = String(raw ?? '')
      .replace(/\r\n?/g, '\n')
      .split(/\n{2,}/)
      .map((b) => b.trim())
      .filter(Boolean);
    if (!blocks.length) {
      return '<p class="preview-placeholder">Start writing in the editor to see your story rendered in MIDSA typography.</p>';
    }
    return blocks
      .map((block) => {
        if (block.startsWith('## ')) {
          return `<h2>${escapeHtml(block.slice(3).trim())}</h2>`;
        }
        const safe = escapeHtml(block)
          .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
          .replace(/\n/g, '<br>');
        return `<p>${safe}</p>`;
      })
      .join('');
  }

  function updateSchedule() {
    if (!scheduleNote || !dateEl) return;
    const val = dateEl.value;
    if (!val) {
      scheduleNote.textContent = '';
      scheduleNote.classList.remove('is-scheduled');
      return;
    }
    if (today && val > today) {
      scheduleNote.textContent = `Scheduled for ${formatLongDate(val)} · Philippine time`;
      scheduleNote.classList.add('is-scheduled');
    } else {
      scheduleNote.textContent = 'Publishes immediately upon approval';
      scheduleNote.classList.remove('is-scheduled');
    }
  }

  function updatePreview() {
    const title = (titleEl?.value || '').trim();
    const categoryText =
      categoryEl?.options?.[categoryEl.selectedIndex]?.textContent?.trim() || 'News';
    const pubDate = dateEl?.value || today;
    const formattedDate = formatLongDate(pubDate);
    const author = (authorEl?.value || '').trim();
    const excerpt = (excerptEl?.value || '').trim();
    const body = bodyEl?.value || '';
    const alt = (altEl?.value || '').trim();
    const caption = (captionEl?.value || '').trim();
    const credit = (creditEl?.value || '').trim();
    const featured = Boolean(featuredEl?.checked);

    const words = body
      .replace(/\*\*|##/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;
    const minutes = Math.max(1, Math.round(words / 200));

    if (excerptCount && excerptEl) {
      excerptCount.textContent = `${excerptEl.value.length} / 300`;
    }
    if (bodyStats) {
      bodyStats.textContent = `${words} ${words === 1 ? 'word' : 'words'} · ${minutes} min read`;
    }

    if (pvTitle) pvTitle.textContent = title || 'Untitled story';
    if (pvCategory) pvCategory.textContent = categoryText;
    if (pvByline) {
      const parts = [];
      if (author) parts.push(`By ${author}`);
      if (formattedDate) parts.push(formattedDate);
      parts.push(`${minutes} min read`);
      pvByline.textContent = parts.join(' · ');
    }
    if (pvExcerpt) {
      pvExcerpt.textContent = excerpt;
      pvExcerpt.hidden = !excerpt || excerpt === title;
    }
    if (pvFigure && pvImg) {
      if (coverSrc) {
        pvFigure.hidden = false;
        pvImg.src = coverSrc;
        pvImg.alt = alt || title;
        if (pvCaption) {
          const capParts = [caption, credit ? `Credit: ${credit}` : ''].filter(Boolean);
          pvCaption.textContent = capParts.join(' · ');
          pvCaption.hidden = capParts.length === 0;
        }
      } else {
        pvFigure.hidden = true;
      }
    }
    if (pvBody) pvBody.innerHTML = renderBodyHtml(body);

    // Home card preview
    if (pvCardTitle) pvCardTitle.textContent = title || 'Untitled story';
    if (pvCardCat) pvCardCat.textContent = categoryText;
    if (pvCardDate) pvCardDate.textContent = formattedDate || 'Draft';
    if (pvCardFeat) pvCardFeat.hidden = !featured;
    if (pvCardExcerpt) {
      const lead =
        excerpt ||
        body
          .replace(/\*\*|##/g, '')
          .trim()
          .slice(0, 150);
      pvCardExcerpt.textContent = lead || 'Add an excerpt or opening paragraph to preview the card lead.';
    }
    if (pvCardImg && pvCardPh) {
      if (coverSrc) {
        pvCardImg.src = coverSrc;
        pvCardImg.alt = alt || title;
        pvCardImg.hidden = false;
        pvCardPh.hidden = true;
      } else {
        pvCardImg.hidden = true;
        pvCardPh.hidden = false;
      }
    }

    updateSchedule();
    updateReadiness({ title, excerpt, words, alt, pubDate });
  }

  function setCheckState(key, ok, label) {
    if (!readinessList) return;
    const item = readinessList.querySelector(`[data-check="${key}"]`);
    if (!item) return;
    item.classList.toggle('is-pass', Boolean(ok));
    const mark = item.querySelector('.check-mark');
    const text = item.querySelector('[data-check-text]');
    if (mark) mark.textContent = ok ? '✓' : '·';
    if (text) text.textContent = label;
  }

  function updateReadiness({ title, excerpt, words, alt, pubDate }) {
    if (!readinessList) return;
    const checks = [
      {
        key: 'headline',
        ok: title.length >= 6 && title.length <= 110,
        label:
          title.length === 0
            ? 'Headline needed (aim for 6–110 characters)'
            : title.length > 110
              ? `Headline is ${title.length} chars (shorten under 110 for clean cards)`
              : title.length < 6
                ? `Headline is very short (${title.length} chars)`
                : `Headline ready (${title.length} chars)`,
      },
      {
        key: 'excerpt',
        ok: excerpt.length >= 20,
        label:
          excerpt.length >= 20
            ? `Summary excerpt written (${excerpt.length} chars)`
            : 'Add a summary excerpt for Home and Archive cards',
      },
      {
        key: 'body',
        ok: words >= 25,
        label:
          words >= 25
            ? `Story body ready (${words} words)`
            : `Story body has ${words} ${words === 1 ? 'word' : 'words'} (aim for 25+)`,
      },
      {
        key: 'alt',
        ok: !coverSrc || alt.length >= 5,
        label: !coverSrc
          ? 'No cover image attached (optional)'
          : alt.length >= 5
            ? 'Cover image alt text provided'
            : 'Add cover image alt text for accessibility',
      },
      {
        key: 'schedule',
        ok: Boolean(pubDate && /^\d{4}-\d{2}-\d{2}$/.test(pubDate)),
        label:
          today && pubDate > today
            ? `Scheduled for ${formatLongDate(pubDate)} (Manila)`
            : pubDate
              ? `Dated ${formatLongDate(pubDate)} (publishes on approval)`
              : 'Choose a Manila publication date',
      },
    ];
    let passed = 0;
    for (const c of checks) {
      if (c.ok) passed += 1;
      setCheckState(c.key, c.ok, c.label);
    }
    if (readinessScoreEl) {
      readinessScoreEl.textContent = `${passed} / ${checks.length} ready`;
    }
  }

  function snapshotForm() {
    return {
      title: titleEl?.value || '',
      slug: slugEl?.value || '',
      category: categoryEl?.value || '',
      publishedAt: dateEl?.value || '',
      featured: Boolean(featuredEl?.checked),
      author: authorEl?.value || '',
      excerpt: excerptEl?.value || '',
      body: bodyEl?.value || '',
      alt: altEl?.value || '',
      caption: captionEl?.value || '',
      credit: creditEl?.value || '',
      savedAt: new Date().toISOString(),
    };
  }

  function draftsDiffer(a, b) {
    const keys = ['title', 'slug', 'category', 'publishedAt', 'featured', 'author', 'excerpt', 'body', 'alt', 'caption', 'credit'];
    return keys.some((k) => a[k] !== b[k]);
  }

  function formatSavedClock(iso) {
    try {
      const dt = new Date(iso);
      return new Intl.DateTimeFormat('en-PH', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      }).format(dt);
    } catch {
      return 'recently';
    }
  }

  function clearStoredDraft() {
    try {
      localStorage.removeItem(draftStorageKey);
    } catch {}
    pendingDraft = null;
    if (draftBanner) draftBanner.hidden = true;
  }

  function scheduleAutosave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        const snap = snapshotForm();
        if (!snap.title.trim() && !snap.body.trim() && !snap.excerpt.trim()) return;
        localStorage.setItem(draftStorageKey, JSON.stringify(snap));
        if (draftStateEl) {
          draftStateEl.textContent = `Saved locally · ${formatSavedClock(snap.savedAt)}`;
        }
      } catch {}
    }, 800);
  }

  function checkSavedDraft() {
    try {
      const raw = localStorage.getItem(draftStorageKey);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return;
      const current = snapshotForm();
      if (!draftsDiffer(saved, current)) return;
      pendingDraft = saved;
      if (draftBannerText) {
        draftBannerText.textContent = `Unsaved local draft from ${formatSavedClock(saved.savedAt)}.`;
      }
      if (draftBanner) draftBanner.hidden = false;
    } catch {}
  }

  draftRestoreBtn?.addEventListener('click', () => {
    if (!pendingDraft) return;
    if (titleEl) titleEl.value = pendingDraft.title || '';
    if (slugEl) {
      slugEl.value = pendingDraft.slug || '';
      slugTouched = Boolean(slugEl.value.trim());
    }
    if (categoryEl && pendingDraft.category) categoryEl.value = pendingDraft.category;
    if (dateEl && pendingDraft.publishedAt) dateEl.value = pendingDraft.publishedAt;
    if (featuredEl) featuredEl.checked = Boolean(pendingDraft.featured);
    if (authorEl) authorEl.value = pendingDraft.author || '';
    if (excerptEl) excerptEl.value = pendingDraft.excerpt || '';
    if (bodyEl) bodyEl.value = pendingDraft.body || '';
    if (altEl) altEl.value = pendingDraft.alt || '';
    if (captionEl) captionEl.value = pendingDraft.caption || '';
    if (creditEl) creditEl.value = pendingDraft.credit || '';
    if (draftBanner) draftBanner.hidden = true;
    if (draftStateEl) draftStateEl.textContent = 'Local draft restored';
    pendingDraft = null;
    updatePreview();
  });

  draftDiscardBtn?.addEventListener('click', () => {
    clearStoredDraft();
    if (draftStateEl) draftStateEl.textContent = 'Local draft discarded';
  });

  formEl?.addEventListener('submit', () => {
    if (saveTimer) clearTimeout(saveTimer);
    clearStoredDraft();
  });

  // Auto-slug from headline until manually modified
  titleEl?.addEventListener('input', () => {
    if (!slugTouched && slugEl) {
      slugEl.value = slugify(titleEl.value);
    }
    updatePreview();
    scheduleAutosave();
  });
  slugEl?.addEventListener('input', () => {
    slugTouched = slugEl.value.trim().length > 0;
    scheduleAutosave();
  });

  for (const field of [categoryEl, dateEl, featuredEl, authorEl, excerptEl, bodyEl, altEl, captionEl, creditEl]) {
    field?.addEventListener('input', () => {
      updatePreview();
      scheduleAutosave();
    });
    field?.addEventListener('change', () => {
      updatePreview();
      scheduleAutosave();
    });
  }

  // Instant local cover preview + 5 MB validation
  coverEl?.addEventListener('change', () => {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
    const file = coverEl.files && coverEl.files[0];
    if (!file) {
      coverSrc = studio.dataset.initialCover || '';
      if (coverNote) {
        coverNote.textContent = '';
        coverNote.classList.remove('is-error');
      }
      updatePreview();
      return;
    }
    const mb = (file.size / 1_000_000).toFixed(2);
    if (file.size > 5_000_000) {
      if (coverNote) {
        coverNote.textContent = `Selected image is ${mb} MB (exceeds the 5 MB limit).`;
        coverNote.classList.add('is-error');
      }
      coverSrc = studio.dataset.initialCover || '';
      updatePreview();
      return;
    }
    if (coverNote) {
      coverNote.textContent = `Ready to upload: ${file.name} (${mb} MB)`;
      coverNote.classList.remove('is-error');
    }
    objectUrl = URL.createObjectURL(file);
    coverSrc = objectUrl;
    updatePreview();
  });

  window.addEventListener('pagehide', () => {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  });

  // Formatting toolbar for ## Heading, **Bold**, and Paragraph break
  function applyFormat(kind) {
    if (!bodyEl) return;
    const start = bodyEl.selectionStart ?? bodyEl.value.length;
    const end = bodyEl.selectionEnd ?? bodyEl.value.length;
    const value = bodyEl.value;
    const selected = value.slice(start, end);
    let replacement = '';
    let nextStart = start;
    let nextEnd = end;

    if (kind === 'heading') {
      const prefix = start > 0 && !value.slice(0, start).endsWith('\n\n') ? (value[start - 1] === '\n' ? '\n' : '\n\n') : '';
      const headingText = selected.trim() || 'Section heading';
      replacement = `${prefix}## ${headingText}\n\n`;
      nextStart = start + prefix.length + 3;
      nextEnd = nextStart + headingText.length;
    } else if (kind === 'bold') {
      const inner = selected || 'emphasized text';
      replacement = `**${inner}**`;
      nextStart = start + 2;
      nextEnd = nextStart + inner.length;
    } else if (kind === 'paragraph') {
      replacement = '\n\n';
      nextStart = start + 2;
      nextEnd = nextStart;
    }

    bodyEl.focus();
    bodyEl.setRangeText(replacement, start, end, 'select');
    bodyEl.setSelectionRange(nextStart, nextEnd);
    bodyEl.dispatchEvent(new Event('input', { bubbles: true }));
  }

  for (const btn of studio.querySelectorAll('[data-fmt]')) {
    btn.addEventListener('click', () => applyFormat(btn.dataset.fmt));
  }

  // Preview format switcher (Article vs Home card)
  const previewTabs = [...studio.querySelectorAll('[data-preview-mode]')];
  const articleSurface = studio.querySelector('[data-preview-article]');
  const cardSurface = studio.querySelector('[data-preview-card]');
  previewTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const mode = tab.dataset.previewMode;
      previewTabs.forEach((b) => b.setAttribute('aria-selected', String(b === tab)));
      if (articleSurface) articleSurface.hidden = mode !== 'article';
      if (cardSurface) cardSurface.hidden = mode !== 'card';
    });
  });

  // Mobile Write / Preview switcher
  const mobileBar = document.querySelector('.studio-mobile-tabs');
  const mobileTabs = mobileBar ? [...mobileBar.querySelectorAll('[data-studio-tab]')] : [];
  if (mobileBar && mobileTabs.length) {
    mobileBar.hidden = false;
    mobileTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = tab.dataset.studioTab;
        mobileTabs.forEach((b) => b.setAttribute('aria-selected', String(b === tab)));
        studio.dataset.mobileView = target;
      });
    });
    studio.dataset.mobileView = 'write';
  }

  checkSavedDraft();
  updatePreview();
})();
