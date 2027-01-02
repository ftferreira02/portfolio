import { sampleSegment } from "./path.js";
import * as THREE from "three";
import { buildArena, makeTrail, toonRamp, tuneToon } from "./arena.js";
import { choreography, tieBreak, commentary } from "./choreography";
import { shotDecisions, scoreAt } from "./decisions.js";
import { RIG, BUILD_WIDTH, LOOKS, EXPRESSIONS, attachCast } from "./cast.js";

const escapeText = (text) => String(text).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const linkMarkup = (links) => links.length ? `<div class="links">${links.map((link) => `<a href="${escapeText(link.href)}">${escapeText(link.label)}</a>`).join("")}</div>` : "";

/**
 * Mount the approved match scene. The returned cleanup releases WebGL, audio,
 * observers and listeners when React navigates away or remounts in development.
 * @param {HTMLElement} root
 * @param {Record<string, {title: string, body: string, links?: {href: string, label: string}[]}>} content
 * @param {{projectNames?: string[], bonus?: {title: string, body: string}[], autoServe?: boolean, serveAfter?: Promise<void>, resume?: boolean, cast?: object | null, onCourt?: (x: number, y: number, size: number) => void, onError: () => void}} options `bonus` captions the tie-break, one per shot; `autoServe` plays the first serve shortly after mounting, once `serveAfter` settles; `onCourt` is told where the ball is on the canvas, and how big, after the first frame; `resume` restores the rally saved when the visitor last left; `cast` is loadCast()'s modelled players (without it, the match uses its simpler built-in ones).
 */
export function mountMatch(root, content, {projectNames = [], bonus = [], autoServe, serveAfter = Promise.resolve(), resume, cast = null, onCourt, onError}) {
const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
const stackedCaption = window.matchMedia("(max-width: 600px)"); // matches the CSS breakpoint that moves the caption below the court
let motionOverride = null;
try {
  const saved = localStorage.getItem("padel:motion");
  if (saved === "full" || saved === "reduced") motionOverride = saved;
} catch { /* Browser storage is optional. */ }
let reducedMotion = motionOverride ? motionOverride === "reduced" : motionPreference.matches;
let disposed = false, frameId = 0;
let ballInFlight = false; // the home page's ball is still on its way here, so the court doesn't show its own yet
const eventsController = new AbortController();
const listen = (target, event, handler, options = {}) => target.addEventListener(event, handler, {...options, signal: eventsController.signal});
const RESUME_KEY = "padel:resume";
const CHAPTERS = ["Hello", "The route", "What I've built", "Match point"];
const SCORE = ["0", "15", "30", "40", "Game"];


// Court is 20 x 10 m, net at x = 10, glass at x = 0 and x = 20, side walls at y = 0 and y = 10.
// Francisco's pair (A) plays on the left.
const HOMES = [
  { A1: [2.6, 7.4], A2: [7.6, 2.8], B1: [17.4, 2.4], B2: [17.2, 7.6] },
  { A1: [2.6, 2.6], A2: [7.6, 7.2], B1: [17.2, 2.4], B2: [17.4, 7.6] },
];
// At the end the winners lift the trophy between them and the other pair applauds either side; a draw lines all four up around it.
const PODIUM = { win: { 1: [5, 4.3], 2: [5, 5.7] }, lose: { 1: [6.4, 2.6], 2: [6.4, 7.4] } };
function champions() {
  const score = scoreAt(beats, N);
  return score.a === score.b ? null : score.a > score.b ? "A" : "B";
}
const endPos = (name) => PODIUM[name[0] === (champions() ?? "A") ? "win" : "lose"][name[1]];

// Each kind of shot has its own pace, and how long the racket takes to reach the ball (c).
const SHOT = {
  serve: { ms: 1400, c: 0.2 }, drive: { ms: 950, c: 0.05 }, volley: { ms: 850, c: 0.05 }, chiquita: { ms: 1300, c: 0.05 },
  lob: { ms: 1900, c: 0.05 }, bandeja: { ms: 1550, c: 0.06 }, vibora: { ms: 1050, c: 0.06 }, bajada: { ms: 950, c: 0.06 },
  contra: { ms: 2300, c: 0.05 }, smash: { ms: 1000, c: 0.06 },
};

// One beat = one hit. `via` are bounces (z 0) and glass touches (z > 0) on the way to the next
// hitter, `win` is the whole path of a point-winning shot, `bend` curves a leg sideways (spin),
// `chase` sends a defender after a ball they won't reach.
const beats = choreography.map((beat) => {
  const copy = content[beat.contentKey];
  return { ...structuredClone(beat), ...copy, html: linkMarkup(copy.links ?? []) };
});
let N = beats.length;
const firstOfPoint = (k) => k === 0 || beats[k - 1].pt !== beats[k].pt;

function prepareBeat(b, k) {
  const pts = [{ p: b.at, z: b.z }];
  if (b.win) pts.push(...b.win);
  else pts.push(...(b.via || []), { p: beats[k + 1].at, z: beats[k + 1].z, peak: b.peak });
  let total = 0;
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i].p[0] - pts[i - 1].p[0], pts[i].p[1] - pts[i - 1].p[1]);
    cum.push(total);
  }
  b.path = { pts, cum, total };
  b.ms = (b.ms || SHOT[b.type].ms) * (b.win ? 1.7 : 1);
  b.misses = null; // worked out again for the new path
  return b;
}
beats.forEach(prepareBeat);

const lerp = (a, b, u) => a + (b - a) * u;
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const smooth = (u) => u * u * (3 - 2 * u);
const FLY = 0.72; // share of a winning segment spent on the winner itself

function ballAt(k, u) {
  const b = beats[k];
  let f = u, op = 1;
  if (b.win) {
    f = Math.min(u / FLY, 1);
    if (u >= FLY) {
      const next = beats[k + 1];
      if (!next) return { op: 0, x: 0, y: 0, z: 0 };
      return { x: next.at[0], y: next.at[1], z: next.z, op: clamp((u - 0.86) / 0.14), reset: true };
    }
    op = clamp((FLY - u) / 0.08);
  }
  const { pts, cum, total } = b.path;
  const d = f * total;
  let i = 1;
  while (i < pts.length - 1 && cum[i] < d) i++;
  const a = pts[i - 1], c = pts[i];
  const v = clamp((d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1));
  return sampleSegment(a, c, v, op);
}

const OVERHEAD = { bandeja: 1, vibora: 1, bajada: 1, smash: 1 };
const CONTACT_HEIGHT = { bandeja: 2.3, vibora: 2.1, bajada: 2.3, smash: 3.1 };
// Where the hitter stands: the ball on their racket side (or the other side for a backhand), a little in front.
function hitPos(k) {
  const b = beats[k], s = b.who[0] === "A" ? -1 : 1, f = (OVERHEAD[b.type] ? 0.5 : 1) * (b.type === "contra" ? -1 : 1);
  return [b.at[0] + s * 0.45 * f, b.at[1] + s * (OVERHEAD[b.type] ? 0.35 : 0.65) * (b.type === "contra" ? -1 : 1) * (b.bh ? -1 : 1)];
}
function target(name, k) {
  if (k >= N) return endPos(name);
  const b = beats[k];
  if (b.who === name) return hitPos(k);
  if (b.stand?.[name]) return b.stand[name]; // where the rally has taken them: up to the net or back together, or caught out of position
  let home = HOMES[b.pt % 2][name];
  if (name === "A1" && !firstOfPoint(k)) home = [6.4, home[1]]; // the server follows the serve to the net
  const nx = beats[k + 1];
  if (nx && nx.pt === b.pt && nx.who === name) {
    const h = hitPos(k + 1);
    return [lerp(home[0], h[0], 0.5), lerp(home[1], h[1], 0.5)];
  }
  return home;
}
function playerAt(name, k, u) {
  const a = target(name, k), c = target(name, k + 1), b = beats[k];
  if (b.win) {
    let p = a;
    const ch = b.chase && b.chase[name];
    if (ch) { const q = smooth(clamp(u / (FLY * 0.9))); p = [lerp(a[0], ch[0], q), lerp(a[1], ch[1], q)]; }
    const w = smooth(clamp((u - 0.5) / 0.45));
    return [lerp(p[0], c[0], w), lerp(p[1], c[1], w)];
  }
  const w = smooth(clamp((u - cOf(k) - 0.08) / (0.8 - cOf(k) - 0.08)));
  const route = b.run?.[name];
  return route ? along([a, ...route, c], w) : [lerp(a[0], c[0], w), lerp(a[1], c[1], w)];
}
// A point a share of the way along a polyline, so a run through the fence gap keeps an even pace.
function along(pts, w) {
  const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  let d = w * lens.reduce((x, y) => x + y, 0), i = 0;
  while (i < lens.length - 1 && d > lens[i]) d -= lens[i++];
  const v = clamp(d / (lens[i] || 1));
  return [lerp(pts[i][0], pts[i + 1][0], v), lerp(pts[i][1], pts[i + 1][1], v)];
}

const COND = getComputedStyle(root).getPropertyValue("--font-padel-display").trim() || '"Barlow Condensed", sans-serif';

// ---------- Renderer ----------
const $ = (id) => root.querySelector(`[data-match="${id}"]`);
const canvas = $("gl");
let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
} catch {
  throw new Error("WebGL is unavailable");
}
const V = (x, y, z = 0) => new THREE.Vector3(x - 10, z, y - 5); // court metres to world
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function canvasTex(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0f24);
const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 200);

// ---------- Cartoon materials: three flat tones, the shade leaning warm ----------
tuneToon();
const ramp = toonRamp();
const toon = (color, extra = {}) => new THREE.MeshToonMaterial({ color, gradientMap: ramp, ...extra });
const rimToon = (color, extra) => { const m = toon(color, extra); m.defines = { ...m.defines, RIM: "" }; return m; };
const ink = new THREE.MeshBasicMaterial({ color: 0x0b1020, side: THREE.BackSide });
function part(geo, mat, x, y, z, parent, line = 0.018) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.castShadow = true; parent.add(m);
  if (line) {
    geo.computeBoundingSphere();
    const o = new THREE.Mesh(geo, ink);
    o.scale.setScalar(1 + line / geo.boundingSphere.radius);
    m.add(o);
  }
  return m;
}

const ambient = new THREE.HemisphereLight(0xffffff, 0x4a5a8a, 1.5);
scene.add(ambient);
const sun = new THREE.DirectionalLight(0xffffff, 2.3);
sun.position.set(-7, 18, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 9, bottom: -9, near: 1, far: 45 });
sun.shadow.bias = -0.0005; sun.shadow.radius = 2;
scene.add(sun);

// Sand and wear on the turf, the same recipe as Padel Rush's tools/court_texture.py: sand
// gathers where feet go (behind the service lines and at the net), the turf mottles, and the
// floodlight's pool darkens toward the walls. Painted here rather than downloaded, because
// grain noise doesn't compress. Seeded, so every visit gets the same court.
async function turfOverlay(w, h, pause) {
  const seeded = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let r = Math.imul(seed ^ (seed >>> 15), 1 | seed); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r; return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
  const M = w / 20;
  const noise = (cell, seed) => { // smooth value noise with features about `cell` pixels wide, in -1..1
    const r = seeded(seed), gw = Math.ceil(w / cell) + 2, grid = Float32Array.from({ length: gw * (Math.ceil(h / cell) + 2) }, r);
    return (px, py) => {
      const fx = px / cell, fy = py / cell, ix = fx | 0, iy = fy | 0;
      const sx = (fx - ix) * (fx - ix) * (3 - 2 * (fx - ix)), sy = (fy - iy) * (fy - iy) * (3 - 2 * (fy - iy)), i = iy * gw + ix;
      const top = grid[i] + (grid[i + 1] - grid[i]) * sx, bottom = grid[i + gw] + (grid[i + gw + 1] - grid[i + gw]) * sx;
      return (top + (bottom - top) * sy) * 2 - 1;
    };
  };
  const patch = noise(0.6 * M, 3), broad = noise(1.4 * M, 11), fine = noise(0.35 * M, 12), rand = seeded(7);
  const band = (d, lo, hi) => Math.min(Math.max(d - lo, 0), 1) * Math.min(Math.max(hi - d, 0), 1);
  const out = new ImageData(w, h), px = out.data;
  for (let py = 0; py < h; py++) {
    if (py % 32 === 0 && await pause()) return null;
    const Y = (py + 0.5) / M, v = (Y / 10 - 0.5) * 2;
    const lanes = Math.min(0.55 + 0.45 * Math.exp(-((Y - 2.5) ** 2) / 3) + 0.45 * Math.exp(-((Y - 7.5) ** 2) / 3), 1);
    for (let x = 0; x < w; x++) {
      const X = (x + 0.5) / M, u = (X / 20 - 0.5) * 2;
      let wear = Math.min(band(Math.min(X, 20 - X), 0.6, 3.8) + band(Math.abs(X - 10), 1.2, 4.2) * 0.6, 1) * lanes;
      wear = Math.min(Math.max(wear * (0.65 + 0.35 * patch(x, py)), 0), 1);
      const speck = rand() < 0.035 + 0.16 * wear ? 0.35 + 0.65 * rand() : 0;
      const fibre = (rand() + rand() + rand() - 1.5) * 2, mottle = broad(x, py) * 0.6 + fine(x, py) * 0.4;
      const shade = Math.min(u * u * 0.7 + v * v * 0.5, 1) * 0.16;
      const light = wear * 0.24 + speck * 0.38 + Math.max(fibre, 0) * 0.025 + Math.max(mottle, 0) * 0.035;
      const dark = shade + Math.max(-fibre, 0) * 0.03 + Math.max(-mottle, 0) * 0.05;
      const o = (py * w + x) * 4, sand = light >= dark;
      px[o] = sand ? 233 : 0; px[o + 1] = sand ? 220 : 0; px[o + 2] = sand ? 186 : 0;
      px[o + 3] = Math.min(Math.abs(light - dark), 1) * 255;
    }
  }
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  c.getContext("2d").putImageData(out, 0, 0);
  return c;
}

// ---------- Arena ----------
const plane = (w, h, mat, y) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true; scene.add(m); return m; };
const landMat = new THREE.MeshBasicMaterial({ fog: false }); // the ground beyond the stands runs into the nearest hills
plane(200, 200, landMat, -0.04);
plane(26, 14.6, toon(0x17357f), -0.02); // darker than the court, so the playing area stands out
const drawFloor = (g, w, h, sand) => {
  const m = w / 20;
  g.fillStyle = "#2870dc"; g.fillRect(0, 0, w, h);
  g.fillStyle = "rgba(255,255,255,.035)";
  for (let i = 0; i < 20; i += 2) g.fillRect(i * m, 0, m, h); // mown stripes
  // The site's mountain mark, printed on the turf behind the far service line, facing the main camera.
  // Drawn solid on its own canvas first, so overlapping shapes don't show through each other.
  const mark = document.createElement("canvas"); mark.width = mark.height = 256;
  const c = mark.getContext("2d"); c.scale(8, 8);
  c.fillStyle = c.strokeStyle = "#fff"; c.lineJoin = c.lineCap = "round";
  const land = new Path2D("M4 19 11 8.5l3.6 4.8L19 6l9 13z"); c.lineWidth = 2; c.fill(land); c.stroke(land);
  c.lineWidth = 3.4; c.stroke(new Path2D("M2.5 26q3.4-3.6 6.75 0t6.75 0 6.75 0 6.75 0"));
  { // the far end only: on the near side close cameras cut it into odd shapes
    g.save(); g.translate(18.4 * m, h / 2); g.rotate(Math.PI / 2); g.globalAlpha = 0.3;
    g.drawImage(mark, -0.8 * m, -0.8 * m, 1.6 * m, 1.6 * m); g.restore();
  }
  if (sand) g.drawImage(sand, 0, 0);
  g.strokeStyle = "#fff"; g.lineWidth = 0.07 * m;
  // No outline: a padel court is marked by its walls. The centre line runs 20 cm past the service lines.
  g.beginPath();
  g.moveTo(3.05 * m, 0); g.lineTo(3.05 * m, h);
  g.moveTo(16.95 * m, 0); g.lineTo(16.95 * m, h);
  g.moveTo(2.85 * m, h / 2); g.lineTo(17.15 * m, h / 2);
  g.stroke();
};
const floorTex = canvasTex(2048, 1024, (g, w, h) => drawFloor(g, w, h, null));
const courtMat = toon(0xffffff, { map: floorTex });
plane(20, 10, courtMat, 0);
// The sand takes a few hundred milliseconds to paint, so the court shows first and the sand follows in thin
// slices, once the ball from the home page has landed: painted in one go, it froze the landing on slow computers.
const breathe = () => new Promise((done) => setTimeout(() => done(disposed), 4));
serveAfter.then(() => turfOverlay(floorTex.image.width, floorTex.image.height, breathe)).then((sand) => {
  if (disposed || !sand) return;
  const c = floorTex.image;
  drawFloor(c.getContext("2d"), c.width, c.height, sand);
  floorTex.needsUpdate = true;
  if (reducedMotion) render(performance.now()); // a still match only redraws when something changes
});

