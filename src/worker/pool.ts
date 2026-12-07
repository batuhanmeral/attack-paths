import { emptyBatch, mergeBatch, type BatchResult } from "@/engine/montecarlo";
import type { Placement, Scenario } from "@/engine/types";
import type { BatchRequest, BatchResponse } from "./protocol";

/** Small enough that stopping feels immediate, large enough to keep messages rare. */
const BATCH_SIZE = 50;

interface Task {
  request: BatchRequest;
  signal?: AbortSignal;
  resolve: (result: BatchResult) => void;
  reject: (error: Error) => void;
}

export interface RunOptions {
  signal?: AbortSignal;
  onBatch?: (done: number, soFar: BatchResult) => void;
}

const aborted = () => new DOMException("Stopped", "AbortError");
export const isAbort = (error: unknown) => error instanceof DOMException && error.name === "AbortError";

export class BatchPool {
  private idle: Worker[] = [];
  private started = 0;
  private queue: Task[] = [];

  constructor(
    private readonly size: number,
    private readonly spawn: () => Worker,
  ) {}

  /** Splits an experiment over the workers. The merged result does not depend on their speed. */
  async run(scenario: Scenario, placements: Placement[], seed: number, runs: number, options: RunOptions = {}): Promise<BatchResult> {
    const total = emptyBatch();
    const parts: Promise<void>[] = [];
    for (let start = 0; start < runs; start += BATCH_SIZE) {
      const request = { scenario, placements, seed, start, count: Math.min(BATCH_SIZE, runs - start) };
      parts.push(
        this.submit(request, options.signal).then((result) => {
          mergeBatch(total, result);
          options.onBatch?.(total.runs, total);
        }),
      );
    }
    await Promise.all(parts);
    return total;
  }

  private submit(request: BatchRequest, signal?: AbortSignal): Promise<BatchResult> {
    return new Promise((resolve, reject) => {
      this.queue.push({ request, signal, resolve, reject });
      this.pump();
    });
  }

  private pump(): void {
    while (this.queue.length > 0) {
      if (this.queue[0]!.signal?.aborted) {
        this.queue.shift()!.reject(aborted());
        continue;
      }
      let worker = this.idle.pop();
      if (!worker) {
        if (this.started >= this.size) return;
        this.started++;
        worker = this.spawn();
      }
      this.assign(worker, this.queue.shift()!);
    }
  }

  private assign(worker: Worker, task: Task): void {
    worker.onmessage = ({ data }: MessageEvent<BatchResponse>) => {
      this.idle.push(worker);
      if (task.signal?.aborted) task.reject(aborted());
      else if (data.ok) task.resolve(data.result);
      else task.reject(new Error(data.error));
      this.pump();
    };
    worker.onerror = (event) => {
      // The worker itself failed, so a fresh one takes its place.
      worker.terminate();
      this.started--;
      task.reject(new Error(event.message || "worker failed"));
      this.pump();
    };
    worker.postMessage(task.request);
  }
}

let shared: BatchPool | null = null;

export function sharedPool(): BatchPool {
  // One core stays free for the interface.
  const cores = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 2) - 1));
  shared ??= new BatchPool(cores, () => new Worker(new URL("./batch.worker.ts", import.meta.url), { type: "module" }));
  return shared;
}
