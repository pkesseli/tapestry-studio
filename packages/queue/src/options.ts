import type { Budget, FsPort, Id } from '@tapestry/core';
import type { ProviderConfig, ProviderRegistry } from '@tapestry/providers';

/** Everything a queue needs from its surroundings. */
export interface QueueOptions {
  /** File system rooted at the project folder; jobs and artifacts are stored there. */
  fs: FsPort;
  registry: ProviderRegistry;
  /** Provider configuration (API keys already resolved by the app). */
  configFor?(providerId: string): ProviderConfig;
  /** The project's spending limits; without one, providers that can cost money are refused. */
  budget?: Budget | undefined;
  /** Parallel jobs per provider id. Default: 1 for local providers, 4 otherwise. */
  concurrency?: Record<string, number>;
  /** Attempts (including the first) before a retryable failure becomes final. Default 4. */
  maxAttempts?: number;
  /** Seconds before the first retry; doubles each time. Default 2. */
  backoffBaseSeconds?: number;
  /** Pause between scheduler steps in `runUntilIdle`. Default 500 ms. */
  pollIntervalMs?: number;
  /** Clock; tests inject a fake one. */
  now?(): Date;
  /** Random numbers in [0, 1); tests inject a seeded one. */
  random?(): number;
  /** Waits; tests inject one that advances the fake clock. */
  sleep?(ms: number): Promise<void>;
}

/** Extra information when creating a draft. */
export interface DraftOptions {
  /** Shot or section the result is for. */
  targetId?: string;
  /** Higher runs first. */
  priority?: number;
  /** On a final: the accepted draft job it follows (plan 09b). */
  sourceJobId?: Id<'job'>;
}
