(() => {
  const chat = document.querySelector(".ask");
  if (!chat) return;
  const input = chat.querySelector("#id_question");
  const log = chat.querySelector("#answer");
  const status = chat.querySelector(".ask-status");
  const prompts = chat.querySelector(".ask-prompts");
  const send = chat.querySelector(".ask-compose button[value=ask]");
  const reset = chat.querySelector(".ask-reset");
  if (!input || !log || !status || !send || !reset) return;

  let active = null;
  let history = [];

  function keepVisible() {
    if (document.activeElement !== input) return;
    const viewport = window.visualViewport;
    const bottom = (viewport?.offsetTop || 0) + (viewport?.height || innerHeight) - 12;
    const top =
      Math.max(
        viewport?.offsetTop || 0,
        document.querySelector(".mast")?.getBoundingClientRect().bottom || 0
      ) + 12;
    const line = input.closest(".ask-line").getBoundingClientRect();
    const start = log.children.length ? log.getBoundingClientRect().top : line.top;
    const delta =
      line.bottom > bottom
        ? line.bottom - bottom
        : Math.min(0, Math.max(start - top, line.bottom - bottom));
    if (delta) window.scrollBy({ top: delta, behavior: "instant" });
  }
  window.visualViewport?.addEventListener("resize", keepVisible);
  window.addEventListener("resize", keepVisible);

  function busy(value) {
    send.disabled = value;
    for (const choice of log.querySelectorAll(".ask-choices button, .pulse-followups button")) {
      choice.disabled = value;
    }
    chat.toggleAttribute("data-loading", value);
  }

  function isSafeHref(url) {
    return typeof url === "string" && (url.startsWith("/") || url.startsWith("https://"));
  }

  function modeLabel(data) {
    if (data.mode === "ai") return "Grounded AI";
    if (data.mode === "privacy-guard") return "Privacy boundary";
    if (data.matchKind === "fuzzy") return "Closest reviewed match";
    if (data.grounded) return "Reviewed match";
    return "Local matching";
  }

  function buildTurnElement(data) {
    const turn = document.createElement("div");
    turn.className = "ask-turn";

    const userP = document.createElement("p");
    userP.className = "ask-user";
    const sr = document.createElement("span");
    sr.className = "ask-sr";
    sr.textContent = "You said ";
    userP.append(sr, document.createTextNode(data.asked || ""));
    turn.append(userP);

    const replyDiv = document.createElement("div");
    replyDiv.className = "ask-reply";

    const header = document.createElement("p");
    header.className = "pulse-meta";
    const strong = document.createElement("strong");
    strong.textContent = "Pulse";
    header.append(strong, document.createTextNode(` · ${modeLabel(data)}`));
    replyDiv.append(header);

    const paragraphs = String(data.reply || "")
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    for (const text of paragraphs) {
      const p = document.createElement("p");
      p.className = "passage";
      p.textContent = text;
      replyDiv.append(p);
    }

    if (data.notice) {
      const noticeP = document.createElement("p");
      noticeP.className = "pulse-notice";
      noticeP.textContent = data.notice;
      replyDiv.append(noticeP);
    }

    if (Array.isArray(data.citations) && data.citations.length) {
      const list = document.createElement("ul");
      list.className = "pulse-sources";
      list.setAttribute("aria-label", "Verified sources");
      for (const c of data.citations) {
        if (!isSafeHref(c.url)) continue;
        const li = document.createElement("li");
        const a = document.createElement("a");
        a.href = c.url;
        if (c.url.startsWith("https://")) {
          a.rel = "noreferrer";
          a.target = "_blank";
        }
        const titleSpan = document.createElement("span");
        titleSpan.className = "pulse-source-title";
        titleSpan.textContent = c.title || c.url;
        const authSpan = document.createElement("small");
        authSpan.textContent = c.authority || "MIDSA source";
        a.append(titleSpan, authSpan);
        li.append(a);
        list.append(li);
      }
      if (list.children.length) replyDiv.append(list);
    }

    const followUps = Array.isArray(data.followUps) && data.followUps.length
      ? data.followUps
      : Array.isArray(data.suggestions) ? data.suggestions : [];

    if (followUps.length) {
      const wrap = document.createElement("div");
      wrap.className = "pulse-followups";
      for (const q of followUps) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = q;
        btn.addEventListener("click", () => sendQuestion(q));
        wrap.append(btn);
      }
      replyDiv.append(wrap);
    }

    if (data.escalateToOfficer || !data.grounded) {
      const escP = document.createElement("p");
      escP.className = "pulse-escalate";
      if (Array.isArray(data.destination) && isSafeHref(data.destination[0])) {
        const destLink = document.createElement("a");
        destLink.href = data.destination[0];
        if (data.destination[0].startsWith("https://")) destLink.rel = "noreferrer";
        destLink.textContent = data.destination[1];
        escP.append(destLink);
        if (data.destination[0] !== "/help/contact/") {
          escP.append(document.createTextNode(" · "));
          const officerLink = document.createElement("a");
          officerLink.href = "/help/contact/";
          officerLink.textContent = "Ask an officer";
          escP.append(officerLink);
        }
      } else {
        const officerLink = document.createElement("a");
        officerLink.href = "/help/contact/";
        officerLink.textContent = "Ask an officer";
        escP.append(officerLink, document.createTextNode(" separately. Your chat is not sent with it."));
      }
      replyDiv.append(escP);
    }

    turn.append(replyDiv);
    return turn;
  }

  async function sendQuestion(questionText, { clearInput = false } = {}) {
    const clean = String(questionText || "").trim();
    if (!clean) {
      input.focus();
      status.textContent = "Enter a question first.";
      return;
    }
    if (send.disabled) return;

    const draft = input.value;
    busy(true);
    if (prompts) prompts.hidden = true;
    keepVisible();
    status.textContent = "Pulse is checking MIDSA sources…";
    reset.hidden = false;

    const controller = new AbortController();
    active = controller;
    const timer = setTimeout(() => controller.abort(), 25000);

    try {
      const response = await fetch("/api/help/chat", {
        method: "POST",
        mode: "same-origin",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ question: clean, history: history.slice(-8) }),
        signal: controller.signal,
      });

      if (active !== controller) return;
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        status.textContent =
          data.error ||
          ({
            400: "Enter a question of up to 300 characters.",
            413: "Shorten your message and try again.",
            429: "Too many requests. Try again in one minute.",
          }[response.status] || "Help is unavailable. Try again later.");
        return;
      }

      status.textContent = "";
      const turn = buildTurnElement(data);
      log.append(turn);

      if (data.mode !== "privacy-guard") {
        history.push({ role: "user", text: clean });
        history.push({ role: "assistant", text: String(data.reply || "").slice(0, 320) });
        if (history.length > 8) history = history.slice(-8);
      }

      if (clearInput && input.value === draft) input.value = "";
      if (!log.contains(document.activeElement)) log.scrollTop = turn.offsetTop;
    } catch {
      if (active === controller) {
        status.textContent = "No response received. Try again or ask an officer.";
      }
    } finally {
      clearTimeout(timer);
      if (active !== controller) return;
      active = null;
      busy(false);
      if (prompts && !log.children.length) prompts.hidden = false;
      keepVisible();
    }
  }

  reset.addEventListener("click", (event) => {
    event.preventDefault();
    active?.abort();
    active = null;
    history = [];
    log.replaceChildren();
    status.textContent = "";
    input.value = "";
    busy(false);
    if (prompts) prompts.hidden = false;
    reset.hidden = true;
    input.focus();
    keepVisible();
  });

  chat.addEventListener("submit", (event) => {
    const button = event.submitter;
    if (!button || (button.value === "search" && button.name === "action")) return;
    event.preventDefault();
    const form = event.target;
    const data = new FormData(form);
    if (button.name) data.set(button.name, button.value);
    const q = String(data.get("question") || "").trim();
    if (document.activeElement === button) input.focus({ preventScroll: true });
    sendQuestion(q, { clearInput: button === send });
  });

  // Privacy-safe Quick Jump -> Ask Pulse handoff via sessionStorage (cleared immediately)
  try {
    const handoff = sessionStorage.getItem("midsa_pulse_handoff");
    if (handoff && location.pathname.startsWith("/help")) {
      sessionStorage.removeItem("midsa_pulse_handoff");
      input.value = handoff.slice(0, 300);
      sendQuestion(handoff, { clearInput: true });
    }
  } catch {}
})();
