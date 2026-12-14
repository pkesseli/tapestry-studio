import { createEntity } from '@tapestry/core';
import { analyze, deriveScenes } from '@tapestry/script';
import { expect, test } from 'vitest';
import { lookChange } from './look-notes';
import type { TextChange } from './look-notes';

const maria = createEntity({ kind: 'character', name: 'Maria', description: '' });
const script = 'INT. KITCHEN - NIGHT\n\nMaria pours coffee.\n';
const scene = (text: string) => ({ headingEnd: text.indexOf('\n'), end: text.length + 1 });
const apply = (text: string, change: TextChange | undefined) =>
  change ? text.slice(0, change.from) + change.text + text.slice(change.to) : text;

test('writes, rewrites and removes the note under the heading', () => {
  const wearing = apply(script, lookChange(script, scene(script), maria, 'evening dress'));
  expect(wearing).toBe(
    'INT. KITCHEN - NIGHT\n\n[[look: Maria = evening dress]]\n\nMaria pours coffee.\n',
  );
  const coat = apply(wearing, lookChange(wearing, scene(wearing), maria, 'coat'));
  expect(coat).toContain('[[look: Maria = coat]]');
  expect(coat).not.toContain('evening dress');
  expect(lookChange(coat, scene(coat), maria, 'coat')).toBeUndefined();
  expect(apply(coat, lookChange(coat, scene(coat), maria, undefined))).toBe(script);
});

test('the note is part of the scene, not a shot or a new name', () => {
  const text = apply(script, lookChange(script, scene(script), maria, 'evening dress'));
  const analysis = analyze('fountain', text, [maria]);
  const derive = (source: typeof analysis) =>
    deriveScenes(source.fountain!, source.mentions, [])[0];
  const plain = derive(analyze('fountain', script, [maria]));
  const derived = derive(analysis);
  expect(derived?.looks).toEqual([{ who: 'Maria', look: 'evening dress' }]);
  expect(derived?.shots.map((shot) => shot.action)).toEqual(plain?.shots.map((s) => s.action));
  expect(analysis.mentions.filter((m) => m.status !== 'resolved')).toEqual(
    analyze('fountain', script, [maria]).mentions.filter((m) => m.status !== 'resolved'),
  );
});
