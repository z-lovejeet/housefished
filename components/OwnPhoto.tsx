"use client";

import { type DragEvent, useCallback, useEffect, useRef, useState } from "react";
import { RoomTest } from "@/components/RoomTest";
import { measurePhoto, openPhoto, type Progress } from "@/lib/measure/client";
import { asListing, type Doubt, millimetres } from "@/lib/room/own";
import type { Listing } from "@/lib/room/types";

type State =
  | { step: "waiting"; problem?: string }
  | { step: "working"; picture: string; progress: Progress | null }
  | { step: "done"; listing: Listing };

/** For visitors without a photo at hand. It's measured live, like any other. */
const EXAMPLE = { file: "/samples/hotel-room.jpg", credit: { text: "Greg Zaal, Poly Haven", link: "https://polyhaven.com/a/lythwood_room" } };

const firstPicture = (files: FileList | undefined | null) => [...(files ?? [])].find((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name));

/** A visitor's own photo: measured on their device, then shown like any other room. */
export function OwnPhoto({ doubt }: { doubt: Doubt }) {
  const [state, setState] = useState<State>({ step: "waiting" }), [over, setOver] = useState(false);
  const turn = useRef(0), links = useRef<string[]>([]), chooser = useRef<HTMLInputElement>(null);

  const clear = useCallback(() => { links.current.forEach((l) => URL.revokeObjectURL(l)); links.current = []; }, []);
  const link = (blob: Blob) => { const url = URL.createObjectURL(blob); links.current.push(url); return url; };

  const measure = useCallback(async (file: Blob | undefined, credit?: { text: string; link: string }) => {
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
      const depth = link(new Blob([millimetres(measured) as Uint16Array<ArrayBuffer>]));
      const listing = asListing(`own-${mine}`, measured, shown, depth, doubt);
      setState({ step: "done", listing: credit ? { ...listing, name: "Hotel room", source: { kind: "real", note: "A real hotel room, measured on your device just now.", credit } } : listing });
    } catch (error) {
      if (current()) setState({ step: "waiting", problem: error instanceof Error ? error.message : "Something went wrong with this photo." });
    }
  }, [clear, doubt]);

  useEffect(() => {
    const paste = (e: ClipboardEvent) => { const file = firstPicture(e.clipboardData?.files); if (file) { e.preventDefault(); void measure(file); } };
    window.addEventListener("paste", paste);
    return () => { window.removeEventListener("paste", paste); turn.current++; clear(); };
  }, [clear, measure]);

  const example = async () => {
    const photo = await fetch(EXAMPLE.file).then((r) => (r.ok ? r.blob() : undefined), () => undefined);
    if (photo) await measure(photo, EXAMPLE.credit);
    else setState({ step: "waiting", problem: "The example photo didn’t download. Check your connection and try again." });
  };

  const choose = <input ref={chooser} className="file" type="file" accept="image/*" aria-label="Choose a photo of a room" onChange={(e) => { void measure(firstPicture(e.target.files)); e.target.value = ""; }} />;
  const drop = {
    onDragOver: (e: DragEvent) => { e.preventDefault(); setOver(true); },
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => { e.preventDefault(); setOver(false); void measure(firstPicture(e.dataTransfer.files)); },
  };

  if (state.step === "done") return (
    <div {...drop}>
      {choose}
      <RoomTest key={state.listing.id} listing={state.listing} folder="" action={<button type="button" className="again" onClick={() => chooser.current?.click()}>Measure another photo</button>} />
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
          <p>Drop a listing photo here, paste a screenshot, or choose a file. A small AI model runs right here in your browser, so the photo never leaves your device.</p>
          <div className="choices">
            <button type="button" className="copy" onClick={() => chooser.current?.click()}>Choose a photo</button>
            <button type="button" className="again" onClick={() => void example()}>Try it on a hotel room</button>
          </div>
          {state.problem && <p className="warn" role="alert">{state.problem}</p>}
          <p className="tip">Works best with a photo that shows both side walls, the floor and the ceiling. This model is smaller than the one behind our samples, so its ranges are wider. It downloads once, 27 MB.</p>
        </div>
      )}
    </section>
  );
}
