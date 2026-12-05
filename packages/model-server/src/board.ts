import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { SubmitBodySchema } from '@tapestry/providers';
import type { JobView, SubmitBody } from '@tapestry/providers';
import type { Plan, Runner, SavedInput } from './runner';

/** A refusal the HTTP layer turns into an answer: 4xx are permanent, 5xx are worth retrying. */
export class Refusal extends Error {
  /**
   * @param status HTTP status.
   * @param message Plain reason.
   */
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'Refusal';
  }
}

/** What is kept on disk for each job. */
interface JobRecord {
  view: JobView;
  body: Omit<SubmitBody, 'files'>;
  inputs: SavedInput[];
  /** Order of arrival. */
  sequence: number;
}

/** Settings of the board. */
export interface BoardOptions {
  /** Folder for jobs, inputs, outputs and logs. */
  dir: string;
  runners: readonly Runner[];
  /** Keep the computer awake while a job runs (macOS `caffeinate -i`). */
  caffeinate?: boolean;
}

/**
 * The server's job list: accepts jobs, runs them one at a time (one model fills the memory), keeps them on disk so a
 * restart loses nothing finished, and stops them on request. Programs are started with an argument list, never through a
 * shell.
 */
export class JobBoard {
  /** All jobs by id. */
  private readonly jobs = new Map<string, JobRecord>();
  /** The running job and its process, if any. */
  private running: { id: string; child?: ChildProcess; cancelled: boolean } | undefined;
  /** Next arrival number. */
  private next = 0;
  /** Resolves when the worker is idle. */
  private worker: Promise<void> = Promise.resolve();
  /** Submissions are handled one at a time, so the same key sent twice cannot race itself. */
  private accepting: Promise<unknown> = Promise.resolve();

  /** Use {@link JobBoard.open}. */
  private constructor(private readonly options: BoardOptions) {}

  /**
   * Opens the board, reading earlier jobs. A job that was running when the server stopped counts as failed but worth
   * retrying; waiting jobs continue.
   * @param options Folder and runners.
   */
  static async open(options: BoardOptions): Promise<JobBoard> {
    const board = new JobBoard(options);
    const root = join(options.dir, 'jobs');
    await mkdir(root, { recursive: true });
    for (const id of await readdir(root)) {
      try {
        const record = JSON.parse(await readFile(join(root, id, 'job.json'), 'utf8')) as JobRecord;
        if (record.view.status === 'running') {
          record.view = {
            ...record.view,
            status: 'failed',
            error: { message: 'The model server restarted while making this', retryable: true },
          };
        }
        board.jobs.set(id, record);
        board.next = Math.max(board.next, record.sequence + 1);
      } catch {
        // A damaged or half-written job folder is ignored.
      }
    }
    board.pump();
    return board;
  }

  /** The models this server can run right now. */
  health(): { id: string; capability: string; available: boolean; reason?: string }[] {
    return this.options.runners.map((runner) => {
      const reason = runner.unavailable();
      return {
        id: runner.id,
        capability: runner.capability,
        available: !reason,
        ...(reason && { reason }),
      };
    });
  }

  /**
   * Accepts a job. The same idempotency key returns the same job; one that failed retryably runs again.
   * @param raw The request body.
   * @throws {Refusal} When the body is invalid or no model can make it.
   */
  submit(raw: unknown): Promise<JobView> {
    const result = this.accepting.then(() => this.accept(raw));
    this.accepting = result.catch(() => undefined);
    return result;
  }

