import { expect, test } from 'vitest';
import { dressed, versionInScene } from './looks';
import { createEntity } from './factories';
import type { Entity } from './schema/entities';

const picture = (path: string) => ({ path, mediaType: 'image' as const, role: 'face' as const });

const maria: Entity = {
  ...createEntity({ kind: 'character', name: 'Maria', description: '' }),
  appearance: 'a ferry captain',
  references: [picture('usual.png')],
  canonicalSheet: ['usual.png'],
  wardrobe: [
    { name: 'Evening dress', description: 'dark green', references: [picture('dress.png')] },
  ],
} as Entity;
const harbor: Entity = {
  ...createEntity({ kind: 'location', name: 'Harbor', description: '' }),
  timeVariants: [{ name: 'night', description: 'sodium lamps', references: [] }],
} as Entity;
const cast = [maria, harbor];

test('a place follows the time in the heading, a character needs a note', () => {
  const scene = { heading: 'EXT. HARBOR - NIGHT' };
  expect(versionInScene(scene, harbor, cast)?.name).toBe('night');
  expect(versionInScene(scene, maria, cast)).toBeUndefined();
  expect(versionInScene({ heading: 'EXT. HARBOR - DAY' }, harbor, cast)).toBeUndefined();
});

test('a note chooses the version, and can ask for the usual one', () => {
  const scene = {
    heading: 'EXT. HARBOR - NIGHT',
    looks: [
      { who: 'MARIA', look: 'evening dress' },
      { who: 'harbor', look: 'usual' },
    ],
  };
  expect(versionInScene(scene, maria, cast)?.name).toBe('Evening dress');
  expect(versionInScene(scene, harbor, cast)).toBeUndefined();
});

test('the version replaces the pictures and adds its words', () => {
  const [wearing, lit] = dressed(
    { heading: 'EXT. HARBOR - NIGHT', looks: [{ who: 'Maria', look: 'Evening dress' }] },
    cast,
  );
  expect(wearing?.canonicalSheet).toEqual(['dress.png']);
  expect(wearing?.kind === 'character' && wearing.appearance).toBe(
    'a ferry captain. In this scene they wear: Evening dress, dark green',
  );
  // A version without pictures keeps the usual ones and only changes the words.
  expect(lit?.canonicalSheet).toEqual(harbor.canonicalSheet);
  expect(lit?.description).toContain('In this scene it is: night, sodium lamps');
});
