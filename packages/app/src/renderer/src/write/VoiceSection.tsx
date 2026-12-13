import type { Entity } from '@tapestry/core';
import type { MediaTake } from '@tapestry/service';
import { useState } from 'react';
import { mediaUrl } from '../../../shared/media-url';
import { DeleteX } from '../DeleteX';
import { takeStatus } from './take-words';
import type { Studio } from './useStudio';
import { useNow } from './useNow';

/**
 * A character's voice, in two ways kept apart: a voice of their own, described in words, from which samples are made
 * to listen to and choose (every line is then spoken in a copy of the chosen sample); or one of the built-in voices.
 * A chosen sample wins over the built-in voice; choosing a built-in voice stops using the sample.
 * @param props.character The character.
 * @param props.studio State and actions.
 * @param props.titled Whether to show its own small heading (false where the page already has one).
 */
export function VoiceSection({
  character,
  studio,
  titled = true,
}: {
  character: Extract<Entity, { kind: 'character' }>;
  studio: Studio;
  titled?: boolean;
}) {
  const { state, actions, making } = studio;
  const voiceEntity = state.entities.find((e) => e.id === character.voiceId);
  const saved = voiceEntity?.kind === 'voice' ? voiceEntity.style : '';
  const [draft, setDraft] = useState(saved);
  const [words, setWords] = useState<string | null>(null);
  const voice = state.castVoices[character.id];
  const samples = state.media.filter(
    (m) => m.targetId === character.id && m.capability === 'speech',
  );
  const live = samples.filter((m) => m.state !== 'failed' && m.state !== 'cancelled');
  const failed = samples.at(-1)?.state === 'failed' ? samples.at(-1) : undefined;
  const now = useNow(live.some((m) => ['approved', 'queued', 'running'].includes(m.state)));
  const builtIn = state.voices.find((option) => option.id === voice?.id);
  const status = voice?.sample
    ? 'Speaks in their own voice, made from your description.'
    : builtIn
      ? `Speaks in the built-in voice ${builtIn.label.split(' · ')[0]}${voice?.chosen ? '' : ', picked until you choose one'}.`
      : '';
  /** Saves the description if it changed. */
  const saveDraft = () => {
    if (draft.trim() !== saved.trim()) actions.describeVoice(character.id, draft);
  };
  return (
    <div className={`col${titled ? ' voice-section' : ''}`} style={{ gap: 6 }}>
      {titled && <span className="tiny muted bold">VOICE</span>}
      <span className="tiny muted">{status}</span>
      <label className="col" style={{ gap: 4 }}>
        <span className="tiny muted">Their own voice, described in words</span>
        <textarea
          value={draft}
          rows={2}
          placeholder="For example: hoarse, low and slow; an old sailor from the north, kind but tired."
          onChange={(event) => setDraft(event.target.value)}
          onBlur={saveDraft}
        />
      </label>
      <div className="row wrap" style={{ gap: 6 }}>
        <button
          type="button"
          className="btn sm"
          disabled={!draft.trim()}
          onClick={() => {
            saveDraft();
            actions.voiceSample(character.id);
          }}
        >
          {live.length === 0 ? 'Make this voice' : 'Make another sample'}
        </button>
        <button
          type="button"
          className="btn sm ghost"
          title={`Use a recording of the voice you want ${character.name} to have`}
          onClick={() => setWords(words === null ? '' : null)}
        >
          Bring in a recording…
        </button>
      </div>
      {words !== null && (
        <div className="col" style={{ gap: 4 }}>
          <label className="col" style={{ gap: 4 }}>
            <span className="tiny muted">
              The exact words said in the recording (copying a voice needs them)
            </span>
            <textarea
              value={words}
              rows={2}
              placeholder="For example: Good morning. The ferry leaves at six."
              onChange={(event) => setWords(event.target.value)}
            />
          </label>
          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className="btn sm"
              disabled={!words.trim()}
              onClick={() => {
                actions.importFile(character.id, 'voice', words);
                setWords(null);
              }}
            >
              Choose the recording…
            </button>
            <button type="button" className="btn sm ghost" onClick={() => setWords(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      <span className="tiny muted">Listen to the samples and choose one.</span>
      {failed && (
        <div className="notice col" role="alert" style={{ gap: 6 }}>
          <span className="small">The last sample could not be made: {failed.error}</span>
          <div className="row" style={{ gap: 6 }}>
            <button type="button" className="btn sm" onClick={() => actions.retry(failed.jobId)}>
              Try again
            </button>
          </div>
        </div>
      )}
      {live.map((sample) => (
        <VoiceSample
          key={sample.jobId}
          sample={sample}
          name={character.name}
          inUse={sample.path !== undefined && sample.path === voice?.sample?.path}
          status={takeStatus(
            { ...sample, shotId: sample.targetId, quality: 'final' },
            now,
            making.showTimes,
          )}
          onToggle={() =>
            sample.path === voice?.sample?.path
              ? actions.dropVoice(sample.jobId)
              : actions.useVoice(sample.jobId)
          }
          onDelete={() =>
            actions.remove(
              sample.jobId,
              sample.path === voice?.sample?.path
                ? `Delete the voice ${character.name} speaks in? Lines read from now on use a built-in voice.`
                : undefined,
            )
          }
        />
      ))}
      <label className="col" style={{ gap: 4 }}>
        <span className="tiny muted">Or a built-in voice</span>
        <select
          value={voice?.sample ? '' : (voice?.id ?? '')}
          onChange={(event) => actions.voice(character.id, event.target.value)}
        >
          {voice?.sample && <option value="">Using their own voice</option>}
          {state.voices.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

/**
 * One voice sample: a player while it exists, a toggle to use it, and the red × to delete it.
 * @param props.sample The sample take.
 * @param props.name Whose voice it is.
 * @param props.inUse Whether the character speaks in it.
 * @param props.status Where it stands, while it has no sound yet.
 * @param props.onToggle Uses it, or stops using it.
 * @param props.onDelete Deletes it (stops it first while it is being made).
 */
function VoiceSample({
  sample,
  name,
  inUse,
  status,
  onToggle,
  onDelete,
}: {
  sample: MediaTake;
  name: string;
  inUse: boolean;
  status: string;
  onToggle(): void;
  onDelete(): void;
}) {
  return (
    <div className="voice-sample row has-x" data-in-use={inUse || undefined} style={{ gap: 6 }}>
      {sample.path ? (
        <>
          <audio controls src={mediaUrl(sample.path)} preload="none" aria-label="Voice sample" />
          <button
            type="button"
            className={`btn sm${inUse ? ' primary' : ''}`}
            aria-pressed={inUse}
            title={
              inUse
                ? `${name} speaks in this voice. Click to stop using it.`
                : `Click to have ${name} speak every line in this voice.`
            }
            onClick={onToggle}
          >
            {inUse ? '✓ In use' : 'Use this voice'}
          </button>
        </>
      ) : (
        <span className="small grow">{status}</span>
      )}
      <DeleteX
        label={sample.path ? 'Delete this voice sample' : 'Stop making this sample'}
        onDelete={onDelete}
      />
    </div>
  );
}
