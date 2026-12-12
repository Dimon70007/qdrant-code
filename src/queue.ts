export type Job = { path: string; kind: "upsert" | "delete" };
export type QueueOptions = {
  retryMs: number;
  maxAttempts: number;
  debounceMs: number;
  maxQueueMs: number;
};

export class AsyncQueue {
  private jobs: Job[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private firstPendingAt = 0;
  private running = false;
  private _lastError: string | null = null;
  constructor(
    private readonly run: () => Promise<void>,
    private readonly options: QueueOptions,
    private readonly log: (line: string) => void,
  ) {}

  enqueue(_job: Job): void {
    const now = Date.now();
    if (!this.jobs.length) this.firstPendingAt = now;
    this.jobs.push(_job);
    if (this.running) return; // events during a writer form the next batch
    if (this.timer) clearTimeout(this.timer);
    const wait = Math.max(0, Math.min(
      this.options.debounceMs,
      this.options.maxQueueMs - (now - this.firstPendingAt),
    ));
    this.timer = setTimeout(() => { this.timer = null; void this.drain(); }, wait);
  }

  get pending(): number { return this.jobs.length; }
  get lastError(): string | null { return this._lastError; }
  get stale(): boolean { return this._lastError !== null; }

  async drain(): Promise<void> {
    if (this.running || !this.jobs.length) return;
    this.running = true;
    try {
      while (this.jobs.length) {
        this.jobs.length = 0; // one pass covers adds, deletes and renames
        for (let attempt = 1; attempt <= this.options.maxAttempts; attempt += 1) {
          try {
            await this.run();
            this._lastError = null;
            break;
          } catch (error) {
            this._lastError = String(error);
            this.log(`RETRY batch attempt=${attempt} ${String(error)}`);
            if (attempt < this.options.maxAttempts) {
              await new Promise((r) => setTimeout(r, this.options.retryMs * attempt));
            } else {
              this.log(`DEAD batch ${String(error)}`);
            }
          }
        }
        if (!this.jobs.length) { this.firstPendingAt = 0; break; }
        const forced = Date.now() - this.firstPendingAt >= this.options.maxQueueMs;
        if (forced) { this.firstPendingAt = Date.now(); continue; }
        const wait = Math.max(0, Math.min(
          this.options.debounceMs,
          this.options.maxQueueMs - (Date.now() - this.firstPendingAt),
        ));
        this.timer = setTimeout(() => { this.timer = null; void this.drain(); }, wait);
        break;
      }
    } finally {
      this.running = false;
    }
  }
}
