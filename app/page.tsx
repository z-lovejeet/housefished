import { Accuracy } from "@/components/Accuracy";
import { PhotoCheck } from "@/components/PhotoCheck";
import { Rooms } from "@/components/Rooms";
import small from "@/eval/real_sizes_small.json";
import { errorsByRoom } from "@/lib/room/doubt";
import type { Listing } from "@/lib/room/types";
import bedroom from "@/public/samples/empty-bedroom/listing.json";
import drawn from "@/public/samples/small-double/listing.json";

const at = (listing: unknown) => ({ listing: listing as Listing, folder: `/samples/${(listing as Listing).id}` });
const ROOMS = [{ tab: "Real empty bedroom", ...at(bedroom) }, { tab: "Drawn bedroom", ...at(drawn) }];
const CHECKED = at(drawn);
/** How wrong the small model was on real rooms. A visitor's own photo gets its ranges from this. */
const DOUBT = {
  width: errorsByRoom(small.side.photos, (p) => p.error_pct),
  ceiling: errorsByRoom(small.height.photos, (p) => p.error_pct),
  widthWithCeiling: errorsByRoom(small.side.photos, (p) => p.error_with_ceiling_pct),
};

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
          <p>HouseFished works out how big a room really is, puts a real bed in it, and checks if the listing’s photos agree with each other.</p>
        </section>
        <Rooms samples={ROOMS} doubt={DOUBT} />
        <PhotoCheck {...CHECKED} />
        <section className="how" id="how">
          <h2>How a photo becomes a room you can measure</h2>
          <ol>
            <li>
              <h3>Find the distance to every point</h3>
              <p>A depth model looks at the photo and estimates how far away each part of the room is.</p>
            </li>
            <li>
              <h3>Find the walls</h3>
              <p>Our geometry code finds the floor, ceiling and walls, then measures between them. You get a range, never one number, based on the mistakes we made on real rooms whose sizes were known.</p>
            </li>
            <li>
              <h3>Compare the photos</h3>
              <p>If a window should be visible from where another photo was taken, we look for it there. When we aren’t sure, we say we can’t tell.</p>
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
