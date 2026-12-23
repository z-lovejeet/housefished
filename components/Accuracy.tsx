import agree from "@/eval/agree.json";
import drawn from "@/eval/drawn.json";

/** Every number here comes from eval/drawn.json and eval/agree.json, which `python -m eval.drawn` and `python -m eval.agree` write. */
export function Accuracy() {
  return (
    <section className="accuracy" id="accuracy">
      <h2>How accurate it is</h2>
      <Sizes />
      <Photos />
    </section>
  );
}

function Sizes() {
  const rooms = drawn.photos.filter((p) => p.kind === "facing" && p.width_error_pct !== null).map((p) => ({ room: p.room, error: p.width_error_pct! }));
  const { median_error_pct: middle, worst_error_pct: worst } = drawn.facing.width as { median_error_pct: number; worst_error_pct: number };
  const small = rooms.filter((r) => r.error < 0).length;
  const reach = Math.max(20, Math.ceil(worst / 10) * 10), at = (error: number) => ({ left: `${50 + (error / reach) * 50}%` });
  return (
    <div className="part">
      <div>
        <h3>Room sizes</h3>
        <p>We drew {rooms.length} furnished rooms on a computer, so we knew their exact sizes, and measured each one from a single photo. Half came out within {middle}% of the true width. The worst was {worst}% off. {small === rooms.length ? "All of them" : `${small} of ${rooms.length}`} came out too small.</p>
        <p>Real homes are messier than drawings, so expect bigger errors there. We haven’t measured real rooms yet. Those results will go here, good or bad.</p>
      </div>
      <figure>
        <div className="scale" role="img" aria-label={`Width errors for ${rooms.length} drawn rooms: ${rooms.map((r) => `${r.error}%`).join(", ")}`}>
          {[-1, -0.5, 0, 0.5, 1].map((v) => <i key={v} className={v ? undefined : "true"} style={at(v * reach)} />)}
          {rooms.map((r) => <b key={r.room} style={at(r.error)} />)}
          <span style={at(-reach)}>{reach}% too small</span>
          <span style={at(0)}>true width</span>
          <span style={at(reach)}>{reach}% too big</span>
        </div>
        <figcaption>Each dot is one drawn room.</figcaption>
      </figure>
    </div>
  );
}

const KINDS = [
  { kind: "honest", name: "Honest photos of one room", right: "quiet" },
  { kind: "other_way", name: "Honest, but one looks the other way", right: "skipped" },
  { kind: "edited", name: "Window painted over in one photo", right: "alarm" },
  { kind: "different_rooms", name: "Photos of two different rooms", right: "skipped" },
] as const;

function Photos() {
  const rows = KINDS.map((k) => {
    const pairs = agree.pairs.filter((p) => p.kind === k.kind), alarm = pairs.filter((p) => p.caught || p.false_alarms > 0).length, skipped = pairs.filter((p) => !p.compared).length;
    return { ...k, total: pairs.length, alarm, skipped, quiet: pairs.length - alarm - skipped };
  });
  const named = (kind: string) => rows.find((r) => r.kind === kind)!, edited = named("edited");
  const honest = { total: named("honest").total + named("other_way").total, alarm: named("honest").alarm + named("other_way").alarm };
  return (
    <div className="part">
      <div>
        <h3>Photos that don’t agree</h3>
        <p>We tested {rows.reduce((n, r) => n + r.total, 0)} pairs of drawn photos of rooms the check had never seen. It raised {honest.alarm === 0 ? "no false alarms" : `${honest.alarm} false ${honest.alarm === 1 ? "alarm" : "alarms"}`} on {honest.total} honest pairs, and caught {edited.alarm} of {edited.total} missing windows.</p>
        <p>It’s built to stay quiet when it isn’t sure, so it misses most edits today. “Nothing found” never means the photos are unedited. We haven’t tested it on real listings yet.</p>
      </div>
      <table className="score">
        <thead>
          <tr><td /><th scope="col">Says they don’t agree</th><th scope="col">Raises nothing</th><th scope="col">Says it can’t compare</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.kind}>
              <th scope="row">{r.name}</th>
              {(["alarm", "quiet", "skipped"] as const).map((c) => <td key={c} className={r.right === c ? "right" : undefined}>{r[c]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