  /**
   * The work of {@link JobBoard.submit}.
   * @param raw The request body.
   */
  private async accept(raw: unknown): Promise<JobView> {
    const parsed = SubmitBodySchema.safeParse(raw);
    if (!parsed.success)
      throw new Refusal(400, `Invalid job: ${parsed.error.issues[0]?.message ?? ''}`);
    const { files, ...body } = parsed.data;
    const id = `srv_${createHash('sha256').update(body.idempotencyKey).digest('hex').slice(0, 24)}`;
    const known = this.jobs.get(id);
    if (known && !(known.view.status === 'failed' && known.view.error?.retryable))
      return known.view;
    // Refuse now, not after queueing, when nothing can make it.
    this.runnerFor(body.request);
    const folder = this.folder(id);
    await rm(folder, { recursive: true, force: true });
    await mkdir(join(folder, 'inputs'), { recursive: true });
    const inputs: SavedInput[] = [];
    for (const [index, file] of files.entries()) {
      const extension = /^\.[A-Za-z0-9]{1,5}$/.test(extname(file.path)) ? extname(file.path) : '';
      const target = join(folder, 'inputs', `${index}${extension}`);
      await writeFile(target, Buffer.from(file.dataBase64, 'base64'));
      inputs.push({ path: file.path, file: target, mediaType: file.mediaType });
    }
    const view: JobView = {
      id,
      status: 'pending',
      outputs: [],
      ...(body.request.seed !== undefined && { seed: body.request.seed }),
      notes: [],
    };
    const record: JobRecord = { view, body, inputs, sequence: this.next++ };
    this.jobs.set(id, record);
    await this.save(record);
    this.pump();
    return record.view;
  }

  /**
   * Looks up a job.
   * @param id Job id.
   * @throws {Refusal} When there is no such job.
   */
  view(id: string): JobView {
    return this.require(id).view;
  }

  /**
   * Finds a finished job's file.
   * @param id Job id.
   * @param name Output name as listed in the job.
   * @throws {Refusal} When the job or output does not exist.
   */
  async output(id: string, name: string): Promise<string> {
    const listed = this.require(id).view.outputs.some((o) => o.name === name);
    if (!listed) throw new Refusal(404, 'No such output');
    return join(this.folder(id), name);
  }

  /**
   * Stops a waiting or running job. Finished jobs are left as they are.
   * @param id Job id.
   */
  async cancel(id: string): Promise<JobView> {
    const record = this.require(id);
    if (record.view.status === 'pending') {
      record.view = { ...record.view, status: 'cancelled' };
      await this.save(record);
    } else if (this.running?.id === id) {
      this.running.cancelled = true;
      this.stop();
      await this.worker;
    }
    return record.view;
  }

  /** Resolves when nothing is waiting or running. */
  async idle(): Promise<void> {
    do await this.worker;
    while (this.running || [...this.jobs.values()].some((r) => r.view.status === 'pending'));
  }

  /** Stops the running program and everything it started (model servers often outlive their parent). */
  private stop(): void {
    const child = this.running?.child;
    if (!child?.pid) return;
    try {
      if (process.platform === 'win32') child.kill('SIGKILL');
      else process.kill(-child.pid, 'SIGKILL');
    } catch {
      // Already gone.
    }
  }

  /**
   * Picks the runner for a request.
   * @param request The request.
   * @throws {Refusal} When no runner can make it, or the model is not installed.
   */
  private runnerFor(request: SubmitBody['request']): Runner {
    const runner = this.options.runners.find(
      (r) => r.capability === request.capability && r.matches(request),
    );
    if (!runner) throw new Refusal(422, `This server cannot make ${request.capability} like that`);
    const reason = runner.unavailable();
    if (reason) throw new Refusal(422, `${runner.id} is not ready. ${reason}`);
    return runner;
  }

  /** Starts the worker if it is idle and a job is waiting. */
  private pump(): void {
    if (this.running) return;
    const record = [...this.jobs.values()]
      .filter((r) => r.view.status === 'pending')
      .sort((a, b) => a.sequence - b.sequence)[0];
    if (!record) return;
    this.running = { id: record.view.id, cancelled: false };
    this.worker = this.execute(record).finally(() => {
      this.running = undefined;
      this.pump();
    });
  }

