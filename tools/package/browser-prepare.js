// One shared loading worker and one in-flight drawing. Cancel queued edits
// before sending them. Killing a lone active job does not affect other users.
let worker,
  ready = false,
  activeKey,
  id = 0,
  idle;
const jobs = new Map();
function stop() {
  clearTimeout(idle);
  worker?.terminate();
  worker = undefined;
  ready = false;
  activeKey = undefined;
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
  if (!ready || activeKey !== undefined || !jobs.size) return;
  const [key, job] = jobs.entries().next().value;
  activeKey = key;
  try {
    worker.postMessage({ id: key, drawing: job.drawing });
  } catch (error) {
    activeKey = undefined;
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
      if (!ready) {
        if (!data.ready) return failed(data.error);
        ready = true;
      } else {
        if (activeKey !== data.id) return failed();
        activeKey = undefined;
        finish(data.id, data.error ? Error(data.error) : undefined, data.plan);
      }
      dispatch();
    };
  }
  return new Promise((resolve, reject) => {
    const key = ++id;
    const abort = () => {
      finish(key, signal.reason);
      if (!jobs.size && activeKey !== undefined) stop();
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
