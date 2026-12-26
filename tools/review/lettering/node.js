import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fontDigest } from "./replay.js";
import { engine } from "./engine.js";

let shape;
export function reviewLettering(r) {
  if (!shape) {
    const bytes = readFileSync(new URL("./JP.otf", import.meta.url));
    if (
      bytes.length !== 16467736 ||
      createHash("sha256").update(bytes).digest("hex") !== fontDigest
    )
      throw Error("font-integrity");
    shape = engine(bytes);
  }
  return shape(r);
}
