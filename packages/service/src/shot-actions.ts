import { finalRequestFromDraft, isLiveTake, shotNeeds } from '@tapestry/core';
import type { Entity, Id, Job, ProjectData, Quality } from '@tapestry/core';
import type { ProviderManifest } from '@tapestry/providers';
import { composeShot } from './compose';
import type { Production } from './production';

/** What the shot actions need from the service. */
export interface ActionContext {
  /** The project as it is now. */
  data: ProjectData;
  production: Production;
  /** Looks up a provider's manifest. @throws when there is no such provider. */
  manifest(providerId: string): ProviderManifest;
  /** Provider used for a new shot. */
  providerId: string;
  /** Model to ask it for, if any. */
  model?: string;
  /** A seed for a new take. */
  newSeed(): number;
}

/**
 * Something a person does with shots and their takes. One type for all of them keeps the boundary to the interface
 * (IPC today, a remote client later) to a single, validated call.
 */
export type TakeAction =
  /** Make the given shots at a quality. With `onlyMissing`, shots that already have a live take at it are skipped. */
  | { kind: 'make'; shotIds: string[]; quality: Quality; onlyMissing?: boolean }
  /** Make the final of an accepted draft. */
  | { kind: 'final'; jobId: string }
  /** Accept a finished take; with `replace`, another accepted take of the same shot and quality steps aside. */
  | { kind: 'accept'; jobId: string; replace?: boolean }
  /** Reject a finished take and try again with a new seed. */
  | { kind: 'another'; jobId: string }
  /** Put a failed take back in the queue. */
  | { kind: 'retry'; jobId: string }
  /** Stop a take that is waiting or being made, or put a failed one aside. */
  | { kind: 'stop'; jobId: string };

/** The longest list of shots one action may name. */
const MAX_SHOTS = 500;

/**
 * Checks an action that came from outside (the renderer is sandboxed, but its messages are validated at the boundary).
 * @param value Anything.
 * @returns The action, or undefined when it is not a valid one.
 */
export function parseTakeAction(value: unknown): TakeAction | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const v = value as Record<string, unknown>;
  const isId = (id: unknown): id is string => typeof id === 'string' && id.length > 0;
  if (v['kind'] === 'make') {
    const { shotIds, quality, onlyMissing } = v;
    if (!Array.isArray(shotIds) || shotIds.length > MAX_SHOTS || !shotIds.every(isId))
      return undefined;
    if (quality !== 'draft' && quality !== 'final') return undefined;
    if (onlyMissing !== undefined && typeof onlyMissing !== 'boolean') return undefined;
    return { kind: 'make', shotIds, quality, ...(onlyMissing !== undefined && { onlyMissing }) };
  }
  if (!isId(v['jobId'])) return undefined;
  const jobId = v['jobId'];
  switch (v['kind']) {
    case 'accept':
      if (v['replace'] !== undefined && typeof v['replace'] !== 'boolean') return undefined;
      return { kind: 'accept', jobId, ...(v['replace'] === true && { replace: true }) };
    case 'final':
    case 'another':
    case 'retry':
    case 'stop':
      return { kind: v['kind'], jobId };
    default:
      return undefined;
  }
}

/**
 * Carries out an action.
 * @param context What the actions need.
 * @param action What to do.
 * @throws {Error} With a plain reason when it cannot be done (the shot is gone, the take is in the wrong state...).
 */
export async function runAction(context: ActionContext, action: TakeAction): Promise<void> {
  switch (action.kind) {
    case 'make':
      for (const shotId of action.shotIds) {
        if (action.onlyMissing && !shotNeeds(takesFor(context, shotId), action.quality)) continue;
        await startShot(context, shotId, action.quality);
      }
      return;
    case 'final':
      return startFinal(context, action.jobId);
    case 'accept':
      return acceptOne(context, action.jobId, action.replace === true);
    case 'another': {
      const job = requireJob(context, action.jobId);
      await context.production.another(job.id, context.manifest(job.request.provider.providerId));
      return;
    }
    case 'retry':
      await context.production.retry(requireJob(context, action.jobId).id);
      return;
    case 'stop':
      await context.production.cancel(requireJob(context, action.jobId).id);
      return;
  }
}