const frameMat = toon(0x232b52);
const glassTex = canvasTex(256, 256, (g) => {
  // Barely there: a cool tint, brighter at the top edge, with one soft diagonal reflection.
  const tint = g.createLinearGradient(0, 0, 0, 256);
  tint.addColorStop(0, "rgba(205,228,255,.20)"); tint.addColorStop(0.3, "rgba(190,220,255,.07)"); tint.addColorStop(1, "rgba(190,220,255,.05)");
  g.fillStyle = tint; g.fillRect(0, 0, 256, 256);
  const shine = g.createLinearGradient(40, 40, 190, 130);
  shine.addColorStop(0, "rgba(255,255,255,0)"); shine.addColorStop(0.5, "rgba(255,255,255,.11)"); shine.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = shine; g.fillRect(0, 0, 256, 256);
  g.fillStyle = "rgba(235,245,255,.55)"; g.fillRect(0, 0, 256, 2);
});
// The glass reflects the stands, the sky and, at night, the lamps. The shader works out what a ray
// off the pane would meet instead of rendering the arena twice, which would double the start-up.
const glassMat = new THREE.ShaderMaterial({
  uniforms: { map: { value: glassTex }, tint: { value: new THREE.Color() }, high: { value: new THREE.Color() }, low: { value: new THREE.Color() }, seat: { value: new THREE.Color() }, lamps: { value: 0 } },
  transparent: true, side: THREE.DoubleSide, depthWrite: false,
  vertexShader: `varying vec2 vUv; varying vec3 vAt, vN;
void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: `uniform sampler2D map; uniform vec3 tint, high, low, seat; uniform float lamps; varying vec2 vUv; varying vec3 vAt, vN;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.7, 78.2))) * 4375.5); }
void main() {
  vec4 pane = texture2D(map, vUv);
  vec3 v = normalize(vAt - cameraPosition), n = normalize(dot(vN, v) > 0.0 ? -vN : vN), r = reflect(v, n);
  // Where the ray meets the stands: a box around the court.
  vec2 wall = (sign(r.xz) * vec2(15.5, 9.8) - vAt.xz) / (abs(r.xz) + 1e-4) * sign(r.xz);
  bool side = wall.y < wall.x; vec3 hit = vAt + r * (side ? wall.y : wall.x);
  vec2 seats = vec2((side ? hit.x : hit.z) / 0.8, (hit.y - 1.2) / 0.8), cell = floor(seats);
  float fan = smoothstep(0.46, 0.2, length((fract(seats) - 0.5) * vec2(1.0, 0.8))) * step(0.12, hash(cell));
  vec3 stands = seat * mix(0.35, 0.7 + hash(cell + 3.0), fan * step(0.0, seats.y));
  vec3 seen = mix(stands, mix(low, high, smoothstep(0.1, 0.8, r.y)), smoothstep(4.3, 4.6, hit.y));
  float glow = 0.0;
  if (lamps > 0.0) for (int i = 0; i < 4; i++) {
    vec3 to = vec3(i < 2 ? -6.6 : 6.6, 6.1, i == 0 || i == 2 ? -4.9 : 4.9) - vAt;
    float d = length(cross(to, r)); if (dot(to, r) > 0.5) glow += exp(-d * d * 7.0) + 0.25 * exp(-d * 1.6);
  }
  // Glass mirrors little head-on and a lot at a glancing angle.
  float shine = clamp(0.07 + 0.6 * pow(1.0 - max(dot(-v, n), 0.0), 3.0) + glow * 0.4 * lamps, 0.0, 0.75);
  seen += glow * lamps;
  gl_FragColor = vec4(mix(pane.rgb * tint, seen, shine / max(shine + pane.a, 0.001)), shine + pane.a * (1.0 - shine));
  #include <colorspace_fragment>
}`,
});
const gridTex = (cells, alpha) => canvasTex(64, 64, (g) => {
  g.clearRect(0, 0, 64, 64);
  g.strokeStyle = `rgba(255,255,255,${alpha})`; g.lineWidth = 2.5;
  const s = 64 / cells;
  for (let i = 0; i <= cells; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, 64); g.moveTo(0, i * s); g.lineTo(64, i * s); g.stroke(); }
});
function panel(w, h, x, y0, z, rotY, fence) {
  let mat = glassMat;
  if (fence) {
    const tex = gridTex(3, 0.6);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(w * 1.5, h * 1.5);
    mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.3 });
  }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.position.set(x, y0 + h / 2, z); mesh.rotation.y = rotY;
  scene.add(mesh);
  return mesh;
}
const box = (w, h, d, x, y, z, mat = frameMat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); scene.add(m); return m; };
const nearWall = []; // the wall between the main camera and the court, hidden from that camera
for (const sx of [-1, 1]) {
  const wall = [];
  for (let z = -3.75; z <= 3.75; z += 2.5) wall.push(panel(2.5, 3, sx * 10, 0, z, Math.PI / 2));
  wall.push(panel(10, 1, sx * 10, 3, 0, Math.PI / 2, true));
  wall.push(box(0.07, 0.07, 10, sx * 10, 3, 0), box(0.07, 0.07, 10, sx * 10, 4, 0));
  for (let z = -5; z <= 5; z += 2.5) wall.push(box(0.07, 4, 0.07, sx * 10, 2, z));
  if (sx < 0) nearWall.push(...wall);
  for (const sz of [-1, 1]) {
    panel(2, 3, sx * 9, 0, sz * 5, 0); panel(2, 3, sx * 7, 0, sz * 5, 0);
    box(0.07, 3, 0.07, sx * 8, 1.5, sz * 5); box(0.07, 3, 0.07, sx * 6, 1.5, sz * 5);
  }
}
// The doors: open gaps either side of the net post, as on a real court, and the way out for a
// ball smashed over the side wall. choreography.js runs a player through one (DOOR_IN, DOOR_OUT).
const DOOR = 1.25; // metres from the net to the far edge of each door
for (const sz of [-1, 1]) {
  for (const [x0, x1] of [[-6, -DOOR], [DOOR, 6]]) panel(x1 - x0, 3, (x0 + x1) / 2, 0, sz * 5, 0, true);
  box(20, 0.07, 0.07, 0, 3, sz * 5);
  for (const x of [-3.6, -DOOR, 0, DOOR, 3.6]) box(0.07, 3, 0.07, x, 1.5, sz * 5);
}

// Boards along both sides, one on each stretch of fence between the doors and the glass.
const boardMats = [["FRANCISCO FERREIRA", "#ffffff"], ["FRONTEND DEVELOPER", "#ffd60a"]].map(([text, color]) => new THREE.MeshBasicMaterial({ map: canvasTex(1024, 134, (g, w, h) => {
  g.fillStyle = "#0b1230"; g.fillRect(0, 0, w, h);
  g.font = `800 98px ${COND}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = color;
  g.fillText(text, w / 2, h / 2 + 6);
}) }));
const boardGeo = new THREE.PlaneGeometry(4.3, 0.56);
for (const sz of [-1, 1]) for (const sx of [-1, 1]) {
  const board = new THREE.Mesh(boardGeo, boardMats[sx * sz > 0 ? 0 : 1]);
  board.position.set(sx * 3.65, 0.3, sz * 4.95); board.rotation.y = sz > 0 ? Math.PI : 0;
  scene.add(board);
}
const setArenaTime = buildArena({ scene, toon, canvasTex, font: COND });

const arenaMaterials = new Map();
scene.traverse((o) => { if (o.material?.isMeshToonMaterial) arenaMaterials.set(o.material, o.material.color.clone()); });

// Theme changes affect the arena only, including when animation is disabled.
const floodlights = new THREE.Group(); scene.add(floodlights);
for (const x of [-6.6, 6.6]) for (const z of [-4.8, 4.8]) {
  const light = new THREE.PointLight(0xd6e4ff, 62, 32, 2);
  light.position.set(x, 6, z); floodlights.add(light);
}
{ // Lamp light and shade on the court, painted in one layer: bright under the four lamps, dark in the corners and along the glass.
  const nightTex = canvasTex(512, 256, (g) => {
    const M = 25.6; // pixels per court metre
    const spread = (x, y, w, h, stops) => {
      g.save(); g.translate(x * M, y * M); g.scale(w * M, h * M);
      const gradient = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      for (const [at, color] of stops) gradient.addColorStop(at, color);
      g.fillStyle = gradient; g.fillRect(-1, -1, 2, 2); g.restore();
    };
    spread(10, 5, 13.75, 6.9, [[0.32, "rgba(4,7,30,0)"], [0.66, "rgba(4,7,30,.3)"], [1, "rgba(4,7,30,.8)"]]);
    for (const x of [5.4, 14.6]) for (const y of [2.1, 7.9]) spread(x, y, 4.5, 3.5, [[0, "rgba(190,220,255,.36)"], [0.45, "rgba(180,215,255,.14)"], [1, "rgba(180,215,255,0)"]]);
  });
  const layer = new THREE.Mesh(new THREE.PlaneGeometry(20, 10), new THREE.MeshBasicMaterial({ map: nightTex, transparent: true, depthWrite: false }));
  layer.rotation.x = -Math.PI / 2; layer.position.y = 0.012; layer.renderOrder = -1; floodlights.add(layer);
}
let started = false; // nothing is drawn until everything is on court: each early draw would hold up the opening
const colorPreference = matchMedia("(prefers-color-scheme: dark)");
function syncTheme() {
  const theme = document.documentElement.dataset.theme;
  const night = theme === "dark" || (theme !== "light" && colorPreference.matches);
  root.dataset.sceneTime = night ? "night" : "day";
  setArenaTime(night);
  arenaMaterials.forEach((color, mat) => mat.color.copy(color).multiplyScalar(night ? (mat === courtMat ? 0.42 : 0.26) : 1)); // the court is what the lamps are for
  landMat.color.set(night ? 0x11163a : 0x4a68a6);
  if (scene.userData.crowdMat) scene.userData.crowdMat.color.set(night ? 0x2f3658 : 0x7e7ea8);
  {
    const g = glassMat.uniforms;
    g.tint.value.set(night ? 0x7f9cd0 : 0xffffff); g.high.value.set(night ? 0x141a44 : 0x7fb2ea); g.low.value.set(night ? 0x474a8c : 0xffdfb0);
    g.seat.value.set(night ? 0x232b5c : 0x4a5a94); g.lamps.value = +night;
  }
  ambient.color.set(night ? 0xb8c6f2 : 0xc9d6ff); ambient.groundColor.set(night ? 0x1c2552 : 0x7d6f8c);
  ambient.intensity = night ? 0.75 : 1.15;
  sun.color.set(night ? 0xdfe8ff : 0xffd29a);
  sun.shadow.radius = night ? 1.5 : 2.5;
  sun.intensity = night ? 2.3 : 3.5;
  if (night) sun.position.set(-7, 11, 9); else sun.position.set(-9, 8.5, 12); // low, from the camera's side, so it lights the backs we see
  floodlights.visible = night;
  if (started) renderer.render(scene, camera);
}
const themeObserver = new MutationObserver(syncTheme);
themeObserver.observe(document.documentElement, {attributes: true, attributeFilter: ["data-theme"]});
listen(colorPreference, "change", syncTheme);
listen(window, "storage", (event) => {
  if (event.key === "theme") {
    if (event.newValue) document.documentElement.dataset.theme = event.newValue;
    else delete document.documentElement.dataset.theme;
    syncTheme();
  }
});
syncTheme();

// net
const netTex = gridTex(6, 0.9);
netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping; netTex.repeat.set(20, 2);
const net = new THREE.Mesh(new THREE.PlaneGeometry(10, 0.88), new THREE.MeshBasicMaterial({ map: netTex, color: 0x101835, transparent: true, side: THREE.DoubleSide, opacity: 0.75, depthWrite: false }));
net.position.set(0, 0.44, 0); net.rotation.y = Math.PI / 2;
scene.add(net);
box(0.07, 0.04, 10, 0, 0.86, 0, toon(0xffffff)).castShadow = true;
box(0.1, 0.98, 0.1, 0, 0.49, -5.06); box(0.1, 0.98, 0.1, 0, 0.49, 5.06);

// stands with a crowd on all four sides
const crowd = [];
let crowdMoving = true; // the first frame places the arms
const standMat = toon(0x1b2350), crowdMat = toon(0xffffff);
arenaMaterials.set(standMat, standMat.color.clone());
scene.userData.crowdMat = crowdMat;
const shirtCols = [0xe5484d, 0xffd60a, 0x4d8fe0, 0xffffff].map((c) => new THREE.Color(c)); // confetti
// Muted, mostly blues, so the players stay the brightest thing on screen. A few fans wear the home yellow.
const fanCols = [0x2c3f78, 0x35508f, 0x24336a, 0x5b77b0, 0x93a5c9, 0xc9d0de, 0xe2ddd2, 0xa79c92, 0x9c4f55, 0xc79f3c].map((c) => new THREE.Color(c));
const skinCols = [0xd8ab88, 0xbd8a66, 0x8f6245, 0x684532].map((c) => new THREE.Color(c));
const hairCols = [0x1d140e, 0x2a1c12, 0x141414, 0x5a3a22, 0x7a5230, 0xb89658, 0x8a8a8f, 0xc9a02a].map((c) => new THREE.Color(c));
// Shoulders wider than the waist, so a fan reads as a person, not a pill.
const seatGeo = new THREE.LatheGeometry([[0, -0.36], [0.2, -0.36], [0.22, -0.1], [0.265, 0.1], [0.235, 0.2], [0.1, 0.27], [0, 0.28]].map(([x, y]) => new THREE.Vector2(x, y)), 12);
const faceGeo = new THREE.SphereGeometry(0.17, 12, 9), chairGeo = new THREE.BoxGeometry(0.56, 0.5, 0.07);
const chairMat = toon(0x1f3a86), wallMat = toon(0x16224f), trimMat = toon(0x7f9bd8);
for (const m of [chairMat, wallMat, trimMat]) arenaMaterials.set(m, m.color.clone());
const armScale0 = new THREE.Vector3(0, 0, 0);
function stand(cx, cz, len, alongX, dir) {
  // The wall in front of the first row, with a thin pale line along its top.
  const fx0 = cx - (alongX ? 0 : dir * 0.68), fz0 = cz - (alongX ? dir * 0.68 : 0);
  box(alongX ? len : 0.12, 1.15, alongX ? 0.12 : len, fx0, 0.575, fz0, wallMat);
  box(alongX ? len : 0.14, 0.03, alongX ? 0.14 : len, fx0, 1.165, fz0, trimMat);
  // Hair covers the top and back of the head; every fan in a stand faces the court.
  const hairGeo = new THREE.SphereGeometry(0.187, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52);
  if (alongX) hairGeo.rotateX(dir * 0.5); else hairGeo.rotateZ(-dir * 0.5);
  hairGeo.translate(0, 0.015, 0);
  for (let i = 0; i < 5; i++) {
    const depth = 1.15, h = 0.7 + i * 0.7;
    const tx = cx + (alongX ? 0 : dir * i * depth), tz = cz + (alongX ? dir * i * depth : 0);
    const tier = box(alongX ? len : depth, h, alongX ? depth : len, tx, h / 2, tz, standMat);
    tier.receiveShadow = true;
    const n = Math.floor(len / 0.72), g = new THREE.Group(), m = new THREE.Matrix4();
    const seats = [];
    const arms = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.062, 0.46, 3, 6), crowdMat, n * 2);
    const bodies = new THREE.InstancedMesh(seatGeo, crowdMat, n), heads = new THREE.InstancedMesh(faceGeo, crowdMat, n);
    const hair = new THREE.InstancedMesh(hairGeo, crowdMat, n), chairs = new THREE.InstancedMesh(chairGeo, chairMat, n);
    hair.instanceMatrix = heads.instanceMatrix; // moves with the head
    for (let j = 0; j < n; j++) {
      const a = ((j + 0.5) / n) * len - len / 2 + rand(-0.08, 0.08), s = j % 9 === 8 ? 0 : Math.random() < 0.1 ? 0 : rand(0.92, 1.1); // every ninth place is an aisle
      const px = tx + (alongX ? a : 0), pz = tz + (alongX ? 0 : a);
      seats.push({px, pz, h, s, alongX, reach: rand(0.2, 0.8), up: rand(0.95, 1.18), phase: (Math.atan2(pz, px) + Math.PI) / (2 * Math.PI)});
      m.makeScale(s, s, s).setPosition(px, h + 0.36 * s, pz); bodies.setMatrixAt(j, m); bodies.setColorAt(j, pick(fanCols));
      m.makeScale(s, s, s).setPosition(px, h + 0.9 * s, pz); heads.setMatrixAt(j, m); const skin = pick(skinCols); heads.setColorAt(j, skin); arms.setColorAt(j * 2, skin); arms.setColorAt(j * 2 + 1, skin); hair.setColorAt(j, pick(hairCols));
      m.makeRotationY(alongX ? 0 : Math.PI / 2); if (j % 9 === 8) m.scale(armScale0);
      chairs.setMatrixAt(j, m.setPosition(px + (alongX ? 0 : dir * 0.34), h + 0.3, pz + (alongX ? dir * 0.34 : 0)));
    }
    bodies.frustumCulled = heads.frustumCulled = false;
    arms.frustumCulled = hair.frustumCulled = chairs.frustumCulled = false; g.add(chairs, bodies, heads, hair, arms); scene.add(g);
    crowd.push({ g, bodies, heads, arms, seats });
  }
}
stand(0, 7.9, 30, true, 1); stand(0, -7.9, 30, true, -1); stand(13.9, 0, 14, false, 1); stand(-13.9, 0, 14, false, -1);
syncTheme(); // the stands' materials joined the theme after its first pass