  /**
   * Runs one job to its end and records the result.
   * @param record The job.
   */
  private async execute(record: JobRecord): Promise<void> {
    const folder = this.folder(record.view.id);
    const started = Date.now();
    record.view = { ...record.view, status: 'running' };
    await this.save(record);
    try {
      const runner = this.runnerFor(record.body.request);
      const plan = runner.plan({
        request: record.body.request,
        jobDir: folder,
        inputs: record.inputs,
      });
      await this.runPlan(plan, folder);
      const size = (await stat(plan.outputFile).catch(() => undefined))?.size;
      if (!size) throw new Refusal(422, 'The model finished without producing a file');
      const name = plan.outputFile.split(/[\\/]/).pop() ?? 'output';
      record.view = {
        ...record.view,
        status: 'succeeded',
        outputs: [{ name, mediaType: plan.mediaType, bytes: size }],
        model: plan.model,
        seconds: (Date.now() - started) / 1000,
        notes: plan.notes ?? [],
      };
    } catch (error) {
      record.view = this.running?.cancelled
        ? { ...record.view, status: 'cancelled' }
        : {
            ...record.view,
            status: 'failed',
            error: { message: (error as Error).message, retryable: false },
          };
    }
    await this.save(record);
  }

  /**
   * Runs the steps of a plan, one after another, with a shared time limit.
   * @param plan The commands.
   * @param folder The job folder; output goes to `log.txt` in it.
   * @throws {Error} When a step fails or time runs out.
   */
  private async runPlan(plan: Plan, folder: string): Promise<void> {
    for (const file of plan.files ?? []) await writeFile(file.file, file.bytes);
    const log = createWriteStream(join(folder, 'log.txt'), { flags: 'a' });
    const deadline = Date.now() + plan.timeoutSeconds * 1000;
    try {
      for (const step of plan.steps) {
        if (this.running?.cancelled) throw new Error('Cancelled');
        const awake = this.options.caffeinate === true;
        const child = spawn(
          awake ? 'caffeinate' : step.command,
          awake ? ['-i', step.command, ...step.args] : step.args,
          {
            cwd: folder,
            detached: process.platform !== 'win32',
            stdio: ['ignore', 'pipe', 'pipe'],
          },
        );
        if (this.running) this.running.child = child;
        let tail = '';
        const keep = (chunk: Buffer): void => {
          log.write(chunk);
          tail = (tail + chunk.toString()).slice(-600);
        };
        child.stdout.on('data', keep);
        child.stderr.on('data', keep);
        let late = false;
        const timer = setTimeout(
          () => {
            late = true;
            this.stop();
          },
          Math.max(0, deadline - Date.now()),
        );
        const code = await new Promise<number | null>((resolve, reject) => {
          child.on('error', reject);
          child.on('close', resolve);
        }).finally(() => clearTimeout(timer));
        if (late) throw new Error(`The model took longer than ${plan.timeoutSeconds} seconds`);
        if (code !== 0)
          throw new Error(
            `The model stopped with code ${code}. ${tail.trim().split('\n').pop() ?? ''}`,
          );
      }
    } finally {
      await new Promise((resolve) => log.end(resolve));
    }
  }

  /**
   * Writes a job's record, atomically.
   * @param record The job.
   */
  private async save(record: JobRecord): Promise<void> {
    const folder = this.folder(record.view.id);
    await mkdir(folder, { recursive: true });
    const temporary = join(folder, 'job.json.tmp');
    await writeFile(temporary, JSON.stringify(record, null, 2));
    await rename(temporary, join(folder, 'job.json'));
  }

  /**
   * A job or refusal.
   * @param id Job id.
   */
  private require(id: string): JobRecord {
    const record = this.jobs.get(id);
    if (!record) throw new Refusal(404, 'No such job');
    return record;
  }

  /**
   * Folder of a job.
   * @param id Job id (generated by the server, safe as a folder name).
   */
  private folder(id: string): string {
    return join(this.options.dir, 'jobs', id);
  }
}
