import { Worker } from 'node:worker_threads';

/** If the event loop stops turning for `limitMs`, kill the process so the supervisor starts a fresh one. */
export function startWatchdog(limitMs = 60000) {
  const beat = new Int32Array(new SharedArrayBuffer(4));
  // A host that pauses the whole process between requests (a Vercel container) pauses this check too: when its own beat
  // comes late, the process was paused, not stalled, so the count starts over.
  const w = new Worker(`const { workerData: { beat, limit } } = require('node:worker_threads'); let last = -1, since = Date.now(), prev = Date.now();
    setInterval(() => { const n = Atomics.load(beat, 0), t = Date.now(), paused = t - prev > 15000; prev = t; if (n !== last || paused) { last = n; since = t; } else if (t - since > limit) { process.stderr.write(new Date().toISOString() + ' error event loop stalled; exiting for restart\\n'); process.kill(process.pid, 'SIGKILL'); } }, 5000);`, { eval: true, workerData: { beat, limit: limitMs } });
  w.unref(); w.on('error', () => {});
  setInterval(() => Atomics.add(beat, 0, 1), 1000).unref();
}
