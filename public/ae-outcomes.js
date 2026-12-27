// Public actions only. No cookies, session IDs, URL strings, drafts or form values.
(() => {
  "use strict";
  const hosts = {
    "amrelharony.com": "profile",
    "agile.amrelharony.com": "agile",
    "bilingualexecutive.amrelharony.com": "series",
    "fintechbilinguals.amrelharony.com": "community",
  };
  const source = hosts[location.hostname];
  if (
    !source ||
    location.protocol !== "https:" ||
    window.__aeOutcomes ||
    navigator.globalPrivacyControl ||
    navigator.doNotTrack === "1" ||
    window.doNotTrack === "1" ||
    navigator.webdriver
  )
    return;
  window.__aeOutcomes = true;
  const external = {
    "adplist.org": "adplist",
    "calendly.com": "calendly",
    "www.amazon.com": "amazon",
    "www.youtube.com": "youtube",
    "youtu.be": "youtube",
    "open.spotify.com": "spotify",
    "www.linkedin.com": "linkedin",
    "eg.linkedin.com": "linkedin",
  };
  const pages = new Set([
    "books",
    "speaking",
    "speaker-kit",
    "mentoring",
    "ar",
    "agentic-banking",
    "agile-at-work-vol-2",
    "human-ai",
    "the-bilingual-executive",
    "amr-elharony",
    "comics",
    "book",
    "decision-log",
    "podcast",
    "review-capacity",
    "reading-paths",
    "archive",
    "category",
    "series",
    "p",
  ]);
  const page = (u) => {
    const p = u.pathname.split("/")[1];
    if (!p) return "home";
    if (p === "human-ai" && /^(?:[1-9]|1[0-3])$/.test(u.searchParams.get("chapter")))
      return "chapter-" + u.searchParams.get("chapter");
    if (p === "comics" && u.searchParams.get("ep") === "36") return "episode-36";
    if (u.pathname === "/ar/review-capacity") return "ar-review";
    return pages.has(p) ? p : "other";
  };
  const actions = new Set([
    "completed",
    "opened",
    "started",
    "downloaded",
    "enquiry",
    "booking",
    "listened",
    "read",
    "purchase",
  ]);
  const labels =
    /^(?:book-tool|decision-log|review-capacity|agile-preview|speaker-email|episode-(?:[1-9]|[12]\d|3[01])|pdf|epub|checklist|podcast|tool|standup|reading-path|book-1|book-2|chapter-(?:[1-9]|1[0-3]))$/;
  const recent = new Map();
  function send(action, content, dest = source) {
    if (!actions.has(action) || document.visibilityState !== "visible") return;
    const route = page(new URL(location.href));
    if (route === "other" && source !== "agile") return;
    const payload = JSON.stringify([source, route, action, content, dest]);
    const now = Date.now();
    if (now - (recent.get(payload) || 0) < 2500) return;
    recent.set(payload, now);
    fetch("https://amrelharony.com/api/outcomes", {
      method: "POST",
      body: payload,
      credentials: "omit",
      keepalive: true,
      referrerPolicy: "no-referrer",
      redirect: "error",
    }).catch(() => {});
  }
  document.addEventListener("ae:outcome", (e) => {
    const { action, content } = e.detail || {};
    if (typeof content === "string" && labels.test(content)) send(action, content);
  });
  document.addEventListener(
    "click",
    (e) => {
      const el = e.target.closest?.("a[href], [data-ae-action]");
      if (!el || !e.isTrusted) return;
      let url;
      try {
        url = new URL(el.href || location.href);
      } catch {
        return;
      }
      if (url.protocol === "mailto:") return send("enquiry", "speaker-email", "email");
      if (url.protocol !== "https:") return;
      const dest = hosts[url.hostname] || external[url.hostname];
      if (!dest) return;
      let content = el.dataset.aeContent,
        action = el.dataset.aeAction;
      if (!labels.test(content)) content = hosts[url.hostname] ? page(url) : dest;
      if (/\.pdf$/i.test(url.pathname) || /\.epub$/i.test(url.pathname)) {
        content = url.pathname.endsWith(".epub") ? "epub" : "pdf";
        action = "downloaded";
      } else if (!action) {
        if (dest === "amazon") action = "purchase";
        else if (dest === "adplist" || dest === "calendly") action = "booking";
        else if (dest === "spotify" || dest === "youtube") action = "listened";
        else if (content.startsWith("chapter-")) action = "read";
        else if (dest !== source || content !== page(new URL(location.href))) action = "opened";
      }
      if (action) send(action, content, dest);
    },
    true
  );
})();
