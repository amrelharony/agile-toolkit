// Same navigation on all four sites. No framework, third-party requests or user IDs.
(() => {
  "use strict";
  if (window.AmrNetwork) return window.AmrNetwork.refresh();
  const sites = [
    [
      "personal",
      "Portfolio",
      "About Amr, speaking and mentoring",
      "https://amrelharony.com/",
      "M15 8a3 3 0 1 1-6 0 3 3 0 1 1 6 0M5 20a7 7 0 0 1 14 0",
    ],
    [
      "books",
      "Book series",
      "The Bilingual Executive and Leading Human–AI Teams",
      "https://bilingualexecutive.amrelharony.com/",
      "M12 6q-5-3-10-1v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
    ],
    [
      "agile",
      "Agile Toolkit",
      "Team tools and Agile at Work comics",
      "https://agile.amrelharony.com/",
      "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM17.5 14v7M14 17.5h7",
    ],
    [
      "community",
      "Fintech Bilinguals",
      "Articles, podcast and community",
      "https://fintechbilinguals.amrelharony.com/",
      "M15 6v5a3 3 0 0 1-6 0V6a3 3 0 0 1 6 0M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6",
    ],
  ];
  const logo =
    '<svg class="ae-sign" width="36" height="36" viewBox="0 0 150 150" aria-hidden="true"><rect width="150" height="150" rx="24" fill="var(--ae-ink,#fff)"/><path fill="var(--ae-paper,#000)" transform="translate(69.997441 127.439649)" d="M5.09375 -110.203125L37.546875 -116.1875L37.59375 -99.8125L21.765625 -96.890625L22.078125 -67.28125L36.40625 -69.921875L36.46875 -53.546875L22.125 -50.90625L22.4375 -20.515625L39.046875 -23.59375L39.25 -7.234375L6.03125 -1.109375ZM5.09375 -110.203125"/><path fill="#ffc509" stroke="#754d00" stroke-width="2" transform="translate(33.244912 141.0475)" d="M17.203125 -121.015625L41.8125 -125.171875L54.953125 -9.28125L37.234375 -6.28125L35.015625 -29.53125L21.390625 -27.234375L19.203125 -3.234375L0.8125 -0.140625ZM33.578125 -47.015625L30 -85.203125C29.695312 -88.972656 29.488281 -92.34375 29.375 -95.3125C29.269531 -98.28125 29.226562 -101.0625 29.25 -103.65625L28.578125 -103.546875C28.460938 -100.929688 28.265625 -98.109375 27.984375 -95.078125C27.710938 -92.046875 27.398438 -88.585938 27.046875 -84.703125L23.25 -45.265625ZM33.578125 -47.015625"/></svg>';
  const icon = (path) =>
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    path +
    '"/></svg>';
  const moon = icon("M20.6 13.2A9 9 0 0 1 10.8 3.4a8.7 8.7 0 1 0 9.8 9.8Z");
  const sun = icon(
    "M16.2 12a4.2 4.2 0 1 1-8.4 0 4.2 4.2 0 0 1 8.4 0M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5"
  );
  const selector = "[data-amr-network]";
  const root = document.documentElement;
  const brand =
    '<a class="ae-brand" href="' +
    sites[0][3] +
    '" aria-label="Amr Elharony home">' +
    logo +
    "<span>Amr Elharony</span></a>";
  const dark = () => root.dataset.amrTheme === "dark";
  // Keep explicit device mode distinguishable from a first visit. Otherwise
  // returning to another site would restore its older local light/dark choice.
  function sharedMode() {
    try {
      return document.cookie.match(/(?:^|;\s*)amr_theme=(dark|light|auto)(?:;|$)/)?.[1];
    } catch {}
  }
  let currentMode = sharedMode();
  function remember(theme) {
    if (
      !["light", "dark", "auto"].includes(theme) ||
      !/(^|\.)amrelharony\.com$/.test(location.hostname)
    )
      return;
    try {
      document.cookie =
        "amr_theme=" +
        theme +
        "; Max-Age=31536000; Domain=amrelharony.com; Path=/; SameSite=Lax; Secure";
      currentMode = sharedMode();
    } catch {}
  }
  // Compare preferences, not colours. Switching from dark to device mode while
  // the OS is dark must still enable the next sunrise's automatic light mode.
  function syncPreference() {
    if (document.hidden) return;
    const theme = sharedMode();
    if (!theme || theme === currentMode) return;
    currentMode = theme;
    window.dispatchEvent(new CustomEvent("amr:theme", { detail: { theme, shared: true } }));
  }
  window.addEventListener("pageshow", syncPreference);
  window.addEventListener("focus", syncPreference);
  document.addEventListener("visibilitychange", syncPreference);
  function paint(button) {
    const next = dark() ? "light" : "dark";
    if (button.dataset.next === next) return;
    button.dataset.next = next;
    button.setAttribute("aria-label", "Switch to " + next + " mode");
    button.title = "Switch to " + next + " mode";
    button.innerHTML = dark() ? sun : moon;
  }
  function mount(host) {
    const current = host.dataset.amrNetwork;
    if (host.querySelector(".ae-bar:not(.ae-start)") || !sites.some((s) => s[0] === current))
      return;
    // Don't replace a menu during a slow connection while the user is choosing.
    const quick = host.querySelector(".ae-quick");
    if (quick?.open) {
      quick.addEventListener("toggle", () => mount(host), { once: true });
      return;
    }
    const links = (full) =>
      sites
        .map(([site, name, description, url, path]) => {
          const active = site === current ? ' aria-current="true"' : "";
          return (
            '<a href="' +
            url +
            '"' +
            active +
            ">" +
            (full
              ? icon(path) +
                "<span><b>" +
                name +
                "</b><small>" +
                description +
                "</small></span>" +
                icon("M9 6l6 6-6 6")
              : name) +
            "</a>"
          );
        })
        .join("");
    host.innerHTML =
      '<div class="ae-bar">' +
      brand +
      '<nav class="ae-links" aria-label="Amr Elharony sites">' +
      links(false) +
      "</nav>" +
      '<button type="button" class="ae-theme"></button>' +
      '<button type="button" class="ae-menu" aria-label="Sites menu" aria-haspopup="dialog" aria-expanded="false">' +
      icon("M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M3 12h18M12 3c-5 4-5 14 0 18 5-4 5-14 0-18") +
      "<span>Sites</span></button></div>" +
      '<dialog class="ae-flyout" aria-label="Explore Amr’s sites"><div class="ae-row">' +
      brand +
      '<button class="ae-close" type="button" aria-label="Close site menu" autofocus>' +
      icon("M6 6l12 12M18 6 6 18") +
      '</button></div><nav aria-label="Amr Elharony sites">' +
      links(true) +
      "</nav></dialog>";
    const theme = host.querySelector(".ae-theme"),
      open = host.querySelector(".ae-menu"),
      dialog = host.querySelector("dialog");
    paint(theme);
    theme.addEventListener("click", () => {
      const desired = dark() ? "light" : "dark";
      remember(desired);
      root.dataset.amrTheme = desired;
      window.dispatchEvent(new CustomEvent("amr:theme", { detail: { theme: desired } }));
    });
    open.addEventListener("click", () => {
      if (!dialog.open) dialog.showModal();
      open.setAttribute("aria-expanded", "true");
    });
    dialog.addEventListener("close", () => open.setAttribute("aria-expanded", "false"));
    dialog.addEventListener("click", (e) => {
      if (e.target.closest("a,button") || e.target === dialog) dialog.close();
    });
    dialog.addEventListener("keydown", (e) => e.stopPropagation());
  }
  function refresh() {
    document.querySelectorAll(selector).forEach(mount);
  }
  window.AmrNetwork = Object.freeze({ refresh, remember });
  refresh();
  new MutationObserver(() =>
    document.querySelectorAll(selector + " .ae-theme").forEach(paint)
  ).observe(root, { attributes: true, attributeFilter: ["data-amr-theme"] });
  // A Next.js navigation can replace a layout without re-running its scripts.
  if (document.querySelector('script[src*="/_next/"]')) {
    const observer = new MutationObserver((changes) => {
      for (const change of changes)
        for (const n of change.addedNodes) {
          if (n.nodeType === 1 && (n.matches(selector) || n.querySelector(selector))) {
            refresh();
            return;
          }
        }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }
  matchMedia("(min-width: 941px)").addEventListener("change", (e) => {
    if (e.matches)
      document.querySelectorAll(selector + " dialog[open]").forEach((el) => el.close());
  });
})();