// Fixed, similarly sized cards attached to occupied seats, never inside the court.
const placards = [];
projectNames.forEach((name, i) => {
  for (const side of [-1, 1]) {
    const row = crowd[side === 1 ? 3 : 8];
    const seat = row.seats[6 + i * 7];
    if (!seat) continue;
    seat.s = 1; seat.holdsSign = true;
    const sign = new THREE.Group();
    const card = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 0.6), new THREE.MeshBasicMaterial({side: THREE.DoubleSide, map: canvasTex(512, 180, (g,w,h) => {
      g.fillStyle = ["#fff8e9", "#ffd60a", "#ff594e"][i % 3]; g.fillRect(0,0,w,h);
      g.fillStyle = "#101835"; g.font = `800 70px ${COND}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(name,w/2,h/2,w-32);
    })}));
    card.position.y = 0.55; sign.add(card);
    const stick = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.9, 0.045), toon(0xcaa778)); sign.add(stick);
    sign.position.set(seat.px, seat.h + 1.25, seat.pz);
    sign.rotation.set(0, side > 0 ? Math.PI : 0, (i % 3 - 1) * 0.09);
    scene.add(sign); placards.push({sign, seat});
  }
});
const trophy = new THREE.Group(); scene.add(trophy); trophy.position.set(-5.05, 0, 0); trophy.rotation.y = Math.PI / 2;
// Origin at the handles, where the hands are. A band of light runs over the gold.
const goldShine = { value: -2 };
const gold = rimToon(0xffc91f);
gold.onBeforeCompile = (shader) => {
  shader.uniforms.shine = goldShine;
  shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vCup;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvCup = (modelMatrix * vec4(position, 1.0)).xyz;");
  shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform float shine; varying vec3 vCup;")
    .replace("#include <opaque_fragment>", "outgoingLight += vec3(1.0, 0.9, 0.6) * 0.55 * smoothstep(0.13, 0.09, abs(vCup.z + vCup.y * 0.35 - shine));\n#include <opaque_fragment>");
};
const plinth = toon(0x14204d);
const lathe = (points) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 32);
part(lathe([[0, -0.3], [0.13, -0.29], [0.3, -0.12], [0.4, 0.12], [0.45, 0.42], [0.48, 0.44], [0.48, 0.49], [0.43, 0.49], [0.39, 0.2], [0, 0.1]]), gold, 0, 0, 0, trophy);
part(lathe([[0, -0.66], [0.2, -0.66], [0.17, -0.6], [0.07, -0.54], [0.06, -0.46], [0.11, -0.42], [0.06, -0.38], [0.08, -0.28], [0, -0.28]]), gold, 0, 0, 0, trophy);
part(lathe([[0, -0.86], [0.3, -0.86], [0.3, -0.76], [0.24, -0.76], [0.24, -0.66], [0, -0.66]]), plinth, 0, 0, 0, trophy);
for (const side of [-1, 1]) part(new THREE.TorusGeometry(0.17, 0.04, 10, 24), gold, side * 0.5, 0.16, 0, trophy);
const confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.09, 0.18), new THREE.MeshBasicMaterial({color: 0xffffff, side: THREE.DoubleSide}), 90);
const confettiSeeds = Array.from({length: 90}, () => [rand(-3, 3), rand(0, 5), rand(-3, 3)]);
confettiSeeds.forEach((_, i) => confetti.setColorAt(i, shirtCols[i % shirtCols.length]));
confetti.frustumCulled = false; scene.add(confetti);
const instanceMatrix = new THREE.Matrix4(), armScale = new THREE.Vector3();
const TROPHY_Y = 1.78;
let ceremonyStart = null, ceremonyAge = 0;

// Two-bone limbs solve in their parent's coordinates. The pole gives knees and
// elbows a consistent bend direction, including while the player turns around.
function makeLimb(parent, material, upperLength, lowerLength, radius) {
  const upper = new THREE.Group(), lower = new THREE.Group();
  parent.add(upper, lower);
  part(new THREE.CapsuleGeometry(radius, upperLength - radius * 2, 4, 10), material, 0, upperLength / 2, 0, upper);
  part(new THREE.SphereGeometry(radius, 12, 10), material, 0, 0, 0, lower, 0.02);
  part(new THREE.CapsuleGeometry(radius * 0.85, lowerLength - radius * 1.7, 4, 10), material, 0, lowerLength / 2, 0, lower);
  return { upper, lower, upperLength, lowerLength };
}
const limbAxis = new THREE.Vector3(0, 1, 0);
const limbDir = new THREE.Vector3(), limbBend = new THREE.Vector3();
const limbJoint = new THREE.Vector3(), limbEnd = new THREE.Vector3(), limbSegment = new THREE.Vector3();
function solveLimb(limb, start, target, pole) {
  const { upper, lower, upperLength: a, lowerLength: b } = limb;
  limbDir.subVectors(target, start);
  const distance = THREE.MathUtils.clamp(limbDir.length(), Math.abs(a - b) + 0.001, a + b - 0.001);
  limbDir.normalize();
  limbEnd.copy(start).addScaledVector(limbDir, distance);
  limbBend.copy(pole).addScaledVector(limbDir, -pole.dot(limbDir)).normalize();
  const along = (a * a - b * b + distance * distance) / (2 * distance);
  limbJoint.copy(start).addScaledVector(limbDir, along).addScaledVector(limbBend, Math.sqrt(Math.max(0, a * a - along * along)));
  upper.position.copy(start);
  limbRotation(upper.quaternion, limbSegment.subVectors(limbJoint, start).normalize(), limbBend);
  lower.position.copy(limbJoint);
  limbRotation(lower.quaternion, limbSegment.subVectors(limbEnd, limbJoint).normalize(), limbBend);
  return limbEnd;
}
// A limb's rotation: its length along `dir`, its knee or elbow side facing `bend` (Padel
// Rush's _along). The shortest turn from straight up spins a downward-pointing leg about
// itself, which a skinned body shows as a twisting thigh.
const alongX = new THREE.Vector3(), alongZ = new THREE.Vector3(), alongM = new THREE.Matrix4();
function limbRotation(q, dir, bend) {
  alongX.copy(bend).addScaledVector(dir, -bend.dot(dir));
  if (alongX.lengthSq() < 1e-6) return q.setFromUnitVectors(limbAxis, dir);
  alongX.normalize();
  return q.setFromRotationMatrix(alongM.makeBasis(alongX, dir, alongZ.crossVectors(alongX, dir)));
}

// ---------- Players: chunky cartoon proportions, matching team kits ----------
function makePlayer(name, i) {
  const mine = name === "A1", teamA = name[0] === "A";
  const shirt = toon(teamA ? 0xffd60a : 0xff4438), shorts = toon(teamA ? 0x14204d : 0xffffff);
  const skin = toon([0xe9b48c, 0xc98f68, 0xf0c39f, 0x9c6a48][i]), hair = toon([0x2a1c12, 0x141414, 0x6b4423, 0x1a1a1a][i]);
  const white = toon(0xffffff), dark = toon(0x161d3d), eye = new THREE.MeshBasicMaterial({ color: 0x0b1020 });
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body); root.scale.setScalar(1.2);
  const torso = new THREE.Group(); torso.position.y = 0.62; body.add(torso);
  part(new THREE.CapsuleGeometry(0.23, 0.26, 6, 16), shirt, 0, 0.36, 0, torso).scale.set(0.82, 1, 1.12);
  part(new THREE.CylinderGeometry(0.21, 0.23, 0.2, 16), shorts, 0, 0.06, 0, torso).scale.set(0.84, 1, 1.12);
  part(new THREE.SphereGeometry(0.235, 22, 18), skin, 0.01, 0.9, 0, torso);
  part(new THREE.SphereGeometry(0.248, 22, 18, 0, Math.PI * 2, 0, Math.PI * 0.5), hair, -0.02, 0.92, 0, torso, 0).rotation.z = 0.25;
  if (mine) part(new THREE.TorusGeometry(0.238, 0.028, 8, 28), white, 0, 0.97, 0, torso, 0).rotation.set(Math.PI / 2, 0.12, 0);
  for (const s of [-1, 1]) part(new THREE.SphereGeometry(0.034, 10, 8), eye, 0.215, 0.91, s * 0.085, torso, 0).scale.set(0.6, 1.25, 1);
  const legs = [-1, 1].map((side) => {
    const limb = makeLimb(body, skin, 0.28, 0.29, 0.085);
    const shoe = part(new THREE.SphereGeometry(0.115, 14, 10), white, 0, 0, 0, body);
    shoe.scale.set(1.6, 0.72, 1);
    return { ...limb, shoe, side };
  });
  // Free arm uses the same two-bone rig. Targets stay in front of the shirt,
  // and the elbow bends outwards instead of sweeping through the torso.
  const off = makeLimb(torso, skin, 0.24, 0.23, 0.06);
  const offHand = part(new THREE.SphereGeometry(0.08, 12, 10), skin, 0, 0, 0, torso);
  // racket arm with a shoulder, an elbow and a wrist; it points straight up when unrotated
  const arm = new THREE.Group(); arm.position.set(0, 0.52, 0.27); torso.add(arm);
  part(new THREE.CapsuleGeometry(0.062, 0.14, 4, 8), skin, 0, 0.12, 0, arm);
  const fore = new THREE.Group(); fore.position.y = 0.24; arm.add(fore);
  part(new THREE.SphereGeometry(0.066, 10, 8), skin, 0, 0, 0, fore, 0.02);
  part(new THREE.CapsuleGeometry(0.056, 0.12, 4, 8), skin, 0, 0.11, 0, fore);
  const wrist = new THREE.Group(); wrist.position.y = 0.22; fore.add(wrist);
  part(new THREE.SphereGeometry(0.085, 12, 10), skin, 0, 0, 0, wrist);
  part(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 8), dark, 0, 0.13, 0, wrist, 0.015);
  const face = part(new THREE.CylinderGeometry(0.185, 0.185, 0.055, 28), teamA ? dark : toon(0x2a2a2a), 0, 0.42, 0, wrist, 0.03);
  face.rotation.x = Math.PI / 2; face.scale.set(1, 1, 1.25);
  part(new THREE.CylinderGeometry(0.12, 0.12, 0.06, 24), teamA ? toon(0xffd60a) : toon(0xff4438), 0, 0.42, 0, wrist, 0).rotation.x = Math.PI / 2;
  if (mine) addNameTag(root); else if (name === "A2") addNameTag(root, "YOU", "#ffffff");
  root.rotation.y = teamA ? 0 : Math.PI;
  scene.add(root);
  return { root, body, torso, arm, fore, wrist, off, offHand, yaw: teamA ? 0 : Math.PI, legs, last: null, walk: 0, stride: 0, seed: i * 1.7, rig: CLASSIC_RIG };
}
// Joint positions (torso space for the shoulders, body space for the hips) and limb lengths the poses read.
const CLASSIC_RIG = { hip: 0.62, hipW: 0.115, footY: 0.09, shoulder: new THREE.Vector3(0, 0.52, 0.27), upper: 0.24, fore: 0.22, offReach: 0.445 };

// The modelled cast (cast.js): bare rig nodes at the game's proportions, the skinned body and props on them.
const SHIRTS = { A1: ["FERREIRA", "7"], A2: ["YOU", "10"], B1: ["", "11"], B2: ["", "4"] };
function makeCastPlayer(name, i) {
  const teamA = name[0] === "A", look = LOOKS[name];
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body); root.scale.setScalar(RIG.scale);
  const torso = new THREE.Group(); torso.position.y = RIG.hip; body.add(torso);
  const node = (parent) => { const g = new THREE.Group(); parent.add(g); return g; };
  const bare = (parent, upperLength, lowerLength) => ({ upper: node(parent), lower: node(parent), upperLength, lowerLength });
  const legs = [-1, 1].map((side) => ({ ...bare(body, RIG.thigh, RIG.shin), shoe: node(body), side }));
  const off = bare(torso, RIG.offUpper, RIG.offFore), offHand = node(torso);
  const width = BUILD_WIDTH[look.build] ?? 1;
  const shoulder = new THREE.Vector3(RIG.shoulder[0], RIG.shoulder[1], RIG.shoulder[2] * width);
  const arm = node(torso); arm.position.copy(shoulder);
  const fore = node(arm); fore.position.y = RIG.upper;
  const wrist = node(fore); wrist.position.y = RIG.fore;
  const p = { root, body, torso, arm, fore, wrist, off, offHand, yaw: teamA ? 0 : Math.PI, legs, last: null, walk: 0, stride: 0, seed: i * 1.7,
    rig: { hip: RIG.hip, hipW: RIG.hipW, footY: RIG.footY, shoulder, upper: RIG.upper, fore: RIG.fore, offReach: 0.95 * (RIG.offUpper + RIG.offFore) } };
  Object.assign(p, attachCast(cast, p, look, { team: name[0], toon: rimToon }));
  if (name === "A1") addNameTag(root); else if (name === "A2") addNameTag(root, "YOU", "#ffffff");
  // Name and number on the back, on a patch curved like the shirt.
  const [shirtName, number] = SHIRTS[name];
  const print = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.29, 16, 1, true, Math.PI * 1.5 - 0.85, 1.7), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: canvasTex(256, 256, (g) => {
    g.fillStyle = teamA ? "#14204d" : "#ffffff"; g.textAlign = "center"; g.textBaseline = "middle";
    g.font = `800 62px ${COND}`; g.fillText(shirtName, 128, 40, 250);
    g.font = `800 176px ${COND}`; g.fillText(number, 128, 162);
  }) }));
  print.position.set(0.001, 0.29, 0); print.scale.z = width; torso.add(print);
  root.rotation.y = p.yaw;
  scene.add(root);
  return p;
}
const contactTex = canvasTex(64, 64, (g) => {
  const grad = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  grad.addColorStop(0, "rgba(6,14,48,.5)"); grad.addColorStop(0.6, "rgba(6,14,48,.2)"); grad.addColorStop(1, "rgba(6,14,48,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
});
const contactMat = new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false });
const players = {};
// Ferreira's broadcast name tag; render() hides it while he swings and when the camera is close.
function addNameTag(root, text = "FERREIRA", color = "#ffd60a") {
  const tex = canvasTex(256, 96, (g) => {
    const half = text.length > 4 ? 100 : 48;
    g.fillStyle = color; g.fillRect(128 - half, 6, half * 2, 50);
    g.beginPath(); g.moveTo(112, 55); g.lineTo(144, 55); g.lineTo(128, 82); g.fill();
    g.font = `800 40px ${COND}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#0b1020";
    g.fillText(text, 128, 33);
  });
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  label.scale.set(1.2, 0.45, 1); label.position.y = 2.1 * 1.2 / root.scale.y; // the same height whatever the player's scale
  root.add(label); root.userData.label = label;
}
const NAMES = ["A1", "A2", "B1", "B2"];
try {
  if (cast) NAMES.forEach((name, i) => { players[name] = makeCastPlayer(name, i); });
} catch (error) {
  // A model that doesn't fit shouldn't cost the match: fall back to the built-in players.
  console.error("padel: modelled players unavailable", error);
  for (const name of NAMES) if (players[name]) { scene.remove(players[name].root); delete players[name]; }
}
if (!players.A1) NAMES.forEach((name, i) => { players[name] = makePlayer(name, i); });

// Soft shade under each player, so they stand on the court rather than float over it.
for (const name of NAMES) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), contactMat);
  m.rotation.x = -Math.PI / 2; m.position.y = 0.012 / players[name].root.scale.y; m.scale.setScalar(1 / players[name].root.scale.y);
  players[name].root.add(m);
}

// ---------- Ball and effects ----------
const glowTex = canvasTex(64, 64, (g) => {
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)"); grad.addColorStop(0.35, "rgba(255,255,255,.45)"); grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
});
const glowSprite = (color) => new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));

const ball = new THREE.Mesh(new THREE.SphereGeometry(0.085, 22, 16), new THREE.MeshStandardMaterial({ color: 0xe6f545, emissive: 0xc8dc20, emissiveIntensity: 1.4, transparent: true }));
ball.castShadow = true;
scene.add(ball);
const halo = glowSprite(0xdff23f); halo.scale.setScalar(0.7); scene.add(halo);

const GHOSTS = 16;
const drawTrail = makeTrail(scene, GHOSTS, 0xf4ff9c);
let trailPts = [];

