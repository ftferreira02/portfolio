// The players' modelled bodies, heads, hair and kit, made in Blender for Padel Rush and
// copied here by scripts/padel-cast.sh. Bodies are skinned: each bone follows one node of
// the match's player rig, the way the game drives them (player_view.gd _drive_body), so the
// existing choreography and swing poses move them unchanged.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";

/** Rig dimensions in metres before `scale`, the game's cast rig (player_view.gd RIG). */
export const RIG = {
  scale: 1.3, hip: 0.56, hipW: 0.105, thigh: 0.26, shin: 0.27, footY: 0.08,
  shoulder: [0, 0.388, 0.195], upper: 0.21, fore: 0.2, racket: 0.42, offUpper: 0.21, offFore: 0.2,
  head: [0.012, 0.6 * 0.85 + 0.155 * 0.2 / 0.15, 0], headScale: [0.95 * 0.2 / 0.15, 1.04 * 0.2 / 0.15, 0.95 * 0.2 / 0.15],
};
export const BUILD_WIDTH = { lean: 0.93, regular: 1, broad: 1.12 };
const INK = 0x0b1020;
const HELPER_TURN = 0.3; // how far the shoulder helper bones turn with the arm

/** Who plays: Ferreira, the visitor (his partner), and the opponents. Colours are sRGB hex. */
export const LOOKS = {
  A1: { skin: "e8b48e", hair: "2a1c12", cut: "crop", headwear: "headband", gear: "ffffff", build: "regular", brow: 0 },
  A2: { skin: "c98f68", hair: "141414", cut: "quiff", headwear: null, build: "lean", brow: -0.1 },
  B1: { skin: "f0c39f", hair: "6b4423", cut: "curly", headwear: "visor", gear: "f4f6fb", build: "regular", brow: 0.15 },
  B2: { skin: "9c6a48", hair: "1a1a1a", cut: "buzz", headwear: null, build: "broad", brow: 0.15, facial: 1 },
};

/** Loads every body and prop the four looks use. Rejects if any file fails. */
export async function loadCast(base = "/padel/cast/") {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const looks = Object.values(LOOKS);
  const names = new Set(["head", "shoe", "racket_round"]);
  for (const l of looks) { names.add(`body_${l.build}`); names.add(`hair_${l.cut}`); if (l.headwear) names.add(`headwear_${l.headwear}`); }
  const [rigs, ...models] = await Promise.all([
    fetch(base + "rigs.json").then((r) => { if (!r.ok) throw new Error(`rigs.json: ${r.status}`); return r.json(); }),
    ...[...names].map((n) => loader.loadAsync(`${base}${n}.glb`)),
  ]);
  return { rigs, models: Object.fromEntries([...names].map((n, i) => [n, models[i].scene])) };
}

// ---------- Materials ----------
/**
 * The ink outline as the game draws it (ink.gdshader): the mesh again, inside out, pushed
 * out along its normals and back from the camera, so only real silhouettes get a line, not
 * the seams where two parts of one body meet. Works for skinned meshes too.
 */
const inks = new Map();
function inkMaterial(width, push) {
  const key = `${width.toFixed(4)}:${push}`;
  if (!inks.has(key)) {
    const m = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader
        .replace("#include <skinning_vertex>", `#include <skinning_vertex>
#ifdef USE_SKINNING
  transformed += normalize(objectNormal) * ${width.toFixed(4)};
#else
  transformed += normalize(normal) * ${width.toFixed(4)};
#endif`)
        .replace("#include <project_vertex>", `#include <project_vertex>
  mvPosition.xyz *= 1.0 + ${push.toFixed(3)} / length(mvPosition.xyz); // away along the line of sight: straight back would slide it sideways near the frame's edges
  gl_Position = projectionMatrix * mvPosition;`);
    };
    m.customProgramCacheKey = () => "ink:" + key;
    inks.set(key, m);
  }
  return inks.get(key);
}

