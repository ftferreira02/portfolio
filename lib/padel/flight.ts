/**
 * The way from the home page's ball to the court, as one camera move. The ball is hit and the
 * view follows it up: the page drops away under the match's sky. The match loads while the ball
 * hangs there. Then both come down onto the court, and the ball lands where the first serve starts.
 *
 * It lives outside React because it spans two pages: the ball starts it, the match ends it.
 */
const UP_MS = 640;
const DOWN_MS = 950;
/** Come down anyway if the match never reports back; its own loading screen takes over. */
const GIVE_UP_MS = 10000;
const CAMERA_UP = "cubic-bezier(0.45, 0, 0.15, 1)";
const CAMERA_DOWN = "cubic-bezier(0.6, 0, 0.2, 1)";

type Spot = { x: number; y: number; size: number };
type Flight = { land: (spot: Spot | null) => void; landed: Promise<void> };
let current: Flight | null = null;

const page = () => [...document.querySelectorAll<HTMLElement>("body > header, body > main, body > footer")];
const at = ({ x, y, size }: Spot, full: number, turn: number) =>
  `translate(${x - full / 2}px, ${y - full / 2}px) scale(${size / full}) rotate(${turn}deg)`;

export function launch(ball: SVGSVGElement, open: () => void) {
  if (current) return;
  const from = ball.getBoundingClientRect(), full = from.width;
  const start = { x: from.left + full / 2, y: from.top + full / 2, size: full };
  const apex = { x: innerWidth / 2, y: innerHeight * 0.42, size: Math.min(full, 88) };

  const sky = document.createElement("div");
  sky.className = "flight-sky";
  sky.setAttribute("aria-hidden", "true");
  // One picture per row of hills, so each can drift at its own speed without the page's help.
  sky.innerHTML = '<svg viewBox="0 0 1200 220" preserveAspectRatio="none"><path d="M0 130 170 60 300 110 470 20 640 120 800 70 960 125 1090 55 1200 105V220H0Z"/></svg><svg viewBox="0 0 1200 220" preserveAspectRatio="none"><path d="M0 175 140 125 330 180 520 110 700 178 900 130 1040 175 1200 140V220H0Z"/></svg><p>Getting the court ready…</p>';
  const flyer = document.createElement("div");
  flyer.className = "flight-ball";
  flyer.setAttribute("aria-hidden", "true");
  flyer.style.width = flyer.style.height = `${full}px`;
  const float = document.createElement("div");
  const spin = document.createElement("div");
  // Its own clip id: the original's stops working once that page is hidden.
  spin.innerHTML = ball.outerHTML.replaceAll("hero-ball-clip", "flight-ball-clip");
  float.append(spin);
  flyer.append(float);
  document.body.append(sky, flyer);
  document.documentElement.classList.add("ball-flying");

  let finish = () => {};
  const landed = new Promise<void>((resolve) => { finish = resolve; });
  const hold = { fill: "both" as const };
  const moving: Animation[] = [];
  const move = (element: Element, frames: Keyframe[], options: KeyframeAnimationOptions) => {
    const animation = element.animate(frames, { ...hold, ...options });
    moving.push(animation);
    return animation;
  };
  const camera = (elements: Element[], a: string, b: string, options: KeyframeAnimationOptions) =>
    elements.map((element) => move(element, [{ transform: `translateY(${a})` }, { transform: `translateY(${b})` }], options));

  let over = false, landing = false;
  function end() {
    if (over) return;
    over = true;
    clearTimeout(giveUp);
    removeEventListener("popstate", end);
    moving.forEach((animation) => animation.cancel());
    sky.remove();
    flyer.remove();
    document.documentElement.classList.remove("ball-flying");
    current = null;
    finish();
  }

  const up = { duration: UP_MS, easing: CAMERA_UP };
  camera(page(), "0", "100vh", up);
  const rise = camera([sky], "-100%", "0", up)[0];
  // Squashed as it is struck, then up with the camera.
  move(flyer, [
    { transform: at(start, full, 0) },
    { transform: `${at(start, full, 0)} scale(1.14, 0.82)`, offset: 0.1 },
    { transform: at(apex, full, 0) },
  ], { duration: UP_MS, easing: "cubic-bezier(0.3, 0, 0.2, 1)" });
  void rise.finished.then(() => { if (!over) open(); }, () => {});
  // While it waits up there the ball floats and the hills slide past, so a slow download never looks stuck.
  const [far, near] = sky.querySelectorAll("svg");
  const drift = { delay: UP_MS, duration: 1500, easing: "ease-in-out", direction: "alternate" as const, iterations: Infinity };
  const floating = move(float, [{ transform: "none" }, { transform: `translateY(${full * 0.22}px)` }], drift);
  move(far, [{ transform: "none" }, { transform: "translateX(-1.5%)" }], { ...drift, duration: 9000 });
  move(near, [{ transform: "none" }, { transform: "translateX(-4%)" }], { ...drift, duration: 9000 });

  function land(spot: Spot | null) {
    if (over || landing) return;
    landing = true;
    // Two frames, so the court's first drawing is on screen before the view comes down to it.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (over) return;
      sky.classList.add("is-leaving");
      // Back to the middle of its float early in the fall, so it still lands exactly in his hand.
      const afloat = getComputedStyle(float).transform;
      floating.cancel();
      move(float, [{ transform: afloat }, { transform: "none" }], { duration: DOWN_MS * 0.6, easing: "ease-out" });
      const down = { duration: DOWN_MS, easing: CAMERA_DOWN };
      camera(page(), "100vh", "0", down);
      const fall = camera([sky], "0", "-100%", down)[0];
      if (spot) {
        // Sideways evenly, downwards faster and faster, then into his hand.
        const frames = Array.from({ length: 13 }, (_, i) => {
          const u = i / 12, mix = (a: number, b: number, v: number) => a + (b - a) * v;
          return { transform: at({ x: mix(apex.x, spot.x, u), y: mix(apex.y, spot.y, u * u), size: mix(apex.size, spot.size, 1 - (1 - u) ** 2) }, full, 0) };
        });
        move(flyer, frames, { duration: DOWN_MS });
      } else move(flyer, [{ opacity: 1 }, { opacity: 0 }], { duration: 250 });
      void fall.finished.then(end, () => {});
    }));
  }

  const giveUp = setTimeout(() => land(null), GIVE_UP_MS);
  addEventListener("popstate", end); // Back while in the air
  current = { land, landed };
}

/** Brings a ball in flight down: to its place on the court, or just out of sight without one. */
export const land = (spot: Spot | null) => current?.land(spot);
/** Settles once nothing is in the air. */
export const landed = () => current?.landed ?? Promise.resolve();
/** How far the page is held below its place while the ball is in the air. */
export const pageDrop = () => (current ? innerHeight : 0);
/** With the ball in the air, puts the new page at its top, out of sight behind the sky: the flight turns off Next's own scrolling. */
export const startAtTop = () => { if (current) scrollTo({ top: 0, behavior: "instant" }); };