const flash = glowSprite(0xffffff); scene.add(flash);
const shock = new THREE.Mesh(new THREE.RingGeometry(0.95, 1, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
scene.add(shock);
// The hit's mark: a thin ring and uneven speed lines, facing the camera. Holds for two frames,
// then shoots outward and is gone.
const RING_HOLD = 0.033, RING_TIME = 0.24;
const ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
  uniforms: { t: { value: 1 } },
  transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
  vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `uniform float t; varying vec2 vUv;
float hash(float n) { return fract(sin(n * 91.7) * 437.5); }
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p), aa = fwidth(r) * 1.2, go = 1.0 - pow(1.0 - t, 3.0);
  float ringD = abs(r - mix(0.2, 0.5, go)) - mix(0.045, 0.004, go);
  float a = atan(p.y, p.x) / 6.2831853 * 9.0 + 0.3, id = floor(a), h = hash(id);
  float across = abs(fract(a) - 0.5 + (h - 0.5) * 0.4) * 6.2831853 / 9.0 * r;
  float from = mix(0.3, 0.62, go), to = from + mix(0.16, 0.34, h) * (1.0 - 0.6 * go);
  float u = clamp((r - from) / (to - from), 0.0, 1.0);
  float lineD = max(across - 0.034 * (1.0 - u) * (1.0 - 0.5 * go), max(from - r, r - to));
  float shape = 1.0 - smoothstep(-aa, aa, min(ringD, lineD));
  if (shape < 0.01) discard;
  gl_FragColor = vec4(mix(vec3(1.0), vec3(1.0, 0.95, 0.55), go), shape * (1.0 - smoothstep(0.45, 1.0, t)));
  #include <colorspace_fragment>
}`,
}));
ring.renderOrder = 10; ring.visible = false;
scene.add(ring);
const dust = new THREE.Mesh(new THREE.RingGeometry(0.7, 1, 40), new THREE.MeshBasicMaterial({ color: 0xf4ead0, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
dust.rotation.x = -Math.PI / 2;
scene.add(dust);

const sparks = Array.from({ length: 40 }, () => { const s = glowSprite(0xffffff); scene.add(s); return { s, v: new THREE.Vector3(), life: 0, max: 1, size: 0.1 }; });
function burst(pos, n, speed, dir, color, up = 0.5) {
  let made = 0;
  for (const p of sparks) {
    if (p.life > 0) continue;
    p.s.position.copy(pos); p.s.material.color.set(color);
    p.v.set(dir.x + rand(-0.8, 0.8), dir.y + rand(-0.3, 0.9) + up, dir.z + rand(-0.8, 0.8)).normalize().multiplyScalar(speed * rand(0.35, 1));
    p.max = p.life = rand(0.25, 0.6); p.size = rand(0.07, 0.2);
    if (++made >= n) break;
  }
}

const fx = { shake: 0, kick: 0, t0: -1e9, flashT: -1e9, flashS: 1, dustT: -1e9, freeze: 0 };
const punch = $("punch");

// ---------- Sound, synthesised so there is nothing to download ----------
let ac = null, muted = true, noise = null;
function audio() {
  if (muted || disposed) return null;
  try {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      noise = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === "suspended") ac.resume();
  } catch { ac = null; }
  return ac;
}
function tone(f0, f1, dur, vol, type = "sine") {
  const a = audio(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain(), n = a.currentTime;
  o.type = type; o.frequency.setValueAtTime(f0, n); o.frequency.exponentialRampToValueAtTime(f1, n + dur);
  g.gain.setValueAtTime(vol, n); g.gain.exponentialRampToValueAtTime(0.001, n + dur);
  o.connect(g).connect(a.destination); o.start(n); o.stop(n + dur + 0.02);
}
function hiss(freq, q, dur, vol, type = "bandpass", delay = 0) {
  const a = audio(); if (!a) return;
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), n = a.currentTime + delay;
  s.buffer = noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(vol, n); g.gain.exponentialRampToValueAtTime(0.001, n + dur);
  s.connect(f).connect(g).connect(a.destination); s.start(n, Math.random() * 0.2, dur + 0.05);
}
const sfx = {
  hit(str) { tone(240, 55, 0.16 + 0.05 * str, 0.55 * str); tone(900, 220, 0.05, 0.25 * str, "triangle"); hiss(2100, 0.7, 0.07, 0.5 * str); if (str > 1.5) hiss(300, 0.5, 0.35, 0.5, "lowpass"); },
  bounce() { tone(170, 80, 0.07, 0.22); hiss(700, 0.6, 0.05, 0.16, "lowpass"); },
  glass() { hiss(3400, 4, 0.09, 0.3); hiss(2600, 5, 0.12, 0.2, "bandpass", 0.05); tone(420, 190, 0.14, 0.22, "triangle"); },
  point() { tone(660, 660, 0.12, 0.12, "triangle"); setTimeout(() => tone(990, 990, 0.2, 0.12, "triangle"), 110); },
};
listen(root, "pointerdown", audio);
listen(root, "keydown", audio);
listen($("sound"), "click", (e) => {
  muted = !muted;
  e.currentTarget.textContent = muted ? "Sound off" : "Sound on";
  e.currentTarget.setAttribute("aria-pressed", !muted);
  if (muted) ac?.suspend(); else audio();
});

// ---------- Ball timing ----------
const cOf = (k) => SHOT[beats[k].type].c;
const POWER = { smash: 1.9, bajada: 1.6, vibora: 1.55, drive: 1.2, bandeja: 1.15, volley: 1.1, contra: 1.0, serve: 0.95, lob: 0.8, chiquita: 0.6 };
const power = (b) => POWER[b.type];
const SOFT = { lob: 1, contra: 1, chiquita: 1, bandeja: 1 };
// The racket takes the first sliver of each segment to reach the ball, then the ball leaves fast.
function flightU(k, u) {
  const b = beats[k];
  if (b.win && u >= FLY) return u;
  const end = b.win ? FLY : 1, c = cOf(k);
  const v = clamp((u - c) / (end - c));
  const w = SOFT[b.type] ? v : power(b) > 1.45 ? 0.4 * v + 0.6 * (1 - Math.pow(1 - v, 3)) : 0.6 * v + 0.4 * (1 - Math.pow(1 - v, 2.5));
  return w * end;
}
const pathF = (k, u) => { const w = flightU(k, u); return beats[k].win ? Math.min(w / FLY, 1) : w; };

function impact(k, now, freeze) {
  const b = beats[k], str = power(b), away = (b.who[0] === "A" ? 1 : -1) * (b.type === "contra" ? -1 : 1);
  fx.shake = 0.2 * str; fx.kick = 5.5 * str; fx.t0 = now; fx.flashT = now; fx.flashS = str;
  if (freeze) fx.freeze = now + (str > 1.45 ? 160 : str < 0.9 ? 40 : 75);
  flash.position.copy(ball.position); shock.position.copy(ball.position); ring.position.copy(ball.position);
  fx.ringT = now; fx.ringS = clamp(0.35 + 0.25 * str, 0.35, 0.8);
  burst(ball.position, str > 1.45 ? 20 : 10, 7 * str, new THREE.Vector3(away, 0, 0), str > 1.45 ? 0xffffff : 0xf2ff9a, 0.2);
  sfx.hit(str); onImpact(b, str);
  if (punch.animate) punch.animate([{ opacity: 0.045 * str }, { opacity: 0 }], { duration: 280, easing: "ease-out" });
}
function touch(pt, now, hard = false) {
  if (pt.net) { sfx.bounce(); return; }
  const pos = V(pt.p[0], pt.p[1], pt.z);
  if (pt.z === 0) {
    dust.position.copy(pos).setY(0.02); fx.dustT = now;
    burst(pos.setY(0.05), hard ? 14 : 6, hard ? 3 : 2.2, new THREE.Vector3(0, 0.6, 0), 0xe9dcba, 0.6); // sand off the turf
    fx.dustS = hard ? 1.5 : 1;
    sfx.bounce();
  } else {
    flash.position.copy(pos); fx.flashT = now; fx.flashS = 0.8;
    fx.shake = Math.max(fx.shake * Math.exp(-(now - fx.t0) / 150), 0.09); fx.t0 = now;
    burst(pos, 8, 3, new THREE.Vector3(pos.x > 9 ? -1 : pos.x < -9 ? 1 : 0, 0.2, pos.z > 4 ? -1 : pos.z < -4 ? 1 : 0), 0xbfe3ff, 0.2);
    sfx.glass();
  }
}
// Fire the effects for everything the ball passed through between two moments.
function events(a, c, now, freeze) {
  if (Math.floor(c) > Math.floor(a)) { const boundary = Math.floor(a) + 1; events(a, boundary - 1e-8, now, freeze); if (c > boundary && boundary < N) events(boundary, c, now, freeze); return; }
  const k = Math.min(Math.floor(a), N - 1);
  if (Math.floor(c) > k && c - Math.floor(c) > 0) c = k + 1;
  const ua = a - k, uc = c - k, b = beats[k], ct = cOf(k);
  if (b.type === "serve" && ua < ct * 0.5 && uc >= ct * 0.5) sfx.bounce(); // the server bounces the ball first
  if (ua < ct && uc >= ct) impact(k, now, freeze);
  const fa = pathF(k, ua), fc = pathF(k, uc), { pts, cum, total } = b.path;
  for (let i = 1; i < pts.length - (b.win ? 0 : 1); i++) {
    const f = cum[i] / total;
    if (fa < f && fc >= f) touch(pts[i], now, i === 1 && power(b) > 1.45);
  }
  if (b.win && ua < FLY && uc >= FLY) { sfx.point(); onPoint(b); }
}

// cartoon ball: flat colour with an ink outline
ball.geometry.dispose(); ball.material.dispose();
ball.geometry = new THREE.SphereGeometry(0.105, 20, 14);
ball.material = new THREE.MeshBasicMaterial({ visible: false }); // carries the squash and stretch; the skin inside spins
// The seam and stamp (Padel Rush's ball texture) turn with the shot. Flat yellow until it loads.
const ballSkin = new THREE.Mesh(ball.geometry, new THREE.MeshBasicMaterial({ color: 0xeaff3d, transparent: true }));
ballSkin.castShadow = true; // the outer mesh's hidden material casts none
ball.add(ballSkin);
let ballSpin = 0;
new THREE.TextureLoader().load("/padel/ball.png", (tex) => {
  if (disposed) { tex.dispose(); return; }
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  ballSkin.material.map = tex; ballSkin.material.color.set(0xffffff); ballSkin.material.needsUpdate = true;
  if (reducedMotion) render(performance.now());
});
ball.geometry.computeBoundingSphere();
const ballInk = new THREE.Mesh(ball.geometry, ink); ballInk.scale.setScalar(1.22); ball.add(ballInk);

// crowd noise
let murmur = null;
fx.cheerT = -1e9; fx.cheerS = 0;
function cheer(vol, dur) {
  const a = audio(); if (!a) return;
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), n = a.currentTime;
  s.buffer = noise; s.loop = true; f.type = "bandpass"; f.frequency.value = 2300; f.Q.value = 0.5;
  g.gain.setValueAtTime(0.001, n); g.gain.exponentialRampToValueAtTime(vol, n + 0.22); g.gain.exponentialRampToValueAtTime(0.001, n + dur);
  s.connect(f).connect(g).connect(a.destination); s.start(n); s.stop(n + dur + 0.1);
}
function onPoint(b) { fx.cheerT = performance.now(); fx.cheerS = 1; fx.cheerTeam = b.winner ?? "A"; if (fx.cheerTeam === "A") cheer(0.3, 3.2);
  else { tone(220, 85, 1.4, 0.15, "sawtooth"); tone(165, 65, 1.7, 0.1); }
}
const speedEl = $("speed");
const KMH = { smash: [128, 156], bajada: [92, 110], vibora: [76, 94] };
function onImpact(b, str) {
  if (!murmur && ac && !muted) {
    murmur = ac.createBufferSource(); const f = ac.createBiquadFilter(), g = ac.createGain();
    murmur.buffer = noise; murmur.loop = true; f.type = "lowpass"; f.frequency.value = 420; g.gain.value = 0.035;
    murmur.connect(f).connect(g).connect(ac.destination); murmur.start();
  }
  const serve = firstOfPoint(beats.indexOf(b));
  
  if ((str > 1.5 || serve) && speedEl.animate) {
    $("speedL").textContent = serve ? "Serve" : (selections.get(beats.indexOf(b))?.label ?? b.shot);
    $("speedV").textContent = Math.round(rand(...(serve ? [84, 102] : KMH[b.type] ?? [90, 110]))) + " km/h";
    speedEl.animate([{ opacity: 0, translate: "20px 0" }, { opacity: 1, translate: "0 0", offset: 0.12 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: 1900, easing: "ease-out" });
  }
}

// ---------- Cameras: a fixed broadcast camera plus cut-aways, like TV ----------
const MAIN = new THREE.Vector3(-18.5, 7.2, 0);
const offCourt = (k) => beats[k].at[1] > 10 || beats[k].at[1] < 0;
const isSpecial = (k) => k < N && (firstOfPoint(k) || beats[k].type === "smash" || offCourt(k));
function closeUp(k) {
  const b = beats[k], h = V(b.at[0], b.at[1]), side = h.z >= 0 ? 1 : -1;
  if (offCourt(k)) return { pos: V(b.at[0] + 4.6, b.at[1] - 4.4, 2.1), look: V(b.at[0] - 0.3, b.at[1], 1.0), fov: 50 }; // from inside the court, through the glass
  const behind = b.who[0] === "A" ? -1 : 1; // the hitter's own side, so a partner at the net can't block the lens
  if (b.type === "smash") return { pos: new THREE.Vector3(h.x + behind * 4.2, 0.8, clamp(h.z + side * 3.2, -4.4, 4.4)), look: new THREE.Vector3(h.x - behind * 0.4, 2.0, h.z), fov: 46, smash: true }; // low angle under the smash
  return { pos: new THREE.Vector3(-9.4, 1.9, h.z - side * 5.4), look: new THREE.Vector3(h.x + 0.9, 1.0, h.z), fov: 42 }; // the server, from the back corner
}
function shot(k, u, s) {
  const b = beats[k];
  if (t >= N || (k === N - 1 && u >= FLY + 0.02)) { // the winners, circled
    // Portrait frames the five figures tighter, so the ceremony doesn't float in an empty court.
    const push = t < N ? 0 : reducedMotion ? 1 : smooth(clamp((ceremonyAge - 0.6) / 2.6)); // moves in as the cup goes up
    if (camera.aspect < 1.2) return { pos: new THREE.Vector3(lerp(-13.4, -12.2, push), lerp(3.4, 2.6, push), 0), look: new THREE.Vector3(-4.6, 1.25, 0), fov: 44, hand: 0 };
    const aside = stacked.matches ? 0 : -1.3; // clear of the closing card, unless that sits below the court
    return { pos: new THREE.Vector3(lerp(-12.4, -10.7, push), lerp(4.4, 2.7, push), aside), look: new THREE.Vector3(-4, lerp(1.3, 1.25, push), aside), fov: 44, hand: 0 };
  }
  if (b.win && u >= FLY + 0.02) {
    if (u >= 0.93) return { ...closeUp(k + 1), hand: 1 };
    const team = b.winner === "B" ? "B" : "A";
    const pair = [playerAt(team + "1", k, u), playerAt(team + "2", k, u)];
    const f = V((pair[0][0] + pair[1][0]) / 2, (pair[0][1] + pair[1][1]) / 2, 1.1);
    return { pos: new THREE.Vector3(f.x + (team === "A" ? 1 : -1) * (camera.aspect < 0.8 ? 10 : 7.5), 3.4, f.z + 0.8), look: f, fov: 52, hand: 1 };
  }
  if (b.win && u > cOf(k) + 0.15 && u < FLY) {
    const landing = b.win[0].p, f = V(...landing);
    // A ball leaving the arena is followed from higher up, over the heads of the defenders.
    const leaves = b.win.some(({p}) => p[0] > 20.5 || p[0] < -0.5 || p[1] > 10.5 || p[1] < -0.5);
    const overThem = leaves || b.stand?.B1?.[0] < 14; // or past opponents at the net
    return { pos: new THREE.Vector3(clamp(f.x - 4, -8, 8), overThem ? 5.2 : 3.2, clamp(f.z + 3, -4, 4)), look: new THREE.Vector3(s.x - 10, s.z, s.y - 5), fov: 48, hand: 1 };
  }
  if (isSpecial(k)) { const close = closeUp(k), w = smooth(clamp((u - cOf(k) - 0.1) / 0.3)); return { pos: close.pos.lerp(MAIN, w), look: close.look.lerp(new THREE.Vector3(-1.2, 0, 0), w), fov: close.fov + (38 - close.fov) * w, hand: 1 - w * 0.88, smash: close.smash && t === k }; }
  // main camera: pans a little with the ball and pushes in on whoever is about to hit
  const look = new THREE.Vector3(-1.2, 0, 0);
  if (s.op > 0.5 && !s.reset) { look.x += (s.x - 10) * 0.1; look.z += (s.y - 5) * 0.24; }
  let zoom = 1 - smooth(clamp((u - cOf(k) - 0.1) / 0.2)), focus = b.at;
  const nx = beats[k + 1];
  if (!b.win && nx && u > 0.5) { if (isSpecial(k + 1)) { const close = closeUp(k + 1), w = smooth(clamp((u - 0.7) / 0.3)); return { pos: MAIN.clone().lerp(close.pos, w), look: look.lerp(close.look, w), fov: 38 + (close.fov - 38) * w, hand: w }; } zoom = smooth(clamp((u - 0.72) / 0.28)); focus = nx.at; }

  const f = V(focus[0], focus[1]);
  // Near-side hitters are framed high so the caption doesn't sit on them; far-side ones get a long zoom.
  const far = f.x > 0;
  look.lerp(far ? new THREE.Vector3(f.x - 6, 0, f.z * 0.35) : new THREE.Vector3(f.x - 2.2, 0.8, f.z * 0.8), 0.88 * zoom);
  if (OVERHEAD[b.type] && focus === b.at) look.lerp(new THREE.Vector3(f.x - 0.4, 1.6, f.z * 0.9), zoom);
  // Far-side hits stay wide enough to keep Ferreira and his partner whole at the bottom of the frame.
  // With the opponents up at the net, wide enough to see who the ball has to get past.
  const upAtNet = !far && focus === b.at && b.stand?.B1?.[0] < 14;
  if (upAtNet) look.lerp(new THREE.Vector3(f.x + 1.6, 0.8, f.z * 0.6), zoom);
  return { pos: MAIN.clone(), look, fov: 38 - (far ? 10 : upAtNet ? 7 : 12) * zoom, hand: 0.12 };
}
const PORTRAIT = 0.95;
function overShoulder(k, u, s) {
  const theirs = beats[k].who[0] === "B" ? k : k + 1, [hx, hy] = beats[theirs].at;
  const near = (name) => Math.abs(target(name, theirs)[1] - hy);
  const [x, y] = playerAt(near("A1") < near("A2") ? "A1" : "A2", k, u), inward = y > 5 ? -1 : 1;
  const look = V(lerp(x, hx, 0.35), lerp(y, hy, 0.35) + inward * 0.5, 1.1);
  if (s.op > 0.5 && !s.reset) look.lerp(V(s.x, s.y, s.z), 0.25); // leans with the ball
  return { pos: V(x - 5, y + inward * 1.5, 3), look, fov: 40 };
}
const beyondPoint = (k, u) => beats[k].win && u >= FLY;
function placeCamera(k, u, s, now) {
  const c = shot(k, u, s);
  // While a shot is chosen the card hand takes the right of the picture, so the players move left of it.
  if (c.smash && $("choice").open && handLayout.matches) { const right = new THREE.Vector3().subVectors(c.look, c.pos).cross(camera.up).normalize().multiplyScalar(0.75); c.look.add(right); c.pos.add(right); }
  if (reducedMotion) { c.hand = 0; fx.shake = 0; fx.kick = 0; }
  if (camera.aspect < PORTRAIT && t < N && !(beyondPoint(k, u))) {
    // A portrait broadcast follows the active player/ball rather than shrinking the entire court.
    const theirs = beats[k].who[0] === "B", nextTheirs = !beats[k].win && beats[k + 1]?.who[0] === "B";
    const f = u < cOf(k) + 0.12 ? V(...beats[k].at, 1.2) : V(s.x, s.y, Math.max(0.8, s.z));
    const side = theirs ? 1 : -1;
    // From across the court: next to the near wall there's no room to step back, and the view turns into the top of a head.
    const across = beats[k].at[1] > 7.2 ? -4 : 4;
    c.pos = new THREE.Vector3(clamp(f.x + side * 6, -9.2, 9.2), 4.4, clamp(f.z + across, -3.8, 3.8));
    c.look = f; c.fov = 48; c.hand = 0;
    // Out of the court, from the walkway he ran into rather than through the glass and its posts.
    if (offCourt(k) && u < cOf(k) + 0.12) c.pos = V(beats[k].at[0] + 5, beats[k].at[1] - 0.2, 2);
    // Their shots are seen over the shoulder of whoever of us is in front of them, so one of our pair is always in the picture.
    const over = theirs ? 1 : nextTheirs ? smooth(clamp((u - cOf(k) - 0.15) / 0.6)) : 0;
    if (over) { const from = overShoulder(k, u, s); c.pos.lerp(from.pos, over); c.look = c.look.clone().lerp(from.look, over); c.fov = lerp(c.fov, from.fov, over); }
  }
  camera.position.copy(c.pos);
  camera.position.x += Math.sin(now * 0.00041) * 0.22 * c.hand;
  camera.position.y += Math.sin(now * 0.00033 + 1) * 0.1 * c.hand;
  camera.position.z += Math.cos(now * 0.00037) * 0.24 * c.hand;
  const age = now - fx.t0, amp = fx.shake * Math.exp(-age / 150) * (c.hand < 1 ? 2.2 : 1);
  if (amp > 0.002) { camera.position.x += rand(-amp, amp); camera.position.y += rand(-amp, amp); camera.position.z += rand(-amp, amp); }
  camera.lookAt(c.look);
  const outside = camera.position.x < -10;
  for (const m of nearWall) m.visible = !outside;
  if (amp > 0.002) camera.rotation.z += rand(-amp, amp) * 0.06;
  camera.fov = (c.fov - fx.kick * Math.exp(-age / 190) * 0.8) * (camera.aspect < 1.5 ? 1.18 : 1);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  // Cull whole handheld cards when the camera would clip their edges.
  for (const {sign} of placards) {
    sign.updateMatrixWorld(true);
    sign.visible = [-0.8, 0.8].every((x) => {
      const edge = sign.localToWorld(new THREE.Vector3(x, 0.85, 0)).project(camera);
      return Math.abs(edge.x) < 0.96 && Math.abs(edge.y) < 0.94 && edge.z < 1;
    });
  }
}

// ---------- UI ----------
// Shot-choice target rings on the court; only the desktop card hand shows them.
const targets = $("targets"), targetPath = $("target-path");
const handLayout = matchMedia("(min-width: 1000px)"), stacked = matchMedia("(max-width: 600px)");
let targetAims = [];
const card = $("card"), callout = $("callout"), nextBtn = $("next"), backBtn = $("back"), hint = $("hint");
const bonusBar = document.createElement("i"); bonusBar.innerHTML = "<b></b>"; bonusBar.hidden = true;
$("progress").append(bonusBar);
const bars = [...root.querySelectorAll("[data-match=progress] b")];
let t = 0, goal = 0, mode = "click", shownCard = -1, shownCall = -1, autoStart = 0, autoMs = 0;

function renderCard(k) {
  if (k === shownCard) return;
  shownCard = k;
  root.dataset.beat = String(k);
  if (k >= N) {
    card.className = "l3 end";
    root.dataset.cardSide = "left";
    const score = scoreAt(beats, N);
    const result = score.a === score.b ? `We drew ${score.a}–${score.b}.` : score.a > score.b ? `We won ${score.a}–${score.b}.` : `We lost ${score.a}–${score.b}.`;
    card.innerHTML = `<div class="l3-tag">${N > 16 ? "Five points played · Bonus complete" : "Four points played"}</div><div class="l3-main"><h2>${escapeText(content.contact.title)}</h2><p>${result} Good game, partner. ${escapeText(content.contact.body)}</p>${linkMarkup([...content.contact.links, { href: "/#work", label: "Read the full version" }]).replace('class="links"', 'class="links closing-links"')}</div>`;
    return;
  }
  const b = beats[k];
  // Keep the caption off our hitter, or off Ferreira while the opponents hit.
  const onLeft = (b.type === "serve" || !isSpecial(k)) && (b.who[0] === "A" ? b.at : playerAt("A1", k, 0))[1] < 5;
  card.className = "l3" + (onLeft ? " right" : "");
  root.dataset.cardSide = onLeft ? "right" : "left"; // the "Why?" note opens on the other side
  speedEl.style.left = onLeft ? "3%" : "auto"; speedEl.style.right = onLeft ? "auto" : "3%";
  card.innerHTML = `<div class="l3-tag">${escapeText(selections.get(k)?.label ?? (shotDecisions[b.contentKey] ? "Choose your shot" : b.shot))}</div><div class="l3-main"><h2>${escapeText(b.title)}</h2>${b.body ? `<p>${escapeText(b.body)}</p>` : ""}${b.html || ""}<div class="timer" data-match="timer"></div></div>`;
}

// A pose is [shoulder x, y, z, body turn, lean, crouch, jump, free arm raised, elbow x, elbow z, wrist x, wrist z].
// Each shot goes ready -> wound up (w) -> contact (c) -> follow-through (f) -> ready.
// The arm points straight up when unrotated. On the elbow and wrist, z folds the racket back
// (behind the head on an overhead, upwards on a low arm) and x folds it across the body.
const READY = [0, 0.4, -2.3, 0, 0.12, 0.05, 0, 0, 0, 0.8, 0, 0.3]; // elbow bent, racket up in front
// Poses from Padel Rush (player_view.gd SWING), tuned there against padel coaching: short
// follow-throughs toward the target (lobs finish high), a compact volley, the bandeja at head height.
const SWING = {
  serve:     { w: [0, -1.7, -2.55, -0.95, 0.18, 0.1, 0, 0.3, 0, 0.5, 0, 0.3], c: [0, -0.2, -2.45, -0.2, 0.2, 0.1, 0, 0, 0, 0.25, 0, 0], f: [0.9, 0.6, -1.75, -0.02, 0.155, 0.055, 0, 0, 0, 0.95, 0, 0.4] },
  // racket head up behind on the take-back, arm long at contact, finish wrapped over the far shoulder
  drive:     { w: [0, -2.2, -2.6, -0.85, 0.15, 0.14, 0, 0.55, 0, 0.9, 0, 0.4], c: [0, -0.3, -2.1, -0.1, 0.2, 0.12, 0, 0, 0, 0.25, 0, -0.1], f: [0, 0.85, -1.85, 0.2, 0.15, 0.06, 0, 0, -0.3, 0.8, 0, 0.05] },
  // compact: the elbow stays in front and the forearm punches
  volley:    { w: [0, -0.8, -2.15, -0.55, 0.15, 0.12, 0, 0.3, 0, 1.4, 0, 0.5], c: [0, -0.15, -2.1, -0.1, 0.2, 0.14, 0, 0.2, 0, 1.0, 0, 0.1], f: [0, -0.05, -2.0, -0.08, 0.25, 0.16, 0, 0.15, 0, 1.0, 0, 0.2] },
  chiquita:  { w: [0, -0.96, -2.4, -0.75, 0.21, 0.26, 0, 0.11, 0, 0.575, 0, 0.22], c: [0, -0.3, -2.4, -0.2, 0.22, 0.26, 0, 0, 0, 0.3, 0, 0], f: [0, 0.2, -2.1, -0.1, 0.2, 0.26, 0, 0, 0, 0.6, 0, 0.2] },
  // low and open underneath, finishing high
  lob:       { w: [0, -1.95, -2.7, -1.3, 0.2, 0.2, 0, 0.2, 0, 0.5, 0, 0.5], c: [0, -0.4, -2.4, -0.3, 0.1, 0.15, 0, 0, 0, 0.3, 0, 0.2], f: [0.7, 0.5, -1.35, 0, -0.12, 0, 0, 0, 0, 0.9, 0, 0.4] },
  contra:    { w: [0, -1.95, -2.7, -1.3, 0.2, 0.2, 0, 0.2, 0, 0.5, 0, 0.5], c: [0, -0.4, -2.4, -0.3, 0.1, 0.15, 0, 0, 0, 0.3, 0, 0.2], f: [0.7, 0.5, -1.35, 0, -0.12, 0, 0, 0, 0, 0.9, 0, 0.4] },
  // backhands: the body turns the other way and the racket wraps round the free-arm side
  drive_bh:  { w: [-0.8, 1.6, -1.5, 1.4, 0.15, 0.12, 0, 0, -0.9, 1.4, 0, 0.5], c: [0, 0.9, -2.0, 0.5, 0.2, 0.12, 0, 0, -0.2, 0.2, 0, 0], f: [0, -0.6, -1.5, 0.15, 0.15, 0.06, 0, 0.15, 0.05, 0.45, 0, 0.55] },
  volley_bh: { w: [0, 1.35, -2.13, 0.85, 0.13, 0.206, 0, 0, -0.6, 1.1, 0, 0.21], c: [0, 0.9, -2.2, 0.3, 0.2, 0.22, 0, 0, -0.1, 0.6, 0, 0], f: [0.4, 0.7, -2.0, 0.25, 0.25, 0.2, 0, 0.1, -0.05, 1.2, 0, 0.3] },
  lob_bh:    { w: [0, 1.3, -2.7, 1.5, 0.2, 0.2, 0, 0, -0.8, 0.3, 0, 0.4], c: [0, 0.9, -2.4, 0.5, 0.1, 0.15, 0, 0, -0.2, 0.3, 0, 0.2], f: [0, -0.35, -1.25, 0, -0.12, 0, 0, 0.2, 0.2, 0.8, 0, 0.4] },
  // side-on, elbow up and the racket held like a tray beside the head, a flat cut that finishes low
  bandeja:   { w: [1.3, 0, 0.25, -1.4, -0.05, 0.08, 0, 0.9, -1.1, 0.45, 0, 0.6], c: [-0.1, 0, -0.75, -1.1, 0.05, 0, 0, 0.5, -0.2, 0.75, 0, -0.1], f: [-0.9, 0, -1.4, -0.8, 0.15, 0.06, 0, 0.4, 0, 0.6, 0, 0.2] },
  // racket deep behind the head, forearm whipped through late, the whole body turning with it
  vibora:    { w: [1.4, 0, 0.3, -1.5, -0.15, 0.08, 0, 1, -1.3, 0.2, 0, 0.6], c: [-0.55, 0, -0.35, -0.7, 0.1, 0.05, 0.1, 0.4, 0, 0.4, 0, 0.2], f: [-2.3, 0, -0.5, 0.7, 0.28, 0.1, 0, 0, 0, 0.8, 0, 0.5] },
  bajada:    { w: [1.4, 0, 0.3, -1.2, -0.15, 0, 0, 1, -1.3, 0.1, 0, 0.5],         c: [-0.2, 0, -0.45, -0.5, 0.15, 0, 0.1, 0.3, 0, 0.2, 0, -0.3],  f: [-0.9, 0, -1.9, 0.2, 0.4, 0.1, 0, 0, 0, 0.3, 0, -0.5] },
  // racket dropped down the back, full stretch at contact, wrist snapped over
  smash:     { w: [1.3, 0, 0.4, -1.1, -0.35, 0, 0.45, 1, -1.8, 0, 0, 0.6], c: [-0.15, 0, -0.2, -0.35, 0.1, 0, 0.6, 0.3, 0, 0.05, 0, -0.25], f: [-0.6, 0, -2.1, 0.75, 0.5, 0, 0.25, 0, 0, 0.2, 0, -0.9] },
};
// The kinetic chain (Padel Rush's player_view.gd): each pose number belongs to a link, 0 body
// (lean, crouch, jump, free arm), 1 trunk turn, 2 shoulder, 3 elbow, 4 wrist. Links move in
// sequence, not in lockstep: the body and trunk lead, the racket arrives last and snaps
// through; after contact the racket stops first and the trunk keeps turning.
const LINK = [2, 2, 2, 1, 0, 0, 0, 0, 3, 3, 4, 4];
const WIND_LAG = [0, 0, 0.14, 0.26, 0.38]; // share of the wind-up before each link starts
const STRIKE_FROM = [0, 0, 0.1, 0.22, 0.34]; // share of the forward swing when each link starts…
const STRIKE_TO = [0.72, 0.8, 0.92, 1, 1]; // …and reaches its contact pose
const FINISH = [0.13, 0.15, 0.1, 0.08, 0.065]; // beat fractions into the follow-through (racket quickest)
const RECOVER_DELAY = [0.06, 0.06, 0.035, 0.02, 0]; // the arm relaxes first, the trunk last
const RECOVER = [0.26, 0.26, 0.24, 0.22, 0.2];
const SWING_END = 0.5; // beat fraction after contact by which every link is back to ready
function poseAt(type, ph, c) {
  const S = SWING[type], hold = type === "serve" ? 0.55 : 0; // the serve drops the ball before swinging
  const wind = (ph + 0.42) / 0.3, strike = (ph / c - hold) / (1 - hold);
  return READY.map((ready, i) => {
    const L = LINK[i];
    if (ph <= 0) return lerp(ready, S.w[i], smooth(clamp((wind - WIND_LAG[L]) / (1 - WIND_LAG[L]))));
    if (ph < c) return lerp(S.w[i], S.c[i], Math.pow(clamp((strike - STRIKE_FROM[L]) / (STRIKE_TO[L] - STRIKE_FROM[L])), 2));
    const after = ph - c;
    if (after < FINISH[L]) return lerp(S.c[i], S.f[i], 1 - Math.pow(1 - after / FINISH[L], 2));
    return lerp(S.f[i], ready, smooth(clamp((after - FINISH[L] - RECOVER_DELAY[L]) / RECOVER[L])));
  });
}
function swing(name) {
  for (const k of [Math.floor(t), Math.floor(t) + 1]) {
    const b = beats[k];
    if (!b || b.who !== name) continue;
    const ph = t - k;
    if (ph > -0.42 && ph < cOf(k) + SWING_END) return { b, ph, k, c: cOf(k) };
  }
  const k = Math.min(Math.floor(t), N - 1), miss = missOf(name, k);
  if (!miss) return null;
  const u = t - k, ph = u < miss.u ? (u - miss.u) * 0.42 / Math.min(0.42, miss.u) : u - miss.u; // a late start winds up faster
  return ph < miss.c + SWING_END ? { b: miss, ph, k, c: miss.c, miss: true } : null;
}
// A defender running for a winner swings as it goes past them, and gets nothing. The moment is where the
// ball comes closest; one that stays out of any reach (over the wall, say) is only watched.
function missOf(name, k) {
  const b = beats[k];
  if (!b.win || !b.chase?.[name]) return null;
  b.misses ??= {};
  if (b.misses[name] === undefined) {
    let best = null;
    for (let u = cOf(k) + 0.12; u < FLY - 0.04; u += 0.01) {
      const at = ballAt(k, flightU(k, u)), [x, y] = playerAt(name, k, u), gap = Math.hypot(at.x - x, at.y - y, Math.max(0, at.z - 1.6));
      if (!best || gap < best.gap) best = { gap, u, x, bh: at.y > y };
    }
    b.misses[name] = best && best.gap < 2.6 ? { type: best.x < 15 ? "volley" : "drive", bh: best.bh, u: best.u, c: 0.05 } : null;
  }
  return b.misses[name];
}
const LIFT = [0, -0.12, 0.1]; // the racket arm of the winner who lifts the cup with it: nearly straight up
const shortest = (d) => Math.atan2(Math.sin(d), Math.cos(d));
const angLerp = (a, b, w) => a + shortest(b - a) * w;

// Athletic ready stance, a small split-step as the opponent strikes, then
// loading the back leg and stepping into contact. Feet stay at court height
// while the pelvis lowers; only a recovery step or an actual jump lifts them.
function lowerBodyAt(P, sw, time, beatIndex, walk, stride) {
  const contact = cOf(beatIndex);
  const split = sw || beats[beatIndex].win ? 0 : smooth(Math.max(0, 1 - Math.abs(time - beatIndex - contact) / 0.16)); // a smooth hop, not a jolt at its peak
  const active = sw ? 1 - smooth(clamp((sw.ph - sw.c - 0.1) / 0.25)) : 0;
  const transfer = sw ? smooth(clamp((sw.ph + 0.12) / (sw.c + 0.12))) : 0;
  const backhand = sw?.b.bh ? -1 : 1;
  const lunge = sw && (sw.miss || sw.b.type === "volley" || sw.b.type === "chiquita") ? 1 : 0;
  return {
    crouch: Math.min(0.26, 0.035 + P[5] * 0.8 + split * 0.035 + stride * 0.018),
    hipX: active * lerp(-0.035, 0.065, transfer),
    spread: 0.19 + split * 0.045 + active * 0.025,
    stagger: active * (0.065 + transfer * (0.06 + lunge * 0.035)),
    lead: backhand, phase: walk, stride: stride * (1 - active * 0.8),
    airborne: clamp(P[6] / 0.45),
  };
}
function footAt(side, mechanics, footY) {
  const cycle = mechanics.phase + (side < 0 ? Math.PI : 0);
  return {
    x: Math.sin(cycle) * 0.19 * mechanics.stride + side * mechanics.lead * mechanics.stagger,
    y: footY + Math.max(0, Math.cos(cycle)) * 0.12 * mechanics.stride + (side < 0 ? 0.045 : 0) * mechanics.airborne,
    z: side * mechanics.spread,
  };
}
const freeShoulder = new THREE.Vector3(), freeTarget = new THREE.Vector3();
const freePole = new THREE.Vector3(0.3, 0, -1), kneePole = new THREE.Vector3(1, 0, 0);
const hipTarget = new THREE.Vector3(), ankleTarget = new THREE.Vector3();

const prevBall = new THREE.Vector3(), vel = new THREE.Vector3(), tmp = new THREE.Vector3();
let lastNow = performance.now();
// The camera is behind Ferreira, whose body would hide the ball of the opening serve, so he holds it in
// his free hand, at his side, until he drops it. Arriving from the home page, he bounces it once first.
// Before the opening serve he bounces the ball a few times, which leaves time to read who he is.
const BOUNCE_MS = 700, BOUNCE_EVERY = 850, BOUNCES = 3;
let bounceFrom = Infinity;
/** How far the ball is through a bounce, from his hand and back; 1 is in the hand. */
const bounceAt = (now) => {
  const since = now - bounceFrom;
  return since >= 0 && since < BOUNCES * BOUNCE_EVERY ? clamp((since % BOUNCE_EVERY) / BOUNCE_MS) : 1;
};
const held = new THREE.Vector3();
function heldBall() {
  const p = players.A1;
  p.root.updateMatrixWorld(true);
  p.offHand.getWorldPosition(held);
  held.z -= 0.09; held.y -= 0.03;
  return held;
}
function render(now) {
  const dts = Math.min(0.064, (now - lastNow) / 1000); lastNow = now;
  const k = Math.min(Math.floor(t), N - 1), u = t - k, b = beats[k];
  const s = ballAt(k, flightU(k, u));
  if (b.type === "serve" && u < cOf(k)) { // drop the ball, let it bounce, then hit it below the waist
    const v = u / cOf(k);
    s.z = v < 0.5 ? lerp(1.0, 0.1, Math.pow(v / 0.5, 2)) : lerp(0.1, b.z, Math.sin(((v - 0.5) / 0.5) * Math.PI / 2));
  }

  prevBall.copy(ball.position);
  ball.position.copy(V(s.x, s.y, Math.max(s.z, 0.11)));
  if (k === 0 && u < cOf(0)) {
    const v = clamp(u / cOf(0) / 0.5), hand = heldBall(); // from the hand to the bounce
    ball.position.x = lerp(hand.x, ball.position.x, smooth(v));
    ball.position.z = lerp(hand.z, ball.position.z, smooth(v));
    if (v < 1) ball.position.y = lerp(hand.y, 0.11, v * v);
    const bounce = bounceAt(now);
    if (t === 0 && bounce < 1) ball.position.y = lerp(hand.y, 0.11, (1 - Math.abs(2 * bounce - 1)) ** 2);
  }
  ballSkin.material.opacity = s.op; ball.visible = s.op > 0.3 && !ballInFlight;
  vel.subVectors(ball.position, prevBall);
  const speed = dts > 0 ? vel.length() / dts : 0;
  if (speed > 1 && speed < 200 && !reducedMotion) {
    ball.lookAt(tmp.copy(ball.position).add(vel));
    ball.scale.set(1, 1, 1 + Math.min(speed * 0.05, 2.4)); // squash and stretch
  } else if (speed <= 1) ball.scale.set(1, 1, 1);
  // Topspin on drives and smashes, slice on the touch shots; eased to a turn rate the screen can show.
  const slice = /bandeja|vibora|víbora|chiquita|volley|lob/.test(b.type) ? -1 : 1;
  if (speed > 1 && speed < 200 && !reducedMotion) { ballSpin += slice * Math.min(speed / 0.085 * 0.12, 16) * dts; ballSkin.rotation.x = ballSpin; }
  halo.position.copy(ball.position); halo.material.opacity = ballInFlight ? 0 : 0.12 * s.op;
  if (s.op < 0.5 || s.reset || t === 0) trailPts = []; // none while he holds it
  else {
    const last = trailPts[trailPts.length - 1];
    if (last && last.distanceTo(ball.position) > 5) trailPts = [];
    if (!last || last.distanceTo(ball.position) > 0.06) trailPts.push(ball.position.clone());
    if (trailPts.length > GHOSTS) trailPts.shift();
  }
  drawTrail(trailPts, camera, s.op);

  const fa = (now - fx.flashT) / 1000;
  // A small, quick glow at the ball: a big bloom hid the player at the very moment the hit
  // should read. The ink ring carries the impact.
  flash.material.opacity = fa < 0.2 ? (1 - fa / 0.2) * 0.45 : 0;
  flash.scale.setScalar((0.3 + fa * 4) * Math.min(fx.flashS, 1.4));
  const ra = (now - (fx.ringT ?? -1e9)) / 1000;
  ring.visible = !reducedMotion && ra >= 0 && ra < RING_TIME;
  if (ring.visible) {
    const ru = Math.max(0, ra - RING_HOLD) / (RING_TIME - RING_HOLD);
    ring.material.uniforms.t.value = ru;
    ring.scale.setScalar(1.5 * fx.ringS * (1 + 0.6 * ru)); // larger than the game's: the broadcast camera sits further back
    ring.quaternion.copy(camera.quaternion);
  }
  shock.material.opacity = fa < 0.3 && fx.flashS > 1.4 ? (1 - fa / 0.3) * 0.85 : 0;
  shock.scale.setScalar((0.15 + fa * 6.5) * fx.flashS); shock.lookAt(camera.position);
  const da = (now - fx.dustT) / 1000;
  dust.material.opacity = da < 0.35 ? (1 - da / 0.35) * 0.5 : 0;
  dust.scale.setScalar((0.15 + da * 2.4) * (fx.dustS ?? 1));
  for (const p of sparks) {
    if (p.life <= 0) { p.s.material.opacity = 0; continue; }
    p.life -= dts; p.v.y -= 7 * dts;
    p.s.position.addScaledVector(p.v, dts);
    const f = Math.max(p.life / p.max, 0);
    p.s.material.opacity = f; p.s.scale.setScalar(p.size * (0.5 + f) * 1.3);
  }

  const ca = (now - fx.cheerT) / 1000;
  const cheerAmp = !reducedMotion && ca < 4 ? fx.cheerS * Math.exp(-ca / 2) : 0;
  root.dataset.crowdReaction = cheerAmp > 0.01 ? (fx.cheerTeam === "B" ? "groan" : "wave") : "idle";
  // Over a thousand seats: they're only worked out again while the crowd is moving.
  if (cheerAmp || crowdMoving) for (const row of crowd) {
    row.seats.forEach(({px, pz, h, s, alongX, phase, reach, up: height, holdsSign}, i) => {
      const travel = ca - phase * 3.2;
      const lift = cheerAmp && fx.cheerTeam !== "B" && travel > 0 && travel < 1.1 ? Math.sin(travel / 1.1 * Math.PI) * 1.0 : 0;
      const slump = fx.cheerTeam === "B" ? cheerAmp * 0.3 : 0;
      instanceMatrix.makeScale(s, s * (1 - slump), s).setPosition(px, h + 0.36 * s + lift, pz);
      row.bodies.setMatrixAt(i, instanceMatrix);
      instanceMatrix.makeScale(s, s, s).setPosition(px, h + 0.9 * s + lift - slump, pz + slump * 0.4);
      row.heads.setMatrixAt(i, instanceMatrix);
      // Arms only appear while a fan is up in the wave, raised in a V along the row.
      row.seats[i].lift = lift;
      const up = s > 0 && (lift > 0.15 || holdsSign);
      for (const side of [-1, 1]) {
        const tilt = holdsSign ? 0.45 : reach + side * 0.12;
        if (alongX) instanceMatrix.makeRotationZ(side * -tilt); else instanceMatrix.makeRotationX(side * tilt);
        instanceMatrix.scale(up ? armScale.setScalar(s) : armScale.setScalar(0));
        instanceMatrix.setPosition(px + (alongX ? side * 0.3 * s : 0), h + (holdsSign ? 1.1 : height) * s + lift, pz + (alongX ? 0 : side * 0.3 * s));
        row.arms.setMatrixAt(i * 2 + (side + 1) / 2, instanceMatrix);
      }
    });
    row.arms.instanceMatrix.needsUpdate = row.bodies.instanceMatrix.needsUpdate = row.heads.instanceMatrix.needsUpdate = true;
  }
  crowdMoving = cheerAmp > 0;
  for (const {sign, seat} of placards) sign.position.y = seat.h + 1.25 + (seat.lift || 0) + (cheerAmp ? Math.sin(now * 0.004 + seat.px) * 0.1 : 0);
  if (t >= N) ceremonyStart ??= now;
  else ceremonyStart = null;
  ceremonyAge = reducedMotion ? 4 : ceremonyStart === null ? 0 : (now - ceremonyStart) / 1000;
  root.dataset.ceremony = t < N ? "" : ceremonyAge < 1 ? "meeting" : ceremonyAge < 2.8 ? "presentation" : "complete";
  trophy.visible = t >= N && ceremonyAge >= 1;
  const lifted = reducedMotion ? 1 : smooth(clamp((ceremonyAge - 1) / 0.6));
  trophy.scale.setScalar(Math.max(lifted, 0.001)); trophy.position.y = lerp(1.2, TROPHY_Y, lifted);
  goldShine.value = reducedMotion ? -9 : ((ceremonyAge - 1.4) % 3.2) * 1.6 - 0.8;
  confetti.visible = t >= N && !reducedMotion && ceremonyAge > 1 && ceremonyAge < 4;
  if (confetti.visible) {
    confettiSeeds.forEach(([x, y, z], i) => {
      instanceMatrix.makeRotationY(ceremonyAge * 3 + i).setPosition(x, 5 - ((ceremonyAge - 1) * 1.5 + y) % 5, z);
      confetti.setMatrixAt(i, instanceMatrix);
    });
    confetti.instanceMatrix.needsUpdate = true;
  }
  const ticker = $("commentary");
  const line = b.win && u >= FLY ? (b.pt === 3 && b.winner !== "B" && N === choreography.length ? commentary.lastPoint : commentary[b.winner === "B" ? "lost" : "won"][b.pt]) : b.pt === 4 ? commentary.bonus[k - choreography.length] : commentary.beats[b.contentKey] ?? commentary[b.type];
  if (ticker.textContent !== line) {
    ticker.textContent = line;
    if (!reducedMotion) ticker.animate([{transform: "translateX(24px)", opacity: 0}, {transform: "translateX(0)", opacity: 1}], {duration: 250});
  }
  ticker.hidden = t >= N || Boolean($("choice").open);

  for (const name in players) {
    const p = players[name], [x, y] = playerAt(name, k, u);
    const pos = V(x, y);
    const moved = p.last ? p.last.distanceTo(pos) : 0;
    p.last = pos;
    // Longer strides as they speed up, so the cadence stays human (Padel Rush's gait), and never
    // more than about six steps a second: a faster cycle aliases into flickering feet.
    const speed = dts > 0 ? moved / dts : 0;
    p.walk += Math.min(moved * Math.PI * 2 / lerp(1.1, 2.8, clamp(speed / 6.5)), 0.6);
    p.stride = lerp(p.stride, clamp(speed / 3), 0.2);
    p.root.position.copy(pos);

    // Players watch the ball: whoever hits next turns to follow it, even round to the glass behind them.
    let base = name[0] === "A" ? 0 : Math.PI, P = READY, yaw;
    const toBall = s.op > 0.5 && !s.reset ? Math.atan2(-(ball.position.z - pos.z), ball.position.x - pos.x) : base;
    const sw = swing(name);
    if (sw) {
      if (sw.b.type === "contra") base += Math.PI; // hit against their own back glass
      P = poseAt(sw.b.type + (sw.b.bh ? "_bh" : ""), sw.ph, sw.c);
      yaw = angLerp(base + P[3], toBall, sw.ph < 0 ? 1 - smooth(clamp((sw.ph + 0.25) / 0.2)) : 0);
    } else {
      const nx = beats[k + 1], mineNext = nx && !b.win && nx.who === name;
      yaw = angLerp(base, toBall, mineNext ? smooth(clamp((u - 0.1) / 0.3)) : 0.2);
    }
    let mood = sw && Math.abs(sw.ph - sw.c) < 0.3 ? "focus" : "normal";
    // Cheering, slumping and the presentation pose blend in and out (about a third of a second)
    // rather than snapping in when the point is won and out at the next serve.
    const celebrating = (b.win && u >= FLY) || t >= N;
    if (celebrating) {
      const score = scoreAt(beats, t), team = t >= N ? (score.a === score.b ? null : score.a > score.b ? "A" : "B") : (b.winner ?? "A");
      const C = [...READY];
      mood = !team ? "normal" : name[0] === team ? "happy" : "sad";
      if (!team || name[0] === team) { C[2] = -0.35; C[7] = 1; C[9] = 1.6; C[6] = 0.06 * Math.abs(Math.sin(now * 0.008 + p.seed)); }
      else { C[4] = 0.4; C[5] = 0.18; C[2] = -2.9; C[9] = 0.1; }
      if (t >= N) { yaw = Math.PI; C[2] = -3; C[4] = C[5] = C[6] = 0; C[7] = 0; if (name === `${champions() ?? "A"}2`) { C[0] = LIFT[0]; C[1] = 0; C[2] = LIFT[1]; C[8] = 0; C[9] = LIFT[2]; } }
      p.moodPose = C;
    }
    p.moodW = reducedMotion ? +celebrating : (p.moodW ?? 0) + (+celebrating - (p.moodW ?? 0)) * Math.min(1, dts * 8);
    if (p.moodPose && p.moodW > 0.001) { const w = smooth(clamp(p.moodW)); P = P.map((v, i) => lerp(v, p.moodPose[i], w)); }
    p.wrist.visible = t < N;
    if (sw && OVERHEAD[sw.b.type]) {
      // An option can replace a smash with a shoulder-height overhead (or vice versa).
      // Adapt elevation to that branch's ball height while keeping the authored swing.
      const lift = (sw.b.z - CONTACT_HEIGHT[sw.b.type]) / 1.2;
      const envelope = smooth(clamp((sw.ph + 0.28) / (0.28 + sw.c))) * (1 - smooth(clamp((sw.ph - sw.c - 0.04) / 0.25)));
      P = [...P]; P[6] = Math.max(0, P[6] + lift * envelope);
    }
    // Ease toward the facing, but never faster than about two turns a second: a contra player
    // swinging back round from the glass otherwise whips through 30-odd degrees a frame.
    // (Reduced motion redraws only when the shot changes, so there it isn't capped.)
    const turn = shortest(yaw - p.yaw) * Math.min(1, dts * 12);
    p.yaw += reducedMotion ? shortest(yaw - p.yaw) : clamp(turn, -13 * dts, 13 * dts);
    p.root.rotation.y = p.yaw;
    p.arm.rotation.set(P[0], P[1], P[2]);
    p.fore.rotation.set(P[8], 0, P[9]);
    p.wrist.rotation.set(P[10], 0, P[11]);
    p.torso.rotation.set(0, 0, -P[4]);
    const mechanics = lowerBodyAt(P, sw, t, k, p.walk, p.stride);
    const R = p.rig;
    p.torso.position.y = R.hip - mechanics.crouch;
    const happy = name[0] === (fx.cheerTeam ?? "A") ? cheerAmp * smooth(clamp(ca / 0.25)) * Math.abs(Math.sin(now * 0.012 + p.seed)) * 0.25 : 0; // the bounce builds up rather than starting at full height
    p.body.position.y = P[6] + happy;

    // Raise the free hand to sight an overhead; otherwise keep it forward for
    // balance. Both targets are relative to the torso, so turning cannot drag
    // the arm through the player's back.
    if (sw && !sw.miss && (!OVERHEAD[sw.b.type] || Math.abs(sw.b.z - CONTACT_HEIGHT[sw.b.type]) > 0.01)) {
      const weight = smooth(clamp(1 - Math.abs(sw.ph - sw.c) / 0.09));
      if (weight > 0) {
        p.root.updateMatrixWorld(true);
        const target = p.torso.worldToLocal(V(...sw.b.at, sw.b.z)).sub(p.arm.position);
        const dir = target.clone().normalize(), pole = new THREE.Vector3(0, 0, sw.b.bh ? -1 : 1);
        pole.addScaledVector(dir, -pole.dot(dir)).normalize();
        const wristQ = OVERHEAD[sw.b.type] ? p.wrist.quaternion.clone() : new THREE.Quaternion();
        const foreVector = new THREE.Vector3(0, 0.42, 0).applyQuaternion(wristQ).add(new THREE.Vector3(0, R.fore, 0));
        const length = foreVector.length();
        const d = clamp(target.length(), length - R.upper + 0.001, length + R.upper - 0.001), along = (R.upper ** 2 - length ** 2 + d * d) / (2 * d);
        const joint = dir.clone().multiplyScalar(along).addScaledVector(pole, Math.sqrt(Math.max(0, R.upper ** 2 - along ** 2)));
        const q = new THREE.Quaternion().setFromUnitVectors(limbAxis, joint.clone().normalize());
        const endQ = new THREE.Quaternion().setFromUnitVectors(foreVector.normalize(), target.clone().sub(joint).normalize());
        const foreQ = q.clone().invert().multiply(endQ);
        // Fade the solve out as the swing's pose turns away from it: blending two rotations
        // that are nearly opposite flips round the other way (a racket jumping a metre
        // after a contra's contact). |dot| is 1 when they agree and 0 when half a turn apart.
        const agree = (a, b) => smooth(clamp((Math.abs(a.dot(b)) - 0.5) / 0.35));
        const w = weight * Math.min(agree(p.arm.quaternion, q), agree(p.fore.quaternion, foreQ));
        p.arm.quaternion.slerp(q, w);
        p.fore.quaternion.slerp(foreQ, w);
        p.wrist.quaternion.slerp(wristQ, w);
      }
    }
    const raised = clamp(P[7]);
    // Travel around the shoulder on an arc. Blending hand positions in a
    // straight line pulled the wrist towards the shoulder halfway up, folding
    // the elbow into a sharp right angle. Keep a gentle bend throughout.
    const freeElevation = lerp(0.22, 2.72, smooth(raised));
    freeShoulder.set(R.shoulder.x, R.shoulder.y, -R.shoulder.z);
    freeTarget.set(R.offReach * Math.sin(freeElevation), R.shoulder.y - R.offReach * Math.cos(freeElevation), -R.shoulder.z - 0.09);
    if (t >= N) {
      const applause = reducedMotion ? 0 : Math.sin(now * 0.012) * 0.04;
      // Each winner holds the handle nearest them: one with the free hand, the other with the racket hand.
      const holder = name[0] === (champions() ?? "A");
      if (!holder) { freeTarget.set(0.4, 0.45, applause); p.arm.rotation.set(0, -0.8, -2); p.fore.rotation.z = 1.8 + applause; }
      else if (name[1] === "1") freeTarget.set(0.1, 1.2, -0.42);
      else freeTarget.set(0.05, 0.05, -0.3);
    }
    p.offHand.position.copy(solveLimb(p.off, freeShoulder, freeTarget, freePole));
    for (const leg of p.legs) {
      const foot = footAt(leg.side, mechanics, R.footY);
      hipTarget.set(mechanics.hipX, R.hip - mechanics.crouch, leg.side * R.hipW);
      ankleTarget.set(foot.x, foot.y, foot.z);
      const ankle = solveLimb(leg, hipTarget, ankleTarget, kneePole);
      // Shoes stay level while the shins rotate around the ankle.
      leg.shoe.position.copy(ankle); leg.shoe.position.x += 0.045;
      leg.shoe.rotation.y = leg.side * -0.08;
    }
    if (p.drive) {
      p.drive();
      const blink = mood === "normal" && !reducedMotion && (now / 1000 + p.seed * 1.3) % 3.4 < 0.11;
      p.face.expression.value = EXPRESSIONS[blink ? "blink" : mood];
    }
  }

  // Motion probe (tests/tools only): when a page script sets window.__padelProbe, each frame
  // hands it the joints' world positions, so jerks and snaps can be found without eyes.
  if (window.__padelProbe) {
    const at = (o) => o.getWorldPosition(new THREE.Vector3()).toArray().map((v) => +v.toFixed(4));
    window.__padelProbe({ t, now, ball: ball.position.toArray(), players: Object.fromEntries(Object.entries(players).map(([name, p]) => [name, {
      root: at(p.root), hip: at(p.torso), hand: at(p.wrist), racket: p.wrist.localToWorld(new THREE.Vector3(0, 0.42, 0)).toArray().map((v) => +v.toFixed(4)), off: at(p.offHand),
      feet: p.legs.map((leg) => at(leg.shoe)), yaw: p.yaw,
    }])) });
  }
  placeCamera(k, u, s, now);
  for (const name of ["A1", "A2"]) {
    const lab = players[name].root.userData.label, dist = camera.position.distanceTo(players[name].root.position);
    // Yours also shows close up while you choose, so it's clear who you are.
    const near = name === "A2" ? 1.5 : 9;
    lab.material.opacity = ((name === "A1" || t !== k) && swing(name)) || t >= N || (name === "A1" && t === k && b.who[0] === "B" && b.type === "smash") ? 0 : clamp((dist - near) / 4); // nor over an opponent filling the picture
    lab.scale.set(1.2, 0.45, 1).multiplyScalar(clamp(dist / 16, name === "A2" ? 0.55 : 0.8, 1.6));
  }

  const kc = Math.round(t);
  renderCard(kc);
  // The closing card waits for the trophy: it must not flash up while the last ball lands.
  const co = reducedMotion ? 1 : kc >= N ? (t >= N ? clamp((ceremonyAge - 2.8) / 0.25) : 0) : clamp(1 - Math.abs(t - kc) / 0.14);
  card.inert = co === 0;
  card.setAttribute("aria-hidden", co === 0 ? "true" : "false");
  if (co === 1) {
    const words = [...card.querySelectorAll(".l3-tag, h2, p")].map((part) => part.textContent.trim().replace(/[.:]?$/, ".")).join(" ");
    if ($("caption-status").textContent !== words) $("caption-status").textContent = words;
  }
  if (stackedCaption.matches) {
    // On phones the caption has its own row under the court, where a sideways wipe reads as something covering it.
    card.style.opacity = String(co);
    card.style.clipPath = "none";
  } else {
    card.style.opacity = co > 0 ? 1 : 0;
    card.style.clipPath = co >= 1 ? "none" : `inset(0 ${(1 - co) * 100}% 0 0)`; // wipes on and off like a TV caption
  }
  // Phones have no commentary strip: the line takes the caption's place while the ball is in play.
  $("commentary").style.opacity = stackedCaption.matches ? String(1 - co) : "";
  card.style.pointerEvents = co > 0.6 ? "auto" : "none";

  const score = scoreAt(beats, t);
  // At full time the bug shows points won, so it agrees with the result line on the closing card.
  $("ptsA").textContent = (t >= N || b.pt === 4) ? String(score.a) : (b.pt === 4 ? String(score.a) : SCORE[score.a] ?? String(score.a));
  $("ptsB").textContent = (t >= N || b.pt === 4) ? String(score.b) : (b.pt === 4 ? String(score.b) : SCORE[score.b] ?? String(score.b));
  $("chName").textContent = t >= N ? "Final score" : b.pt === 4 ? "Bonus point" : `${b.pt + 1}/4 · ${CHAPTERS[b.pt]}`;
  if (b.win && t < N) {
    const signature = `${b.pt}:${b.winner ?? "A"}`;
    if (shownCall !== signature) {
      shownCall = signature;
      callout.innerHTML = `<div><span>Point ${b.winner === "B" ? "Opponents" : "Ferreira"}</span><b>${(b.pt === 4 ? String(score.a) : SCORE[score.a] ?? String(score.a))}–${(b.pt === 4 ? String(score.b) : SCORE[score.b] ?? String(score.b))}</b></div>`;
    }
    // Update the numbers at the point-ending bounce, not at the take-back.
    callout.querySelector("b").textContent = `${(b.pt === 4 ? String(score.a) : SCORE[score.a] ?? String(score.a))}–${(b.pt === 4 ? String(score.b) : SCORE[score.b] ?? String(score.b))}`;
    const c2 = clamp(1 - Math.abs(u - 0.82) / 0.13);
    callout.style.opacity = u < FLY ? 0 : clamp(c2 * 3);
    callout.style.clipPath = `inset(0 ${(1 - clamp(c2 * 2)) * 50}% 0 ${(1 - clamp(c2 * 2)) * 50}%)`;
  } else callout.style.opacity = 0;
  syncDecisionUI(score);

  for (let p = 0; p < bars.length; p++) {
    const ks = beats.map((x, i) => (x.pt === p ? i : -1)).filter((i) => i >= 0);
    bars[p].parentElement.hidden = ks.length === 0;
    bars[p].style.width = ks.length ? clamp((t - ks[0]) / ks.length) * 100 + "%" : "0%";
  }
  // A disabled button drops the keyboard's place on the page, so hand it on first.
  if (t <= 0.001 && document.activeElement === backBtn) nextBtn.focus({ preventScroll: true });
  backBtn.disabled = t <= 0.001;
  const at = Math.round(goal);
  nextBtn.disabled = false;
  const waitingForChoice = atDecision() && Math.abs(goal - t) < 0.0015;
  // Nothing to press for while the ball is on its way to a decision or to the end of the match.
  const watching = t !== goal && limitGoal(Math.floor(goal + 1e-6) + 1) <= goal || (t >= N && !canReplay());
  nextBtn.setAttribute("aria-disabled", String(watching));
  nextBtn.textContent = watching ? "Playing…" : waitingForChoice ? "Choose your shot" : at >= N ? "Play again" : firstOfPoint(at) ? "Serve" : beats[at].win ? "Finish the point" : "Next shot";

  if (renderer && !window.__padelProbe?.skipDraw) renderer.render(scene, camera);
  placeTargets();
}

function resize() {
  if (!renderer) return;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  // Resizing clears the canvas after this frame's render, so draw again or a blank frame shows
  // (on phones the court resizes with every caption).
  if (started) renderer.render(scene, camera);
  placeTargets();
}
const resizeObserver = new ResizeObserver(resize);
resizeObserver.observe(canvas);
resize();

const selections = new Map();
// Decisions in the active timeline; the bonus point adds its own once unlocked.
const decisionIndexes = () => beats.flatMap((beat, index) => shotDecisions[beat.contentKey] ? [index] : []);
const mainDecisions = decisionIndexes();
const baseBeat = (index) => index < choreography.length ? choreography[index] : tieBreak[index - choreography.length];
let shownDecision = null, shownFeedback = null;
const choicePending = (index) => Boolean(beats[index] && shotDecisions[beats[index].contentKey] && !selections.has(index));
/** Resting at a decision, answered or not: after going Back, the main button offers the cards again rather than repeating the old shot. */
const atDecision = () => Boolean(shotDecisions[beats[Math.round(t)]?.contentKey]) && Math.abs(t - Math.round(t)) < 0.0015;
function limitGoal(requested) {
  const destination = clamp(requested, 0, N);
  return decisionIndexes().find((index) => index < destination && !selections.has(index)) ?? destination;
}
function restoreChoices(from) {
  if (from < choreography.length) {
    beats.splice(choreography.length); N = beats.length;
    root.dataset.tieBreak = "false";
  }
  ceremonyStart = null;
  for (const index of decisionIndexes()) {
    if (index < from) continue;
    selections.delete(index);
    const base = structuredClone(baseBeat(index)), copy = index < choreography.length ? content[base.contentKey] : bonus[index - choreography.length];
    beats[index] = prepareBeat({ ...base, ...copy, html: linkMarkup(copy.links ?? []) }, index);
  }
  shownCard = shownCall = -1;
  shownDecision = shownFeedback = null;
  delete root.dataset.selectedShot;
}
function applyChoice(index, option) {
  restoreChoices(index);
  selections.set(index, option);
  Object.assign(beats[index], structuredClone(option.patch), { winner: option.winner });
  // prepareBeat consumes raw milliseconds, so restore them before rebuilding.
  beats[index].ms = option.patch.ms ?? baseBeat(index).ms ?? SHOT[beats[index].type].ms;
  prepareBeat(beats[index], index);
  if (index < choreography.length && mainDecisions.every((i) => selections.get(i)?.winner === "A")) {
    beats.push(...tieBreak.map((beat, i) => ({...structuredClone(beat), ...bonus[i], html: linkMarkup(bonus[i].links ?? [])})));
    N = beats.length;
    for (let i = choreography.length; i < N; i++) prepareBeat(beats[i], i);
    root.dataset.tieBreak = "true";
  }
  root.dataset.selectedShot = option.id;
}
// Little flight diagrams on the shot cards, by shot type.
// Where the ball is struck in each diagram: the start of its path below.
const SHOT_BALL = { flat: [10, 34], drive: [10, 42], lob: [10, 44], smash: [14, 8], bandeja: [12, 16], vibora: [12, 14], bajada: [14, 8] };
const SHOT_ICON = {
  volley: "M14 40 L106 14", flat: "M10 34 L110 30", drive: "M10 42 L110 22",
  chiquita: "M14 40 Q50 30 84 22", lob: "M10 44 Q60 -16 110 36", smash: "M14 8 L78 44 L108 30",
  bandeja: "M12 16 Q62 10 108 40", vibora: "M12 14 Q50 40 78 26 T110 40", bajada: "M14 8 Q40 40 108 34",
};
// Where the option sends the ball: its first bounce for a winner, otherwise where it's aimed,
// carried on into the opponents' half so a shot that ends in the net doesn't give itself away.
function aimOf(index, option) {
  const base = baseBeat(index), at = base.at;
  const pts = option.patch.win ?? base.win ?? [];
  const pt = (option.winner === "A" && pts.find((q) => q.z === 0 && !q.net)) || pts[0];
  if (!pt) return null;
  let [x, y] = pt.p;
  if (pt.net || (x - 10) * (at[0] - 10) >= 0) {
    const to = at[0] < 10 ? 15 : 5, k = (to - at[0]) / ((x - at[0]) || 1e-6);
    x = to; y = at[1] + (y - at[1]) * k;
  }
  return [clamp(x, 0.8, 19.2), clamp(y, 0.6, 9.4)];
}
function buildTargets(index, decision) {
  targetAims = decision.options.map((option) => ({ id: option.id, aim: aimOf(index, option) }));
  targets.querySelectorAll("[data-target]").forEach((ring) => ring.remove());
  targets.insertAdjacentHTML("beforeend", targetAims.map(({ id }, n) => `<div class="target" data-target="${id}"><i>${n + 1}</i></div>`).join(""));
  setHotShot(null);
  placeTargets();
}
function setHotShot(id) {
  targets.dataset.hot = id ?? "";
  targets.querySelectorAll("[data-target]").forEach((ring) => ring.classList.toggle("on", ring.dataset.target === id));
  placeTargets();
}
const screenOf = (v, w, h) => { const q = v.clone().project(camera); return [(q.x + 1) / 2 * w, (1 - q.y) / 2 * h]; };
function placeTargets() {
  const panel = $("choice");
  if (!panel.open || !handLayout.matches || !camera) return;
  const view = canvas.parentElement.getBoundingClientRect(), box = root.getBoundingClientRect();
  // The card hand sits inside the court's bottom-right corner, above the commentary strip.
  root.style.setProperty("--court-right", `${Math.round(box.right - view.right)}px`);
  root.style.setProperty("--court-bottom", `${Math.round(box.bottom - view.bottom)}px`);
  const w = view.width, h = view.height;
  const placed = [];
  let allSeen = true;
  targetAims.forEach(({ id, aim }) => {
    const ring = targets.querySelector(`[data-target="${id}"]`);
    if (!ring || !aim) return;
    let [x, y] = screenOf(V(aim[0], aim[1], 0), w, h);
    // Shots to the same corner: side by side, in the nearest free place, so every number can be read.
    const free = (x) => placed.every(([px, py]) => Math.abs(x - px) > 63 || Math.abs(y - py) >= 40);
    if (!free(x)) x = placed.flatMap(([px]) => [px - 64, px + 64]).filter(free).sort((a, b) => Math.abs(a - x) - Math.abs(b - x))[0];
    placed.push([x, y]);
    ring.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    // One ring out of the picture or under the cards or caption, and none is shown: a partial set
    // looks like a hint, and the cards do the choosing.
    const under = (el) => { const r = el.getBoundingClientRect(); return x + 34 > r.left - view.left && x - 34 < r.right - view.left && y + 16 > r.top - view.top && y - 40 < r.bottom - view.top; };
    if (x < 36 || x > w - 36 || y < 44 || y > h - 20 || under($("choice-title")) || under($("choice-options")) || under(card) || under(root.querySelector(".bug"))) allSeen = false;
  });
  targets.dataset.seen = String(allSeen);
  const hot = targetAims.find(({ id }) => id === targets.dataset.hot);
  if (!hot?.aim) { targetPath.removeAttribute("d"); return; }
  const [x0, y0] = screenOf(ball.position, w, h), [x1, y1] = screenOf(V(hot.aim[0], hot.aim[1], 0), w, h);
  const lift = Math.hypot(x1 - x0, y1 - y0) * 0.35;
  targetPath.setAttribute("d", `M${x0.toFixed(1)} ${y0.toFixed(1)} Q${((x0 + x1) / 2).toFixed(1)} ${(Math.min(y0, y1) - lift).toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`);
}
function chooseShot(id) {
  const index = Math.round(t), beat = beats[index];
  if (!beat || Math.abs(t - index) > 0.0015 || Math.abs(goal - t) > 0.0015) return;
  const option = shotDecisions[beat.contentKey]?.options.find((option) => option.id === id);
  if (!option) return;
  applyChoice(index, option);
  trailPts = [];
  goal = limitGoal(index + 1);
  autoStart = 0;
  $("choice").close();
  $("choice").hidden = true;
  targets.hidden = true;
  // Keep keyboard users on a stable control when the option buttons disappear.
  root.focus({ preventScroll: true });
  render(performance.now());
}
function syncDecisionUI(score) {
  const index = Math.round(t);
  const decision = beats[index] && shotDecisions[beats[index].contentKey];
  const visible = decision && Math.abs(t - index) < 0.0015 && Math.abs(goal - t) < 0.0015;
  const panel = $("choice");
  if (!visible && panel.open) panel.close();
  panel.hidden = !visible;
  if (!visible) shownDecision = null;
  root.dataset.pendingChoice = visible && choicePending(index) ? beats[index].contentKey : "";
  if (visible) {
    const signature = `${index}:${selections.get(index)?.id ?? "pending"}`;
    if (signature !== shownDecision) {
      shownDecision = signature;
      $("choice-title").textContent = decision.title;
      $("choice-tag").textContent = beats[index].who === "A2" ? "Your shot" : "Call Francisco's shot";
      $("choice-situation").textContent = decision.situation;
      $("choice-options").innerHTML = decision.options.map((option, n) => `<button type="button" data-shot="${option.id}" aria-pressed="${selections.get(index)?.id === option.id}" aria-keyshortcuts="${n + 1}"><svg class="shot-icon" viewBox="0 0 120 52" aria-hidden="true"><path d="${SHOT_ICON[option.patch.type] ?? SHOT_ICON.volley}"${option.patch.type === "chiquita" ? ' stroke-dasharray="5 6"' : ""} /><line x1="6" y1="47" x2="114" y2="47" /><line x1="60" y1="47" x2="60" y2="31" /><circle cx="${SHOT_BALL[option.patch.type]?.[0] ?? 14}" cy="${SHOT_BALL[option.patch.type]?.[1] ?? 40}" r="4.5" /></svg><strong>${escapeText(option.label)}</strong><span>${escapeText(option.hint)}</span><em aria-hidden="true">${escapeText(option.short)}</em><i aria-hidden="true">${n + 1}</i></button>`).join("");
      buildTargets(index, decision);
      // Not modal: the court stays live so its target rings can be clicked too.
      const focused = document.activeElement;
      panel.show();
      // Keyboard users land on the first shot; otherwise on the dialog itself, so no answer looks picked.
      // Someone reading elsewhere on the page keeps their place.
      if (focused && focused !== document.body && !root.contains(focused)) focused.focus({ preventScroll: true });
      else (byKeyboard ? $("choice-options").firstElementChild : panel).focus({ preventScroll: true });
    }
  }
  targets.hidden = !visible || !panel.open;
  const feedback = $("choice-feedback");
  const option = selections.get(score.last);
  const signature = option ? `${score.last}:${option.id}` : "";
  feedback.hidden = !option || Boolean(visible);
  if (signature !== shownFeedback) {
    shownFeedback = signature;
    const resultDetails = feedback.closest("details");
    resultDetails.open = false;
    $("result-summary").textContent = option ? `${option.winner === "A" ? "Point Ferreira · Why it worked" : "Point opponents · Why it failed"}` : "Last point";
    feedback.textContent = option ? `${beats[score.last].shot}. ${option.winner === "A" ? "Point Ferreira." : "Point opponents."} ${option.explanation}` : "";
  }
}
/** Only once the closing card has been up for a moment: a hurried extra press must not wipe the match. */
const canReplay = () => t >= N && ceremonyAge >= 3.8;
function next() {
  if (goal >= N) {
    if (!canReplay()) return;
    restoreChoices(0); t = goal = 0; trailPts = []; autoStart = 0;
    render(performance.now()); return;
  }
  if (atDecision() && Math.abs(goal - t) < 0.0015) {
    $("choice").show();
    ($("choice-options").querySelector("[aria-pressed=true]") ?? $("choice-options").querySelector("button"))?.focus(); return;
  }
  if (goal > Math.ceil(t - 1e-6)) return; // one shot in the queue at most, so no caption flies past unread
  goal = limitGoal(Math.floor(goal + 1e-6) + 1);
  autoStart = 0;
}
function back() { goal = Math.max(0, Math.ceil(goal - 1e-6) - 1); autoStart = 0; }
listen($("choice-close"), "click", () => {
  $("choice").close();
  targets.hidden = true;
  nextBtn.focus({ preventScroll: true });
});
listen($("choice"), "cancel", () => { nextBtn.focus({ preventScroll: true }); });
listen($("choice-options"), "click", (event) => {
  const button = event.target.closest("[data-shot]");
  if (!button) return;
  picked = { x: event.clientX, y: event.clientY, at: event.timeStamp };
  chooseShot(button.dataset.shot);
});
// The sheet closes at once on phones, so the second tap of a double tap would press whatever is under it.
let picked = null;
listen(root, "click", (event) => {
  if (!picked || !event.detail || event.timeStamp - picked.at > 450 || Math.hypot(event.clientX - picked.x, event.clientY - picked.y) > 24) return;
  event.preventDefault(); event.stopPropagation();
}, { capture: true });
// A non-modal dialog gets no "cancel" on Escape, so handle it here. The arrows move between the cards.
listen($("choice"), "keydown", (event) => {
  if (event.key === "Escape") { event.preventDefault(); $("choice").close(); targets.hidden = true; nextBtn.focus({ preventScroll: true }); }
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key], cards = [...$("choice-options").children];
  const at = cards.indexOf(event.target.closest("[data-shot]"));
  if (step && at >= 0) { event.preventDefault(); cards[(at + step + cards.length) % cards.length].focus(); }
});
listen($("choice"), "close", () => { targets.hidden = true; setHotShot(null); });
for (const [kind, on] of [["pointerover", true], ["focusin", true], ["pointerout", false], ["focusout", false]]) {
  listen($("choice-options"), kind, (event) => setHotShot(on ? event.target.closest("[data-shot]")?.dataset.shot ?? null : null));
  listen(targets, kind, (event) => setHotShot(on ? event.target.closest("[data-target]")?.dataset.target ?? null : null));
}
listen(targets, "click", (event) => {
  const ring = event.target.closest("[data-target]");
  if (ring) chooseShot(ring.dataset.target);
});

let prev = performance.now();
function frame(now) {
  if (disposed) return;
  if (document.hidden) { prev = now; frameId = requestAnimationFrame(frame); return; }
  const dt = Math.min(64, now - prev); prev = now;
  const before = t;
  if (reducedMotion) {
    t = goal;
  } else if (now < fx.freeze) {
    // hit-stop: the world holds for a few frames at contact
  } else if (t === 0 && goal > 0 && bounceAt(now) < 1) {
    // Serve pressed mid-bounce: the ball comes back to his hand first
  } else if (t !== goal) {
    const fwd = goal > t;
    const seg = fwd ? Math.min(Math.floor(t + 1e-6), N - 1) : Math.max(Math.ceil(t - 1e-6) - 1, 0);
    const step = dt / (fwd ? beats[seg].ms * (beats[seg].win ? 1.5 : 1.2) : 420);
    t = fwd ? Math.min(goal, t + step) : Math.max(goal, t - step);
  } else if (mode === "auto" && t < N && !choicePending(Math.round(t))) {
    if (!autoStart) {
      autoStart = now;
      autoMs = 1600 + 42 * (beats[t].title.length + beats[t].body.length) + (beats[t].html ? 2500 : 0);
    }
    const p = (now - autoStart) / autoMs;
    const bar = $("timer");
    if (bar) bar.style.width = clamp(p) * 100 + "%";
    if (p >= 1) next();
  }
  if (!reducedMotion && t > before && t - before < 0.5) events(before, t, now, true);
  if (!reducedMotion || t !== before || shownCard !== Math.round(t)) render(now);
  frameId = requestAnimationFrame(frame);
}

listen(nextBtn, "click", next);
listen(backBtn, "click", back);
// On the document, because nothing is focused after arriving by the ball or clicking around the court.
let byKeyboard = false;
listen(document, "pointerdown", () => { byKeyboard = false; }, { capture: true });
listen(document, "keydown", (e) => {
  byKeyboard = true;
  if (e.target !== document.body && !root.contains(e.target)) return;
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.target.closest("a, input, textarea, select")) return;
  const pressable = e.target.closest("button, summary");
  if (e.key === "ArrowRight" || (e.key === " " && !pressable)) { e.preventDefault(); if (!e.repeat) next(); }
  if (e.key === "ArrowLeft") { e.preventDefault(); if (!e.repeat) back(); }
  const option = $("choice").open && /^[1-9]$/.test(e.key) && $("choice-options").children[+e.key - 1];
  if (option) { e.preventDefault(); chooseShot(option.dataset.shot); }
});