// The face, drawn from distance fields over the head's sphere UVs (face.gdshader): sharp at
// any size, and the expression is a uniform.
const FACE_GLSL = /* glsl */ `
uniform vec3 faceHair; uniform vec3 faceBrow; uniform vec3 faceInk;
uniform int expression; uniform float brow; uniform int facial;
float fill(float d, float aa) { return clamp(0.5 - d / aa, 0.0, 1.0); }
float ell(vec2 p, vec2 c, vec2 r) { vec2 q = (p - c) / r; return (length(q) - 1.0) * min(r.x, r.y); }
float seg(vec2 p, vec2 a, vec2 b) { vec2 ab = b - a; float t = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0); return length(p - (a + ab * t)); }
float rbox(vec2 p, vec2 h, float r) { vec2 q = abs(p) - h + vec2(r); return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - r; }
vec3 faceEye(vec3 col, vec2 e, float aa) {
  vec2 c = vec2(0.225, -0.035);
  float mood = expression == 3 ? -0.9 : (expression == 4 ? 0.8 : (expression == 2 ? -0.3 : 0.0));
  float tilt = brow + mood;
  float by = 0.13 + (expression == 2 ? 0.03 : (expression == 4 ? -0.015 : 0.0));
  // A brow with a slight arch, thinner than the eye.
  vec2 b0 = vec2(0.13, by - tilt * 0.035), b1 = vec2(0.225, by + 0.018), b2 = vec2(0.33, by + tilt * 0.03 - 0.004);
  col = mix(col, faceBrow, fill(min(seg(e, b0, b1), seg(e, b1, b2)) - 0.021, aa));
  if (expression == 1 || expression == 2) { // shut, or smiling shut: one curved line
    float up = expression == 2 ? 1.0 : -1.0;
    vec2 q = vec2(e.x - c.x, (e.y - c.y) * up);
    float arc = abs(length(q - vec2(0.0, -0.045)) - 0.08) - 0.016;
    return mix(col, faceInk, fill(max(arc, -q.y - 0.02), aa));
  }
  float s = ell(e, c, vec2(0.062, 0.09));
  if (expression == 4) s = max(s, (e.y - c.y) - 0.045 - (e.x - c.x) * 0.25); // the lid comes down
  col = mix(col, faceInk, fill(s, aa));
  return mix(col, vec3(1.0), fill(length(e - c - vec2(0.018, 0.03)) - 0.021, aa));
}
vec3 faceMouth(vec3 col, vec2 p, float aa) {
  vec2 m = vec2(p.x, p.y + 0.325);
  if (expression == 2) { // a big open smile
    float d = max(ell(m, vec2(0.0, 0.03), vec2(0.15, 0.125)), m.y - 0.025);
    col = mix(col, vec3(0.16, 0.02, 0.03), fill(d, aa));
    col = mix(col, vec3(0.75, 0.16, 0.15), fill(max(d + 0.012, ell(m, vec2(0.0, -0.1), vec2(0.085, 0.05))), aa));
    col = mix(col, vec3(1.0), fill(max(d + 0.006, 0.006 - m.y), aa));
    return mix(col, faceInk, fill(abs(d) - 0.009, aa));
  }
  if (expression == 4) return mix(col, faceInk, fill(seg(m, vec2(-0.07, 0.0), vec2(0.07, 0.0)) - 0.014, aa));
  // A smile, or upside down when the point is lost.
  float up = expression == 3 ? -1.0 : 1.0, r = 0.16;
  vec2 q = vec2(m.x, m.y * up);
  return mix(col, faceInk, fill(max(abs(length(q - vec2(0.0, r - 0.02)) - r) - 0.014, abs(q.x) - 0.115 + max(q.y - 0.1, 0.0)) + (q.y > 0.1 ? 1.0 : 0.0), aa));
}
vec3 face(vec3 skin, vec2 uv) {
  vec3 d = vec3(sin(PI2 * uv.x) * sin(PI * uv.y), cos(PI * uv.y), cos(PI2 * uv.x) * sin(PI * uv.y));
  vec3 col = skin;
  if (d.x <= 0.0) return col;
  vec2 p = vec2(d.z, d.y) / 1.3;
  float aa = max(fwidth(p.x) + fwidth(p.y), 0.0015);
  float front = smoothstep(0.1, 0.25, d.x);
  vec2 side = vec2(abs(p.x), p.y);
  col = mix(col, skin * vec3(1.0, 0.62, 0.55), 0.4 * front * (1.0 - smoothstep(0.03, 0.12, length(side - vec2(0.36, -0.17)))));
  if (facial == 1) { // a short beard along the jaw, open round the mouth
    float bd = p.y - (-0.35 + side.x * side.x * 0.62);
    bd = max(bd, -ell(p, vec2(0.0, -0.3), vec2(0.17, 0.085)));
    col = mix(col, mix(faceHair, skin, 0.22), fill(bd, aa) * front);
  }
  col = faceEye(col, side, aa);
  return faceMouth(col, p, aa);
}
`;
export const EXPRESSIONS = { normal: 0, blink: 1, happy: 2, sad: 3, focus: 4 };
function faceMaterial(toon, look) {
  const hair = new THREE.Color("#" + look.hair);
  const brow = hair.getHSL({}).l > 0.6 ? hair.clone().multiplyScalar(0.5) : hair.clone().multiplyScalar(0.6).lerp(new THREE.Color(INK), 0.45);
  const uniforms = {
    faceHair: { value: hair }, faceBrow: { value: brow }, faceInk: { value: new THREE.Color(INK) },
    expression: { value: 0 }, brow: { value: look.brow ?? 0 }, facial: { value: look.facial ?? 0 },
  };
  const m = toon(new THREE.Color("#" + look.skin));
  m.defines = { ...m.defines, USE_UV: "" };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\n" + FACE_GLSL)
      .replace("#include <color_fragment>", "#include <color_fragment>\n  diffuseColor.rgb = face(diffuseColor.rgb, vUv);");
  };
  m.customProgramCacheKey = () => "face";
  m.userData.uniforms = uniforms;
  return m;
}

