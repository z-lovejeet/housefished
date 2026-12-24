import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import type { Bed } from "../room/bed.ts";
import type { Shell } from "../room/shell.ts";
import type { Range, Room } from "../room/types.ts";
import { makeBed, makeShadow } from "./bed.ts";

export type ViewName = "photo" | "eyes" | "bed";
export type LabelName = "width" | "left" | "right";
/** Where each label goes, in pixels of the stage. Null hides it. */
export type Labels = Record<LabelName, { x: number; y: number } | null>;

/** About what a person takes in at one glance without moving their eyes much. Also a normal phone or camera lens. */
export const NORMAL_LENS = 60;

interface Pose {
  position: THREE.Vector3;
  turn: THREE.Quaternion;
  /** Half the height of the view, one metre away. */
  half: number;
}

const INK = 0x1d2b33, BLUE = 0x4f8fb0, PAPER = new THREE.Color(0xfdfdfa);
/** Where the width line and its label sit, in metres in front of the room, and the gap lines, in metres from the foot of the bed. */
const LINE_OUT = 0.32, LABEL_OUT = 0.68, GAP_OUT = 0.16;
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
const land = (t: number) => 1 - (1 - t) ** 3 * Math.cos(t * 5);

/** Draws the room. All sizes in metres, floor at y = 0, camera of the photo at (0, eyeHeight, 0) looking towards -z. */
export class Stage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(40, 1, 0.05, 60);
  private readonly controls: OrbitControls;
  private readonly watcher: ResizeObserver;
  private readonly room: Room;
  private readonly shell: Shell;
  private readonly onLabels: (labels: Labels) => void;
  /** Edges of the room. The near edge is where the photographer stood: the photo shows nothing behind it. */
  private readonly box: { left: number; right: number; far: number; near: number; top: number };
  private readonly drawing = new THREE.Group();
  /** Ink edges that belong to one side wall. Hidden with their wall when it is seen from behind. */
  private readonly sides = { left: new THREE.Group(), right: new THREE.Group() };
  private readonly gaps = new THREE.Group();
  private readonly surface: THREE.BufferGeometry;
  private readonly bedHolder = new THREE.Group();
  /** The bed view looks from this end: -1 from the left, towards the right wall, and 1 the other way round. */
  private lookFrom = 1;
  private bed: Bed | null = null;
  private bedAt = 0.5;
  private view: ViewName = "photo";
  private move: { from: Pose; to: Pose; start: number; length: number } | null = null;
  private dropStart: number | null = null;
  private frame = 0;
  private still: boolean;

  constructor(canvas: HTMLCanvasElement, room: Room, shell: Shell, texture: THREE.Texture, still: boolean, onLabels: (labels: Labels) => void) {
    this.room = room;
    this.shell = shell;
    this.still = still;
    this.onLabels = onLabels;
    const { walls } = room.view;
    /** Where a side ends if the photo doesn't show its wall: nearly the furthest thing we see there. A few stray points don't count. */
    const end = (axis: number, share: number) => { const along = shell.positions.filter((_, i) => i % 3 === axis).sort(); return along[Math.round((along.length - 1) * share)]!; };
    this.box = {
      left: walls.left ?? Math.min(-0.5, end(0, 0.01)), right: walls.right ?? Math.max(0.5, end(0, 0.99)), far: walls.far === null ? Math.min(-1, end(2, 0.01)) : -walls.far,
      near: 0.1, top: walls.ceiling === null ? Math.max(2.4, end(1, 0.9995)) : shell.eyeHeight - walls.ceiling,
    };

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(shell.positions, 3));
    geometry.setAttribute("uv", new THREE.BufferAttribute(shell.uvs, 2));
    geometry.setIndex(new THREE.BufferAttribute(shell.indices, 1));
    this.surface = geometry;
    // One-sided on purpose: a wall seen from behind disappears, so you can look into the room from outside.
    this.scene.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: texture, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })));

    const light = new THREE.DirectionalLight(0xffffff, 1.6);
    light.position.set(-1.5, 4, 3);
    this.scene.add(light, new THREE.HemisphereLight(0xffffff, 0xd9d2bf, 2.1), this.drawing, this.gaps, this.bedHolder);
    this.drawRoom();
    this.drawWalls(texture);

    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enabled: false, enableZoom: false, enablePan: false, enableDamping: true, minPolarAngle: 0.25, maxPolarAngle: 1.35, minAzimuthAngle: -1.1, maxAzimuthAngle: 1.1 });
    canvas.style.touchAction = "pan-y"; // a finger moving up or down scrolls the page, sideways turns the room
    this.controls.addEventListener("change", this.request);

    this.watcher = new ResizeObserver(() => this.resize());
    this.watcher.observe(canvas.parentElement!);
    this.resize();
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.watcher.disconnect();
    this.controls.dispose();
    this.scene.traverse((o) => {
      const { geometry, material } = o as Partial<THREE.Mesh>;
      geometry?.dispose();
      for (const m of [material ?? []].flat()) m.dispose();
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // browsers allow only a few 3D views at a time
  }

  setView(view: ViewName): void {
    if (view === "bed" && this.view !== "bed") this.dropStart = null;
    this.view = view;
    this.controls.enabled = false;
    this.move = { from: this.pose(), to: this.target(view), start: performance.now(), length: this.still ? 0 : view === "eyes" ? 1500 : 1900 };
    this.request();
  }

  /** `at` runs from 0, against the left wall, to 1, against the right wall. */
  setBed(bed: Bed, at: number): void {
    if (bed.id !== this.bed?.id) {
      this.bedHolder.clear();
      this.bedHolder.add(makeShadow(bed), makeBed(bed));
    }
    this.bed = bed;
    this.bedAt = at;
    this.placeBed();
    this.request();
  }

  private readonly request = (): void => {
    if (!this.frame) this.frame = requestAnimationFrame(this.draw);
  };

  private readonly draw = (now: number): void => {
    this.frame = 0;
    let busy = false;
    if (this.move) {
      const { from, to, start, length } = this.move, t = length ? Math.min(1, Math.max(0, now - start) / length) : 1, k = ease(t);
      this.camera.position.lerpVectors(from.position, to.position, k);
      this.camera.quaternion.slerpQuaternions(from.turn, to.turn, k);
      this.setHalf(from.half * (to.half / from.half) ** k);
      if (this.view === "bed" && this.dropStart === null && t > 0.55) this.dropStart = this.still ? -Infinity : now;
      if (t === 1) {
        this.move = null;
        if (this.view === "bed") {
          this.controls.target.copy(this.middle());
          this.controls.enabled = true;
        }
      }
      busy = true;
    } else if (this.controls.enabled) this.controls.update();

    const landed = this.dropStart === null ? 0 : Math.min(1, (now - this.dropStart) / 900), showBed = this.view === "bed" && this.dropStart !== null;
    this.bedHolder.visible = showBed;
    if (showBed) {
      this.bedHolder.children[1]!.position.y = 1.5 * (1 - land(landed));
      busy ||= landed < 1;
    }
    this.gaps.visible = showBed && landed === 1;
    // The room is emptied just before your bed lands in it.
    this.surface.setDrawRange(0, showBed ? this.shell.looseFrom : Infinity);
    this.drawing.visible = this.view === "bed";
    this.sides.left.visible = this.camera.position.x > this.box.left;
    this.sides.right.visible = this.camera.position.x < this.box.right;
    this.renderer.render(this.scene, this.camera);
    this.sendLabels();
    if (busy) this.request();
  };

  private pose(): Pose {
    return { position: this.camera.position.clone(), turn: this.camera.quaternion.clone(), half: Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2) };
  }

  private setHalf(half: number): void {
    this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(half));
    this.camera.updateProjectionMatrix();
  }

  private middle(): THREE.Vector3 {
    const { left, right, far, near } = this.box;
    return new THREE.Vector3((left + right) / 2, 0.55, (far + near) / 2);
  }

  private target(view: ViewName): Pose {
    const { view: photo } = this.room, [w, h] = photo.depthSize, aspect = this.camera.aspect;
    if (view !== "bed") {
      // Camera axes are x right, y down, z forward; three.js cameras look along -z with y up.
      const r = photo.rotation, turn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().set(
        r[0], -r[1], -r[2], 0, -r[3], r[4], r[5], 0, -r[6], r[7], r[8], 0, 0, 0, 0, 1));
      const [halfW, halfH] = [w / 2 / photo.focal, h / 2 / photo.focal];
      const whole = Math.max(halfH, halfW / aspect);
      const normal = Math.min(halfH, Math.tan(THREE.MathUtils.degToRad(NORMAL_LENS) / 2) / aspect);
      return { position: new THREE.Vector3(0, this.shell.eyeHeight, 0), turn, half: view === "photo" ? whole : normal };
    }
    // Step back until the whole room fits, looking in from above the photographer's end.
    const { left, right, far, near, top } = this.box, middle = this.middle(), camera = new THREE.PerspectiveCamera(34, aspect);
    const direction = new THREE.Vector3(0.62 * this.lookFrom, 0.95, 1.2).normalize();
    const corners = [left, right].flatMap((x) => [[0, far], [top, far], [top * 0.8, near], [0, near + LABEL_OUT + 0.1]].map(([y, z]) => new THREE.Vector3(x, y, z)));
    for (let distance = 3; distance < 40; distance *= 1.02) {
      camera.position.copy(middle).addScaledVector(direction, distance);
      camera.lookAt(middle);
      camera.updateMatrixWorld();
      if (corners.every((c) => { const q = c.clone().project(camera); return Math.abs(q.x) < 0.94 && Math.abs(q.y) < 0.92; })) break;
    }
    return { position: camera.position.clone(), turn: camera.quaternion.clone(), half: Math.tan(THREE.MathUtils.degToRad(34) / 2) };
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.renderer.domElement.parentElement!;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    const { position, turn, half } = this.target(this.view);
    if (this.move) this.move.to = { position, turn, half };
    else {
      this.camera.position.copy(position);
      this.camera.quaternion.copy(turn);
      this.setHalf(half);
    }
    this.camera.updateProjectionMatrix();
    this.request();
  }

  /** Paper floor, ink outline, and hatching over the part no photo shows. */
  private drawRoom(): void {
    const { left, right, far, near, top } = this.box, w = right - left, d = near - far;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const c = canvas.getContext("2d")!;
    c.fillStyle = "#fdfdfa";
    c.fillRect(0, 0, 64, 64);
    c.strokeStyle = "#9db4bd";
    c.lineWidth = 2.5;
    for (const x of [-64, 0, 64]) { c.beginPath(); c.moveTo(x, 64); c.lineTo(x + 64, 0); c.stroke(); }
    const hatch = new THREE.CanvasTexture(canvas);
    hatch.wrapS = hatch.wrapT = THREE.RepeatWrapping;
    hatch.repeat.set(w / 0.16, d / 0.16);
    hatch.colorSpace = THREE.SRGBColorSpace;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: hatch, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set((left + right) / 2, -0.015, (near + far) / 2);
    this.drawing.add(floor);
    this.drawing.add(lines([
      [left, 0, far, right, 0, far], [left, 0, near, right, 0, near], [left, 0, far, left, 0, near], [right, 0, far, right, 0, near],
      [left, 0, far, left, top, far], [right, 0, far, right, top, far], [left, top, far, right, top, far],
    ], INK, 1.4), this.sides.left, this.sides.right);
    this.sides.left.add(lines([[left, top, far, left, top, near]], INK, 1.4));
    this.sides.right.add(lines([[right, top, far, right, top, near]], INK, 1.4));
    if (this.room.width) this.drawing.add(rangeLine(this.room.width, (left + right) / 2, 0, near + LINE_OUT));
  }

  /** Plain walls behind the photo, in its own colours, so the room looks whole where the photo doesn't show the wall. Seen from behind they vanish, like the photo. */
  private drawWalls(texture: THREE.Texture): void {
    const { left, right, far, near, top } = this.box, { positions: p, uvs } = this.shell, canvas = document.createElement("canvas"), side = 128;
    canvas.width = canvas.height = side;
    const c = canvas.getContext("2d", { willReadFrequently: true })!;
    c.drawImage(texture.image as CanvasImageSource, 0, 0, side, side);
    const { data } = c.getImageData(0, 0, side, side);
    /** The usual colour of the photo along one wall: for red, green and blue the middle of all its points. And how much there is to see on it. */
    const read = (axis: number, at: number): { colour: THREE.Color | null; toSee: number } => {
      const on: number[][] = [[], [], []];
      for (let i = 0; i < p.length / 3; i += 3) {
        if (Math.abs(p[i * 3 + axis]! - at) > 0.03 || p[i * 3 + 1]! < 0.3 || p[i * 3 + 1]! > top - 0.2) continue;
        const pixel = (Math.min(side - 1, Math.floor((1 - uvs[i * 2 + 1]!) * side)) * side + Math.min(side - 1, Math.floor(uvs[i * 2]! * side))) * 4;
        on.forEach((channel, k) => channel.push(data[pixel + k]!));
      }
      if (on[0]!.length < 50) return { colour: null, toSee: 0 };
      const middles = on.map((channel) => [...channel].sort((x, y) => x - y)[channel.length >> 1]!), [r, g, b] = middles;
      return { colour: new THREE.Color().setRGB(r! / 255, g! / 255, b! / 255, THREE.SRGBColorSpace), toSee: on[1]!.reduce((sum, value) => sum + 5 + Math.abs(value - g!), 0) };
    };
    const onLeft = read(0, left), onRight = read(0, right), colours = [onLeft.colour, onRight.colour, read(2, far).colour], known = colours.find((colour) => colour) ?? new THREE.Color(0xe9e6dd);
    this.lookFrom = onRight.toSee > onLeft.toSee ? -1 : 1;
    const wall = (width: number, colour: THREE.Color | null, turn: number, x: number, z: number) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, top), new THREE.MeshBasicMaterial({ color: (colour ?? known).clone().lerp(PAPER, 0.35), polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 }));
      mesh.rotation.y = turn;
      mesh.position.set(x, top / 2, z);
      this.drawing.add(mesh);
    };
    wall(near - far, colours[0]!, Math.PI / 2, left - 0.015, (near + far) / 2);
    wall(near - far, colours[1]!, -Math.PI / 2, right + 0.015, (near + far) / 2);
    wall(right - left, colours[2]!, 0, (left + right) / 2, far - 0.015);
  }

  private placeBed(): void {
    const { left, right, far } = this.box, bed = this.bed!;
    const spare = Math.max(0, right - left - bed.width), x = left + bed.width / 2 + spare * this.bedAt;
    this.bedHolder.position.set(x, 0, far + 0.02);
    this.gaps.clear();
    if (!this.room.width) return; // without both side walls nobody knows how much room is left
    const z = far + bed.length + GAP_OUT, y = 0.03;
    for (const [a, b] of [[left, x - bed.width / 2], [x + bed.width / 2, right]] as const) {
      if (b - a > 0.06) this.gaps.add(lines([[a, y, z, b, y, z], [a, y, z - 0.07, a, y, z + 0.07], [b, y, z - 0.07, b, y, z + 0.07]], INK, 2));
    }
  }

  private sendLabels(): void {
    const { left, right, near, far } = this.box, size = this.renderer.getSize(new THREE.Vector2()), bed = this.bed;
    const at = (x: number, y: number, z: number) => {
      const p = new THREE.Vector3(x, y, z).project(this.camera);
      return { x: ((p.x + 1) / 2) * size.x, y: ((1 - p.y) / 2) * size.y };
    };
    const settled = this.view === "bed" && this.gaps.visible && this.room.width !== null, half = bed ? bed.width / 2 : 0, x = this.bedHolder.position.x, z = bed ? far + bed.length + GAP_OUT : 0;
    this.onLabels({
      width: this.view === "bed" && !this.move && this.room.width ? at((left + right) / 2, 0, near + LABEL_OUT) : null,
      left: settled && x - half - left > 0.06 ? at((left + x - half) / 2, 0.03, z) : null,
      right: settled && right - x - half > 0.06 ? at((right + x + half) / 2, 0.03, z) : null,
    });
  }
}

function lines(segments: number[][], colour: number, width: number, dashed = false): LineSegments2 {
  const material = new LineMaterial({ color: colour, linewidth: width, dashed, dashSize: 0.05, gapSize: 0.035, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }); // drawn just in front of the wall they lie on
  const line = new LineSegments2(new LineSegmentsGeometry().setPositions(segments.flat()), material);
  if (dashed) line.computeLineDistances();
  return line;
}

/** A dimension line that shows its own doubt: solid for the size we're sure of, dashed out to the largest it could be. */
function rangeLine({ low, high }: Range, x: number, y: number, z: number): THREE.Group {
  const group = new THREE.Group(), tick = (at: number, size: number) => [x + at, y, z - size, x + at, y, z + size];
  group.add(lines([[x - low / 2, y, z, x + low / 2, y, z], tick(-low / 2, 0.09), tick(low / 2, 0.09)], INK, 2.2));
  group.add(lines([[x - high / 2, y, z, x - low / 2, y, z], [x + low / 2, y, z, x + high / 2, y, z]], BLUE, 2.2, true));
  group.add(lines([tick(-high / 2, 0.06), tick(high / 2, 0.06)], BLUE, 2.2));
  return group;
}