const HINTS = {
  click: "Next, Space or → plays the next shot.",
  auto: "Auto plays the rallies and stops for you to pick a shot. Click plays one shot at a time.",
};
root.querySelectorAll(".modes button").forEach((btn) => listen(btn, "click", () => {
  mode = btn.dataset.mode;
  root.dataset.mode = mode;
  root.querySelectorAll(".modes button").forEach((x) => x.setAttribute("aria-pressed", x === btn));
  hint.textContent = HINTS[mode];
  goal = limitGoal(Math.round(goal)); autoStart = 0;
  const bar = $("timer"); if (bar) bar.style.width = 0;
}));

// Context loss keeps the readable story and navigation available.
listen(canvas, "webglcontextlost", (event) => {
  event.preventDefault();
  dispose();
  onError();
});
function syncMotionControls() {
  root.dataset.motion = reducedMotion ? "reduced" : "full";
  const motionButton = $("motion");
  $("motion-summary").textContent = reducedMotion ? "Animation off" : "Animation on";
  motionButton.textContent = reducedMotion ? "Enable match animation" : "Disable match animation";
  motionButton.setAttribute("aria-pressed", String(!reducedMotion));
  $("motion-note").textContent = reducedMotion
    ? "Animation is off. You can enable it just for this portfolio."
    : "Match animation is on. You can turn it off at any time.";
  root.querySelectorAll('[data-mode="auto"]').forEach((button) => {
    button.disabled = reducedMotion;
    button.title = reducedMotion ? "Enable match animation to use this mode." : "";
  });
  root.querySelectorAll(".modes button").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.mode === mode)));
  root.dataset.mode = mode;
  hint.textContent = reducedMotion ? "Reduced motion: Next and Back move directly between captions." : HINTS[mode];
}
function setMotion(reduce) {
  reducedMotion = reduce;
  if (reduce) {
    // Stop autoplay and settle on a caption when opting out mid-rally.
    mode = "click";
    t = goal = Math.round(t);
    trailPts = [];
    fx.shake = fx.kick = fx.freeze = 0;
    root.querySelectorAll("*").forEach((element) => element.getAnimations().forEach((animation) => animation.cancel()));
  }
  autoStart = 0;
  syncMotionControls();
  render(performance.now());
}
listen($("motion"), "click", () => {
  motionOverride = reducedMotion ? "full" : "reduced";
  try { localStorage.setItem("padel:motion", motionOverride); } catch { /* Keep the choice for this visit. */ }
  setMotion(motionOverride === "reduced");
  const settings = $("motion").closest("details");
  settings.open = false;
  settings.querySelector("summary").focus({ preventScroll: true });
});
listen(motionPreference, "change", (event) => {
  if (motionOverride === null) setMotion(event.matches);
});
syncMotionControls();
listen(document, "visibilitychange", () => {
  autoStart = 0;
  if (document.hidden) ac?.suspend().catch(() => {});
  else if (!muted) ac?.resume().catch(() => {});
});
// Leaving for a project page (or anywhere else) keeps the rally, so coming back resumes the same shot.
function saveProgress() {
  const at = clamp(Math.round(t), 0, N);
  const progress = { at, point: beats[Math.min(at, N - 1)].pt + 1, finished: at >= N, choices: [...selections].map(([index, option]) => [index, option.id]) };
  try { sessionStorage.setItem(RESUME_KEY, JSON.stringify(progress)); } catch { /* The match restarts next time. */ }
}
listen(window, "pagehide", saveProgress);
if (resume) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(RESUME_KEY) ?? "null");
    for (const [index, id] of (saved?.choices ?? []).sort((a, b) => a[0] - b[0])) {
      const option = shotDecisions[beats[index]?.contentKey]?.options.find((option) => option.id === id);
      if (!option) break;
      applyChoice(index, option);
    }
    if (saved?.at > 0) t = goal = limitGoal(Math.min(saved.at, N));
  } catch { /* Start from the first serve. */ }
}
root.dataset.mode = "click";
root.dataset.ready = "true";
if (!document.activeElement || document.activeElement === document.body) {
  // Reading starts here, but nobody pressed Tab: no outline around the whole match until they do.
  root.dataset.quietFocus = "";
  root.focus({ preventScroll: true });
  listen(root, "blur", () => { delete root.dataset.quietFocus; }, { once: true });
}
syncTheme();
started = true;
// The first frame draws what is out of view too, so nothing is set up for the first time in the middle of a rally.
const unseen = [];
scene.traverse((object) => { if (object.frustumCulled) { object.frustumCulled = false; unseen.push(object); } });
render(performance.now());
for (const object of unseen) object.frustumCulled = true;
frameId = requestAnimationFrame(frame);
// A visitor who pressed Serve on the home page gets the serve, after a moment to take in the court.
let serveTimer = 0;
if (autoServe && !reducedMotion) serveAfter.then(() => {
  if (disposed) return;
  bounceFrom = performance.now() + 100;
  serveTimer = setTimeout(() => { if (!disposed && t === 0 && goal === 0) next(); }, 100 + BOUNCES * BOUNCE_EVERY);
});
if (onCourt) {
  ballInFlight = true;
  serveAfter.then(() => { ballInFlight = false; });
  const w = canvas.clientWidth, h = canvas.clientHeight;
  render(performance.now()); // the first frame posed him; this one has the ball in that hand
  const spot = heldBall().clone(), edge = new THREE.Vector3(0, 0.128, 0).applyQuaternion(camera.quaternion);
  const [x, y] = screenOf(spot, w, h), [ex, ey] = screenOf(edge.add(spot), w, h);
  onCourt(x, y, Math.max(6, Math.hypot(ex - x, ey - y) * 2));
}
return dispose;

function dispose() {
  if (disposed) return;
  saveProgress();
  disposed = true;
  clearTimeout(serveTimer);
  cancelAnimationFrame(frameId);
  if ($("choice").open) $("choice").close();
  eventsController.abort();
  resizeObserver.disconnect();
  themeObserver.disconnect();
  root.querySelectorAll("*").forEach((element) => element.getAnimations().forEach((animation) => animation.cancel()));
  if (ac) { ac.close().catch(() => {}); ac = null; }
  const geometries = new Set(), materials = new Set(), textures = new Set();
  scene.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    if (object.material) for (const material of [object.material].flat()) {
      materials.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
  textures.forEach((texture) => texture.dispose());
  glassTex.dispose();
  renderer.dispose();
  delete root.dataset.ready;
}

}
