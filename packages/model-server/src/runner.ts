import type { Capability, GenerationRequest, MediaType } from '@tapestry/core';

/** A file the client sent along, saved on the server. */
export interface SavedInput {
  /** Path as written in the request. */
  path: string;
  /** Where it was saved on this computer. */
  file: string;
  mediaType: MediaType;
}

/** One program to run. Arguments are passed as they are: nothing goes through a shell. */
export interface Step {
  command: string;
  args: string[];
}

/** How to make the result of one request. */
export interface Plan {
  /** Programs run one after another; the first that fails ends the job. */
  steps: Step[];
  /** Where the result must appear. */
  outputFile: string;
  mediaType: MediaType;
  /** Model name recorded with the result. */
  model: string;
  timeoutSeconds: number;
  /** Files to write into the job folder before the first step. */
  files?: { file: string; bytes: Uint8Array }[];
  /** Things the person should know. */
  notes?: string[];
}

/** What a runner gets to plan a job. */
export interface PlanContext {
  request: GenerationRequest;
  /** Folder of this job: inputs and outputs go here. */
  jobDir: string;
  inputs: SavedInput[];
}

/** One way of making one kind of result with one model. */
export interface Runner {
  /** Short name shown in the health report, for example `ltx-draft`. */
  id: string;
  capability: Capability;
  /** Whether this runner should handle the request (model name, quality). */
  matches(request: GenerationRequest): boolean;
  /** Why it cannot run on this computer right now, or `undefined` when it can. */
  unavailable(): string | undefined;
  /**
   * Builds the commands for a request.
   * @throws {Error} When the request cannot be made with this model; the message is shown to the user.
   */
  plan(context: PlanContext): Plan;
}
