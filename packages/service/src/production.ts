import type { Artifact, Estimate, GenerationRequest, Id, Job, Quality } from '@tapestry/core';
import { JobQueue } from '@tapestry/queue';
import type { QueueOptions } from '@tapestry/queue';
import type { ProviderManifest } from '@tapestry/providers';

/** What a new job is for. */
export interface StartOptions {
  /** The shot the result belongs to. */
  targetId: string;
  /** On a final: the accepted draft job it follows. */
  sourceJobId?: Id<'job'>;
}

/**
 * The open project's generation work: a queue plus a background runner. Jobs for providers that are free to use start
 * as soon as they are created; a job for a paid provider waits in `draft` for an explicit approval with a budget
 * (plan 09). The queue is the only writer of job and artifact files while the app runs.
 */
export class Production {
  /** Jobs deleted while the project is open, so a merged copy of the project can drop them too. */
  readonly discarded = new Set<string>();
  /** The runner currently ticking the queue, if any. */
  private running: Promise<void> | undefined;

  /** Use {@link Production.open}. */
  private constructor(readonly queue: JobQueue) {}

  /**
   * Opens the queue of a project and resumes interrupted work.
   * @param options Queue configuration (file system, providers, budget).
   * @param onChange Called after every change to a job; the service uses it to refresh what the interface shows.
   */
  static async open(options: QueueOptions, onChange: () => void): Promise<Production> {
    const production = new Production(await JobQueue.open(options));
    // Before subscribing: the service is not ready for change events until open returns.
    await production.approveLeftDrafts((providerId) => options.registry.get(providerId)?.manifest);
    production.queue.subscribe(
      (event) => (event.type === 'job-changed' || event.type === 'job-removed') && onChange(),
    );
    production.kick();
    return production;
  }

  /**
   * Approves drafts for free providers. Such a job is approved the moment it is made, so a draft of one was left behind
   * when the approval could not be saved (the app closed, or the file was held by OneDrive); nothing would ever start
   * it, and it would wait as "Needs your approval" with no way to approve it.
   * @param manifestOf The manifest of a provider, if it is known.
   */
  private async approveLeftDrafts(
    manifestOf: (providerId: string) => ProviderManifest | undefined,
  ): Promise<void> {
    for (const job of this.queue.list()) {
      const manifest = manifestOf(job.request.provider.providerId);
      if (job.state === 'draft' && manifest && !manifest.paid) await this.queue.approve(job.id);
    }
  }

  /** All jobs, oldest first. */
  jobs(): Job[] {
    return this.queue.list();
  }

  /**
   * Reads the stored result records of jobs.
   * @param jobs The jobs whose artifacts are wanted.
   */
  async artifactsOf(jobs: readonly Job[]): Promise<Artifact[]> {
    const found = await Promise.all(
      jobs.flatMap((job) => job.artifactIds).map((id) => this.queue.artifacts.load(id)),
    );
    return found.flatMap((artifact) => artifact ?? []);
  }

  /**
   * Creates a job for a request. A job for a free provider is approved at once and starts; one for a paid provider stays
   * a draft until it is approved.
   * @param request What to make.
   * @param manifest The provider that will run it.
   * @param options The shot it is for, and the draft it follows if it is a final.
   */
  async start(
    request: GenerationRequest,
    manifest: ProviderManifest,
    options: StartOptions,
  ): Promise<Job> {
    const job = await this.queue.createDraft(request, {
      targetId: options.targetId,
      ...(options.sourceJobId !== undefined && { sourceJobId: options.sourceJobId }),
    });
    if (manifest.paid) return job;
    return this.approve(job.id);
  }

  /**
   * Approves a job and starts working through the queue.
   * @param id Job id.
   */
  async approve(id: Id<'job'>): Promise<Job> {
    const approved = await this.queue.approve(id);
    this.kick();
    return approved;
  }

  /**
   * Accepts a rendered take: it is frozen and becomes part of the film.
   * @param id Job id.
   */
  accept(id: Id<'job'>): Promise<Job> {
    return this.queue.accept(id);
  }

  /**
   * Rejects a take and starts another attempt at the same shot with a fresh seed.
   * @param id Job id.
   * @param manifest The provider, to decide whether the new job starts at once.
   */
  async another(id: Id<'job'>, manifest: ProviderManifest): Promise<Job> {
    const next = await this.queue.redo(id);
    return manifest.paid ? next : this.approve(next.id);
  }

  /**
   * Deletes a take and its files; it must be neither at work nor accepted.
   * @param id Job id.
   */
  async discard(id: Id<'job'>): Promise<void> {
    await this.queue.discard(id);
    this.discarded.add(id);
  }

  /**
   * Puts a failed take back in the queue and starts working.
   * @param id Job id.
   */
  async retry(id: Id<'job'>): Promise<Job> {
    const job = await this.queue.retry(id);
    this.kick();
    return job;
  }

  /**
   * Stops a take that is waiting or being made, or puts a failed one aside. Nothing accepted is touched.
   * @param id Job id.
   */
  cancel(id: Id<'job'>): Promise<Job> {
    return this.queue.cancel(id);
  }

  /**
   * Lifts the freeze on an accepted take, after the person chose another take in its place.
   * @param id Job id.
   */
  unaccept(id: Id<'job'>): Promise<Job> {
    return this.queue.unaccept(id);
  }

  /**
   * What one typical shot (five seconds of video) costs and takes at each quality with a provider; a quality the
   * provider cannot make is left out.
   * @param providerId The provider new shots use.
   * @param model The model asked for, if any.
   */
  typicalEstimates(providerId: string, model?: string): Partial<Record<Quality, Estimate>> {
    const found: Partial<Record<Quality, Estimate>> = {};
    for (const quality of ['draft', 'final'] as const) {
      const result = this.queue.estimate({
        capability: 'video',
        provider: { providerId, ...(model !== undefined && { model }) },
        prompt: 'A typical shot',
        references: [],
        audioInputs: [],
        durationSeconds: 5,
        quality,
        extras: {},
      });
      if (result.ok) found[quality] = result.estimate;
    }
    return found;
  }

  /** Resolves when no work is queued or running. */
  async idle(): Promise<void> {
    while (this.running) await this.running;
  }

  /** Starts the runner unless it is already running; it stops itself when the queue is empty. */
  private kick(): void {
    if (this.running) return;
    this.running = (async () => {
      do {
        await this.queue.runUntilIdle();
      } while (!this.queue.isIdle());
    })()
      .catch(() => undefined)
      .finally(() => {
        this.running = undefined;
        // A job approved just as the runner finished must not wait for the next one.
        if (!this.queue.isIdle()) this.kick();
      });
  }
}
