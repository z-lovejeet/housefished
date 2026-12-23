/**
 * Reads what a photo file says about itself: the lens, the program that saved it, and whether AI made or changed it. All of it is optional, and
 * most websites remove it, so finding nothing proves nothing.
 */
export interface Notes {
  /** Focal length as a share of the photo's diagonal, from the camera. */
  lens: number | null;
  software: string | null;
  /** From the standard labels for pictures that AI made or changed (IPTC digital source type, also used inside Content Credentials). */
  ai: "made" | "changed" | null;
}

/** The diagonal of a 35 mm film picture, in millimetres. Phones give their lens in these terms. */
const FILM_DIAGONAL = 43.27;
const SOFTWARE = 0x0131, CAMERA_NOTES = 0x8769, FOCAL_35MM = 0xa405, TEXT = 2, SHORT = 3;

/** Camera notes start with these bytes in every kind of photo file: byte order, the number 42, and "the first list is right here". */
const STARTS = [[0x49, 0x49, 0x2a, 0, 8, 0, 0, 0], [0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8]] as const;

export function readNotes(file: Uint8Array): Notes {
  const text = new TextDecoder("latin1").decode(file), { software, focal } = cameraNotes(file);
  const ai = /compositeWithTrainedAlgorithmicMedia|edited with google ai/i.test(text) ? "changed" : /trainedAlgorithmicMedia|made with google ai/i.test(text) ? "made" : null;
  return { lens: focal && focal >= 8 && focal <= 200 ? focal / FILM_DIAGONAL : null, software, ai };
}

function cameraNotes(file: Uint8Array): { software: string | null; focal: number | null } {
  for (let start = 0; start < file.length - 8; start++) {
    const little = STARTS[0].every((b, i) => file[start + i] === b);
    if (!little && !STARTS[1].every((b, i) => file[start + i] === b)) continue;
    const view = new DataView(file.buffer, file.byteOffset + start, file.byteLength - start), found: { software: string | null; focal: number | null } = { software: null, focal: null };
    const read = (list: number, depth: number): void => {
      if (list + 2 > view.byteLength) return;
      for (let i = 0, at = list + 2; i < view.getUint16(list, little) && at + 12 <= view.byteLength; i++, at += 12) {
        const [tag, type, count] = [view.getUint16(at, little), view.getUint16(at + 2, little), view.getUint32(at + 4, little)], value = view.getUint32(at + 8, little);
        if (tag === CAMERA_NOTES && depth === 0) read(value, 1);
        else if (tag === FOCAL_35MM && type === SHORT) found.focal = view.getUint16(at + 8, little);
        else if (tag === SOFTWARE && type === TEXT && count < 200) {
          const from = start + (count > 4 ? value : at + 8);
          found.software = new TextDecoder().decode(file.subarray(from, from + count)).replace(/\0.*$/s, "").trim() || null;
        }
      }
    };
    read(8, 0);
    if (found.software || found.focal) return found;
  }
  return { software: null, focal: null };
}
