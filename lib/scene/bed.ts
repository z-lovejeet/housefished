import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { Bed } from "../room/bed.ts";

const SHEET = 0xffffff, TRACE = 0xf4dc78, INK = 0x1d2b33;

function block(w: number, h: number, d: number, colour: number, radius: number): THREE.Mesh {
  return new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, radius), new THREE.MeshLambertMaterial({ color: colour }));
}

/** A drawn bed at exact shop size: mattress footprint is bed.width by bed.length. Origin on the floor, headboard at z = 0, foot towards +z. */
export function makeBed(bed: Bed): THREE.Group {
  const group = new THREE.Group(), { width: w, length: l } = bed;
  const add = (mesh: THREE.Object3D, x: number, y: number, z: number) => { mesh.position.set(x, y, z); group.add(mesh); };
  add(block(w, 0.24, l, SHEET, 0.02), 0, 0.2, l / 2);
  add(block(w, 0.2, l, SHEET, 0.06), 0, 0.42, l / 2);
  add(block(w + 0.03, 0.11, l * 0.68, TRACE, 0.05), 0, 0.485, l * 0.66 + 0.01);
  add(block(w, 1.0, 0.05, SHEET, 0.02), 0, 0.5, 0.025);
  const single = w < 1.1, pillow = Math.min(0.66, single ? w - 0.16 : w / 2 - 0.05);
  for (const side of single ? [0] : [-1, 1]) add(block(pillow, 0.13, 0.4, SHEET, 0.06), side * w / 4, 0.57, 0.28);

  const ink = new THREE.LineBasicMaterial({ color: INK });
  for (const [bw, bh, bd, y, z] of [[w, 0.24, l, 0.2, l / 2], [w, 1.0, 0.05, 0.5, 0.025]] as const) {
    add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(bw + 0.004, bh + 0.004, bd + 0.004)), ink), 0, y, z);
  }
  return group;
}

/** Soft shadow that grounds the bed. The photo's own light can't be changed, so this is only a dark smudge under it. */
export function makeShadow(bed: Bed): THREE.Mesh {
  const canvas = document.createElement("canvas"), size = 128;
  canvas.width = canvas.height = size;
  const c = canvas.getContext("2d")!;
  c.filter = "blur(9px)";
  c.fillStyle = "#1d2b33";
  c.fillRect(20, 20, size - 40, size - 40);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(bed.width * 1.3, bed.length * 1.3),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, opacity: 0.45, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, 0.012, bed.length / 2);
  return mesh;
}
