// Only the posters load before a reader requests a 3D view. Both covers
// are square. The model's proportions follow Volume 1's 612 pt print trim.
(() => {
  function preview(opener) {
    const volume = opener.dataset.comicPreview === "2" ? 2 : 1;
    const front =
      volume === 2 ? "/media/agile-v2-front.42920325.webp" : "/media/agile-v1-front.548b9854.webp";
    const back =
      volume === 2 ? "/media/agile-v2-back.e6daa60c.webp" : "/media/agile-v1-back.b4abd9a0.webp";
    // The ebook has no printed spine. Typeset one that stays sharp at any zoom.
    const spine =
      volume === 2
        ? `<div class="spine lettered"><b>Agile at Work</b><span>Amr Elharony</span><b>2</b></div>`
        : `<div aria-hidden="true" class="spine stub"></div>
         <img class="spine" src="/media/agile-v1-spine.f604f881.webp" alt="Spine of Agile at Work by Amr Elharony">`;
    const shell = document.createElement("div");
    const root = shell.attachShadow({ mode: "open" });
    root.innerHTML = `
      <style>
        :host { all: initial; }
        * { box-sizing: border-box }
        dialog {
          --ink:#102f35; --muted:#4c6566; --paper:#faf9f5; --line:#cfdbd7;
          --wash:#e6eeea; --light:#fffdf6; --deep:#dce8e5; --accent:#006b61;
          color-scheme: light; color:var(--ink); background:var(--paper);
          padding:0; border:0; border-radius:24px; overflow:hidden; margin:auto;
          font: 500 15px/1.4 Inter, system-ui, sans-serif; text-align:start;
          width:min(90vw,860px); height:min(92vh,900px); height:min(92dvh,900px);
          max-width:100vw; max-height:100dvh; box-shadow:0 24px 90px #081a2490;
        }
        dialog.dark {
          color-scheme: dark; --ink:#f7f4eb; --paper:#102329; --muted:#bed1ce;
          --line:#385258; --wash:#19353a; --light:#36585b; --deep:#183036; --accent:#80d7c6;
        }
        dialog::backdrop { background:#04171bd6 }
        dialog[open] { display:grid; grid-template-rows:auto minmax(0,1fr) auto }
        header, footer, .group, .zoom { display:flex; align-items:center }
        header, footer { justify-content:space-between; gap:10px; padding:15px 22px }
        header { border-bottom:1px solid var(--line) }
        header span { color:var(--accent); font-size:12px; font-weight:700; letter-spacing:.08em; text-transform:uppercase }
        h2 { margin:2px 0 0; font:normal 29px/1.1 Georgia,serif; letter-spacing:-.03em }
        button {
          font:inherit; font-weight:600; background:none; color:inherit; border:none;
          display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;
          height:44px; min-width:44px; border-radius:10px; cursor:pointer; touch-action:manipulation;
        }
        svg { width:21px; height:21px; stroke:currentColor; fill:none; stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round }
        .group { gap:2px; border-radius:14px; background:var(--wash); padding:4px }
        .group button { padding-inline:16px }
        #close,.zoom button { border:1px solid var(--line) }
        button:disabled { opacity:.42; cursor:default }
        @media (hover:hover) { button:not(:disabled):hover { background:var(--line) } }
        .group button[aria-pressed=true] { background:var(--accent); color:var(--paper) }
        :focus-visible { outline:3px solid var(--accent); outline-offset:1px }
        .zoom { gap:6px }
        #reset { font-size:14px; font-variant-numeric:tabular-nums; min-width:64px }
        .stage {
          container-type:size; display:grid; place-items:center; position:relative; overflow:hidden;
          background:radial-gradient(ellipse at 54% 42%,var(--light),var(--deep) 85%);
          touch-action:none; user-select:none; -webkit-user-select:none; cursor:grab;
        }
        .stage:focus-visible { outline-offset:-4px }
        .stage:active { cursor:grabbing }
        .stage.zoomed { cursor:move }
        .scene {
          position:relative; font-size:min(78cqw,73cqh); width:1em; height:1em;
          perspective:3.6em; pointer-events:none; margin-bottom: .06em;
        }
        .shadow {
          position:absolute; inset:100% 1% -5%; background:#02171970; border-radius:50%;
          filter:blur(.023em); transform-origin:center;
        }
        .model { position:absolute; inset:0; transform-style:preserve-3d }
        .model > * { position:absolute; display:block; backface-visibility:hidden }
        .cover {
          inset:0; width:100%; height:100%; background:#fff9ed;
          transform:translateZ(.02206em); border-radius:0 .004em .004em 0;
        }
        .back { transform:rotateY(180deg) translateZ(.02206em); border-radius:.004em 0 0 .004em }
        .spine,.pages { height:100%; width:.04412em; left:calc(50% - .02206em) }
        .spine { transform:rotateY(-90deg) translateZ(.5em); background:#12171e }
        .spine.lettered {
          display:flex; writing-mode:vertical-rl; align-items:center; justify-content:space-between;
          background:linear-gradient(90deg,#091426,#192b42 44%,#0b192e); color:#fff9ed;
          padding-block:0; padding-inline:.045em; white-space:nowrap; text-transform:uppercase;
        }
        .lettered b { font:900 .032em/1 "Arial Black",system-ui,sans-serif; letter-spacing:.04em }
        .lettered span { font:600 .021em/1 system-ui,sans-serif; letter-spacing:.1em }
        .lettered b:last-child { color:#ffd632 }
        .pages { transform:rotateY(90deg) translateZ(.5em) }
        .top,.bottom { width:100%; height:.04412em; top:calc(50% - .02206em) }
        .top { transform:rotateX(90deg) translateZ(.5em) }
        .bottom { transform:rotateX(-90deg) translateZ(.5em); filter:brightness(.8) }
        .pages,.top,.bottom {
          background:repeating-linear-gradient(var(--dir,0deg), #fffdf6 0px, #e7dfcb .8px,#fffbef 1.4px,#d4cbb5 2.4px);
          box-shadow:inset 0 0 .006em #28170866;
        }
        .pages { --dir:90deg }
        .finish {
          inset:0; transform:translateZ(.0224em); box-shadow:inset 0 0 0 .001em #60452425;
          background:linear-gradient(90deg,#090e1533, #fff9 .006em, #15191420 .019em,transparent .026em),
            linear-gradient(118deg,transparent 11%,#fff2 34%,transparent 46%);
        }
        .finish.reverse { transform:rotateY(180deg) translateZ(.0224em) scaleX(-1) }
        /* Show each sheet only after its entire image is ready. The two
           temporary panels rotate with the book on a slow connection. */
        .model img:not(.ready) { opacity:0 }
        .stub { background:linear-gradient(140deg,#fffaf0,#f2e6c9); color:#102f35 }
        .stub::before {
          content:"Agile at Work"; position:absolute; inset:0; display:grid; place-items:center;
          font:italic bold .095em Georgia,serif; letter-spacing:-.04em;
        }
        .stub.back::before { content:"Amr Elharony"; font-size:.074em }
        .stub::after { content:""; position:absolute; inset:58% 38% 40%; background:#eab334 }
        .spine.stub { background:#13181f }
        .spine.stub::before, .spine.stub::after { display:none }
        .model .stub[hidden] { display:none }
        .hint { position:absolute; bottom:10px; inset-inline:6px; font-size:13px; color:var(--muted); text-align:center; pointer-events:none }
        .zoomed .hint { display:none }
        footer { border-top:1px solid var(--line) }
        .notice {
          position:absolute; inset-inline:0; bottom:8%; margin:auto; width:fit-content;
          background:var(--paper); padding:7px 14px; border:1px solid var(--line);
          font-size:14px; border-radius:12px; text-align:center; box-shadow:0 2px 12px #07171b22;
        }
        #retry { color:var(--accent); text-decoration:underline }
        #retry[hidden] { display:none }
        @media (max-width:620px), (max-height:520px) {
          dialog { width:100vw; height:100vh; height:100dvh; border-radius:0; padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left) }
          header,footer { padding:12px 16px }
          h2 { font-size:25px }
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
          header span { font-size:10px }
          h2 { font-size:21px }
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
          <div><span>Vol. ${volume} · 3D preview</span><h2 id="name" aria-label="Agile at Work, Volume ${volume}">Agile at Work</h2></div>
          <button type="button" id="close" aria-label="Close 3D preview" autofocus>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M6 18L18 6"/></svg>
          </button>
        </header>
        <div class="stage" tabindex="0" role="group" aria-label="Rotate the book with arrow keys. Use plus and minus to zoom. Press 0 to reset.">
          <div class="scene">
            <div class="shadow"></div>
            <div class="model">
              <div class="pages"></div><div class="top"></div><div class="bottom"></div>
              <div aria-hidden="true" class="cover stub"></div>
              <img class="cover" src="${front}" fetchpriority="high" alt="${volume === 2 ? "Amr and the team meeting their new AI assistant" : "Amr and the team at the office in Cairo"}">
              ${spine}
              <div aria-hidden="true" class="cover back stub"></div>
              <img class="cover back" src="${back}" alt="${volume === 2 ? "A duck asleep at a desk above Cairo at sunset. 26 stories. One new colleague." : "Back cover with the story overview and author biography"}">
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
    dialog.classList.toggle("dark", html.dataset.amrTheme === "dark");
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
