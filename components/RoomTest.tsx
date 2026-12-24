"use client";

import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Checks } from "@/components/Checks";
import { type Known, KnownLength } from "@/components/KnownLength";
import { type Ends, FIRST_ENDS, Tape } from "@/components/Tape";
import { BEDS, type BedTest, testBed } from "@/lib/room/bed";
import { about, best, between, centimetres, inFeet, metres } from "@/lib/room/format";
import { within } from "@/lib/room/doubt";
import { isUpright, withKnownLength } from "@/lib/room/known";
import type { Doubt } from "@/lib/room/own";
import { buildShell } from "@/lib/room/shell";
import { tape, type Taped } from "@/lib/room/tape";
import type { Listing } from "@/lib/room/types";
import type { Labels, Stage, ViewName } from "@/lib/scene/stage";

type Shown = ViewName | "tape";

const VIEWS: { id: Shown; name: string }[] = [
  { id: "photo", name: "The photo" },
  { id: "eyes", name: "What you’d see" },
  { id: "bed", name: "With a bed" },
  { id: "tape", name: "Tape measure" },
];

const VERDICT: Record<BedTest["fit"], string> = {
  walk_both_sides: "Fits, with room to walk on both sides.",
  walk_one_side: "Fits, but you may only have room to walk on one side.",
  tight: "Fits, but it’s tight.",
  maybe_not: "It may not fit.",
  does_not_fit: "It doesn’t fit.",
  cant_tell: "The bed is drawn at its true size. We can’t tell how much room is left beside it, because the photo doesn’t show both side walls.",
};

/** "At least 0.9 m wide" helps nobody, so smaller than this many metres we only say that we can't tell. */
const WORTH_SAYING = 2;

/** A prepared sample's files are in its folder. A visitor's own photo has no folder: its files are links in the browser's memory. */
const file = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);

/** From this share of the photo on, it's worth saying that something was taken out. */
const FURNISHED = 0.04;

/** How long the plain listing photo stays before the room opens up. */
const LOOK_FIRST = 1600;

/** Fetches everything the 3D view needs. Touches nothing on the page, so it's safe to throw away. */
async function load(listing: Listing, folder: string, gotDepth: (depth: Uint16Array) => void) {
  const { view } = listing.rooms[0]!, reply = await fetch(file(folder, view.depth));
  if (!reply.ok) throw new Error(`depth map: ${reply.status}`);
  const depth = new Uint16Array(await reply.arrayBuffer());
  gotDepth(depth); // the tape measure works without the 3D room
  const [{ Stage }, three] = await Promise.all([import("@/lib/scene/stage"), import("three")]);
  const texture = await new three.TextureLoader().loadAsync(file(folder, view.photo));
  return { Stage, shell: buildShell(view, depth), texture };
}

interface Props {
  listing: Listing;
  folder: string;
  /** How wrong the model behind this room was on real rooms. */
  doubt: Doubt;
  /** What the visitor typed as the size in the listing. */
  words: string;
  onWords: (words: string) => void;
  action?: ReactNode;
}

const aboutTape = (taped: Taped | null, reach: number) => (taped === null ? "One end is on the sky, which has no distance."
  : `From end to end: ${about(taped.metres)}. Nine times out of ten, the truth lies ${between(within(taped.metres, reach))}.${taped.onRim ? " One end lies on the rim of something, so this can be further off. Move it a little." : ""}`);

