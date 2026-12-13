import type { Id, Job } from '@tapestry/core';
import type { ArtifactStore } from './artifact-store';
import type { JobStore } from './job-store';
import { QueueError } from './transitions';

/** States in which a job is still at work and must be stopped before it can be deleted. */
const AT_WORK: readonly Job['state'][] = ['approved', 'queued', 'running'];

/**
 * Deletes a job with its results: the job file, the artifact records and their files. Only a person's explicit
 * decision leads here. Accepted work (frozen) is refused until it is un-accepted, which is itself an explicit step; a
 * job still at work must be stopped first. Finals that followed the deleted job as their draft keep working and simply
 * no longer name it.
 * @param store The jobs.
 * @param artifacts The results.
 * @param id The job to delete.
 * @throws {QueueError} When the job is at work or accepted.
 */
export async function discardJob(
  store: JobStore,
  artifacts: ArtifactStore,
  id: Id<'job'>,
): Promise<void> {
  const job = store.require(id);
  if (AT_WORK.includes(job.state)) throw new QueueError('Stop it before deleting it');
  if (job.state === 'accepted' || job.state === 'enhanced') {
    throw new QueueError('An accepted take must be un-accepted before it is deleted');
  }
  for (const artifactId of job.artifactIds) await artifacts.remove(artifactId);
  for (const follower of store.list().filter((j) => j.sourceJobId === id)) {
    const { sourceJobId: _deleted, ...rest } = follower;
    await store.update(rest as Job, {});
  }
  await store.remove(id);
}
