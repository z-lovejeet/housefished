"use client";

import { type DragEvent, useCallback, useEffect, useRef, useState } from "react";
import { RoomTest } from "@/components/RoomTest";
import { canStartCareful, carefulIsReady, measurePhoto, type OpenPhoto, openPhoto, type Progress } from "@/lib/measure/client";
import { DownloadBroke } from "@/lib/measure/download";
import large from "@/lib/measure/large.json";
import type { Model } from "@/lib/measure/messages";
import { asListing, type Doubt, millimetres } from "@/lib/room/own";
import type { Listing } from "@/lib/room/types";

/** After the quick look: the accurate model waits for a click, is on its way, broke off on the way, or couldn't run here. */
type Upgrade = { step: "offered" } | Progress | { step: "broken" } | { step: "failed" };
type State =
  | { step: "waiting"; problem?: string }
  | { step: "working"; picture: string; progress: Progress | null }
  | { step: "done"; listing: Listing; model: Model; upgrade: Upgrade | null };

const SIZE = `${Math.round(large.bytes / 1e6)} MB`;

interface Example { button: string; file: string; name: string; note: string; credit?: { text: string; link: string } }
/** For visitors without a photo at hand. They are measured live, like any other. */
const EXAMPLES: Example[] = [
  { button: "Try a real hotel room", file: "/samples/hotel-room.jpg", name: "Hotel room", note: "A real hotel room, measured on your device just now.", credit: { text: "Greg Zaal, Poly Haven", link: "https://polyhaven.com/a/lythwood_room" } },
  { button: "Try a picture made by AI", file: "/samples/made-by-gemini.jpg", name: "A room that doesn’t exist", note: "Google’s Gemini made this picture for us, so there is no real room to check it against." },
];

const firstPicture = (files: FileList | undefined | null) => [...(files ?? [])].find((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name));

/** A visitor's own photo: measured on their device, then shown like any other room. A quick look comes first, and the accurate model takes over. */
export function OwnPhoto({ doubts }: { doubts: Record<Model, Doubt> }) {
  const [state, setState] = useState<State>({ step: "waiting" }), [over, setOver] = useState(false), [words, setWords] = useState("");
  const turn = useRef(0), links = useRef<string[]>([]), chooser = useRef<HTMLInputElement>(null), again = useRef<(() => Promise<void>) | null>(null);

  const clear = useCallback(() => { links.current.forEach((l) => URL.revokeObjectURL(l)); links.current = []; }, []);
  const link = (blob: Blob) => { const url = URL.createObjectURL(blob); links.current.push(url); return url; };

  const measure = useCallback(async (file: Blob | undefined, example?: Example) => {
    if (!file) return setState({ step: "waiting", problem: "That isn’t a photo. Use a JPG or PNG, or a screenshot of the listing." });
    const mine = ++turn.current, current = () => mine === turn.current;
    clear();
    setWords("");
    try {
      const open: OpenPhoto = await openPhoto(file);
      if (!current()) return;
      const shown = link(open.picture), first: Model = carefulIsReady() ? "careful" : "quick";
      setState({ step: "working", picture: shown, progress: null });
      const look = async (model: Model, tell: (progress: Progress) => void, upgrade: Upgrade | null) => {
        const measured = await measurePhoto(open, model, (progress) => current() && tell(progress));
        if (!current()) return;
        const listing = asListing(`own-${mine}-${model}`, measured, shown, link(new Blob([millimetres(measured) as Uint16Array<ArrayBuffer>])), open.marks, doubts);
        setState({ step: "done", model, listing: example ? { ...listing, name: example.name, source: { kind: "real", note: example.note, credit: example.credit } } : listing, upgrade });
      };
      await look(first, (progress) => setState({ step: "working", picture: shown, progress }), first === "quick" ? { step: "offered" } : null);
      if (!current() || first === "careful") return;
      const upgrade = (step: Upgrade) => setState((s) => (s.step === "done" ? { ...s, upgrade: step } : s));
      again.current = async () => {
        upgrade({ step: "downloading", share: 0 });
        await look("careful", upgrade, null).catch((error) => current() && upgrade({ step: error instanceof DownloadBroke ? "broken" : "failed" }));
      };
      if (await canStartCareful() && current()) await again.current();
    } catch (error) {
      if (current()) setState({ step: "waiting", problem: error instanceof Error ? error.message : "Something went wrong with this photo." });
    }
  }, [clear, doubts]);

  useEffect(() => {
    const paste = (e: ClipboardEvent) => { const file = firstPicture(e.clipboardData?.files); if (file) { e.preventDefault(); void measure(file); } };
    window.addEventListener("paste", paste);
    return () => { window.removeEventListener("paste", paste); turn.current++; clear(); };
  }, [clear, measure]);

  const tryOne = async (example: Example) => {
    const photo = await fetch(example.file).then((r) => (r.ok ? r.blob() : undefined), () => undefined);
    if (photo) await measure(photo, example);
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
      <RoomTest key={state.listing.id} listing={state.listing} folder="" doubt={doubts[state.model]} words={words} onWords={setWords} action={<>
        {state.upgrade && <Better upgrade={state.upgrade} start={() => void again.current?.()} />}
        <button type="button" className="again" onClick={() => chooser.current?.click()}>Check another photo</button>
      </>} />
    </div>
  );
  return (
    <section className="own" aria-label="Check your own photo" data-over={over} {...drop}>
      {choose}
      {state.step === "working" ? (
        <div className="working">
          <img src={state.picture} alt="Your photo" />
          <div role="status">
            <p>{state.progress?.step === "measuring" ? "Measuring your room…" : "Getting ready for a quick look. This download happens only once."}</p>
            <progress max={1} value={state.progress?.step === "downloading" ? state.progress.share : undefined} aria-label="Progress" />
          </div>
        </div>
      ) : (
        <div className="drop">
          <h2>Check a photo from a listing</h2>
          <p>Drop a photo here, paste a screenshot, or choose a file. AI models run right here in your browser, so the photo never leaves your device.</p>
          <div className="choices">
            <button type="button" className="copy" onClick={() => chooser.current?.click()}>Choose a photo</button>
            {EXAMPLES.map((example) => <button key={example.file} type="button" className="again" onClick={() => void tryOne(example)}>{example.button}</button>)}
          </div>
          {state.problem && <p className="warn" role="alert">{state.problem}</p>}
          <p className="tip">Works best with a photo that shows both side walls, the floor and the ceiling. You get a quick look within seconds. Then a more accurate model ({SIZE}, downloaded once) takes over on computers that can run it.</p>
        </div>
      )}
    </section>
  );
}

/** Says that this is only a quick look, and how the accurate one is coming along. */
function Better({ upgrade, start }: { upgrade: Upgrade; start: () => void }) {
  return (
    <div className="better" role="status">
      {upgrade.step === "offered" ? <><p>This is a quick look.</p><button type="button" className="copy" onClick={start}>Measure more exactly ({SIZE}, once)</button></>
        : upgrade.step === "broken" ? <><p>This is a quick look. The download of the accurate model broke off.</p><button type="button" className="copy" onClick={start}>Carry on where it stopped</button></>
        : upgrade.step === "failed" ? <p>This is the quick look. The accurate model couldn’t run on this device.</p>
        : <><p>{upgrade.step === "measuring" ? "Quick look. Measuring more exactly now…" : `Quick look. The accurate model is on its way: ${Math.floor(upgrade.share * 100)}% of ${SIZE}, only once.`}</p>
          <progress max={1} value={upgrade.step === "downloading" ? upgrade.share : undefined} aria-label="Download of the accurate model" /></>}
    </div>
  );
}
