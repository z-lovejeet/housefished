/**
 * Builds a furnished room at exact sizes. Metres. x goes across (0 to width), y up, z from the far wall (0) to the near wall (length).
 */
import * as THREE from "three/webgpu";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { random } from "./random.js";

const PAINT = { warm: 0xefe9de, sage: 0xc9d0c0, blue: 0xc3ced8, white: 0xf3f2ee, clay: 0xdccabb };
const WOOD = { oak: [176, 134, 92], pale: [205, 176, 138], dark: [112, 78, 54] };

function canvasTexture(w, h, metresW, metresH, draw) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.userData = { metresW, metresH };
  return t;
}

function planks(rng, tone, plank = 0.14) {
  const [r, g, b] = WOOD[tone];
  return canvasTexture(2048, 2048, 2.8, 2.8, (x, w, h) => {
    const rows = Math.round(2.8 / plank), size = h / rows;
    for (let i = 0; i < rows; i++) {
      let start = -rng.between(0, w * 0.4);
      while (start < w) {
        const length = rng.between(0.35, 0.6) * w, k = rng.between(0.86, 1.08);
        x.fillStyle = `rgb(${r * k},${g * k},${b * k})`;
        x.fillRect(start, i * size, length, size);
        for (let n = 0; n < 26; n++) {
          x.strokeStyle = `rgba(${r * 0.6},${g * 0.55},${b * 0.5},${rng.between(0.04, 0.2)})`;
          x.lineWidth = rng.between(0.6, 2.2);
          const y = i * size + rng.between(2, size - 2);
          x.beginPath(); x.moveTo(start, y);
          x.bezierCurveTo(start + length * 0.3, y + rng.between(-5, 5), start + length * 0.7, y + rng.between(-5, 5), start + length, y);
          x.stroke();
        }
        x.fillStyle = "rgba(40,26,16,.55)";
        x.fillRect(start, i * size, 2, size);
        start += length;
      }
      x.fillStyle = "rgba(40,26,16,.5)";
      x.fillRect(0, i * size, w, 2);
    }
  });
}

/** Even wood grain for furniture. */
function grain(rng, tone) {
  const [r, g, b] = WOOD[tone];
  return canvasTexture(1024, 1024, 1, 1, (x, w, h) => {
    x.fillStyle = `rgb(${r},${g},${b})`;
    x.fillRect(0, 0, w, h);
    for (let i = 0; i < 420; i++) {
      const u = rng.next() * w, k = rng.between(0.7, 1.12);
      x.strokeStyle = `rgba(${r * k},${g * k},${b * k},${rng.between(0.15, 0.5)})`;
      x.lineWidth = rng.between(0.8, 4);
      x.beginPath(); x.moveTo(u, 0);
      x.bezierCurveTo(u + rng.between(-14, 14), h * 0.3, u + rng.between(-14, 14), h * 0.7, u + rng.between(-6, 6), h);
      x.stroke();
    }
  });
}

function speckle(rng, colour, amount, metres) {
  const c = new THREE.Color(colour);
  return canvasTexture(512, 512, metres, metres, (x, w, h) => {
    x.fillStyle = `#${c.getHexString()}`;
    x.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {
      x.fillStyle = rng.next() > 0.5 ? `rgba(255,255,255,${amount})` : `rgba(0,0,0,${amount})`;
      x.fillRect(rng.next() * w, rng.next() * h, rng.between(1, 4), rng.between(1, 4));
    }
  });
}

function material(options) {
  return new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...options });
}

/** A flat panel whose texture keeps its real size. */
function panel(width, height, mat) {
  const g = new THREE.PlaneGeometry(width, height);
  if (mat.map) {
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width / mat.map.userData.metresW, uv.getY(i) * height / mat.map.userData.metresH);
  }
  return new THREE.Mesh(g, mat);
}

function box(w, h, d, mat, x, y, z, radius = 0) {
  const g = radius ? new RoundedBoxGeometry(w, h, d, 4, radius) : new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y + h / 2, z);
  return m;
}

/** Wall with an optional hole, drawn in its own plane: u along the wall, v up. Returns a group facing +z. */
function wall(length, height, mat, hole) {
  const g = new THREE.Group();
  const add = (u0, u1, v0, v1) => {
    if (u1 - u0 < 1e-4 || v1 - v0 < 1e-4) return;
    const p = panel(u1 - u0, v1 - v0, mat);
    p.position.set((u0 + u1) / 2, (v0 + v1) / 2, 0);
    g.add(p);
  };
  if (!hole) add(0, length, 0, height);
  else {
    const { u, v, w, h } = hole;
    add(0, u, 0, height); add(u + w, length, 0, height); add(u, u + w, 0, v); add(u, u + w, v + h, height);
  }
  return g;
}

