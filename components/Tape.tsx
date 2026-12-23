"use client";

import { type CSSProperties, type KeyboardEvent, type PointerEvent, useLayoutEffect, useRef, useState } from "react";
import type { Spot } from "@/lib/room/tape";
import type { RoomView } from "@/lib/room/types";

const NAMES = ["First end of the tape", "Second end of the tape"] as const;
const STEPS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
/** How far one key press moves an end, as a share of the photo, and how much the magnifier enlarges. */
const NUDGE = 0.005, ZOOM = 3;
const inside = (n: number) => Math.min(1, Math.max(0, n));

export type Ends = readonly [Spot, Spot];
export const FIRST_ENDS: Ends = [{ x: 0.3, y: 0.6 }, { x: 0.7, y: 0.6 }];

/** A tape measure on the flat photo: two ends you can drag, and the distance between them in the real room. */
export function Tape({ view, photo, ends, onEnds, words }: { view: RoomView; photo: string; ends: Ends; onEnds: (ends: Ends) => void; words: string | null }) {
  const [held, setHeld] = useState<0 | 1 | null>(null), box = useRef<HTMLDivElement>(null), [a, b] = ends, [w, h] = view.depthSize;
  const [size, setSize] = useState({ width: 0, height: 0 });

  // Exactly as big as the photo inside the stage.
  useLayoutEffect(() => {
    const stage = box.current!.parentElement!, fit = () => { const k = Math.min(stage.clientWidth / w, stage.clientHeight / h); setSize({ width: w * k, height: h * k }); };
    fit();
    const watcher = new ResizeObserver(fit);
    watcher.observe(stage);
    return () => watcher.disconnect();
  }, [w, h]);

  const move = (which: 0 | 1, { x, y }: Spot) => {
    const to = { x: inside(x), y: inside(y) };
    onEnds(which === 0 ? [to, b] : [a, to]);
  };
  const spot = (e: { clientX: number; clientY: number }): Spot => {
    const r = box.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const nearest = (to: Spot): 0 | 1 => (Math.hypot((a.x - to.x) * w, (a.y - to.y) * h) <= Math.hypot((b.x - to.x) * w, (b.y - to.y) * h) ? 0 : 1);
  const end = (which: 0 | 1) => ({
    style: { left: `${ends[which].x * 100}%`, top: `${ends[which].y * 100}%` },
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => { e.currentTarget.setPointerCapture(e.pointerId); setHeld(which); },
    onPointerMove: (e: PointerEvent) => { if (held === which) move(which, spot(e)); },
    onPointerUp: () => setHeld(null),
    onPointerCancel: () => setHeld(null),
    onClick: (e: { stopPropagation(): void }) => e.stopPropagation(),
    onKeyDown: (e: KeyboardEvent) => {
      const step = STEPS[e.key], far = e.shiftKey ? 10 : 1;
      if (!step) return;
      e.preventDefault();
      move(which, { x: ends[which].x + step[0] * NUDGE * far, y: ends[which].y + step[1] * NUDGE * far });
    },
  });
  const seen = held === null ? null : ends[held], line = { x1: a.x * 100, y1: a.y * 100, x2: b.x * 100, y2: b.y * 100 };
  return (
    <div className="tape" ref={box} style={size} onClick={(e) => { const to = spot(e); move(nearest(to), to); }}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <line className="under" {...line} />
        <line {...line} />
      </svg>
      {NAMES.map((name, i) => <button key={name} type="button" aria-label={name} data-held={held === i} {...end(i as 0 | 1)} />)}
      {words && <output style={{ left: `${((a.x + b.x) / 2) * 100}%`, top: `${((a.y + b.y) / 2) * 100}%` }}>{words}</output>}
      {seen && <div className="magnifier" data-side={seen.x < 0.5 ? "right" : "left"} style={{ backgroundImage: `url("${photo}")`, backgroundSize: `${size.width * ZOOM}px auto`, "--x": `calc(4rem - 2px - ${seen.x * size.width * ZOOM}px)`, "--y": `calc(4rem - 2px - ${seen.y * size.height * ZOOM}px)` } as CSSProperties} />}
    </div>
  );
}
