"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { BEDS, type BedTest, testBed } from "@/lib/room/bed";
import { centimetres, feet, inches, metres } from "@/lib/room/format";
import { buildShell } from "@/lib/room/shell";
import type { Listing, Range } from "@/lib/room/types";
import type { Labels, Stage, ViewName } from "@/lib/scene/stage";

const VIEWS: { id: ViewName; name: string }[] = [
  { id: "photo", name: "Listing photo" },
  { id: "eyes", name: "What your eyes would see" },
  { id: "bed", name: "With a bed in it" },
];

const VERDICT: Record<BedTest["fit"], string> = {
  walk_both_sides: "Fits, with room to walk on both sides.",
  walk_one_side: "Fits, but you may only have room to walk on one side.",
  tight: "Fits, but it’s tight.",
  maybe_not: "It may not fit.",
  does_not_fit: "It doesn’t fit.",
  cant_tell: "The bed is drawn at its true size. We can’t tell how much room is left beside it, because the photo doesn’t show both side walls.",
};

/** A prepared sample's files are in its folder. A visitor's own photo has no folder: its files are links in the browser's memory. */
const file = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);

/** How long the plain listing photo stays before the room opens up. */
const LOOK_FIRST = 1600;

/** Fetches everything the 3D view needs. Touches nothing on the page, so it's safe to throw away. */
async function load(listing: Listing, folder: string) {
  const { view } = listing.rooms[0]!;
  const [{ Stage }, three, depth] = await Promise.all([
    import("@/lib/scene/stage"),
    import("three"),
    fetch(file(folder, view.depth)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`depth map: ${r.status}`)))),
  ]);
  const texture = await new three.TextureLoader().loadAsync(file(folder, view.photo));
  return { Stage, shell: buildShell(view, new Uint16Array(depth)), texture };
}