function windowUnit({ w, h }, curtains, rng) {
  const g = new THREE.Group(), white = material({ color: 0xfafafa, roughness: 0.4 }), depth = 0.16;
  const reveal = material({ color: 0xf1efe9 });
  g.add(box(w, 0.012, depth, reveal, w / 2, -0.012, -depth / 2), box(w, 0.012, depth, reveal, w / 2, h, -depth / 2));
  g.add(box(0.012, h, depth, reveal, -0.006, 0, -depth / 2), box(0.012, h, depth, reveal, w + 0.006, 0, -depth / 2));
  const bar = 0.055;
  for (const u of [bar / 2, w / 2, w - bar / 2]) g.add(box(bar, h, 0.05, white, u, 0, -depth + 0.03));
  for (const v of [0, h * 0.68, h - bar]) g.add(box(w, bar, 0.05, white, w / 2, v, -depth + 0.03));
  g.add(box(w + 0.12, 0.03, 0.14, white, w / 2, -0.03, 0.05, 0.008));
  if (curtains) {
    const cloth = material({ color: curtains, side: THREE.DoubleSide, roughness: 1 });
    for (const side of [-1, 1]) {
      const cw = 0.34, geo = new THREE.PlaneGeometry(cw, h + 0.42, 60, 1), p = geo.attributes.position, phase = rng.between(0, 6);
      for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) / cw) * 34 + phase) * 0.028);
      geo.computeVertexNormals();
      const c = new THREE.Mesh(geo, cloth);
      c.position.set(side < 0 ? -0.1 : w + 0.1, h / 2 - 0.1, 0.09);
      g.add(c);
    }
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, w + 0.7, 16), material({ color: 0x3a3a3a, roughness: 0.4, metalness: 0.6 }));
    rail.rotation.z = Math.PI / 2; rail.position.set(w / 2, h + 0.13, 0.09);
    g.add(rail);
  }
  return g;
}

function door({ w, h }) {
  const g = new THREE.Group(), white = material({ color: 0xf6f4ef, roughness: 0.45 }), line = material({ color: 0xe6e3dc, roughness: 0.5 });
  g.add(box(w, h, 0.02, white, w / 2, 0, 0.005));
  for (const [v, ph] of [[0.16, 0.72], [1.02, 0.8]]) for (const u of [0.27, 0.73]) {
    g.add(box(w * 0.34, ph, 0.008, line, w * u, v, 0.017), box(w * 0.27, ph - 0.07, 0.014, white, w * u, v + 0.035, 0.018, 0.003));
  }
  for (const u of [-0.035, w + 0.035]) g.add(box(0.07, h + 0.07, 0.03, white, u, 0, 0.012));
  g.add(box(w + 0.14, 0.07, 0.03, white, w / 2, h, 0.012));
  const steel = material({ color: 0xb8b8b8, roughness: 0.3, metalness: 0.9 });
  g.add(box(0.04, 0.16, 0.01, steel, w - 0.07, 0.95, 0.02), box(0.11, 0.018, 0.018, steel, w - 0.11, 1.03, 0.055, 0.006));
  return g;
}

function radiator(w = 1.0, h = 0.55) {
  const g = new THREE.Group(), white = material({ color: 0xf4f4f2, roughness: 0.35 });
  g.add(box(w, h, 0.04, white, w / 2, 0.14, 0.05));
  for (let u = 0.02; u < w - 0.02; u += 0.045) g.add(box(0.026, h - 0.05, 0.016, white, u + 0.013, 0.165, 0.075, 0.005));
  g.add(box(w, 0.012, 0.085, white, w / 2, 0.14 + h, 0.055));
  return g;
}

