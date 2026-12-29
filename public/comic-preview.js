// Agile at Work, Vol. 1. The cover trim is 612 pt square, with a 27 pt spine.
// Only the poster on the page loads before the reader requests this view.
// Its colours and type are the site's own (globals.css): custom properties reach
// into the shadow root, so it follows the light, dark and high contrast themes.
(() => {
  const front = "/media/agile-v1-front.548b9854.webp";
  const spine = "/media/agile-v1-spine.f604f881.webp";
  const back = "/media/agile-v1-back.b4abd9a0.webp";

  function preview(opener) {
    const shell = document.createElement("div");
    const root = shell.attachShadow({ mode: "open" });
    root.innerHTML = `
      <style>
        :host { all: initial; color-scheme: inherit; }
        * { box-sizing: border-box }
        dialog {
          color:var(--text); background:var(--card);
          padding:0; border:1.5px solid var(--border); border-radius:12px; overflow:hidden; margin:auto;
          font: 500 15px/1.4 var(--font-inter), Inter, system-ui, sans-serif; text-align:start;
          width:min(90vw,860px); height:min(92vh,900px); height:min(92dvh,900px);
          max-width:100vw; max-height:100dvh;
        }
        dialog::backdrop { background:rgb(0 0 0 / .8) }
        dialog[open] { display:grid; grid-template-rows:auto minmax(0,1fr) auto }
        header, footer, .group, .zoom { display:flex; align-items:center }
        header, footer { justify-content:space-between; gap:10px; padding:15px 22px }
        header { border-bottom:1px solid var(--border) }
        header span { color:var(--sub); font-size:12px }
        h2 { margin:2px 0 0; font:700 24px/1.15 var(--font-display-face), var(--font-inter), Inter, system-ui, sans-serif }
        button {
          font:inherit; font-weight:600; background:none; color:inherit; border:none;
          display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;
          height:44px; min-width:44px; border-radius:6px; cursor:pointer; touch-action:manipulation;
        }
        svg { width:21px; height:21px; stroke:currentColor; fill:none; stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round }
        .group { gap:2px; border:1px solid var(--border); border-radius:9px; background:var(--surface-deep); padding:3px }
        .group button { padding-inline:16px; border:1px solid transparent }
        #close,.zoom button { border:1px solid var(--border) }
        button:disabled { opacity:.42; cursor:default }
        @media (hover:hover) { button:not(:disabled):hover { background:color-mix(in srgb, var(--accent) 14%, transparent) } }
        .group button[aria-pressed=true] { background:var(--card); border-color:var(--accent) }
        :focus-visible { outline:3px solid var(--accent); outline-offset:1px }
        .zoom { gap:6px }
        #reset { font-size:14px; font-variant-numeric:tabular-nums; min-width:64px }
        .stage {
          container-type:size; display:grid; place-items:center; position:relative; overflow:hidden;
          background:var(--surface-deep);
          touch-action:none; user-select:none; -webkit-user-select:none; cursor:grab;
        }
        .stage:focus-visible { outline-offset:-4px }
        .stage:active { cursor:grabbing }
        .stage.zoomed { cursor:move }
        .scene {
          position:relative; font-size:min(78cqw,73cqh); width:1em; height:1em;
          perspective:3.6em; pointer-events:none; margin-bottom: .06em;
        }
        /* The book's shadow on the table, hatched with the pen. */
        .shadow {
          position:absolute; inset:99.5% 0 -6%; transform-origin:center; color:var(--text);
        }
        .shadow svg { display:block; width:100%; height:100%; overflow:visible; stroke-width:1.5 }
        .shadow ellipse { fill:currentColor; stroke:none; opacity:.14 }
        .shadow path { opacity:.6; vector-effect:non-scaling-stroke }
        .model { position:absolute; inset:0; transform-style:preserve-3d }
        .model > * { position:absolute; display:block; backface-visibility:hidden }
        .cover {
          inset:0; width:100%; height:100%; background:var(--card);
          transform:translateZ(.02206em); border-radius:0 .004em .004em 0;
        }
        .back { transform:rotateY(180deg) translateZ(.02206em); border-radius:.004em 0 0 .004em }
        .spine,.pages { height:100%; width:.04412em; left:calc(50% - .02206em) }
        .spine { transform:rotateY(-90deg) translateZ(.5em); background:var(--text) }
        .pages { transform:rotateY(90deg) translateZ(.5em) }
        .top,.bottom { width:100%; height:.04412em; top:calc(50% - .02206em) }
        .top { transform:rotateX(90deg) translateZ(.5em) }
        .bottom { transform:rotateX(-90deg) translateZ(.5em) }
        /* The edges of the leaves, ruled with the pen inside their outline. */
        .pages,.top,.bottom {
          background:repeating-linear-gradient(var(--dir,0deg), var(--card) 0 .0095em, var(--sub) .0095em .011em);
          box-shadow:inset 0 0 0 .004em var(--text);
        }
        .pages { --dir:90deg }
        /* The cover's outline, and the crease beside its spine. */
        .finish {
          inset:0; transform:translateZ(.0224em); box-shadow:inset 0 0 0 .005em var(--text);
        }
        .finish::before {
          content:""; position:absolute; inset-block:0; left:.024em; width:.002em; background:rgb(0 0 0 / .3);
        }
        .finish.reverse { transform:rotateY(180deg) translateZ(.0224em) scaleX(-1) }
        /* Show each sheet only after its entire image is ready. The two
           temporary panels rotate with the book on a slow connection. */
        .model img:not(.ready) { opacity:0 }
        .stub { background:var(--card); color:var(--text) }
        .stub::before {
          content:"Agile at Work"; position:absolute; inset:0; display:grid; place-items:center;
          font:700 .11em var(--font-hand), var(--font-inter), Inter, sans-serif;
        }
        .stub.back::before { content:"Amr Elharony"; font-size:.085em }
        .stub::after { content:""; position:absolute; inset:58% 38% 41%; border-radius:1em; background:var(--accent) }
        .spine.stub { background:var(--text) }
        .spine.stub::before, .spine.stub::after { display:none }
        .model .stub[hidden] { display:none }
        .hint { position:absolute; bottom:10px; inset-inline:6px; font-size:13px; color:var(--sub); text-align:center; pointer-events:none }
        .zoomed .hint { display:none }
        footer { border-top:1px solid var(--border) }
        .notice {
          position:absolute; inset-inline:0; bottom:8%; margin:auto; width:fit-content;
          background:var(--card); padding:7px 14px; border:1px solid var(--border);
          font-size:14px; border-radius:9px; text-align:center;
        }
        #retry { color:var(--accent); text-decoration:underline }
        #retry[hidden] { display:none }
        @media (max-width:620px), (max-height:520px) {
          dialog { width:100vw; height:100vh; height:100dvh; border:0; border-radius:0; padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left) }
          header,footer { padding:12px 16px }
          h2 { font-size:22px }
          .scene { font-size:min(81cqw,71cqh) }
        }
        @media (max-width:560px) {
          footer { flex-direction:column; gap:10px }
          .group { width:100%; max-width:345px }
          .group button { flex:1; padding-inline:5px }
        }
        @media (orientation:landscape) and (max-height:520px) and (min-width:500px) {
          dialog[open] { grid-template-columns:1fr 226px; grid-template-rows:auto 1fr }
          .stage { grid-column:1; grid-row:1/3; height:100% }
          .scene { font-size:min(78cqw,72cqh) }
          header,footer { padding:9px; border:0 }
          header { grid-column:2 }
          h2 { font-size:18px }
          footer { flex-direction:column; justify-content:center; gap:10px }
          .group button { padding-inline:8px; font-size:14px }
          .hint { font-size:12px; bottom:3px }
        }
        @media (max-height:200px), (max-height:375px) and (max-width:499px) {
          dialog[open] { overflow:auto; min-height:0; grid-template-rows:auto minmax(165px,1fr) auto }
        }
        @media (forced-colors:active) { .group button[aria-pressed=true] { outline:2px solid Highlight } }
      </style>
      <dialog aria-labelledby="name" aria-describedby="instructions">
        <header>
          <div><span>Vol. 1 · 3D preview</span><h2 id="name">Agile at Work</h2></div>
          <button type="button" id="close" aria-label="Close 3D preview" autofocus>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M6 18L18 6"/></svg>
          </button>
        </header>
        <div class="stage" tabindex="0" role="group" aria-label="Rotate the book with arrow keys. Use plus and minus to zoom. Press 0 to reset.">
          <div class="scene">
            <div class="shadow"><svg viewBox="0 0 200 12" preserveAspectRatio="none" aria-hidden="true">
              <ellipse cx="101" cy="5.4" rx="97" ry="5"/>
              <path d="M9 5.2 13 3.2M17 7.6 25 2.2M29 8.9 39 1.4M42 9.6 53 1M56 10 67 .7M70 10.2 82 .6M85 10.3 96 .5M100 10.3 111 .6M115 10.2 125 .7M130 10 139 1M145 9.5 153 1.4M160 8.8 167 2M175 7.6 180 3.2"/>
            </svg></div>
            <div class="model">
              <div class="pages"></div><div class="top"></div><div class="bottom"></div>
              <div aria-hidden="true" class="cover stub"></div>
              <img class="cover" src="${front}" fetchpriority="high" alt="Amr and the team at the office in Cairo">
              <div aria-hidden="true" class="spine stub"></div>
              <img class="spine" src="${spine}" alt="Spine of Agile at Work by Amr Elharony">
              <div aria-hidden="true" class="cover back stub"></div>
              <img class="cover back" src="${back}" alt="Back cover with the story overview and author biography">
              <div class="finish reverse"></div><div class="finish"></div>
            </div>
          </div>
          <div class="hint" id="instructions">Drag to rotate · Zoom in to move around</div>
          <div class="notice"><span role="status">Loading cover…</span> <button type="button" id="retry" hidden>Retry</button></div>
        </div>
        <footer>
          <div class="group" role="group" aria-label="Book views">
            <button type="button" data-angle="0">Front</button>
            <button type="button" data-angle="90">Spine</button>
            <button type="button" data-angle="180">Back</button>
          </div>
          <div class="zoom" role="group" aria-label="Zoom">
            <button type="button" id="minus" aria-label="Zoom out"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg></button>
            <button type="button" id="reset" aria-label="Reset view" title="Reset view">100%</button>
            <button type="button" id="plus" aria-label="Zoom in"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5v14"/></svg></button>
          </div>
        </footer>
      </dialog>`;

    const find = (selector) => root.querySelector(selector);
    const dialog = find("dialog");
    const stage = find(".stage");
    const model = find(".model");
    const scene = find(".scene");
    const shadow = find(".shadow");
    const views = [...root.querySelectorAll("[data-angle]")];
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const pointers = new Map();
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const delta = (angle) => (((angle % 360) + 540) % 360) - 180;
    let yaw = 27,
      tilt = -8,
      scale = 1,
      x = 0,
      y = 0,
      roll = 0;

    function paint(smooth = false) {
      const side = scene.offsetWidth * scale;
      const mx = Math.max(0, (side - stage.clientWidth) / 2 + 25);
      const my = Math.max(0, (side - stage.clientHeight) / 2 + 25);
      x = scale === 1 ? 0 : clamp(x, -mx, mx);
      y = scale === 1 ? 0 : clamp(y, -my, my);
      scene.style.transition =
        model.style.transition =
        shadow.style.transition =
          smooth && !reduced.matches ? "transform 400ms cubic-bezier(.22,.75,.25,1)" : "none";
      scene.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
      model.style.transform = `rotateZ(${roll}deg) rotateX(${tilt}deg) rotateY(${yaw}deg)`;
      shadow.style.transform = `scaleX(${Math.max(0.08, Math.abs(Math.cos((yaw * Math.PI) / 180)))})`;
      shadow.style.visibility = roll || scale > 1 ? "hidden" : "visible";
      for (const button of views) {
        button.setAttribute(
          "aria-pressed",
          String(Math.abs(delta(yaw - Number(button.dataset.angle))) < 1 && Math.abs(tilt) < 1)
        );
      }
      stage.classList.toggle("zoomed", scale > 1);
      find("#reset").textContent = Math.round(100 * scale) + "%";
      find("#minus").disabled = scale === 1;
      find("#plus").disabled = scale === 3;
    }

    function setView(angle = 27) {
      yaw += delta(angle - yaw);
      tilt = angle === 27 ? -8 : 0;
      roll = angle === 90 ? -90 : 0; // Read the spine horizontally.
      scale = 1;
      paint(true);
    }
    function zoom(factor, smooth = false) {
      const next = clamp(scale * factor, 1, 3);
      x *= next / scale;
      y *= next / scale;
      scale = next;
      paint(smooth);
    }
    function move(dx, dy, smooth = false) {
      if (scale > 1) {
        x += dx;
        y += dy;
      } else {
        roll = 0;
        yaw += dx;
        tilt = clamp(tilt - dy, -40, 40);
      }
      paint(smooth);
    }
    function distance() {
      const [a, b] = [...pointers.values()];
      return Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY));
    }
    stage.onpointerdown = (event) => {
      if (event.target.closest(".notice")) return;
      if (event.button !== 0 || pointers.size >= 2) return;
      stage.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, event);
    };
    stage.onpointermove = (event) => {
      const old = pointers.get(event.pointerId);
      if (!old) return;
      const before = pointers.size === 2 ? distance() : 0;
      pointers.set(event.pointerId, event);
      if (before) return zoom(distance() / before);
      const factor = scale > 1 ? 1 : 215 / scene.offsetWidth;
      move((event.clientX - old.clientX) * factor, (event.clientY - old.clientY) * factor);
    };
    stage.onlostpointercapture =
      stage.onpointerup =
      stage.onpointercancel =
        (event) => pointers.delete(event.pointerId);
    stage.addEventListener(
      "wheel",
      (event) => {
        if (event.ctrlKey || event.metaKey) return;
        event.preventDefault();
        zoom(Math.exp(clamp(-event.deltaY * 0.002, -0.32, 0.32)));
      },
      { passive: false }
    );
    for (const button of views) button.onclick = () => setView(Number(button.dataset.angle));
    find("#reset").onclick = () => setView();
    find("#minus").onclick = () => zoom(1 / 1.5, true);
    find("#plus").onclick = () => zoom(1.5, true);
    dialog.onkeydown = (event) => {
      if (event.metaKey || event.altKey || event.ctrlKey) return;
      const step = scale === 1 ? 15 : 42;
      switch (event.key) {
        case "ArrowLeft":
          move(-step, 0, true);
          break;
        case "ArrowRight":
          move(step, 0, true);
          break;
        case "ArrowUp":
          move(0, -step, true);
          break;
        case "ArrowDown":
          move(0, step, true);
          break;
        case "+":
        case "=":
          zoom(1.5, true);
          break;
        case "-":
          zoom(1 / 1.5, true);
          break;
        case "0":
          setView();
          break;
        default:
          return;
      }
      event.preventDefault();
      event.stopPropagation();
    };
    const panels = [...model.querySelectorAll("img")];
    const notice = find(".notice");
    const status = find("[role=status]");
    const retry = find("#retry");
    function updateLoading() {
      const failed = panels.some((img) => img.classList.contains("failed"));
      notice.hidden = panels.every((img) => img.classList.contains("ready"));
      retry.hidden = !failed;
      status.textContent = failed ? "Some artwork didn’t load." : "Loading cover…";
    }
    for (const img of panels) {
      img.onload = () => {
        img.previousElementSibling.hidden = true;
        img.classList.add("ready");
        updateLoading();
      };
      img.onerror = () => {
        img.classList.add("failed");
        updateLoading();
      };
    }
    retry.onclick = () => {
      stage.focus({ preventScroll: true });
      for (const img of panels) {
        if (!img.classList.contains("failed")) continue;
        img.classList.remove("failed");
        img.src = img.src;
      }
      updateLoading();
    };
    const html = document.documentElement;
    const overflow = html.style.overflow;
    html.style.overflow = "hidden";
    const close = () => dialog.close();
    const resize = new ResizeObserver(() => paint());
    document.body.append(shell);
    find("#close").onclick = close;
    dialog.onclick = (e) => {
      if (e.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      )
        close();
    };
    window.addEventListener("popstate", close);
    dialog.onclose = () => {
      resize.disconnect();
      window.removeEventListener("popstate", close);
      html.style.overflow = overflow;
      shell.remove();
      if (opener.isConnected) opener.focus({ preventScroll: true });
    };
    dialog.showModal();
    paint();
    resize.observe(scene);
  }

  document.querySelectorAll("[data-comic-preview][hidden]").forEach((button) => {
    button.hidden = false;
  });
  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-comic-preview]");
    if (button) preview(button);
  });
})();
