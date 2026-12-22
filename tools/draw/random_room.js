/** Makes up a room and two listing-style photos of it. The same seed always gives the same room. */
import { random } from "./random.js";

export function randomRoom(seed) {
  const r = random(seed), width = r.between(2.1, 4.2), length = r.between(2.8, 5.0), height = r.between(2.3, 2.8);
  const windowW = Math.min(r.between(0.9, 1.7), width - 0.7), doorWall = r.pick(["left", "right"]), other = doorWall === "left" ? "right" : "left";
  const kinds = ["wardrobe", "desk", "shelf", "singleBed", "plant"].sort(() => r.next() - 0.5).slice(0, width < 2.6 ? 1 : r.pick([1, 2, 2]));
  const spec = {
    seed, width, length, height,
    paint: r.pick(["warm", "sage", "blue", "white", "clay"]), floor: r.pick(["oak", "pale", "dark"]), wood: r.pick(["oak", "pale", "dark"]),
    curtains: r.next() > 0.4 ? r.pick([0x9fb0bd, 0xb58a6c, 0x8d9a83, 0xd8d2c4]) : null,
    window: { wall: "far", u: r.between(0.3, width - windowW - 0.3), v: r.between(0.8, 1.0), w: windowW, h: r.between(1.0, 1.25) },
    door: { wall: doorWall, u: doorWall === "left" ? r.between(0.2, 0.8) : length - 0.76 - r.between(0.2, 0.8) },
    socket: other, picture: r.next() > 0.5 ? other : null, lamp: r.between(9, 18), daylight: r.between(10, 22),
    things: kinds.map((kind, i) => ({ kind, wall: i ? "far" : other, at: i ? r.pick([0, 1]) : r.between(0.2, 0.9) })),
    rug: width > 3 && r.next() > 0.5 ? [1.7, 1.2] : null,
  };
  const eye = r.between(1.2, 1.55), size = [1008, 756], samples = 48;
  const facing = {
    kind: "facing", degrees: r.between(75, 105), size, samples,
    eye: [width * r.between(0.38, 0.62), eye, length - r.between(0.15, 0.4)], look: [width * r.between(0.4, 0.6), eye - r.between(0, 0.25), 0],
  };
  const fromLeft = r.next() > 0.5, x = r.between(0.25, 0.5);
  const corner = {
    kind: "corner", degrees: r.between(75, 105), size, samples,
    eye: [fromLeft ? x : width - x, eye, length - r.between(0.25, 0.5)], look: [fromLeft ? width * 0.85 : width * 0.15, eye - r.between(0.05, 0.3), length * r.between(0.05, 0.3)],
  };
  return { spec, views: [facing, corner] };
}
