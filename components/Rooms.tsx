"use client";

import { useState } from "react";
import { OwnPhoto } from "@/components/OwnPhoto";
import { RoomTest } from "@/components/RoomTest";
import type { Doubt } from "@/lib/room/own";
import type { Listing } from "@/lib/room/types";

export interface Sample {
  tab: string;
  listing: Listing;
  folder: string;
}

const OWN = "own";

/** The drawing sheet with its tabs: the prepared rooms, and the visitor's own photo. */
export function Rooms({ samples, doubt }: { samples: Sample[]; doubt: Doubt }) {
  const [open, setOpen] = useState(samples[0]!.listing.id), sample = samples.find((s) => s.listing.id === open);
  return (
    <div className="rooms">
      <div className="tabs" role="group" aria-label="Which room">
        {[...samples.map((s) => ({ id: s.listing.id, tab: s.tab })), { id: OWN, tab: "Your own photo" }].map(({ id, tab }) => (
          <button key={id} type="button" aria-pressed={open === id} onClick={() => setOpen(id)}>{tab}</button>
        ))}
      </div>
      {sample ? <RoomTest key={open} listing={sample.listing} folder={sample.folder} /> : <OwnPhoto doubt={doubt} />}
    </div>
  );
}
