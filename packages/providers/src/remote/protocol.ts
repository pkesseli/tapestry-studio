import { GenerationRequestSchema, MediaTypeSchema } from '@tapestry/core';
import { z } from 'zod';

/**
 * The HTTP protocol between the app and a model server on another computer (see `doc/readme/providers.md`, "Models
 * on a second computer"). Both sides validate with these schemas. Version it and keep old fields when changing: the two computers are updated separately.
 *
 * Every call carries `Authorization: Bearer <token>`.
 *
 * - `GET /v1/health` → {@link HealthSchema}
 * - `POST /v1/jobs` ({@link SubmitBodySchema}) → {@link JobViewSchema}. The same `idempotencyKey` returns the same job;
 *   a job that failed retryably is started again.
 * - `GET /v1/jobs/:id` → {@link JobViewSchema}
 * - `GET /v1/jobs/:id/outputs/:name` → the file's bytes
 * - `DELETE /v1/jobs/:id` → {@link JobViewSchema} (cancels)
 *
 * Errors answer with `{ "error": "<plain reason>" }` and a 4xx status (permanent) or 5xx (worth retrying).
 */
export const API_VERSION = 1;

/** A project file the job needs (a reference picture, an audio input), sent inline. */
export const InputFileSchema = z.object({
  /** Project-relative path, as written in the request. */
  path: z.string().min(1),
  mediaType: MediaTypeSchema,
  dataBase64: z.string(),
});

/** Body of `POST /v1/jobs`. */
export const SubmitBodySchema = z.object({
  /** Stable key (the app's job id): sending it again never starts the work twice. */
  idempotencyKey: z.string().min(1).max(100),
  request: GenerationRequestSchema,
  files: z.array(InputFileSchema),
});

/** One file a finished job produced. */
export const OutputSchema = z.object({
  /** File name, a single path segment. */
  name: z.string().regex(/^[A-Za-z0-9._-]+$/),
  mediaType: MediaTypeSchema,
  bytes: z.number().int().nonnegative(),
});

/** What the server says about a job. */
export const JobViewSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]+$/),
  status: z.enum(['pending', 'running', 'succeeded', 'failed', 'cancelled']),
  error: z.object({ message: z.string(), retryable: z.boolean() }).optional(),
  outputs: z.array(OutputSchema),
  /** Model that did the work, once known. */
  model: z.string().optional(),
  seed: z.number().int().optional(),
  /** Wall time the work took, once finished. */
  seconds: z.number().nonnegative().optional(),
  /** Things the person should know, such as ignored references. */
  notes: z.array(z.string()),
});

/** Body of `GET /v1/health`: which models the server can run right now. */
export const HealthSchema = z.object({
  ok: z.literal(true),
  apiVersion: z.number().int(),
  runners: z.array(
    z.object({
      id: z.string(),
      capability: z.string(),
      available: z.boolean(),
      /** Why it cannot run, when it cannot. */
      reason: z.string().optional(),
    }),
  ),
});

export type InputFile = z.infer<typeof InputFileSchema>;
export type SubmitBody = z.infer<typeof SubmitBodySchema>;
export type JobOutput = z.infer<typeof OutputSchema>;
export type JobView = z.infer<typeof JobViewSchema>;
export type Health = z.infer<typeof HealthSchema>;
