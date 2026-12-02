function createDualControls({leftButton, rightButton, leftStick, rightStick, onReset}) {
  const selector = document.querySelector("#control-mode");
  const panel = document.createElement("div");
  panel.className = "touch-controls";
  panel.hidden = true;
  panel.setAttribute("role", "group");
  panel.setAttribute("aria-label", "触屏游戏操作");
  panel.innerHTML = `
    <div class="touch-side">
      <div class="touch-stick" aria-label="${leftStick}"><span class="touch-thumb"></span><span class="touch-label">${leftStick}</span></div>
      <button type="button" class="touch-action" aria-label="左侧 ${leftButton}">${leftButton}</button>
    </div>
    <div class="touch-side">
      <div class="touch-stick" aria-label="${rightStick}"><span class="touch-thumb"></span><span class="touch-label">${rightStick}</span></div>
      <button type="button" class="touch-action" aria-label="右侧 ${rightButton}">${rightButton}</button>
    </div>`;
  document.body.append(panel);

  const touchDevice = matchMedia("(pointer: coarse)");
  const directions = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "KeyA", "KeyD", "KeyW", "KeyS"];
  const actionKeys = [["KeyQ"], ["Slash", "NumpadDivide"]];
  const keys = new Set();
  const sticks = [...panel.querySelectorAll(".touch-stick")];
  const actionNodes = [...panel.querySelectorAll(".touch-action")];
  const axes = [[0, 0], [0, 0]];
  const actions = actionNodes.map(() => ({held: false, sampled: false, changes: []}));
  const releases = [];
  let source = "";
  let lastPadConnected = false;

  function setAction(side, down) {
    const action = actions[side];
    if (action.held === down) return;
    action.held = down;
    action.changes.push(down);
    actionNodes[side].classList.toggle("is-pressed", down);
  }

  function clear() {
    keys.clear();
    releases.forEach(release => release());
    sticks.forEach((_, side) => moveStick(side, 0, 0));
    actions.forEach((action, side) => {
      action.held = false;
      action.sampled = false;
      action.changes.length = 0;
      actionNodes[side].classList.remove("is-pressed");
    });
  }

  function resolveSource() {
    if (selector.value !== "auto") return selector.value;
    if (lastPadConnected) return "gamepad";
    return touchDevice.matches ? "touch" : "keyboard";
  }

  function updateSource() {
    const next = resolveSource();
    if (next === source) return;
    clear();
    source = next;
    document.body.dataset.inputSource = source;
    onReset();
  }

  function moveStick(side, x, y) {
    const limit = Math.max(1, Math.hypot(x, y));
    axes[side] = [x / limit, y / limit];
    const thumb = sticks[side].firstElementChild;
    thumb.style.setProperty("--stick-x", axes[side][0] * 100 + "%");
    thumb.style.setProperty("--stick-y", axes[side][1] * 100 + "%");
  }

  function trackPointer(node, move, finish) {
    let pointer = null;
    let origin = null;
    function release() {
      const active = pointer;
      pointer = null;
      if (active !== null && node.hasPointerCapture(active)) node.releasePointerCapture(active);
    }
    releases.push(release);
    node.addEventListener("pointerdown", event => {
      if (pointer !== null || event.button !== 0) return;
      event.preventDefault();
      pointer = event.pointerId;
      origin = {x: event.clientX, y: event.clientY, radius: Math.max(18, node.clientWidth * .35)};
      node.setPointerCapture(pointer);
      move(0, 0);
    });
    node.addEventListener("pointermove", event => {
      if (event.pointerId !== pointer) return;
      move((event.clientX - origin.x) / origin.radius, (event.clientY - origin.y) / origin.radius);
    });
    node.addEventListener("pointerup", event => {
      if (event.pointerId !== pointer) return;
      release();
      finish();
    });
    for (const type of ["pointercancel", "lostpointercapture"]) {
      node.addEventListener(type, event => {
        if (event.pointerId !== pointer) return;
        clear();
        onReset();
      });
    }
    node.addEventListener("contextmenu", event => event.preventDefault());
  }

  sticks.forEach((node, side) => trackPointer(node, (x, y) => moveStick(side, x, y), () => moveStick(side, 0, 0)));
  actionNodes.forEach((node, side) => trackPointer(node, () => setAction(side, true), () => setAction(side, false)));

  function updateKey(event, down) {
    const side = actionKeys.findIndex(codes => codes.includes(event.code));
    if (source !== "keyboard" || (side < 0 && !directions.includes(event.code))) return;
    if (down && (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
        event.target.closest?.("select, input, textarea, [contenteditable]"))) return;
    if (down) {
      event.preventDefault();
      keys.add(event.code);
    } else {
      keys.delete(event.code);
    }
    if (side >= 0) setAction(side, actionKeys[side].some(code => keys.has(code)));
  }

  window.addEventListener("keydown", event => updateKey(event, true));
  window.addEventListener("keyup", event => updateKey(event, false));
  window.addEventListener("blur", () => { clear(); onReset(); });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { clear(); onReset(); }
  });
  selector.addEventListener("change", updateSource);

  return {
    get source() { return source; },
    read(padConnected, playing) {
      lastPadConnected = padConnected;
      updateSource();
      const showTouch = source === "touch" && playing;
      if (showTouch === panel.hidden) {
        panel.hidden = !showTouch;
        document.body.classList.toggle("touch-active", showTouch);
        if (!showTouch) clear();
      }
      const direction = (negative, positive) => Number(keys.has(positive)) - Number(keys.has(negative));
      const left = source === "keyboard" ? [direction("ArrowLeft", "ArrowRight"), direction("ArrowUp", "ArrowDown")] : axes[0];
      const right = source === "keyboard" ? [direction("KeyA", "KeyD"), direction("KeyW", "KeyS")] : axes[1];
      // Play both edges of quick taps that begin and end between animation frames.
      const buttons = actions.map(action => {
        if (action.changes.length) action.sampled = action.changes.shift();
        return action.sampled;
      });
      return {axes: [left, right], buttons};
    }
  };
}
