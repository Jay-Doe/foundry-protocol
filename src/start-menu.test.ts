import { expect, test } from 'bun:test';
import {
  START_MENU_STORAGE_KEY,
  languageTracks,
  markCampaignStarted,
  shouldShowStartMenu,
  whyTypeScriptHighlights,
  whyTypeScriptTranscript,
} from './start-menu-data';

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value); },
  };
}

test('shows the start menu for brand new players and hides it once TypeScript is started', () => {
  const storage = memoryStorage();
  expect(shouldShowStartMenu(storage, 0)).toBe(true);
  markCampaignStarted('typescript', storage);
  expect(storage.getItem(START_MENU_STORAGE_KEY)).toBe('typescript');
  expect(shouldShowStartMenu(storage, 0)).toBe(false);
});

test('skips the start menu automatically when mission progress already exists', () => {
  const storage = memoryStorage();
  expect(shouldShowStartMenu(storage, 1)).toBe(false);
});

test('exposes TypeScript as the active starting language alongside future tracks', () => {
  const available = languageTracks.filter(track => track.status === 'available');
  expect(available.map(track => track.id)).toEqual(['typescript']);
  expect(languageTracks.map(track => track.id)).toEqual(['typescript', 'python', 'csharp', 'rust']);
  expect(whyTypeScriptHighlights.length).toBe(4);
  expect(whyTypeScriptTranscript.length).toBe(5);
});
