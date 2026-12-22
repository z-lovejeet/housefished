"use client";

import { useState } from "react";

export function CopyQuestion({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <>
      <blockquote>{text}</blockquote>
      <button type="button" className="copy" onClick={() => navigator.clipboard.writeText(text).then(() => setState("copied"), () => setState("failed"))}>
        {state === "copied" ? "Copied" : "Copy question"}
      </button>
      <span role="status">{state === "failed" && "Copying is blocked here. Select the text instead."}</span>
    </>
  );
}