export function RoomTest({ listing, folder, action }: { listing: Listing; folder: string; action?: ReactNode }) {
  const room = listing.rooms[0]!, { lens } = room.view;
  const canvas = useRef<HTMLCanvasElement>(null), stage = useRef<Stage | null>(null), touched = useRef(false);
  const labels = { width: useRef<HTMLDivElement>(null), left: useRef<HTMLDivElement>(null), right: useRef<HTMLDivElement>(null) };
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [view, setView] = useState<ViewName>("photo");
  const [bedId, setBedId] = useState(BEDS[0]!.id);
  const [at, setAt] = useState(0.5);
  const problems = listing.pairs.flatMap((p) => p.findings).filter((f) => f.state === "disagree").length;
  const bed = BEDS.find((b) => b.id === bedId)!, result = testBed(bed, room.width);

  useEffect(() => {
    let gone = false, timer: ReturnType<typeof setTimeout> | undefined;
    const place = (positions: Labels) => {
      for (const key of ["width", "left", "right"] as const) {
        const label = labels[key].current, p = positions[key];
        if (!label) continue;
        label.style.visibility = p ? "visible" : "hidden";
        if (p) label.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
      }
    };
    load(listing, folder).then(({ Stage, shell, texture }) => {
      if (gone) return;
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const made = new Stage(canvas.current!, room, shell, texture, still, place);
      stage.current = made;
      made.setBed(BEDS[0]!, 0.5);
      setState("ready");
      timer = setTimeout(() => !touched.current && setView("bed"), LOOK_FIRST);
    }).catch((error: unknown) => {
      console.error(error);
      if (!gone) setState("failed");
    });
    return () => {
      gone = true;
      clearTimeout(timer);
      stage.current?.dispose();
      stage.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the refs never change
  }, [listing, folder]);

  useEffect(() => stage.current?.setView(view), [view]);
  useEffect(() => stage.current?.setBed(bed, at), [bed, at]);

  const share = (part: number): Range | null => result.left && { low: result.left.low * part, high: result.left.high * part };
  const [leftGap, rightGap] = [share(at), share(1 - at)];
  const caption = {
    photo: lens.trusted
      ? `The photo as listed. The room’s corners tell us the lens is about ${Math.round(lens.degrees)}° wide${listing.trueLens ? ` (it’s really ${listing.trueLens}°)` : ""}. Wide lenses make rooms look bigger. That’s normal in listings, not a trick.`
      : "The photo as listed.",
    eyes: "The same photo from the same spot, through a normal 60° lens. This is closer to what you’d see standing there.",
    bed: `A ${bed.name} at its true size, ${Math.round(bed.width * 100)} × ${Math.round(bed.length * 100)} cm. Hatching marks floor the photo doesn’t show. Drag sideways to turn the room.`,
  }[view];

  return (
    <section className="test" aria-label="Room size and bed test">
      <div className="sheet">
        <div className="stage" data-state={state} data-view={view}>
          {/* The same photo sits underneath, so there is something to see before the 3D is ready, or if it can't run. It also fills the thin
              cracks where the 3D surface is cut between near and far things. */}
          <img src={file(folder, room.view.photo)} alt={`${room.name} as shown in the listing`} />
          <canvas ref={canvas} role="img" aria-label={room.width ? `3D view of the room, about ${metres(room.width)} wide, with a ${bed.name} bed` : "3D view of the room"} />
          <div className="label wide" ref={labels.width}><span>{room.width && metres(room.width)}</span></div>
          <div className="label" ref={labels.left}><span>{leftGap && centimetres(leftGap)}</span></div>
          <div className="label" ref={labels.right}><span>{rightGap && centimetres(rightGap)}</span></div>
        </div>
        <div className="views" role="group" aria-label="View">
          {VIEWS.filter(({ id }) => id !== "eyes" || lens.trusted).map(({ id, name }) => (
            <button key={id} type="button" aria-pressed={view === id} disabled={state !== "ready"} onClick={() => { touched.current = true; setView(id); }}>{name}</button>
          ))}
        </div>
        <p className="caption" aria-live="polite">{state === "failed" ? "This browser can’t show the 3D room. The sizes and the bed test still work." : caption}</p>
      </div>

      <div className="block">
        <div className="cell">
          <h2>{listing.name}</h2>
          <p>{listing.source.note}{listing.source.credit && <> <a href={listing.source.credit.link}>Photo: {listing.source.credit.text}</a></>}</p>
          {action}
          {problems > 0 && <p><a className="warn" href="#photos">{problems === 1 ? "Two of its photos don’t agree" : "Some of its photos don’t agree"}</a></p>}
        </div>
        <div className="cell">
          <h3>Wall to wall</h3>
          {room.width ? <p className="size">{metres(room.width)} <small>{feet(room.width)}</small></p>
            : room.widthAtLeast ? <><p className="size">at least {(Math.floor(room.widthAtLeast * 10) / 10).toFixed(1)} m</p><p>The photo doesn’t show both side walls, so it could be wider.</p></>
            : <p>Can’t tell. The photo doesn’t show both side walls.</p>}
          {listing.truth && <p>The true width is {listing.truth.width.toFixed(2)} m. We know it exactly because we drew this room.</p>}
          {listing.source.credit && <p>We don’t know this room’s true size, so we can’t check this one. The range comes from rooms we could check.</p>}
        </div>
        <div className="cell pair">
          <div>
            <h3>Ceiling</h3>
            <p>{room.ceiling ? metres(room.ceiling) : "Can’t tell."}</p>
          </div>
          <div>
            <h3>Room length</h3>
            <p>Can’t tell. The wall behind the camera isn’t in the photo.</p>
          </div>
        </div>
        <div className="cell bedtest">
          <h3 id="bed-heading">Will your bed fit?</h3>
          <div className="beds" role="group" aria-labelledby="bed-heading">
            {BEDS.map((b) => (
              <button key={b.id} type="button" aria-pressed={b.id === bedId} onClick={() => setBedId(b.id)}>
                {b.name} <small>{Math.round(b.width * 100)} × {Math.round(b.length * 100)} cm</small>
              </button>
            ))}
          </div>
          <p className="verdict" aria-live="polite">
            {VERDICT[result.fit]}
            {result.eachSide && <> In the middle, it leaves {centimetres(result.eachSide)} on each side <small>({inches(result.eachSide)})</small>.</>}
          </p>
          {result.left && (
            <label className="slide">
              <span>Slide the bed</span>
              <input type="range" min={0} max={1} step={0.05} value={at}
                aria-valuetext={leftGap && rightGap ? `${centimetres(leftGap)} on the left, ${centimetres(rightGap)} on the right` : undefined}
                onChange={(e) => { setAt(Number(e.target.value)); if (view !== "bed" && state === "ready") { touched.current = true; setView("bed"); } }} />
            </label>
          )}
        </div>
      </div>
    </section>
  );
}
