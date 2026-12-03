// ============================================================
// Terraclima — Climate compute worker (dedicated, module worker)
// ============================================================
//
// Thin transport ONLY. All ranking/projection logic lives in the pure
// `runScenarioRanking` orchestrator so it stays unit-testable on the main
// thread and the worker can never drift from the synchronous fallback.
//
// Instantiated by `src/hooks/use-climate-processor.ts` via
//   new Worker(new URL("../workers/climate-processor.worker.ts", import.meta.url), { type: "module" })
// which Vite recognises and bundles as a separate worker chunk.
// ============================================================

import { isWorkerRequest, type WorkerResponse } from "../types/worker";
import { runScenarioRanking } from "../lib/climate-processor";
import { PLACES } from "../data/places";

// The worker keeps its own copy of the atlas. In depth chapter text reaches
// search only once the profile-field files arrive (as on the page), so fetch
// them here too; searches before that match without it.
const chaptersLoad = import("../data/profile-extras/registry")
  .then(m => m.loadProfileExtrasFor(PLACES))
  .catch(() => false);
// Capped like the page's own wait (4 s): a stalled download must not hold a search.
const chaptersIndexed = Promise.race([chaptersLoad, new Promise<boolean>(resolve => setTimeout(() => resolve(false), 4000))]);

// `self` is typed via the DOM lib here; cast to the minimal worker surface we
// use so we don't have to add the "webworker" lib (which would clash with DOM
// global declarations during `tsc --noEmit`).
interface WorkerScope {
  addEventListener: (type: "message", listener: (event: MessageEvent) => void) => void;
  postMessage: (message: WorkerResponse) => void;
}

const ctx = self as unknown as WorkerScope;

ctx.addEventListener("message", (event: MessageEvent) => {
  if (!isWorkerRequest(event.data)) return;
  const request = event.data;
  // A search waits for the chapter text (settles on failure too), so the worker
  // answers like the page does; other requests answer at once.
  if (request.filters.search.trim() === "") ctx.postMessage(runScenarioRanking(request));
  else void chaptersIndexed.then(() => ctx.postMessage(runScenarioRanking(request)));
});
