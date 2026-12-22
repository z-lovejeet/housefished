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

/** view: {eye: [x, y, z], look: [x, y, z], degrees: width of view, size: [w, h], samples, exposure} */
window.draw = async (spec, view) => {
  const [w, h] = view.size, half = Math.tan(THREE.MathUtils.degToRad(view.degrees) / 2);
  renderer.setPixelRatio(1);
  renderer.setSize(w, h);
  renderer.toneMappingExposure = view.exposure ?? 1;
  const scene = buildRoom(spec), sky = new GradientEquirectTexture();
  sky.topColor.set(0xbfd6f2);
  sky.bottomColor.set(0xf2f1ea);
  sky.update();
  scene.environment = scene.background = sky;
  scene.environmentIntensity = 1.4;
  const camera = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(half * h / w)), w / h, 0.02, 60);
  camera.position.set(...view.eye);
  camera.lookAt(...view.look);
  camera.updateMatrixWorld();
  tracer.maxSamples = view.samples;
  await tracer.setScene(scene, camera);
  const start = performance.now();
  while (!tracer.complete) {
    if (performance.now() - start > 90_000) throw new Error("drawing took over 90 seconds");
    tracer.renderSample();
    await nextFrame();
  }
  tracer.renderSample(); // the canvas can only be read in the same turn it was drawn
  return { image: renderer.domElement.toDataURL("image/jpeg", 0.92), camera: camera.matrixWorld.toArray(), focalPx: w / 2 / half };
};
window.ready = true;
