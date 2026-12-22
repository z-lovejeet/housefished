import { Accuracy } from "@/components/Accuracy";
import { RoomTest } from "@/components/RoomTest";
import type { Listing } from "@/lib/room/types";
import sample from "@/public/samples/small-double/listing.json";

export default function Home() {
  return (
    <>
      <header className="top">
        <a className="name" href="/">HouseFished</a>
        <nav aria-label="Page">
          <a href="#how">How it works</a>
          <a href="#accuracy">How accurate it is</a>
        </nav>
      </header>
      <main>
        <section className="intro">
          <h1>The flat looked huge online.</h1>
          <p>HouseFished works out how big a room really is from its listing photo. Then it puts a real bed in it.</p>
        </section>
        <RoomTest listing={sample as unknown as Listing} folder="/samples/small-double" />
        <section className="how" id="how">
          <h2>How a photo becomes a room you can measure</h2>
          <ol>
            <li>
              <h3>Find the distance to every point</h3>
              <p>A depth model looks at the photo and estimates how far away each part of the room is.</p>
            </li>
            <li>
              <h3>Find the walls</h3>
              <p>Our geometry code finds the floor, the ceiling and the walls, then measures from wall to wall. When a photo faces a wall, the width hardly changes even if we guess the camera lens wrong.</p>
            </li>
            <li>
              <h3>Say how sure we are</h3>
              <p>You always get a range, never one number. Its size comes from the mistakes we made on rooms we already knew.</p>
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
