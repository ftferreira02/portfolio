// Everything around the court: the sky, the hills on the horizon (the site logo's
// mountains), the light towers, flags and big screen, plus the toon shading tweaks
// the match relies on. engine.js owns the court, crowd, players and theme switch.
import * as THREE from "three";

/**
 * Two changes to three's toon shader, made once per page:
 * - the ramp keeps its colour, so shade leans warm instead of only getting darker;
 * - materials with the RIM define catch light along their upper edge, which lifts the
 *   players off the court without a thicker outline.
 */
export function tuneToon() {
  const lib = THREE.ShaderLib.toon;
  if (lib.fragmentShader.includes("RIM")) return;
  THREE.ShaderChunk.gradientmap_pars_fragment = THREE.ShaderChunk.gradientmap_pars_fragment
    .replace("vec3( texture2D( gradientMap, coord ).r )", "texture2D( gradientMap, coord ).rgb");
  lib.fragmentShader = lib.fragmentShader.replace("#include <opaque_fragment>", `
#ifdef RIM
  float rim = 1.0 - saturate( dot( normalize( vViewPosition ), normal ) );
  rim = smoothstep( 0.58, 0.72, rim ) * smoothstep( -0.1, 0.5, normal.y );
  outgoingLight += ( diffuseColor.rgb * 0.45 + 0.08 ) * rim;
#endif
#include <opaque_fragment>`);
}

