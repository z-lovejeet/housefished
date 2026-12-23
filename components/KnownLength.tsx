"use client";

import { type FormEvent, useState } from "react";
import type { Ends } from "@/components/Tape";
import { about } from "@/lib/room/format";
import { correction } from "@/lib/room/known";

export interface Known {
  typed: number;
  factor: number;
  /** Where the tape was. While it's still there, it shows the length it was told. */
  ends: Ends;
}

/** One true length makes every other size more exact, so we ask if the visitor knows one. */
export function KnownLength({ measured, upright, ends, known, onKnown }: { measured: number | null; upright: boolean; ends: Ends; known: Known | null; onKnown: (known: Known | null) => void }) {
  const [text, setText] = useState(""), [problem, setProblem] = useState("");
  const use = (e: FormEvent) => {
    e.preventDefault();
    const typed = Number(text.replace(",", ".").replace(/\s*m$/i, "").trim() || NaN), found = measured === null ? { problem: "One end of the tape is on the sky." } : correction(measured, typed, upright);
    if ("problem" in found) setProblem(found.problem);
    else { setProblem(""); onKnown({ typed, factor: found.factor, ends }); }
  };
  if (known) return (
    <div className="known-length" role="status">
      <p><b>Everything is now measured against your {known.typed.toFixed(2)} m.</b> That usually makes them more exact.</p>
      <button type="button" className="again" onClick={() => onKnown(null)}>Undo</button>
    </div>
  );
  return (
    <form className="known-length" onSubmit={use}>
      <p><b>Make it more exact.</b> Do you know one true length? Stretch the tape up along a door, for example. A standard door is 1.98 m high in the UK and 2.03 m in the US.</p>
      <label>{measured === null ? "True length" : `Not ${about(measured)}, but`} <input type="text" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} placeholder="2.03" aria-describedby="known-problem" /> m</label>
      <button type="submit" className="copy">Use this length</button>
      <p id="known-problem" className="warn" role="alert">{problem}</p>
    </form>
  );
}
