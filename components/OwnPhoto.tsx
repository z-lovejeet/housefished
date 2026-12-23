"use client";

import { type DragEvent, useCallback, useEffect, useRef, useState } from "react";
import { RoomTest } from "@/components/RoomTest";
import { measurePhoto, openPhoto, type Progress } from "@/lib/measure/client";
import type { Measured } from "@/lib/measure/messages";
import { asListing, CEILINGS, type Doubt, millimetres, scaledTo } from "@/lib/room/own";
import type { Listing } from "@/lib/room/types";

type State =
  | { step: "waiting"; problem?: string }
  | { step: "working"; picture: string; progress: Progress | null }
  | { step: "done"; listing: Listing; measured: Measured; picture: string };

const firstPicture = (files: FileList | undefined | null) => [...(files ?? [])].find((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name));

/** A visitor's own photo: measured on their device, then shown like any other room. */
export function OwnPhoto({ doubt }: { doubt: Doubt }) {
  const [state, setState] = useState<State>({ step: "waiting" }), [over, setOver] = useState(false);
  const turn = useRef(0), links = useRef<string[]>([]), chooser = useRef<HTMLInputElement>(null);

  const clear = useCallback(() => { links.current.forEach((l) => URL.revokeObjectURL(l)); links.current = []; }, []);
  const link = (blob: Blob) => { const url = URL.createObjectURL(blob); links.current.push(url); return url; };

  const show = useCallback((measured: Measured, picture: string, ceiling: number | null) => {
    const depth = link(new Blob([millimetres(ceiling ? scaledTo(ceiling, measured) : measured) as Uint16Array<ArrayBuffer>]));
    setState({ step: "done", measured, picture, listing: asListing(`own-${turn.current}-${ceiling ?? "unknown"}`, measured, picture, depth, doubt, ceiling) });
  }, [doubt]);

  const measure = useCallback(async (file: File | undefined) => {
    if (!file) return setState({ step: "waiting", problem: "That isn’t a photo. Use a JPG or PNG, or a screenshot of the listing." });
    const mine = ++turn.current, current = () => mine === turn.current;
    clear();
    try {
      const { photo, picture } = await openPhoto(file);
      if (!current()) return;
      const shown = link(picture);
      setState({ step: "working", picture: shown, progress: null });
      const measured = await measurePhoto(photo, (progress) => current() && setState({ step: "working", picture: shown, progress }));
      if (!current()) return;
      show(measured, shown, null);
    } catch (error) {
      if (current()) setState({ step: "waiting", problem: error instanceof Error ? error.message : "Something went wrong with this photo." });
    }
  }, [clear, show]);

  useEffect(() => {
    const paste = (e: ClipboardEvent) => { const file = firstPicture(e.clipboardData?.files); if (file) { e.preventDefault(); void measure(file); } };
    window.addEventListener("paste", paste);
    return () => { window.removeEventListener("paste", paste); turn.current++; clear(); };
  }, [clear, measure]);

  const choose = <input ref={chooser} className="file" type="file" accept="image/*" aria-label="Choose a photo of a room" onChange={(e) => { void measure(firstPicture(e.target.files)); e.target.value = ""; }} />;
  const drop = {
    onDragOver: (e: DragEvent) => { e.preventDefault(); setOver(true); },
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => { e.preventDefault(); setOver(false); void measure(firstPicture(e.dataTransfer.files)); },
  };

  if (state.step === "done") return (
    <div {...drop}>
      {choose}
      <RoomTest key={state.listing.id} listing={state.listing} folder="" action={<button type="button" className="again" onClick={() => chooser.current?.click()}>Measure another photo</button>}
        ceiling={state.listing.rooms[0]!.ceiling && <KnownCeiling use={(metres) => show(state.measured, state.picture, metres)} />} />
    </div>
  );
  return (
    <section className="own" aria-label="Measure your own photo" data-over={over} {...drop}>
      {choose}
      {state.step === "working" ? (
        <div className="working">
          <img src={state.picture} alt="Your photo" />
          <div role="status">
            <p>{state.progress?.step === "measuring" ? "Measuring your room…" : "Getting the depth model. This happens only once."}</p>
            <progress max={1} value={state.progress?.step === "downloading" ? state.progress.share : undefined} aria-label="Progress" />
          </div>
        </div>
      ) : (
        <div className="drop">
          <h2>Measure a room from your own photo</h2>
          <p>Drop a listing photo here, paste a screenshot, or choose a file. It’s measured on your own device and never sent anywhere.</p>
          <button type="button" className="copy" onClick={() => chooser.current?.click()}>Choose a photo</button>
          {state.problem && <p className="warn" role="alert">{state.problem}</p>}
          <p className="tip">Works best with a photo that shows both side walls, the floor and the ceiling.</p>
        </div>
      )}
    </section>
  );
}

/** One size the visitor knows makes every other size much surer. */
function KnownCeiling({ use }: { use: (metres: number) => void }) {
  const [text, setText] = useState(""), metres = Number(text.replace(",", ".")), fits = metres >= CEILINGS.low && metres <= CEILINGS.high;
  return (
    <form className="known-ceiling" onSubmit={(e) => { e.preventDefault(); if (fits) use(metres); }}>
      <label htmlFor="ceiling-height">Know the real height?</label>
      <span><input id="ceiling-height" inputMode="decimal" autoComplete="off" placeholder="2.5" value={text} onChange={(e) => setText(e.target.value)} /> m</span>
      <button type="submit" disabled={!fits}>Use it</button>
    </form>
  );
}