/**
 * Finds a take.
 * @param context What the actions need.
 * @param jobId The take's job id.
 * @throws {Error} When it does not exist any more.
 */
function requireJob(context: ActionContext, jobId: string): Job {
  const job = context.production.queue.get(jobId as Id<'job'>);
  if (!job) throw new Error('That take does not exist any more');
  return job;
}

/**
 * The quality a job was made at; jobs from before tiers existed are direct renders.
 * @param job The job.
 */
const qualityOf = (job: Job): Quality => job.request.quality ?? 'final';

/**
 * The takes of a shot with their quality.
 * @param context What the actions need.
 * @param shotId The shot.
 */
function takesFor(context: ActionContext, shotId: string) {
  return context.production
    .jobs()
    .filter((job) => job.targetId === shotId)
    .map((job) => ({ job, quality: qualityOf(job), state: job.state }));
}

/**
 * Starts a take of a shot at the given quality. A final for a shot with an accepted draft that no final follows yet is
 * made from that draft (same prompt, references and seed), so drafts are never wasted; otherwise the request is
 * composed from the script, the cast and the provider's limits. It runs at once for a free provider.
 * @param context What the actions need.
 * @param shotId The shot.
 * @param quality `draft` or `final`.
 * @throws {Error} When the shot or provider does not exist or the request does not fit the provider.
 */
export async function startShot(
  context: ActionContext,
  shotId: string,
  quality: Quality,
): Promise<void> {
  if (quality === 'final') {
    const takes = takesFor(context, shotId);
    const draft = takes.find((t) => t.quality === 'draft' && t.state === 'accepted');
    const followed = takes.some((t) => t.job.sourceJobId === draft?.job.id && isLiveTake(t.state));
    if (draft && !followed) return startFinal(context, draft.job.id);
  }
  const scene = context.data.scenes.find((s) => s.shots.some((shot) => shot.id === shotId));
  const shot = scene?.shots.find((candidate) => candidate.id === shotId);
  if (!scene || !shot) throw new Error('That shot does not exist any more');
  const manifest = context.manifest(context.providerId);
  const { request } = composeShot({
    scene,
    shot,
    entities: context.data.entities as readonly Entity[],
    manifest,
    quality,
    seed: context.newSeed(),
    ...(context.model !== undefined && { model: context.model }),
  });
  await context.production.start(request, manifest, { targetId: shotId });
}

/**
 * Starts the final of an accepted draft: a fresh render at final quality with the draft's prompt, references and seed.
 * @param context What the actions need.
 * @param draftJobId The accepted draft take.
 * @throws {Error} When the job is not an accepted draft with a seed.
 */
export async function startFinal(context: ActionContext, draftJobId: string): Promise<void> {
  const draft = requireJob(context, draftJobId);
  const result = finalRequestFromDraft(draft);
  if (!result.ok) throw new Error(result.reason);
  await context.production.start(
    result.request,
    context.manifest(draft.request.provider.providerId),
    {
      targetId: draft.targetId ?? '',
      sourceJobId: result.sourceJobId,
    },
  );
}

/**
 * Accepts a finished take. A shot has at most one accepted take per quality: another accepted take of the same shot and
 * quality is only un-accepted when the person said so (`replace`), never silently.
 * @param context What the actions need.
 * @param jobId The take.
 * @param replace Whether an accepted take of the same shot and quality steps aside for this one.
 * @throws {Error} When another take is accepted and `replace` is false.
 */
export async function acceptOne(
  context: ActionContext,
  jobId: string,
  replace = false,
): Promise<void> {
  const job = requireJob(context, jobId);
  const quality = qualityOf(job);
  const other = context.production
    .jobs()
    .find(
      (j) =>
        j.id !== job.id &&
        j.targetId === job.targetId &&
        j.state === 'accepted' &&
        qualityOf(j) === quality,
    );
  if (other && !replace) throw new Error(`This shot already has an accepted ${quality} take`);
  if (other) await context.production.unaccept(other.id);
  await context.production.accept(job.id);
}
