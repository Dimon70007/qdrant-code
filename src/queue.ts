export type Job = { path: string; kind: "upsert" | "delete" };
export type QueueOptions = { retryMs: number; maxAttempts: number };

export class AsyncQueue {
  private jobs: Job[] = [];
  private running = false;
  private _lastError: string | null = null;
  constructor(
    private readonly run: (job: Job) => Promise<void>,
    private readonly options: QueueOptions,
    private readonly log: (line: string) => void,
  ) {}

  enqueue(job: Job): void { this.jobs.push(job); }
  get pending(): number { return this.jobs.length; }
  get lastError(): string | null { return this._lastError; }

  async drain(): Promise<void> {
    if (this.running) return;
    this.running = true;
    while (this.jobs.length) {
      const job = this.jobs.shift()!;
      for (let attempt = 1; attempt <= this.options.maxAttempts; attempt += 1) {
        try {
          await this.run(job);
          this._lastError = null;
          break;
        } catch (error) {
          this._lastError = `${job.path}: ${String(error)}`;
          this.log(`RETRY ${job.path} attempt=${attempt} ${String(error)}`);
          if (attempt < this.options.maxAttempts) {
            await new Promise((r) => setTimeout(r, this.options.retryMs * attempt));
          } else {
            this.log(`DEAD ${job.path} ${String(error)}`);
          }
        }
      }
    }
    this.running = false;
  }
}
