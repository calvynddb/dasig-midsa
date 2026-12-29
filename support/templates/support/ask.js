(() => {
  const chat = document.querySelector(".ask");
  const input = chat.querySelector("#id_question");
  const log = chat.querySelector("#answer");
  const status = chat.querySelector(".ask-status");
  const prompts = chat.querySelector(".ask-prompts");
  const send = chat.querySelector("button[value=ask]");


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
    send.disabled = true;
    if (prompts) prompts.hidden = true;
    chat.setAttribute("data-loading", "");
    status.textContent = "Checking reviewed answers…";
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(form.getAttribute("action"), {
        method: "POST", body: data, mode: "same-origin", cache: "no-store",
        headers: {"X-Ask-MIDSA": "turn"}, signal: controller.signal
      });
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
      const turn = page.querySelector(".ask-turn");
      if (!turn) {
        status.textContent = "No reviewed answer available. Refresh or ask an officer.";
        return;
      }
      status.textContent = "";
      log.append(turn);
      chat.querySelector(".ask-reset").hidden = false;
      if (button === send && input.value === draft) input.value = "";
      log.scrollTop = turn.offsetTop;
      if (document.activeElement === document.body || document.activeElement === input) {
        input.focus({preventScroll: true});
        log.scrollIntoView({block: "nearest"});
      }
    } catch {
      status.textContent = "No response received. Try again or ask an officer.";
    } finally {
      clearTimeout(timer);
      send.disabled = false;
      chat.removeAttribute("data-loading");
      if (prompts && !log.children.length) prompts.hidden = false;
      if (hadFocus && (document.activeElement === document.body || document.activeElement === button)) {
        const target = prompts?.contains(button) && !prompts.hidden ? button : input;
        target.focus();
      }
    }
  });
})();
