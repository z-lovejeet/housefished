"use client";

import { useState } from "react";
import { OwnPhoto } from "@/components/OwnPhoto";
import { RoomTest } from "@/components/RoomTest";
import type { Model } from "@/lib/measure/messages";
import type { Doubt } from "@/lib/room/own";
import type { Listing } from "@/lib/room/types";

export interface Sample {
  tab: string;
  listing: Listing;
  folder: string;
}

const OWN = "own";

/** The drawing sheet with its tabs: the visitor's own photo, and the prepared rooms. */
export function Rooms({ samples, doubts }: { samples: Sample[]; doubts: Record<Model, Doubt> }) {
  const [open, setOpen] = useState(samples[0]!.listing.id), sample = samples.find((s) => s.listing.id === open);
  return (
    <div className="rooms">
      <div className="tabs" role="group" aria-label="Which room">
        {[...samples.map((s) => ({ id: s.listing.id, tab: s.tab })), { id: OWN, tab: "Check your own photo" }].map(({ id, tab }) => (
          <button key={id} type="button" className={id === OWN ? "yours" : undefined} aria-pressed={open === id} onClick={() => setOpen(id)}>{tab}</button>
        ))}
      </div>
      {sample ? <Prepared key={open} sample={sample} doubt={doubts.careful} /> : <OwnPhoto doubts={doubts} />}
    </div>
  );
}

function Prepared({ sample: { listing, folder }, doubt }: { sample: Sample; doubt: Doubt }) {
  const [words, setWords] = useState("");
  return <RoomTest listing={listing} folder={folder} doubt={doubt} words={words} onWords={setWords} />;
}
