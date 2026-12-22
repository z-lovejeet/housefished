import drawn from "@/eval/drawn.json";

/** Every number here comes from eval/drawn.json, which `python -m eval.drawn` writes. */
export function Accuracy() {
  const rooms = drawn.photos.filter((p) => p.kind === "facing" && p.width_error_pct !== null).map((p) => ({ room: p.room, error: p.width_error_pct! }));
  const { median_error_pct: middle, worst_error_pct: worst } = drawn.facing.width as { median_error_pct: number; worst_error_pct: number };
  const small = rooms.filter((r) => r.error < 0).length;
  const reach = Math.max(20, Math.ceil(worst / 10) * 10), at = (error: number) => ({ left: `${50 + (error / reach) * 50}%` });
  return (
    <section className="accuracy" id="accuracy">
      <div>
        <h2>How accurate it is</h2>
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
    </section>
  );
}
