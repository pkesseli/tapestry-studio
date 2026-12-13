import { WORKSPACE_FILE, WorkspaceSchema } from '@tapestry/core';
import type { FsPort, Workspace } from '@tapestry/core';
import { ProviderRegistry, mockProviderDefinition } from '@tapestry/providers';

/**
 * Reads the remembered workspace. A missing or damaged file never blocks opening a project: it only means starting fresh.
 * @param fs Project file system.
 */
export async function readWorkspace(fs: FsPort): Promise<Workspace> {
  try {
    const parsed = WorkspaceSchema.safeParse(JSON.parse(await fs.readText(WORKSPACE_FILE)));
    if (parsed.success) return parsed.data;
  } catch {
    // No workspace yet, or unreadable: start fresh.
  }
  return { collapsedActs: [] };
}

/** The providers every project has: the mock provider, which makes placeholder media for practice mode. */
export function defaultRegistry(): ProviderRegistry {
  const registry = new ProviderRegistry();
  registry.register(mockProviderDefinition);
  return registry;
}
