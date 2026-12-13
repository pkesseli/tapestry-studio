import { hashJson, newId } from '@tapestry/core';
import type { GenerationRequest, Id, Job } from '@tapestry/core';
import type { ProviderOutput } from '@tapestry/providers';
import type { ArtifactStore } from './artifact-store';
import type { JobStore } from './job-store';
import { QueueError } from './transitions';

/** Provider id recorded on files the person brought in themselves (no model made them). */
export const IMPORT_PROVIDER_ID = 'import';

/**
 * Records a file the person brought in (their own photo or recording) as a finished job, so it is listed, chosen,
 * kept and deleted exactly like something a model made. The job is born `rendered`: nothing runs, nothing is spent.
 * @param store The jobs.
 * @param artifacts The results.
 * @param request What the file is, as a request (capability, and for a recording the words said in it as the prompt).
 * @param output The file.
 * @param targetId What it belongs to (an entity).
 */
export async function recordImport(
  store: JobStore,
  artifacts: ArtifactStore,
  request: GenerationRequest,
  output: ProviderOutput,
  targetId: string,
): Promise<Job> {
  if (request.provider.providerId !== IMPORT_PROVIDER_ID) {
    throw new QueueError(`An imported file must name the "${IMPORT_PROVIDER_ID}" provider`);
  }
  const at = store.timestamp();
  const jobId = newId('job');
  const artifact = await artifacts.create(
    {
      id: newId('art'),
      jobId,
      accepted: false,
      provenance: {
        providerId: IMPORT_PROVIDER_ID,
        model: 'imported',
        inputsHash: await hashJson(request),
        referencePaths: [],
      },
      notes: `Imported from ${output.fileName}`,
      createdAt: at,
    },
    [output],
  );
  return store.persist({
    id: jobId,
    state: 'rendered',
    request,
    estimate: { cost: 0, seconds: 0, notes: 'Imported' },
    artifactIds: [artifact.id],
    history: [{ at, to: 'rendered', actor: 'user', note: `Imported ${output.fileName}` }],
    createdAt: at,
    updatedAt: at,
    targetId,
  });
}

/**
 * Moves a job to another target, for example when two characters are merged into one. Its files stay where they are.
 * @param store The jobs.
 * @param id The job.
 * @param targetId The new target.
 */
export async function retargetJob(store: JobStore, id: Id<'job'>, targetId: string): Promise<Job> {
  return store.update(store.require(id), { targetId });
}