const furniture = {
  wardrobe(rng, wood) {
    const g = new THREE.Group(), w = rng.between(0.9, 1.15), h = rng.between(1.85, 2.02), d = 0.56, dark = material({ color: 0x2b2b2b, roughness: 0.4 });
    g.add(box(w, h, d, wood, 0, 0, 0, 0.004));
    for (const s of [-1, 1]) g.add(box(w / 2 - 0.012, h - 0.12, 0.018, wood, s * w / 4, 0.09, d / 2 + 0.009, 0.003), box(0.014, 0.16, 0.02, dark, s * 0.045, h * 0.48, d / 2 + 0.028, 0.004));
    return { g, w, d };
  },
  desk(rng, wood) {
    const g = new THREE.Group(), w = rng.between(1.0, 1.25), d = 0.55, legs = material({ color: 0x26292c, roughness: 0.5, metalness: 0.4 });
    g.add(box(w, 0.03, d, wood, 0, 0.71, 0, 0.004));
    for (const x of [-1, 1]) for (const z of [-1, 1]) g.add(box(0.035, 0.71, 0.035, legs, x * (w / 2 - 0.05), 0, z * (d / 2 - 0.05)));
    g.add(box(0.36, 0.012, 0.24, legs, 0.05, 0.74, 0.03, 0.004));
    const screen = box(0.36, 0.23, 0.008, legs, 0.05, 0.75, -0.1, 0.004); screen.rotation.x = -0.25; g.add(screen);
    g.add(box(0.16, 0.2, 0.12, material({ color: 0x8f3f32 }), -w / 2 + 0.16, 0.74, -0.08));
    const seat = material({ color: rng.pick([0x44566c, 0x6b6f5a, 0x9a6b4f]), roughness: 1 }), z = d / 2 + 0.12;
    g.add(box(0.42, 0.05, 0.42, seat, 0.02, 0.44, z, 0.02), box(0.4, 0.34, 0.035, seat, 0.02, 0.56, z + 0.2, 0.015));
    for (const x of [-1, 1]) for (const dz of [-1, 1]) g.add(box(0.026, dz > 0 ? 0.86 : 0.44, 0.026, wood, 0.02 + x * 0.18, 0, z + dz * 0.18));
    return { g, w, d };
  },
  shelf(rng, wood) {
    const g = new THREE.Group(), w = rng.between(0.6, 0.8), h = rng.between(1.2, 1.7), d = 0.28;
    for (const x of [-1, 1]) g.add(box(0.02, h, d, wood, x * (w / 2 - 0.01), 0, 0));
    const n = Math.round(h / 0.36);
    for (let i = 0; i <= n; i++) {
      const y = (i / n) * (h - 0.02);
      g.add(box(w - 0.04, 0.02, d, wood, 0, y, 0));
      let x = -w / 2 + 0.05;
      while (i < n && x < w / 2 - 0.14 - rng.between(0, 0.2)) {
        const t = rng.between(0.018, 0.045), bh = rng.between(0.17, 0.26);
        g.add(box(t, bh, 0.17, material({ color: new THREE.Color().setHSL(rng.next(), rng.between(0.15, 0.5), rng.between(0.25, 0.7)) }), x + t / 2, y + 0.02, 0.02));
        x += t + 0.002;
      }
    }
    return { g, w, d };
  },
  singleBed(rng, wood) {
    const g = new THREE.Group(), w = 0.9, d = 1.9, sheet = material({ color: 0xf5f3ee, roughness: 1 }), cover = material({ color: rng.pick([0x71839a, 0xa56a55, 0x7d8a72]), roughness: 1 });
    g.add(box(w + 0.05, 0.28, d + 0.05, wood, 0, 0.04, 0, 0.01), box(w + 0.05, 0.85, 0.04, wood, 0, 0, -d / 2 - 0.02, 0.008));
    g.add(box(w, 0.2, d, sheet, 0, 0.3, 0, 0.06), box(w + 0.05, 0.09, d * 0.66, cover, 0, 0.44, d * 0.17, 0.04), box(0.62, 0.13, 0.36, sheet, 0, 0.48, -d / 2 + 0.24, 0.06));
    return { g, w: w + 0.05, d: d + 0.05 };
  },
  plant() {
    const g = new THREE.Group(), leaf = material({ color: 0x47663f, side: THREE.DoubleSide, roughness: 0.6 });
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.24, 32), material({ color: 0xb9785a }));
    pot.position.y = 0.12; g.add(pot);
    for (let i = 0; i < 16; i++) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), leaf), a = i * 2.4, r = 0.1 + (i % 4) * 0.035;
      l.scale.set(0.05, 0.2, 0.012); l.position.set(Math.cos(a) * r, 0.42 + (i % 5) * 0.075, Math.sin(a) * r);
      l.rotation.set(Math.sin(a) * 0.55, -a, -Math.cos(a) * 0.55); g.add(l);
    }
    return { g, w: 0.4, d: 0.4 };
  },
};

