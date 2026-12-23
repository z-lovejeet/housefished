import drawn from "@/eval/agree.json";
import star from "@/eval/marks.json";
import real from "@/eval/real_pairs.json";
import sizes from "@/eval/real_sizes_browser.json";
import small from "@/eval/real_sizes_small.json";

/** Every number here comes from the files in eval/, which the test scripts write. See eval/RESULTS.md for how to run them. */
export function Accuracy() {
  return (
    <section className="accuracy" id="accuracy">
      <h2>How accurate it is</h2>
      <Sizes />
      <Photos />
      <Star />
    </section>
  );
}

interface Tested {
  room_errors_pct: Record<string, number>;
  gate: { median_error_pct?: number; worst_error_pct?: number };
}

/** The middle photo's error, without and with one true length that somebody typed in. */
const withLength = ({ with_known_length: { same_photos_without: before, all: after } }: { with_known_length: { same_photos_without: { median_error_pct?: number }; all: { median_error_pct?: number } } }) => `from ${before.median_error_pct}% to ${after.median_error_pct}%`;

const summary = (test: Tested) => ({ rooms: Object.values(test.room_errors_pct), middle: test.gate.median_error_pct!, worst: test.gate.worst_error_pct! });

function Sizes() {
  const side = summary(sizes.side), ceiling = summary(sizes.height), far = summary(sizes.far), quick = summary(small.side), tape = sizes.tape.corners, { truth_inside_range: inside, photos } = sizes.side.range as { truth_inside_range: number; photos: number };
  const reach = Math.ceil(Math.max(side.worst, ceiling.worst) / 10) * 10;
  return (
    <div className="part">
      <div>
        <h3>Room sizes</h3>
        <p>We measured real rooms that laser scanners and depth cameras had already measured, each from ordinary photos. For half of the {side.rooms.length} rooms, the distance to a side wall came out within {side.middle}% of the truth. The worst was {side.worst}% off. Ceilings are easier: half of {ceiling.rooms.length} rooms came out within {ceiling.middle}%, the worst {ceiling.worst}% off. The far wall is harder, because it depends on the lens: {far.middle}% for half of {far.rooms.length} rooms, and {far.worst}% off in the worst.</p>
        <p>The tape measure was typically {tape.median_error_pct}% off over {tape.tapes.toLocaleString("en")} random distances in {tape.rooms} real rooms. One true length, such as the height of a door, makes a photo’s sizes more exact: the typical error went {withLength(sizes.side)} for side walls, and {withLength(sizes.height)} for ceilings.</p>
        <p>A room’s width is two side distances added up. We tested them one at a time, because almost no public photo with known sizes shows both side walls. The range we show held the true distance in {inside} of {photos} photos, each time using only the mistakes from other rooms.</p>
        <p>The quick look at your own photo uses a much smaller model. It was typically {quick.middle}% off, and {quick.worst}% in the worst room, so its ranges are wider.</p>
      </div>
      <figure>
        <Scale name="Distance to a side wall" errors={side.rooms} reach={reach} />
        <Scale name="Ceiling height" errors={ceiling.rooms} reach={reach} words />
        <figcaption>Each dot is one real room.</figcaption>
      </figure>
    </div>
  );
}

function Star() {
  return (
    <div className="part single">
      <div>
        <h3>Marks of AI</h3>
        <p>On {star.photos.toLocaleString("en")} untouched real photos, the star finder raised {star.false_alarms === 0 ? "no false alarms" : `${star.false_alarms} false ${star.false_alarms === 1 ? "alarm" : "alarms"}`}. We pasted a star like Gemini’s into the same photos, shrank them and saved them again like a website does, and it found {star.stars_found.toLocaleString("en")} of {star.stars_pasted.toLocaleString("en")}. It only knows this one mark. Many AI pictures carry no visible mark at all.</p>
      </div>
    </div>
  );
}

function Scale({ name, errors, reach, words = false }: { name: string; errors: number[]; reach: number; words?: boolean }) {
  const at = (error: number) => ({ left: `${50 + (error / reach) * 50}%` });
  return (
    <>
      <h4>{name}</h4>
      <div className="scale" data-words={words} role="img" aria-label={`${name}, errors for ${errors.length} real rooms: ${errors.map((e) => `${e}%`).join(", ")}`}>
        {[-1, -0.5, 0, 0.5, 1].map((v) => <i key={v} className={v ? undefined : "true"} style={at(v * reach)} />)}
        {errors.map((e, i) => <b key={i} style={at(e)} />)}
        {words && <><span style={at(-reach)}>{reach}% too small</span><span style={at(0)}>true size</span><span style={at(reach)}>{reach}% too big</span></>}
      </div>
    </>
  );
}

const KINDS = [
  { kind: "honest", name: "Honest photos of one room", right: "quiet" },
  { kind: "other_way", name: "Honest, but one looks the other way", right: "skipped" },
  { kind: "edited", name: "Window or door painted over in one photo", right: "alarm" },
  { kind: "different_rooms", name: "Photos of two different rooms", right: "skipped" },
] as const;

type Pair = { kind: string; compared: boolean; caught: boolean; false_alarms: number };

const count = (pairs: Pair[], kind: string) => {
  const mine = pairs.filter((p) => p.kind === kind), alarm = mine.filter((p) => p.caught || p.false_alarms > 0).length, skipped = mine.filter((p) => !p.compared).length;
  return { total: mine.length, alarm, skipped, quiet: mine.length - alarm - skipped, wrong: mine.filter((p) => p.false_alarms > 0).length, caught: mine.filter((p) => p.caught).length };
};

function Photos() {
  const pairs = [...real.pairs, ...drawn.pairs] as Pair[], untouched = ["honest", "other_way", "different_rooms"].map((k) => count(pairs, k));
  const wrong = untouched.reduce((n, k) => n + k.wrong, 0), honest = untouched.reduce((n, k) => n + k.total, 0), inReal = count(real.pairs as Pair[], "edited"), realRooms = new Set(real.pairs.filter((p) => p.kind === "edited").map((p) => p.photos[0]!.split("/")[0])).size, inDrawn = count(drawn.pairs as Pair[], "edited");
  return (
    <div className="part">
      <div>
        <h3>Photos that don’t agree</h3>
        <p>We tested {real.pairs.length} pairs of photos from {real.rooms.length} real rooms and {drawn.pairs.length} pairs from 12 drawn rooms. None of these rooms were used to develop it. It raised {wrong === 0 ? "no false alarms" : `${wrong} false ${wrong === 1 ? "alarm" : "alarms"}`} on {honest} untouched pairs. It caught {inReal.caught} of {inReal.total} doors painted over in {realRooms} real rooms, and {inDrawn.caught} of {inDrawn.total} windows in the drawn ones. That’s still a small test.</p>
        <p>It’s built to stay quiet when it isn’t sure, so it misses many edits. “Nothing found” never means the photos are unedited.</p>
      </div>
      <table className="score">
        <thead>
          <tr><td /><th scope="col">Says they don’t agree</th><th scope="col">Raises nothing</th><th scope="col">Says it can’t compare</th></tr>
        </thead>
        <tbody>
          {KINDS.map(({ kind, name, right }) => {
            const row = count(pairs, kind);
            return (
              <tr key={kind}>
                <th scope="row">{name}</th>
                {(["alarm", "quiet", "skipped"] as const).map((c) => <td key={c} className={right === c ? "right" : undefined}>{row[c]}</td>)}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
