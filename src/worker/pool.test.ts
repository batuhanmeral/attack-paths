import { describe, expect, it } from "vitest";
import { runBatch, summarize } from "@/engine/montecarlo";
import { buildPreset } from "@/engine/presets";
import { BatchPool, isAbort } from "./pool";
import type { BatchRequest } from "./protocol";

const agency = buildPreset("agency");

/** Runs batches in-process and answers in a scrambled order. */
class FakeWorker {
  constructor(private failNext = false) {}
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  terminated = false;
  postMessage(r: BatchRequest) {
    setTimeout(
      () => {
        if (this.failNext) {
          this.onerror?.({ message: "boom" });
          return;
        }
        this.onmessage?.({ data: { ok: true, result: runBatch(r.scenario, r.placements, r.seed, r.start, r.count) } });
      },
      (r.start * 7) % 13,
    );
  }
  terminate() {
    this.terminated = true;
  }
}

const createPool = (size: number) => new BatchPool(size, () => new FakeWorker() as unknown as Worker);

describe("batch pool", () => {
  it("gives the same summary with any number of workers", async () => {
    const direct = summarize(runBatch(agency, "A", 5, 0, 330));
    for (const size of [1, 4]) {
      expect(summarize(await createPool(size).run(agency, agency.loadouts.A, 5, 330))).toEqual(direct);
    }
  });

  it("reports progress and stops when asked", async () => {
    const controller = new AbortController();
    const seen: number[] = [];
    const work = createPool(2).run(agency, [], 5, 1000, {
      signal: controller.signal,
      onBatch: (done) => {
        seen.push(done);
        if (seen.length === 3) controller.abort();
      },
    });
    await expect(work).rejects.toSatisfy(isAbort);
    expect(seen).toEqual([50, 100, 150]);
  });

  it("replaces a crashed worker and keeps serving", async () => {
    const workers = [new FakeWorker(true), new FakeWorker()];
    const pool = new BatchPool(1, () => workers.shift() as unknown as Worker);
    await expect(pool.run(agency, [], 5, 50)).rejects.toThrow("boom");
    expect((await pool.run(agency, [], 5, 50)).runs).toBe(50);
  });
});