/** Three light bands; the darker two lean warm. */
export function toonRamp() {
  const ramp = new THREE.DataTexture(new Uint8Array([128, 108, 118, 255, 205, 194, 194, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
  return ramp;
}

// Late afternoon and night. Sky colours run zenith, middle, horizon; hills far to near.
const SKIES = {
  day: { sky: [0x2f62b8, 0x7fb2ea, 0xffdfb0], sun: 0.55, hills: [0x9db4dc, 0x6f8cc4, 0x4a68a6], fog: 0xa9c0e6 },
  night: { sky: [0x050818, 0x141a44, 0x474a8c], sun: 0, hills: [0x2b2f66, 0x1c2150, 0x11163a], fog: 0x141a44 },
};

export function buildArena({ scene, toon, canvasTex, font }) {
  scene.fog = new THREE.Fog(0xffffff, 26, 90);

  const uniforms = { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, low: { value: new THREE.Color() }, sun: { value: 0 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 24), new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: "varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform vec3 top, mid, low; uniform float sun; varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec3 c = mix(low, mid, smoothstep(0.02, 0.26, d.y));
  c = mix(c, top, smoothstep(0.2, 0.8, d.y));
  c += vec3(1.0, 0.72, 0.4) * pow(max(dot(d, normalize(vec3(0.75, 0.16, 0.6))), 0.0), 14.0) * sun;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`,
  }));
  sky.renderOrder = -10; scene.add(sky);

  // Three ridgelines, each a closed ring so every camera angle has a horizon.
  const hills = [[118, 13, 15, 1.3], [104, 9, 12, 4.1], [90, 6, 9, 2.2]].map(([radius, base, swing, seed], layer) => {
    const n = 200, pos = [], index = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const ridge = 0.5 + 0.28 * Math.sin(a * 3 + seed) + 0.2 * Math.sin(a * 7 + seed * 2.3) + 0.1 * Math.abs(Math.sin(a * 13 + seed)) + 0.04 * Math.sin(a * 31 + seed);
      pos.push(Math.cos(a) * radius, -6, Math.sin(a) * radius, Math.cos(a) * radius, base + swing * ridge, Math.sin(a) * radius);
      if (i < n) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(index);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false }));
    mesh.renderOrder = -9 + layer; scene.add(mesh);
    return mesh;
  });

  const steel = new THREE.MeshBasicMaterial(), lampOff = new THREE.Color(0xc9d3ea), lampOn = new THREE.Color(0xffffff);
  const lampMat = new THREE.MeshBasicMaterial({ fog: false });
  const glowTex = canvasTex(128, 128, (g) => {
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "rgba(255,255,255,.9)"); grad.addColorStop(0.18, "rgba(214,228,255,.42)"); grad.addColorStop(0.5, "rgba(170,195,255,.1)"); grad.addColorStop(1, "rgba(150,180,255,0)");
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  });
  const glows = new THREE.Group(); scene.add(glows);
  const glow = (x, y, z, size) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    s.position.set(x, y, z); s.scale.setScalar(size); glows.add(s);
  };
  const put = (geo, mat, x, y, z, parent = scene) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };

  // Stadium towers in the corners, behind the stands.
  const towerGeo = new THREE.CylinderGeometry(0.16, 0.3, 15, 8), bulbGeo = new THREE.CircleGeometry(0.26, 16);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * 17, z = sz * 15.5;
    put(towerGeo, steel, x, 7.5, z);
    const head = new THREE.Group(); head.position.set(x, 15, z); head.lookAt(0, 0, 0); scene.add(head);
    put(new THREE.BoxGeometry(3.6, 2, 0.2), steel, 0, 0, 0, head);
    for (let i = 0; i < 10; i++) put(bulbGeo, lampMat, (i % 5 - 2) * 0.68, i < 5 ? 0.45 : -0.45, 0.12, head);
    glow(x, 15, z, 11);
  }
  // Court lights on slim poles against the side fence, as on a real padel court.
  for (const x of [-6.6, 6.6]) for (const sz of [-1, 1]) {
    put(new THREE.CylinderGeometry(0.045, 0.06, 6.2, 8), steel, x, 3.1, sz * 5.12);
    put(new THREE.BoxGeometry(0.8, 0.09, 0.5), steel, x, 6.22, sz * 4.95);
    put(new THREE.BoxGeometry(0.68, 0.03, 0.38), lampMat, x, 6.16, sz * 4.95);
    glow(x, 6.1, sz * 4.95, 2.6);
  }

  // Flags along the back of the side stands.
  const flagGeo = new THREE.PlaneGeometry(0.95, 1.9, 1, 1), poleGeo = new THREE.CylinderGeometry(0.035, 0.035, 3.6, 6);
  const cloth = [0xffd60a, 0xf2f5fc, 0x3d6db5].map((c) => { const m = toon(c); m.side = THREE.DoubleSide; return m; });
  let i = 0;
  for (const sz of [-1, 1]) for (let x = -13.5; x <= 13.5; x += 4.5) {
    put(poleGeo, steel, x, 5.6, sz * 13.4);
    put(flagGeo, cloth[i++ % 3], x + 0.52, 6.35, sz * 13.4);
  }

  // The big screen over the far stand.
  const screen = new THREE.Group(); screen.position.set(20.4, 8.6, 0); screen.rotation.y = -Math.PI / 2; scene.add(screen);
  put(new THREE.BoxGeometry(9.4, 3.5, 0.3), steel, 0, 0, -0.2, screen);
  for (const x of [-3.4, 3.4]) put(new THREE.CylinderGeometry(0.16, 0.16, 8, 8), steel, x, -5, -0.3, screen);
  put(new THREE.PlaneGeometry(9, 3.1), new THREE.MeshBasicMaterial({ fog: false, map: canvasTex(1152, 396, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, w, h); bg.addColorStop(0, "#152a63"); bg.addColorStop(1, "#0a1233");
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = "#ffd60a"; g.fillRect(0, h - 12, w, 12);
    g.textAlign = "center"; g.textBaseline = "middle";
    g.font = `800 168px ${font}`; g.fillStyle = "#ffffff"; g.fillText("THE PORTFOLIO OPEN", w / 2, h * 0.42, w - 90);
    g.font = `700 64px ${font}`; g.fillStyle = "#ffd60a"; g.fillText("CENTRE COURT, AVEIRO", w / 2, h * 0.76);
  }) }), 0, 0, 0, screen);

  // The same screen, taller, for the cut-aways that show a real project on it (engine.js, `showcase`).
  const show = new THREE.Group(); show.position.set(20.3, 9.6, 0); show.rotation.y = -Math.PI / 2; show.visible = false; scene.add(show);
  put(new THREE.BoxGeometry(9.5, 5.5, 0.3), steel, 0, 0, -0.2, show);
  const picture = put(new THREE.PlaneGeometry(9.1, 5.12), new THREE.MeshBasicMaterial({ fog: false }), 0, 0, 0, show);
  /** Puts a picture on the big screen, or the tournament's name back with null. */
  function setScreen(texture) {
    show.visible = Boolean(texture); screen.visible = !texture;
    if (texture && picture.material.map !== texture) { picture.material.map = texture; picture.material.needsUpdate = true; }
  }

  function setTime(night) {
    const s = SKIES[night ? "night" : "day"];
    ["top", "mid", "low"].forEach((key, n) => uniforms[key].value.set(s.sky[n]));
    uniforms.sun.value = s.sun;
    hills.forEach((h, n) => h.material.color.set(s.hills[n]));
    scene.fog.color.set(s.fog);
    lampMat.color.copy(night ? lampOn : lampOff);
    steel.color.set(night ? 0x0e1433 : 0x39477e);
    glows.visible = night;
  }
  return { setTime, setScreen };
}

/** A tapered ribbon behind the ball: one smooth streak instead of a row of blurred dots. */
export function makeTrail(scene, points, color) {
  const pos = new Float32Array(points * 6), rgba = new Float32Array(points * 8), index = [];
  for (let i = 0; i < points - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setAttribute("color", new THREE.BufferAttribute(rgba, 4)); geo.setIndex(index);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  mesh.frustumCulled = false; scene.add(mesh);
  const c = new THREE.Color(color), along = new THREE.Vector3(), view = new THREE.Vector3(), side = new THREE.Vector3();
  /** `list` runs oldest to newest. */
  return function draw(list, camera, opacity) {
    mesh.visible = list.length > 2 && opacity > 0.01;
    if (!mesh.visible) return;
    for (let i = 0; i < points; i++) {
      const at = Math.max(list.length - 1 - i, 0), p = list[at], f = Math.max(1 - i / (list.length - 1), 0);
      along.subVectors(list[Math.min(at + 1, list.length - 1)], list[Math.max(at - 1, 0)]);
      view.subVectors(camera.position, p); side.crossVectors(along, view).normalize().multiplyScalar(0.095 * f);
      pos.set([p.x + side.x, p.y + side.y, p.z + side.z, p.x - side.x, p.y - side.y, p.z - side.z], i * 6);
      const a = 0.75 * f * f * opacity;
      rgba.set([c.r, c.g, c.b, a, c.r, c.g, c.b, a], i * 8);
    }
    geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true;
  };
}