// ---------- Assembly ----------
const worldScale = (o) => o.getWorldScale(new THREE.Vector3()).x;

/** Swaps each mesh's material for ours by its Blender material name, and adds the ink. */
function dress(model, mats, { line = 0.017, push = 0.07, shadows = true } = {}) {
  model.updateMatrixWorld(true);
  const meshes = [];
  model.traverse((o) => { if (o.isMesh) meshes.push(o); });
  for (const mesh of meshes) {
    const mat = mats[mesh.material.name];
    if (mat === undefined) continue;
    mesh.material = mat;
    mesh.castShadow = shadows;
    if (mesh.isSkinnedMesh) mesh.frustumCulled = false; // its bounds are the bind pose's
    const width = (typeof line === "function" ? line(mesh.material) : line) / worldScale(mesh);
    if (!width) continue;
    const outline = mesh.isSkinnedMesh ? new THREE.SkinnedMesh(mesh.geometry, inkMaterial(width, push)) : new THREE.Mesh(mesh.geometry, inkMaterial(width, push));
    if (mesh.isSkinnedMesh) { outline.bind(mesh.skeleton, mesh.bindMatrix); outline.frustumCulled = false; }
    outline.renderOrder = -1;
    mesh.add(outline);
  }
}

/**
 * Puts the modelled player on a rig built with RIG's dimensions. `p` holds the rig nodes
 * (body, torso, arm, fore, wrist, off {upper, lower}, offHand, legs [{upper, lower, shoe, side}]).
 * Returns the per-frame bone update and the face's uniforms.
 */
