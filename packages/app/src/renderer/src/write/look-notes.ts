import { normalizeAlias } from '@tapestry/core';
import type { Entity } from '@tapestry/core';
import { extractNotes, lookNote } from '@tapestry/script';

/** A change to the script: what to replace, and with what. */
export interface TextChange {
  from: number;
  to: number;
  text: string;
}

/**
 * The change to the script that makes a scene say which version of someone or something it uses. An existing look note
 * about them in the scene is rewritten (or removed); otherwise a note goes on its own line under the heading.
 * @param script The whole screenplay.
 * @param scene Where the scene's heading line ends and where the scene ends.
 * @param entity Who or what the choice is about; any of its names counts in a note.
 * @param version The version's name, `usual`, or undefined to say nothing.
 * @returns The change, or undefined when the script already says it.
 */
export function lookChange(
  script: string,
  scene: { headingEnd: number; end: number },
  entity: Entity,
  version: string | undefined,
): TextChange | undefined {
  const names = new Set([entity.name, ...entity.aliases].map(normalizeAlias));
  const notes = extractNotes(script).filter(
    (note) =>
      note.look &&
      names.has(normalizeAlias(note.look.who)) &&
      note.range.start >= scene.headingEnd &&
      note.range.start < scene.end,
  );
  // The last note is the one in force.
  const note = notes.at(-1);
  if (version === undefined) {
    if (!note) return undefined;
    let { start: from } = note.range;
    const to = note.range.end;
    // A note on its own line takes the blank line in front of it along.
    if (script[from - 1] === '\n' && (to === script.length || script[to] === '\n'))
      from -= script[from - 2] === '\n' ? 2 : 1;
    return { from, to, text: '' };
  }
  const text = lookNote(entity.name, version);
  if (note) {
    const same = note.look?.look === version;
    return same ? undefined : { from: note.range.start, to: note.range.end, text };
  }
  return { from: scene.headingEnd, to: scene.headingEnd, text: `\n\n${text}` };
}
