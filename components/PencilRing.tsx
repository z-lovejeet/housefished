"use client";

import { useEffect, useRef, useState } from "react";
import { pencilRing } from "@/lib/room/pencil";
import type { Point } from "@/lib/room/types";

/** Circles a spot on a photo. It draws itself once, when it scrolls into view, so the eye goes to the right place. */
export function PencilRing({ corners, shape: [width, height], delay = 0 }: { corners: Point[]; shape: [number, number]; delay?: number }) {
  const svg = useRef<SVGSVGElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    // The margin counts everything above the screen as seen, so jumping past a photo doesn't leave it without its ring.
    const watcher = new IntersectionObserver(([entry]) => entry?.isIntersecting && setSeen(true), { threshold: 0.45, rootMargin: "100000px 0px 0px 0px" });
    watcher.observe(svg.current!);
    return () => watcher.disconnect();
  }, []);
  return (
    <svg ref={svg} className="ring" data-seen={seen} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={pencilRing(corners, width, height)} pathLength={1} style={{ animationDelay: `${delay}ms` }} />
    </svg>
  );
}
