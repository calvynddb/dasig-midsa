(() => {
  const chat = document.querySelector(".ask");
  const input = chat.querySelector("#id_question");
  const log = chat.querySelector("#answer");
  const status = chat.querySelector(".ask-status");
  const prompts = chat.querySelector(".ask-prompts");
  const send = chat.querySelector(".ask-compose button[value=ask]");
  const reset = chat.querySelector(".ask-reset");
  let active;

  function keepVisible() {
    if (document.activeElement !== input) return;
    const viewport = window.visualViewport;
    const bottom = (viewport?.offsetTop || 0) + (viewport?.height || innerHeight) - 12;
    const top = Math.max(viewport?.offsetTop || 0, document.querySelector(".mast")?.getBoundingClientRect().bottom || 0) + 12;
    const line = input.closest(".ask-line").getBoundingClientRect();
    const start = log.children.length ? log.getBoundingClientRect().top : line.top;
    const delta = line.bottom > bottom ? line.bottom - bottom :
      Math.min(0, Math.max(start - top, line.bottom - bottom));
    if (delta) window.scrollBy({top: delta, behavior: "instant"});
  }
  window.visualViewport?.addEventListener("resize", keepVisible);
  window.addEventListener("resize", keepVisible);

  function busy(value) {
    send.disabled = value;
    for (const choice of log.querySelectorAll(".ask-choices button")) choice.disabled = value;
    chat.toggleAttribute("data-loading", value);
  }

  reset.addEventListener("click", event => {
    event.preventDefault();
    active?.abort();
    active = null;
    log.replaceChildren();
    status.textContent = "";
    input.value = "";
    busy(false);
    if (prompts) prompts.hidden = false;
    reset.hidden = true;
    input.focus();
    keepVisible();
  });


  chat.addEventListener("submit", async event => {
    const button = event.submitter;
    if (!button || (button.value === "search" && button.name === "action")) return;
    event.preventDefault();
    if (send.disabled) return;
    const form = event.target;
    const data = new FormData(form);
    data.set(button.name, button.value);
    if (!data.get("question").trim()) {
      input.focus();
      status.textContent = "Enter a question first.";
      return;
    }

    const hadFocus = document.activeElement === button;
    const draft = input.value;
    if (hadFocus) input.focus({preventScroll: true});
    busy(true);
    if (prompts) prompts.hidden = true;
    keepVisible();
    status.textContent = "Checking reviewed answers…";
    reset.hidden = false;
    const controller = new AbortController();
    active = controller;
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(form.getAttribute("action"), {
        method: "POST", body: data, mode: "same-origin", cache: "no-store",
        headers: {"X-Ask-MIDSA": "turn"}, signal: controller.signal
      });
      if (active !== controller) return;
      if (!response.ok) {
        status.textContent = ({
          400: "Enter a question of up to 300 characters.",
          403: "Refresh this page before sending again.",
          413: "Shorten your message and try again.",
          429: "Too many requests. Try again in one minute."
        })[response.status] || "Help is unavailable. Try again later.";
        return;
      }
      const page = new DOMParser().parseFromString(await response.text(), "text/html");
      if (active !== controller) return;
      const turn = page.querySelector(".ask-turn");
      if (!turn) {
        status.textContent = "No reviewed answer available. Refresh or ask an officer.";
        return;
      }
      status.textContent = "";
      log.append(turn);

      if (button === send && input.value === draft) input.value = "";
      if (!log.contains(document.activeElement)) log.scrollTop = turn.offsetTop;
    } catch {
      if (active === controller) status.textContent = "No response received. Try again or ask an officer.";
    } finally {
      clearTimeout(timer);
      if (active !== controller) return;
      active = null;
      busy(false);
      if (prompts && !log.children.length) prompts.hidden = false;
      keepVisible();
    }
  });
})();
