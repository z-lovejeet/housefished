import { Accuracy } from "@/components/Accuracy";
import { PhotoCheck } from "@/components/PhotoCheck";
import { RoomTest } from "@/components/RoomTest";
import type { Listing } from "@/lib/room/types";
import sample from "@/public/samples/small-double/listing.json";

const listing = sample as unknown as Listing, folder = `/samples/${listing.id}`;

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
        <RoomTest listing={listing} folder={folder} />
        <PhotoCheck listing={listing} folder={folder} />
        <section className="how" id="how">
          <h2>How a photo becomes a room you can measure</h2>
          <ol>
            <li>
              <h3>Find the distance to every point</h3>
              <p>A depth model looks at the photo and estimates how far away each part of the room is.</p>
            </li>
            <li>
              <h3>Find the walls</h3>
              <p>Our geometry code finds the floor, ceiling and walls, then measures between them. You get a range, never one number, based on the mistakes we made on rooms we already knew.</p>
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
