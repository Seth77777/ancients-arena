// Pool de workers pour le pipeline AlphaZero : exécute une liste de tâches en parallèle.
import { Worker } from 'node:worker_threads';

export function runTasks(tasks, nWorkers, onResult = () => {}) {
  return new Promise((resolve, reject) => {
    const results = [];
    let next = 0, alive = 0;
    const n = Math.max(1, Math.min(nWorkers, tasks.length));
    if (!tasks.length) return resolve(results);
    for (let w = 0; w < n; w++) {
      const worker = new Worker(new URL('./worker.js', import.meta.url));
      alive++;
      const feed = () => { if (next < tasks.length) worker.postMessage({ id: next, ...tasks[next++] }); else worker.terminate(); };
      worker.on('message', m => { results.push(m); onResult(m, results.length, tasks.length); feed(); });
      worker.on('error', reject);
      worker.on('exit', () => { if (--alive === 0) resolve(results); });
      feed();
    }
  });
}
