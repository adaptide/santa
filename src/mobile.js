// The game is rotated clockwise when the browser stays portrait.
export function localDelta(dx, dy, turned) {
  return turned ? [dy, -dx] : [dx, dy];
}
export function setupMobile(app, button, neutral, pause) {
  const portrait = matchMedia(
    "(orientation:portrait) and (max-width:600px), (orientation:portrait) and (pointer:coarse)",
  );
  function orient() {
    app.classList.toggle("turned", portrait.matches);
    neutral();
  }
  orient();
  portrait.addEventListener("change", orient);
  const stop = (e) => {
    if (e.cancelable) e.preventDefault();
  };
  for (const type of [
    "dblclick",
    "gesturestart",
    "gesturechange",
    "gestureend",
  ])
    app.addEventListener(type, stop, { passive: false });
  // Keep both taps for double jumps. Cancel only the browser's default action.
  document.getElementById("hud").addEventListener(
    "touchend",
    (e) => {
      if (e.target.closest("#jump,#pad,#look")) stop(e);
    },
    { passive: false },
  );
  const root = document.documentElement;
  const active = () =>
    document.fullscreenElement || document.webkitFullscreenElement;
  const standalone = () =>
    navigator.standalone || matchMedia("(display-mode: standalone)").matches;
  const hint = document.getElementById("fullHint");
  function sync() {
    const name = active() ? "Выйти из полного экрана" : "На весь экран";
    button.title = name;
    button.setAttribute("aria-label", name);
    button.setAttribute("aria-pressed", String(!!active()));
    button.querySelector("span").textContent = active() ? "Свернуть" : name;
    if (!active()) screen.orientation?.unlock?.();
  }
  document.addEventListener("fullscreenchange", sync);
  document.addEventListener("webkitfullscreenchange", sync);
  button.insertAdjacentHTML("beforeend", "<span></span>");
  button.querySelector("span").textContent = "На весь экран";
  if (standalone()) button.style.display = "none";
  async function enter() {
    const request = root.requestFullscreen || root.webkitRequestFullscreen;
    if (!request) return false;
    try {
      await request.call(root, { navigationUI: "hide" });
      try {
        await screen.orientation?.lock?.("landscape");
      } catch {}
      return true;
    } catch {
      return false;
    }
  }
  button.onclick = async () => {
    if (active()) {
      try {
        await (document.exitFullscreen || document.webkitExitFullscreen).call(
          document,
        );
      } catch {}
    } else if (!(await enter())) {
      pause();
      hint.hidden = false;
      document.getElementById("closeHint").focus();
    }
  };
  document.getElementById("closeHint").onclick = () => {
    hint.hidden = true;
  };
  return () => {
    if (!active() && !standalone() && matchMedia("(pointer:coarse)").matches)
      void enter();
  };
}