/** spec: {seed, width, length, height, paint, floor, window: {wall, u, w, h, v}, door: {wall, u}, things: [{kind, wall, at}], rug, without: ["window"]} */
export function buildRoom(spec) {
  const rng = random(spec.seed), scene = new THREE.Scene(), { width: W, length: L, height: H } = spec, without = spec.without ?? [];
  const paint = material({ map: speckle(rng, PAINT[spec.paint], 0.018, 0.6), roughness: 0.95 });
  const wood = material({ map: grain(rng, spec.wood ?? "pale"), roughness: 0.55 });
  const place = {
    far: { at: [0, 0, 0], turn: 0, length: W }, left: { at: [0, 0, L], turn: Math.PI / 2, length: L },
    right: { at: [W, 0, 0], turn: -Math.PI / 2, length: L }, near: { at: [W, 0, L], turn: Math.PI, length: W },
  };
  const onWall = (name) => { const g = new THREE.Group(), p = place[name]; g.position.set(...p.at); g.rotation.y = p.turn; scene.add(g); return g; };
  const hasWindow = spec.window && !without.includes("window");
  for (const name of Object.keys(place)) {
    const g = onWall(name), hole = hasWindow && spec.window.wall === name ? spec.window : null;
    g.add(wall(place[name].length, H, paint, hole));
    const skirt = material({ color: 0xf6f4ef, roughness: 0.5 }), gap = spec.door?.wall === name ? [spec.door.u - 0.07, spec.door.u + 0.76 + 0.07] : null;
    for (const [a, b] of gap ? [[0, gap[0]], [gap[1], place[name].length]] : [[0, place[name].length]]) if (b - a > 0.01) g.add(box(b - a, 0.12, 0.016, skirt, (a + b) / 2, 0, 0.008));
    if (spec.window?.wall === name) {
      // Always built, even when it is left out, so the random numbers after it, and everything else in the room, stay the same.
      const u = windowUnit(spec.window, spec.curtains, rng);
      u.position.set(spec.window.u, spec.window.v, 0);
      if (hole) g.add(u);
    }
    if (spec.window?.wall === name && !without.includes("radiator")) { const r = radiator(Math.min(1.1, spec.window.w)); r.position.set(spec.window.u + spec.window.w / 2 - Math.min(1.1, spec.window.w) / 2, 0, 0); g.add(r); }
    if (spec.door?.wall === name) { const d = door({ w: 0.76, h: 1.98 }); d.position.set(spec.door.u, 0, 0); g.add(d); }
    if (spec.socket === name) g.add(box(0.146, 0.086, 0.01, skirt, place[name].length * 0.62, 0.42, 0.005, 0.003));
    if (spec.picture === name) g.add(box(0.5, 0.7, 0.025, material({ color: 0x2f2f2f, roughness: 0.4 }), place[name].length * 0.5, 1.25, 0.013), box(0.44, 0.64, 0.004, material({ map: speckle(rng, rng.pick([0xd8b28a, 0x8ba3a8, 0xc77f63]), 0.12, 0.5) }), place[name].length * 0.5, 1.28, 0.028));
  }
  const floor = panel(W, L, material({ map: planks(rng, spec.floor), roughness: 0.5 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(W / 2, 0, L / 2); scene.add(floor);
  const ceiling = panel(W, L, material({ color: 0xf7f6f2, roughness: 1 }));
  ceiling.rotation.x = Math.PI / 2; ceiling.position.set(W / 2, H, L / 2); scene.add(ceiling);
  for (const t of spec.things) {
    const { g, w, d } = furniture[t.kind](rng, wood), holder = onWall(t.wall), len = place[t.wall].length;
    g.position.set(w / 2 + 0.03 + t.at * Math.max(0, len - w - 0.06), 0, d / 2 + 0.03); holder.add(g);
  }
  if (spec.rug) { const r = box(spec.rug[0], 0.012, spec.rug[1], material({ map: speckle(rng, rng.pick([0xb7a58c, 0x8c9aa6, 0xa9786a]), 0.1, 0.35), roughness: 1 }), W / 2, 0, L * 0.52, 0.005); scene.add(r); }
  // Light: the ceiling lamp, and daylight coming in at the window.
  const lamp = new THREE.RectAreaLight(0xffe9cf, spec.lamp ?? 26, 0.42, 0.42);
  lamp.position.set(W / 2, H - 0.13, L / 2); lamp.lookAt(W / 2, 0, L / 2); scene.add(lamp);
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.1, 40, 1, true), material({ color: 0xffffff, side: THREE.DoubleSide, emissive: 0xffe6c4, emissiveIntensity: 0.55 }));
  shade.position.set(W / 2, H - 0.07, L / 2); scene.add(shade);
  if (spec.window) {
    // With the window edited out, the daylight stays: an editor paints over the window but doesn't relight the room.
    const g = onWall(spec.window.wall), day = new THREE.RectAreaLight(0xdfeaff, spec.daylight ?? 16, spec.window.w, spec.window.h);
    day.position.set(spec.window.u + spec.window.w / 2, spec.window.v + spec.window.h / 2, hasWindow ? -0.2 : 0.01);
    day.rotation.y = Math.PI; // area lights shine along their own -z, so turn it to face into the room
    if (!hasWindow) day.visibleToCameraRays = false;
    g.add(day);
  }
  return scene;
}
