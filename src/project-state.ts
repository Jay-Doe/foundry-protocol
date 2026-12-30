import { initialFoundry, migrateFoundry, type FoundryState } from './foundry-core';
import { missions, starterFiles, validProject, type MissionId, type ProjectFiles } from './missions';

export const STORAGE_KEY = 'foundry_protocol.project.v5';
export const LEGACY_V4_STORAGE_KEY = 'foundry_protocol.project.v4';

export interface ProjectState {
  files: ProjectFiles;
  completed: MissionId[];
  index: number;
  foundry: FoundryState;
}

/**
 * Validate and normalize a saved workspace snapshot (migrating v4 14-key FoundryState to v5 17-key).
 * In dev mode (`allowAnyMission = true`), `index` may point directly to any Vision or Core mission
 * without forcing sequential completion gating.
 */
export function normalizeProject(
  raw: Partial<ProjectState> | null | undefined,
  allowAnyMission = false,
): ProjectState {
  const defaults: ProjectState = {
    files: starterFiles(),
    completed: [],
    index: 0,
    foundry: initialFoundry(),
  };
  const foundry = migrateFoundry(raw?.foundry);
  if (!raw || !validProject(raw.files) || !Array.isArray(raw.completed) || !foundry) {
    return defaults;
  }
  const files = { ...defaults.files, ...raw.files };
  if (!validProject(files)) return defaults;

  if (allowAnyMission) {
    const validIds = new Set<string>(missions.map(m => m.id));
    const completed = missions.map(m => m.id).filter(id => raw.completed!.includes(id) && validIds.has(id));
    const savedIndex = Number.isInteger(raw.index) ? raw.index! : 0;
    return {
      files,
      completed,
      index: Math.max(0, Math.min(savedIndex, missions.length - 1)),
      foundry,
    };
  }

  const firstIncomplete = missions.findIndex(item => !raw.completed!.includes(item.id));
  const completed = missions.slice(0, firstIncomplete < 0 ? missions.length : firstIncomplete).map(item => item.id);
  const lastUnlocked = Math.min(completed.length, missions.length - 1);
  const savedIndex = Number.isInteger(raw.index) ? raw.index! : lastUnlocked;
  return {
    files,
    completed,
    index: Math.max(0, Math.min(savedIndex, lastUnlocked)),
    foundry,
  };
}

export function loadProjectFromStorage(storage: Pick<Storage, 'getItem' | 'setItem'>, allowAnyMission = false): ProjectState {
  try {
    const v5 = storage.getItem(STORAGE_KEY);
    if (v5) return normalizeProject(JSON.parse(v5) as Partial<ProjectState>, allowAnyMission);
    const v4 = storage.getItem(LEGACY_V4_STORAGE_KEY);
    if (v4) {
      const migrated = normalizeProject(JSON.parse(v4) as Partial<ProjectState>, allowAnyMission);
      storage.setItem(STORAGE_KEY, JSON.stringify(migrated));
      return migrated;
    }
    return normalizeProject(null, allowAnyMission);
  } catch {
    return normalizeProject(null, allowAnyMission);
  }
}
