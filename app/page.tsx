import { Accuracy } from "@/components/Accuracy";
import { PhotoCheck } from "@/components/PhotoCheck";
import { Rooms } from "@/components/Rooms";
import careful from "@/eval/real_sizes_browser.json";
import quick from "@/eval/real_sizes_small.json";
import { errorsByRoom } from "@/lib/room/doubt";
import type { Doubt } from "@/lib/room/own";
import type { Listing } from "@/lib/room/types";
import bedroom from "@/public/samples/empty-bedroom/listing.json";
import sofa from "@/public/samples/green-sofa/listing.json";
import drawn from "@/public/samples/small-double/listing.json";

const at = (listing: unknown) => ({ listing: listing as Listing, folder: `/samples/${(listing as Listing).id}` });
const ROOMS = [{ tab: "Real empty bedroom", ...at(bedroom) }, { tab: "Drawn bedroom", ...at(drawn) }];
const CHECKED = at(sofa);
/** How wrong each model was on real rooms. A visitor's own photo gets its ranges from this. A tape range needs at least 9 rooms of its kind. */
const doubt = ({ side, height, far, tape }: typeof careful | typeof quick): Doubt => ({
  width: errorsByRoom(side.photos), ceiling: errorsByRoom(height.photos), toFarWall: errorsByRoom(far.photos),
  tape: { file: tape.file.reach!, corners: tape.corners.reach ?? tape.guess.reach!, guess: tape.guess.reach!, length: tape.length.reach! },
});
const DOUBTS = { quick: doubt(quick), careful: doubt(careful) };

export default function Home() {
  return (
    <>
      <header className="top">
        <a className="name" href="/">HouseFished</a>
        <nav aria-label="Page">
          <a href="#photos">Photo check</a>
          <a href="#how">How it works</a>
          <a href="#accuracy">How accurate it is</a>
        </nav>
      </header>
      <main>
        <section className="intro">
          <h1>The flat looked huge online.</h1>
          <p>Give HouseFished a photo from the listing. It works out how big the room really is, tries your bed in it, and shows what the photo does to look bigger.</p>
        </section>
        <Rooms samples={ROOMS} doubts={DOUBTS} />
        <PhotoCheck {...CHECKED} />
        <section className="how" id="how">
          <h2>How a photo becomes a room you can measure</h2>
          <ol>
            <li>
              <img src="/how/depth.jpg" alt="The bedroom photo as a depth map: the near wall is yellow, the far corner is dark" loading="lazy" />
              <h3>Find the distance to every point</h3>
              <p>A depth model looks at the photo and estimates how far away each part of the room is. Yellow is near, dark is far.</p>
            </li>
            <li>
              <img src="/how/walls.jpg" alt="The same photo with the side walls tinted blue, the far wall green and the floor yellow" loading="lazy" />
              <h3>Find the lens and the walls</h3>
              <p>Only the right lens makes floor, walls and ceiling square to each other. Then our geometry code measures between real walls, not cupboards or door frames. The range is as wide as the mistakes we made on real rooms whose sizes were known.</p>
            </li>
            <li>
              <img src="/how/cameras.jpg" alt="The room with the green sofa seen from above, with the places where both photos were taken" loading="lazy" />
              <h3>Compare two photos</h3>
              <p>This needs bigger models, so we show it on photos we prepared. Three methods work out where both photos were taken, and at least two must agree. Then we look at the same spot in both. When we aren’t sure, we say we can’t tell.</p>
            </li>
          </ol>
        </section>
        <Accuracy />
      </main>
      <footer className="end">
        <p>Sizes are estimates, not a survey. Ask for the measurements in writing before you sign or pay.</p>
      </footer>
    </>
  );
}
