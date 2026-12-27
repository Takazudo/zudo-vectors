import { engine } from "./engine.js";
import { fontDigest } from "./replay.js";

// Replaced exactly once by build.js. Keep the original binary off the
// synchronous package and site import graphs.
const data = "__PINNED_CFF__";
export async function load() {
  if (data.length !== 21956984) throw Error("font-size");
  const bytes = new Uint8Array(16467736);
  for (let i = 0, j = 0; i < data.length; i += 65536) {
    const chunk = atob(data.slice(i, i + 65536));
    for (let k = 0; k < chunk.length; k++) bytes[j++] = chunk.charCodeAt(k);
  }
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  if (
    Array.from(new Uint8Array(hash), (x) =>
      x.toString(16).padStart(2, "0"),
    ).join("") !== fontDigest
  )
    throw Error("font-integrity");
  return engine(bytes);
}
if (
  typeof WorkerGlobalScope !== "undefined" &&
  self instanceof WorkerGlobalScope
) {
  load().then(
    (shape) => {
      self.onmessage = ({ data: { id, drawing } }) => {
        try {
          self.postMessage({ id, plan: shape(drawing) });
        } catch (error) {
          self.postMessage({ id, error: error.message });
        }
      };
      self.postMessage({ ready: true });
    },
    (error) => self.postMessage({ error: error.message }),
  );
}
