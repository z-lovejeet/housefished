"use client";

import { type CSSProperties, type KeyboardEvent, type PointerEvent, useRef, useState } from "react";
import { within } from "@/lib/room/doubt";
import { about, between } from "@/lib/room/format";
import { type Spot, tape } from "@/lib/room/tape";
import type { RoomView } from "@/lib/room/types";

const NAMES = ["First end of the tape", "Second end of the tape"] as const;
const STEPS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
/** How far one key press moves an end, as a share of the photo, and how much the magnifier enlarges. */
const NUDGE = 0.005, ZOOM = 3;
const inside = (n: number) => Math.min(1, Math.max(0, n));

/** A tape measure on the flat photo: two ends you can drag, and the distance between them in the real room. */
export function Tape({ view, depth, reach, photo, tell }: { view: RoomView; depth: Uint16Array; reach: number; photo: string; tell: (words: string) => void }) {
  const [ends, setEnds] = useState<[Spot, Spot]>([{ x: 0.3, y: 0.6 }, { x: 0.7, y: 0.6 }]), [held, setHeld] = useState<0 | 1 | null>(null);
  const box = useRef<HTMLDivElement>(null), [a, b] = ends, [w, h] = view.depthSize, found = tape(view, depth, a, b);

  const move = (which: 0 | 1, to: Spot) => {
    const next: [Spot, Spot] = [...ends];
    next[which] = { x: inside(to.x), y: inside(to.y) };
    setEnds(next);
    const now = tape(view, depth, ...next);
    tell(now === null ? "One end is on the sky, which has no distance." : `From end to end: ${about(now.metres)}. Nine times out of ten, the truth lies ${between(within(now.metres, reach))}.${now.onRim ? " One end lies on the rim of something, so this can be further off. Move it a little." : ""}`);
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
  const seen = held === null ? null : ends[held];
  return (
    <div className="tape" ref={box} style={{ "--ratio": w / h } as CSSProperties} onClick={(e) => { const to = spot(e); move(nearest(to), to); }}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <line className="under" x1={a.x * 100} y1={a.y * 100} x2={b.x * 100} y2={b.y * 100} />
        <line x1={a.x * 100} y1={a.y * 100} x2={b.x * 100} y2={b.y * 100} />
      </svg>
      {NAMES.map((name, i) => <button key={name} type="button" aria-label={name} data-held={held === i} {...end(i as 0 | 1)} />)}
      {found && <output style={{ left: `${((a.x + b.x) / 2) * 100}%`, top: `${((a.y + b.y) / 2) * 100}%` }}>{about(found.metres)}</output>}
      {seen && <div className="magnifier" data-side={seen.x < 0.5 ? "right" : "left"} style={{ backgroundImage: `url("${photo}")`, backgroundSize: `${100 * ZOOM * (box.current!.clientWidth / 128)}% auto`, "--x": `${-seen.x * box.current!.clientWidth * ZOOM + 64}px`, "--y": `${-seen.y * box.current!.clientHeight * ZOOM + 64}px` } as CSSProperties} />}
    </div>
  );
}