export function attachCast(cast, p, look, { team, toon }) {
  const teamA = team === "A";
  const tone = (hex) => toon(new THREE.Color("#" + hex));
  const skin = tone(look.skin), white = toon(new THREE.Color(0xffffff));
  const gear = look.gear && look.gear !== "ffffff" ? tone(look.gear) : white;
  const accent = toon(new THREE.Color(teamA ? 0xffd60a : 0xff4438));

  // The body: skinned to bones that follow the rig nodes.
  const body = cloneSkinned(cast.models[`body_${look.build}`]);
  body.updateMatrixWorld(true);
  p.body.add(body);
  dress(body, { skin, shirt: toon(new THREE.Color(teamA ? 0xffd60a : 0xff4438)), shorts: toon(new THREE.Color(teamA ? 0x14204d : 0xffffff)), sock: white });
  const drivers = {
    torso: [p.torso, p.torso], upper_R: [p.arm, p.arm], fore_R: [p.fore, p.fore], hand_R: [p.wrist, p.wrist],
    upper_L: [p.off.upper, p.off.upper], fore_L: [p.off.lower, p.off.lower], hand_L: [p.offHand, p.off.lower],
    shoulder_R: [p.arm, p.torso, p.arm], shoulder_L: [p.off.upper, p.torso, p.off.upper],
  };
  for (const leg of p.legs) { const s = leg.side < 0 ? "L" : "R"; drivers["thigh_" + s] = [leg.upper, leg.upper]; drivers["shin_" + s] = [leg.lower, leg.lower]; }
  const bones = [];
  let skeletonRoot = null;
  body.traverse((o) => {
    if (!o.isBone) return;
    if (!o.parent?.isBone) skeletonRoot = o;
    const x = cast.rigs[look.build][o.name], d = drivers[o.name];
    if (!x || !d) return;
    // The bone's offset from its driver node in the bind pose (both in body space).
    const rest = new THREE.Matrix4().set(x[0], x[3], x[6], x[9], x[1], x[4], x[7], x[10], x[2], x[5], x[8], x[11], 0, 0, 0, 1);
    bones.push({ bone: o, d, offset: rest.invert().multiply(o.matrixWorld) });
  });
  // Bones leave the scene graph: their world matrices are set here every frame, not derived.
  skeletonRoot?.removeFromParent();

  // Head, hair and headwear, built for a 0.15 m head.
  const head = new THREE.Group();
  head.position.set(...RIG.head); head.scale.set(...RIG.headScale);
  p.torso.add(head);
  const faceMat = faceMaterial(toon, look);
  const prop = (name, parent, mats, opts) => { const m = cast.models[name].clone(); parent.add(m); dress(m, mats, opts); return m; };
  prop("head", head, { face: faceMat }, { push: 0.16 });
  const hair = tone(look.hair);
  prop(`hair_${look.cut}`, head, { hair, accent });
  const headwear = look.headwear && prop(`headwear_${look.headwear}`, head, { cloth: gear, brim: gear }, { line: (m) => m === gear ? 0.017 : 0.006, shadows: false });
  if (look.headwear === "headband") headwear.position.y = 0.014; // clear of the brows
  if (look.headwear === "visor") headwear.scale.set(1.13, 1, 1.13); // its strap goes over the curls

  // Shoes and the racket.
  for (const leg of p.legs) {
    leg.shoe.scale.setScalar(1.3);
    prop("shoe", leg.shoe, { upper: gear === white ? white : gear, sole: gear === white ? tone("1e2436") : white, accent: toon(new THREE.Color(teamA ? 0xffd60a : 0xff3b30)), lace: white }, { line: 0.011 });
  }
  const racket = prop("racket_round", p.wrist, {
    frame: toon(new THREE.Color(teamA ? 0x161d3d : 0x2a2a2a)), face: toon(new THREE.Color(teamA ? 0x232b52 : 0x3a3a3a)),
    accent: toon(new THREE.Color(teamA ? 0xffd60a : 0xff4438)), grip: white,
  }, { line: 0.015 });

  const pos = new THREE.Vector3(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), scl = new THREE.Vector3(), tmp = new THREE.Vector3(), m = new THREE.Matrix4();
  function drive() {
    p.root.updateMatrixWorld(true);
    for (const { bone, d, offset } of bones) {
      if (d.length === 2 && d[0] === d[1]) { bone.matrixWorld.multiplyMatrices(d[0].matrixWorld, offset); continue; }
      d[0].matrixWorld.decompose(pos, q, scl);
      d[1].matrixWorld.decompose(tmp, q2, tmp);
      if (d.length > 2) { d[2].matrixWorld.decompose(tmp, q, tmp); q2.slerp(q, HELPER_TURN); }
      bone.matrixWorld.multiplyMatrices(m.compose(pos, q2, scl), offset);
    }
  }
  return { drive, face: faceMat.userData.uniforms, racket, buildWidth: BUILD_WIDTH[look.build] ?? 1 };
}
