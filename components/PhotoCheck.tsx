import type { CSSProperties } from "react";
import { CopyQuestion } from "@/components/CopyQuestion";
import { PencilRing } from "@/components/PencilRing";
import type { Finding, Listing, PhotoPair } from "@/lib/room/types";

/** Photos that couldn't be compared with any other one. */
const loners = (listing: Listing) => listing.photos.map((_, i) => i).filter((i) => listing.pairs.every((p) => !p.photos.includes(i) || !p.compared));

const list = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** Where the photos don't agree, how we know, and what to ask. Says so plainly when nothing was found or nothing could be compared. */
export function PhotoCheck({ listing, folder }: { listing: Listing; folder: string }) {
  const compared = listing.pairs.filter((p) => p.compared), alone = loners(listing);
  const problems = compared.flatMap((pair) => pair.findings.filter((f) => f.state === "disagree" && f.there).map((finding) => ({ pair, finding })));
  const title = problems.length ? "These photos don’t agree" : compared.length ? "Nothing here contradicts" : "Not enough overlap to compare";
  return (
    <section className="check" id="photos" aria-labelledby="check-title">
      <h2 id="check-title">{title}</h2>
      {listing.editedByUs.length > 0 && (
        <p className="ours">
          {listing.source.note} We painted over the {listing.editedThing} in photo {list(listing.editedByUs.map((i) => `${i + 1}`))} ourselves, to show what the check finds.
          {listing.source.credit && <> <a href={listing.source.credit.link}>Photos: {listing.source.credit.text}</a></>}
        </p>
      )}
      {!problems.length && (
        <p>{compared.length
          ? "Every window, door and radiator we could compare shows up in both photos. That doesn’t prove the photos are unedited."
          : "No two photos show enough of the same place, so we can’t tell whether they agree."}</p>
      )}
      {problems.map(({ pair, finding }) => <Problem key={`${finding.shownIn}-${finding.other}-${finding.thing}`} finding={finding} pair={pair} alsoAgree={pair.findings.filter((f) => f.state === "agree" && f.thing !== finding.thing).map((f) => f.thing)} listing={listing} folder={folder} />)}
      {compared.length > 0 && alone.map((i) => (
        <div className="skipped" key={i}>
          <img src={`${folder}/${listing.photos[i]}`} alt={`Photo ${i + 1}`} loading="lazy" />
          <p><b>We couldn’t compare photo {i + 1} with the others.</b> It doesn’t show enough of the same place, so we can’t tell whether it agrees.</p>
        </div>
      ))}
    </section>
  );
}

function Problem({ finding, pair, alsoAgree, listing, folder }: { finding: Finding; pair: PhotoPair; alsoAgree: string[]; listing: Listing; folder: string }) {
  const { thing, shownIn, other } = finding, shared = [...new Set(alsoAgree)];
  return (
    <div className="problem" data-upright={listing.shape[1] > listing.shape[0]} style={{ "--shape": listing.shape.join(" / ") } as CSSProperties}>
      <figure>
        <div className="shot">
          <img src={`${folder}/${listing.photos[shownIn]}`} alt={`Photo ${shownIn + 1}, with a ${thing} circled`} loading="lazy" />
          <PencilRing corners={finding.here} shape={listing.shape} />
        </div>
        <figcaption>Photo {shownIn + 1} shows a {thing} here.</figcaption>
      </figure>
      <figure>
        <div className="shot">
          <img src={`${folder}/${listing.photos[other]}`} alt={`Photo ${other + 1}, with the same spot circled. It shows plain wall.`} loading="lazy" />
          <PencilRing corners={finding.there!} shape={listing.shape} delay={700} />
        </div>
        <figcaption>Photo {other + 1} shows the same spot as plain wall.</figcaption>
      </figure>
      <div className="known">
        <h3>How we know it’s the same spot</h3>
        <p>We placed both photos in one 3D room, and {pair.linedUp} small details line up. Slide one photo a little, and only about {pair.slid} do. Nothing blocks the view of the {thing} from where photo {other + 1} was taken, so it should be in plain sight.
          {shared.length > 0 && <> The {list(shared)} {shared.length > 1 ? "do" : "does"} show up in both photos, right where expected.</>}</p>
        {finding.straight && (
          <div className="straight">
            {finding.straight.map((name, i) => (
              <figure key={name}>
                <img src={`${folder}/${name}`} alt={i ? "The same spot in the other photo, seen straight on: plain wall" : `The ${thing}, seen straight on`} loading="lazy" />
                <figcaption>Photo {(i ? other : shownIn) + 1}, straight on</figcaption>
              </figure>
            ))}
          </div>
        )}
        <p>We can’t tell which photo is right, or why they differ.</p>
      </div>
      <div className="ask">
        <h3>What to ask before you visit or pay</h3>
        <CopyQuestion text={`Photo ${shownIn + 1} of the listing shows a ${thing}, but photo ${other + 1} shows plain wall in the same spot. Which one is right, and could you send me the original, unedited photos?`} />
      </div>
    </div>
  );
}
