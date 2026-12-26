import {
  engineVersion,
  fontDigest,
  key,
  validatePlan,
} from "../review/lettering/replay.js";

function record(value, required, optional = []) {
  return (
    value !== null &&
    typeof value === "object" &&
    Object.getPrototypeOf(value) === Object.prototype &&
    required.every((k) => Object.hasOwn(value, k)) &&
    Object.keys(value).every(
      (k) => required.includes(k) || optional.includes(k),
    )
  );
}
function message(value) {
  return (
    typeof value === "string" && value.trim().length > 0 && value.length <= 512
  );
}
function validReply(drawing, p) {
  const identity = ["key", "mode", "fontDigest", "engineVersion"];
  if (p?.mode === "unrenderable") {
    return (
      record(p, [...identity, "field", "reason"], ["index", "codePoint"]) &&
      p.fontDigest === fontDigest &&
      p.engineVersion === engineVersion &&
      p.key === key(drawing) &&
      ["text", "innerText"].includes(p.field) &&
      message(p.reason) &&
      (p.index === undefined ||
        (Number.isInteger(p.index) && p.index >= 0 && p.index <= 65535)) &&
      (p.codePoint === undefined ||
        (Number.isInteger(p.codePoint) &&
          p.codePoint >= 0 &&
          p.codePoint <= 0x10ffff))
    );
  }
  if (!record(p, [...identity, "text", "innerText", "outlines", "checksum"]))
    return false;
  const ids = new Set();
  for (const label of [p.text, p.innerText]) {
    const fallback = label?.mode === "box-fallback";
    if (
      !record(
        label,
        ["mode", "fittedSize", "breaks", "rows", "placements"],
        fallback ? ["reason"] : [],
      ) ||
      (fallback && !message(label.reason)) ||
      !Array.isArray(label.rows) ||
      !Array.isArray(label.placements) ||
      label.placements.length > 192
    )
      return false;
    for (const item of label.placements) {
      if (
        !record(item, ["gid", "from", "to", "advance", "offset", "matrix"]) ||
        !Number.isInteger(item.gid)
      )
        return false;
      ids.add(String(item.gid));
    }
  }
  if (!record(p.outlines, [...ids])) return false;
  validatePlan(drawing, p);
  return true;
}

// One shared loading worker and one in-flight drawing. Cancel queued edits
// before sending them. Killing a lone active job does not affect other users.
let worker,
  ready = false,
  inFlight,
  id = 0,
  idle;
const jobs = new Map();
function stop() {
  clearTimeout(idle);
  worker?.terminate();
  worker = undefined;
  ready = false;
  inFlight = undefined;
}
function finish(key, error, plan) {
  const job = jobs.get(key);
  if (!job) return;
  jobs.delete(key);
  clearTimeout(job.timer);
  job.signal?.removeEventListener("abort", job.abort);
  if (error) job.reject(error);
  else job.resolve(plan);
  if (!jobs.size) idle = setTimeout(stop, 30000);
}
function failed(reason = "Lettering worker unavailable") {
  for (const key of jobs.keys()) finish(key, Error(reason));
  stop();
}
function dispatch() {
  if (!ready || inFlight !== undefined || !jobs.size) return;
  const [key, job] = jobs.entries().next().value;
  inFlight = { id: key, drawing: job.drawing };
  try {
    worker.postMessage(inFlight);
  } catch (error) {
    inFlight = undefined;
    finish(key, error);
    dispatch();
  }
}
export function shape(drawing, signal) {
  signal?.throwIfAborted();
  if (jobs.size >= 8) throw Error("Lettering queue full");
  clearTimeout(idle);
  if (!worker) {
    const url = new URL(
      "lettering-worker.js",
      new URL(document.body.dataset.base || "/", location.href),
    );
    if (url.origin !== location.origin)
      throw Error("Expected same-origin worker");
    const active = new Worker(url, { type: "module" });
    worker = active;
    active.onerror = active.onmessageerror = () => {
      if (worker === active) failed();
    };
    active.onmessage = ({ data }) => {
      if (worker !== active) return;
      // Validate before advancing the queue. A broken protocol invalidates the
      // whole session, including pending jobs, and the next edit starts fresh.
      try {
        if (!ready) {
          if (record(data, ["error"]) && message(data.error))
            return failed(data.error);
          if (!record(data, ["ready"]) || data.ready !== true) return failed();
          ready = true;
        } else {
          if (
            !inFlight ||
            !Number.isSafeInteger(data?.id) ||
            data.id !== inFlight.id
          )
            return failed();
          if (record(data, ["id", "error"]) && message(data.error))
            return failed(data.error);
          if (
            !record(data, ["id", "plan"]) ||
            !validReply(inFlight.drawing, data.plan)
          )
            return failed();
          inFlight = undefined;
          finish(data.id, undefined, data.plan);
        }
      } catch {
        return failed();
      }
      dispatch();
    };
  }
  return new Promise((resolve, reject) => {
    const key = ++id;
    const abort = () => {
      finish(key, signal.reason);
      if (!jobs.size && inFlight !== undefined) stop();
    };
    jobs.set(key, {
      drawing,
      resolve,
      reject,
      abort,
      signal,
      timer: setTimeout(failed, 60000),
    });
    signal?.addEventListener("abort", abort, { once: true });
    dispatch();
  });
}
