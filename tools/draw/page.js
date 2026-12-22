import * as THREE from "three/webgpu";
import { GradientEquirectTexture } from "three-gpu-pathtracer";
import { WebGPUPathTracer } from "three-gpu-pathtracer/webgpu";
import { buildRoom } from "./room.js";

const renderer = new THREE.WebGPURenderer({ antialias: false });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.append(renderer.domElement);
await renderer.init();
const tracer = new WebGPUPathTracer(renderer);
tracer.maxBounces = 6;
tracer.filterGlossyFactor = 0.5;
tracer.clampIndirect = 8;
tracer.dynamicLowRes = false;
tracer.minSamples = 0;
tracer.fadeDuration = 0;
tracer.renderDelay = 0;
tracer.targetFrameTime = 60; // nobody is watching, so spend longer on each step

const nextFrame = () => new Promise((r) => requestAnimationFrame(r));

function cameraFor({ eye, look, degrees, size: [w, h] }) {
  const half = Math.tan(THREE.MathUtils.degToRad(degrees) / 2);
  const camera = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(half * h / w)), w / h, 0.02, 60);
  camera.position.set(...eye);
  camera.lookAt(...look);
  camera.updateMatrixWorld();
  return camera;
}

/** view: {eye: [x, y, z], look: [x, y, z], degrees: width of view, size: [w, h], samples, exposure} */
window.draw = async (spec, view) => {
  const [w, h] = view.size;
  renderer.setPixelRatio(1);
  renderer.setSize(w, h);
  renderer.toneMappingExposure = view.exposure ?? 1;
  const scene = buildRoom(spec), sky = new GradientEquirectTexture();
  sky.topColor.set(0xbfd6f2);
  sky.bottomColor.set(0xf2f1ea);
  sky.update();
  scene.environment = scene.background = sky;
  scene.environmentIntensity = 1.4;
  const camera = cameraFor(view);
  tracer.maxSamples = view.samples;
  await tracer.setScene(scene, camera);
  const start = performance.now();
  while (!tracer.complete) {
    if (performance.now() - start > 90_000) throw new Error("drawing took over 90 seconds");
    tracer.renderSample();
    await nextFrame();
  }
  tracer.renderSample(); // the canvas can only be read in the same turn it was drawn
  return renderer.domElement.toDataURL("image/jpeg", 0.92);
};
/**
 * What an edited photo looks like: the honest photo, pixel for pixel, with only the window and its curtains painted over with wall.
 * The wall comes from drawing the same view without the window, with its brightness matched at the edges of the patch.
 */
window.removeWindow = async (spec, view, honestPhoto) => {
  const [w, h] = view.size, camera = cameraFor(view), { u, v, w: ww, h: wh, wall } = spec.window;
  if (wall !== "far") throw new Error("only windows in the far wall can be removed");
  const [side, below, above] = spec.curtains ? [0.45, 0.4, 0.22] : [0.12, 0.08, 0.05];
  const corners = [0, 0.14].flatMap((z) => [[u - side, v - below], [u + ww + side, v - below], [u + ww + side, v + wh + above], [u - side, v + wh + above]]
    .map(([x, y]) => new THREE.Vector3(Math.min(Math.max(x, 0), spec.width), y, z).project(camera)).map((p) => [(p.x + 1) / 2 * w, (1 - p.y) / 2 * h]));
  const load = async (url) => { const i = new Image(); i.src = url; await i.decode(); return i; };
  const layer = () => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c.getContext("2d", { willReadFrequently: true }); };
  const area = (grow, blur) => { // the patch: both depths of the window, joined, grown and softened
    const c = layer(), path = new Path2D(), front = corners.slice(4), back = corners.slice(0, 4);
    for (const four of [back, front, ...[0, 1, 2, 3].map((i) => [back[i], back[(i + 1) % 4], front[(i + 1) % 4], front[i]])]) { four.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y))); path.closePath(); }
    c.filter = blur ? `blur(${blur}px)` : "none";
    c.fillStyle = c.strokeStyle = "#fff"; c.lineWidth = grow * 2; c.lineJoin = "round";
    for (const four of [back, front]) { c.beginPath(); four.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); if (grow) c.stroke(); }
    c.fill(path, "nonzero");
    return c.getImageData(0, 0, w, h).data;
  };
  const honest = layer(), plain = layer();
  honest.drawImage(await load(honestPhoto), 0, 0);
  plain.drawImage(await load(await window.draw({ ...spec, without: ["window"] }, view)), 0, 0);
  const out = honest.getImageData(0, 0, w, h), a = out.data, b = plain.getImageData(0, 0, w, h).data, patch = area(3, 3), inner = area(4, 0), outer = area(26, 0);
  const gain = [0, 1, 2].map((k) => {
    const ratios = [];
    for (let i = 0; i < a.length; i += 4) if (outer[i + 3] > 200 && inner[i + 3] < 10 && b[i + k] > 8 && b[i + k] < 247) ratios.push(a[i + k] / b[i + k]);
    return ratios.length ? ratios.sort((x, y) => x - y)[ratios.length >> 1] : 1;
  });
  for (let i = 0; i < a.length; i += 4) for (let k = 0; k < 3; k++) { const m = patch[i + 3] / 255; a[i + k] = a[i + k] * (1 - m) + Math.min(255, b[i + k] * gain[k]) * m; }
  out.data.set(a);
  honest.putImageData(out, 0, 0);
  return honest.canvas.toDataURL("image/jpeg", 0.92);
};
window.ready = true;
