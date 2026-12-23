"use client";

import { CopyQuestion } from "@/components/CopyQuestion";
import { type Claim, checkClaim, readClaim, type Verdict } from "@/lib/room/claim";
import { about, best, metres } from "@/lib/room/format";
import { type LensKind, lensKind, looksFurther, millimetresOf } from "@/lib/room/lens";
import { messageTo } from "@/lib/room/message";
import type { Listing, Marks, Range } from "@/lib/room/types";

const LENS: Record<LensKind, string> = {
  very_wide: "a very wide lens, like the 0.5× camera on a phone",
  wide: "a wide lens",
  normal: "a lens like a phone’s normal camera",
  long: "a longer lens than a phone’s normal camera",
};

/** What the photo does to the room, what it says about itself, and whether the listing's own numbers fit. Ends in a message to send. */
export function Checks({ listing, words, onWords }: { listing: Listing; words: string; onWords: (words: string) => void }) {
  const { width, toFarWall, view } = listing.rooms[0]!, millimetres = view.lens.trusted ? millimetresOf(view.focal, ...view.depthSize) : null, kind = millimetres === null ? null : lensKind(millimetres);
  const claim = readClaim(words), verdict = claim && checkClaim(claim, width), { marks } = listing, ai = Boolean(marks.star || marks.ai);
  return (
    <div className="checks">
      <div>
        <h3>What the lens does</h3>
        {millimetres === null || kind === null ? <p>This photo doesn’t give its lens away, so we can’t tell how much it stretches the room.</p> : <Lens millimetres={millimetres} kind={kind} toFarWall={toFarWall} />}
      </div>
      <div>
        <h3>Marks in the photo</h3>
        <MarksFound marks={marks} photo={listing.photos[0]!} shape={listing.shape} />
      </div>
      <div>
        <h3><label htmlFor="claim">What size does the listing say?</label></h3>
        <input id="claim" type="text" value={words} onChange={(e) => onWords(e.target.value)} placeholder="3.5 x 4.2 m, or 11'6&quot; x 13'9&quot;" autoComplete="off" />
        <p role="status" className={verdict?.fits === "no" ? "warn" : undefined}>{answer(words, claim, verdict, width)}</p>
      </div>
      <div className="ask">
        <h3>Ask before you visit or pay</h3>
        <CopyQuestion text={messageTo({ width, claim, mismatch: verdict?.fits === "no" && verdict.smaller, wideLens: kind === "very_wide", ai })} />
      </div>
    </div>
  );
}

function Lens({ millimetres, kind, toFarWall }: { millimetres: number; kind: LensKind; toFarWall: Range | null }) {
  const further = looksFurther(millimetres), stretches = further >= 1.2;
  return (
    <>
      <p>Taken with {LENS[kind]}{listingMm(millimetres)}.{stretches && <> Everything looks about <b>{further.toFixed(1)} times further away</b> than in a normal phone photo.</>}</p>
      {toFarWall && <p>The far wall is {about(best(toFarWall))} from the camera.{stretches && ` It looks more like ${Math.round(best(toFarWall) * further)} m.`}</p>}
      {stretches && <p>That’s common in listings, and a reason to check sizes.</p>}
    </>
  );
}

const listingMm = (millimetres: number) => ` (about ${Math.round(millimetres)} mm)`;

function MarksFound({ marks: { star, ai, software }, photo, shape: [w, h] }: { marks: Marks; photo: string; shape: [number, number] }) {
  const zoom = star ? 0.62 / ((star.size * Math.min(w, h)) / w) : 0; // the star fills 62% of the little window
  return (
    <>
      {star && (
        <div className="mark">
          <div role="img" aria-label="The star in the photo’s corner, enlarged" style={{ backgroundImage: `url("${photo}")`, backgroundSize: `${zoom * 100}% auto`, backgroundPosition: `${place(star.x, zoom)}% ${place(star.y, (zoom * h) / w)}%` }} />
          <p className="warn">There’s a four-point star in the corner. It looks like the mark that Google’s Gemini app puts on pictures its AI made or changed.</p>
        </div>
      )}
      {ai && <p className="warn">The file carries the standard label for a picture {ai === "made" ? "made with AI" : "changed with AI"}.</p>}
      {software && <p>The file was last saved with {software}. Agents also use such programs for harmless touch-ups.</p>}
      {star || ai ? <p>Ask if the room really looks like this today.</p> : <p>We found no AI star or label. That proves nothing, because most websites remove labels and the star can be switched off.</p>}
    </>
  );
}

/** Where a spot has to sit so that it ends up in the middle of a window that shows 1/zoom of the picture. CSS counts from edge to edge. */
const place = (at: number, zoom: number) => Math.min(100, Math.max(0, ((at * zoom - 0.5) / (zoom - 1)) * 100));

function answer(words: string, claim: Claim | null, verdict: Verdict | null, width: Range | null): string {
  if (!words.trim()) return "Type or paste it here, and we check if this photo can be that room.";
  if (!claim || !verdict) return "We can’t find a size in there. Try 3.5 x 4.2 m, or 14 m².";
  const said = claim.sides ? claim.sides.map((s) => s.toFixed(1)).join(" × ") + " m" : `${claim.area!.toFixed(1)} m²`;
  if (verdict.fits === "cant_tell") return `The listing says ${said}. We can’t check it, because the photo doesn’t show both side walls.`;
  if (verdict.fits === "yes") return `The listing says ${said}. One side fits what we measure across the photo: ${about(best(width!))} (${metres(width!)}).`;
  if (verdict.fits === "depends") return `At ${about(best(width!))} wide, ${said} means the room is ${about(best(verdict.length))} long (${metres(verdict.length)}). Does that look right to you?`;
  return `This doesn’t fit. The listing says ${said}, but we measure ${about(best(width!))} across the photo, and ${verdict.smaller ? "at most" : "at least"} ${(verdict.smaller ? width!.high : width!.low).toFixed(1)} m. ${verdict.smaller ? "Ask how they measured it." : "It may be a different room."}`;
}
