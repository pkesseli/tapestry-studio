import { expect, test } from 'vitest';
import { directionNote, extractNotes, musicNote } from './notes';

test('finds notes, telling directions from private notes', () => {
  const text = 'A [[direction: slow push-in]] b [[remember this]]\n[[dir: low angle]]';
  expect(extractNotes(text).map((n) => [n.text, n.direction])).toEqual([
    ['slow push-in', true],
    ['remember this', false],
    ['low angle', true],
  ]);
});

test('ranges cover the whole note including brackets', () => {
  const text = 'x [[direction: a]] y';
  const [note] = extractNotes(text);
  expect(text.slice(note!.range.start, note!.range.end)).toBe('[[direction: a]]');
});

test('notes spanning lines are found, and notes inside boneyard are ignored', () => {
  expect(extractNotes('[[direction: one\ntwo]]')[0]?.text).toBe('one\ntwo');
  expect(extractNotes('/* [[direction: hidden]] */ [[ok]]').map((n) => n.text)).toEqual(['ok']);
});

test('the helper writes a note that reads back as a direction', () => {
  const [note] = extractNotes(directionNote('thick fog'));
  expect(note).toMatchObject({ text: 'thick fog', direction: true });
});

test('a music note is told apart from directions and private notes, and its helper reads back', () => {
  const notes = extractNotes('[[music: low strings, slow]] [[direction: fog]] [[a reminder]]');
  expect(notes.map((n) => [n.text, n.direction, n.music])).toEqual([
    ['low strings, slow', false, true],
    ['fog', true, false],
    ['a reminder', false, false],
  ]);
  expect(extractNotes(musicNote('calm piano'))[0]).toMatchObject({
    text: 'calm piano',
    music: true,
  });
});