export function RoomTest({ listing: asMeasured, folder, doubt, words, onWords, action }: Props) {
  const [known, setKnown] = useState<Known | null>(null), listing = useMemo(() => (known ? withKnownLength(asMeasured, known.factor, doubt) : asMeasured), [asMeasured, known, doubt]);
  const room = listing.rooms[0]!, { lens } = room.view;
  const canvas = useRef<HTMLCanvasElement>(null), stage = useRef<Stage | null>(null), touched = useRef(false);
  const labels = { width: useRef<HTMLDivElement>(null), left: useRef<HTMLDivElement>(null), right: useRef<HTMLDivElement>(null) };
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [view, setView] = useState<Shown>("photo"), [depth, setDepth] = useState<Uint16Array | null>(null), [ends, setEnds] = useState<Ends>(FIRST_ENDS), [furnished, setFurnished] = useState(false);
  const [bedId, setBedId] = useState(BEDS[0]!.id);
  const [at, setAt] = useState(0.5);
  const bed = BEDS.find((b) => b.id === bedId)!, result = testBed(bed, room.width), taped = depth && tape(room.view, depth, ...ends), told = known !== null && known.ends === ends;
  const now = useRef({ view, bed, at }); // for the moment the 3D room is ready, or ready again after a correction
  now.current = { view, bed, at };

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
    load(listing, folder, (d) => !gone && setDepth(d)).then(({ Stage, shell, texture }) => {
      if (gone) return;
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const made = new Stage(canvas.current!, room, shell, texture, still, place);
      stage.current = made;
      setFurnished(shell.indices.length - shell.looseFrom > FURNISHED * shell.indices.length);
      made.setBed(now.current.bed, now.current.at);
      if (now.current.view === "bed" || now.current.view === "eyes") made.setView(now.current.view);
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

  useEffect(() => stage.current?.setView(view === "tape" ? "photo" : view), [view]);
  useEffect(() => stage.current?.setBed(bed, at), [bed, at]);

  const gap = (share: number) => (result.leftBest === null ? null : about(result.leftBest * share)), [leftGap, rightGap] = [gap(at), gap(1 - at)];
  const caption = {
    photo: lens.trusted
      ? `The photo as listed. The room itself tells us that the lens is about ${Math.round(lens.degrees)}° wide${listing.trueLens ? ` (it’s really ${listing.trueLens}°)` : ""}. Wide lenses make rooms look bigger. That’s normal in listings, not a trick.`
      : "The photo as listed.",
    eyes: "The same photo from the same spot, through a normal 60° lens. This is closer to what you’d see standing there.",
    bed: `A ${bed.name} at its true size, ${Math.round(bed.width * 100)} × ${Math.round(bed.length * 100)} cm. ${furnished ? "Low furniture and hanging things are taken out. " : ""}Plain walls and hatched floor aren’t in the photo. Drag sideways to turn the room.`,
    tape: told ? "This is the length you told us. Drag the two ends, or tap a spot, to measure something else." : `Drag the two ends, or tap a spot. ${aboutTape(taped, room.tapeReach)}`,
  }[view];

  return (
    <section className="test" aria-label="Room size and bed test">
      <div className="sheet">
        <div className="stage" data-state={state} data-view={view}>
          {/* The same photo sits underneath, so there is something to see before the 3D is ready, or if it can't run. It also fills the thin
              cracks where the 3D surface is cut between near and far things. */}
          <img src={file(folder, room.view.photo)} alt={`${room.name} as shown in the listing`} />
          <canvas key={known ? known.factor : "measured"} ref={canvas} role="img" aria-label={room.width ? `3D view of the room, ${about(best(room.width))} wide, with a ${bed.name} bed` : "3D view of the room"} />
          {view === "tape" && depth && <Tape view={room.view} photo={file(folder, room.view.photo)} ends={ends} onEnds={setEnds} words={told ? `${known.typed.toFixed(2)} m` : taped && about(taped.metres)} />}
          <div className="label wide" ref={labels.width}><span>{room.width && about(best(room.width))}</span></div>
          <div className="label" ref={labels.left}><span>{leftGap}</span></div>
          <div className="label" ref={labels.right}><span>{rightGap}</span></div>
        </div>
        <div className="views" role="group" aria-label="View">
          {VIEWS.filter(({ id }) => id !== "eyes" || lens.trusted).map(({ id, name }) => (
            <button key={id} type="button" aria-pressed={view === id} disabled={id === "tape" ? !depth : state !== "ready"} onClick={() => { touched.current = true; setView(id); }}>{name}</button>
          ))}
        </div>
        <p className="caption" aria-live="polite">{state === "failed" && view !== "tape" ? "This browser can’t show the 3D room. The sizes, the bed test and the tape measure still work." : caption}</p>
        {view === "tape" && depth && <KnownLength measured={taped && taped.metres} upright={taped !== null && isUpright(room.view, taped.line)} ends={ends} known={known} onKnown={setKnown} />}
        <div className="pair">
          <div>
            <h3>Ceiling</h3>
            <p>{room.ceiling ? <><b>{about(best(room.ceiling))}</b> ({metres(room.ceiling)})</> : "Can’t tell."}</p>
          </div>
          <div>
            <h3>Camera to far wall</h3>
            <p>{room.toFarWall ? <><b>{about(best(room.toFarWall))}</b> ({metres(room.toFarWall)}), plus any space behind the camera.</> : "Can’t tell from this photo."}</p>
          </div>
        </div>
      </div>

      <div className="block">
        <div className="cell">
          <h2>{listing.name}</h2>
          <p>{listing.source.note}{listing.source.credit && <> <a href={listing.source.credit.link}>Photo: {listing.source.credit.text}</a></>}</p>
          {action}
        </div>
        <div className="cell">
          <h3>Wall to wall</h3>
          {room.width ? <><p className="size">{about(best(room.width))} <small>{inFeet(best(room.width))}</small></p><p>Nine times out of ten, the truth lies {between(room.width)}.</p></>
            : room.widthAtLeast && room.widthAtLeast >= WORTH_SAYING ? <><p className="size">at least {(Math.floor(room.widthAtLeast * 10) / 10).toFixed(1)} m</p><p>The photo doesn’t show both side walls, so it could be wider.</p></>
            : <p>Can’t tell. The photo doesn’t show both side walls.</p>}
          {listing.truth && <p>The true width is {listing.truth.width.toFixed(2)} m. We know it exactly because we drew this room.</p>}
          {listing.source.credit && <p>We don’t know this room’s true size. The range comes from rooms we could check.</p>}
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
            {result.eachSide && <> In the middle, it leaves {gap(0.5)} on each side <small>({centimetres(result.eachSide)})</small>.</>}
          </p>
          {result.left && (
            <label className="slide">
              <span>Slide the bed</span>
              <input type="range" min={0} max={1} step={0.05} value={at}
                aria-valuetext={leftGap && rightGap ? `${leftGap} on the left, ${rightGap} on the right` : undefined}
                onChange={(e) => { setAt(Number(e.target.value)); if (view !== "bed" && state === "ready") { touched.current = true; setView("bed"); } }} />
            </label>
          )}
        </div>
      </div>
      <Checks listing={listing} words={words} onWords={onWords} />
    </section>
  );
}
