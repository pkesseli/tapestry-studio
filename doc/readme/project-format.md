# Project format

Status: **implemented** in `packages/core` (zod schemas in `src/schema/`; they are the executable truth). This file
keeps the *reasons*, invariants and conventions.

## Layout

```
my-film/
  project.json            name, schemaVersion, settings (default providers, budget caps, aspect, fps)
  script/                 *.fountain (film)  |  *.song.md (lyrics/structure for music)  — plain text
  entities/<kind>/<id>/   entity.json + reference media (characters, locations, props, voices, instruments)
  units/                  scenes/*.json (film)  sections/*.json (music): resolved entity refs + shot/segment list
  jobs/<id>.json          queue records (state, request, estimate, provider job id, history)
  artifacts/<id>/         media files + artifact.json (provenance, content hash, accepted flag)
  timeline/*.json         ordered clips/tracks referencing accepted artifacts
  exports/                finished films (`<project name>.mp4`, from "Make the film"; git-ignored by default)
```

Text and JSON are git-friendly; large media in `artifacts/` and `entities/**/ref` is git-ignored by default with an
optional LFS recommendation.

## Entities

Common fields: `id` (stable, never reused), `kind`, `name`, `aliases` (how the script refers to it), `description`,
`references[]` (images/audio/video files with role: face, full-body, outfit, mood...), `canonicalSheet` (the approved
reference set injected into every generation), `notes`.

Kind-specific:
- Character: appearance, wardrobe variants, linked `voiceId`.
- Location: time-of-day variants, mood, lighting.
- Prop: simple.
- Voice: speaker sample audio, language, style description, or provider voice id. Used for dialogue *and* sung vocals.
- Instrument: name, family, timbre description, optional sample/reference audio, role in arrangement (lead, pad, bass...).

## Units

- Scene (film): heading, entity ids present, description, shots[] (each: action text, dialogue lines with speaker ->
  voiceId, camera hint, duration target, chosen references).
- Section (music): name (verse/chorus/...), bars or seconds, tempo/key, chord/lyric text, instrument tracks with
  arrangement notes, vocal voiceId.

## Why these choices

- Aliases + stable ids let the script editor auto-link names without brittle string matching.
- `canonicalSheet` is the main defence against character drift: one approved set, reused everywhere.
- Jobs and artifacts are separate: redo creates a new artifact; old ones stay for comparison until the user purges.

## Conventions and invariants (implemented in plan 02)

- **Ids** are `<prefix>_<26-char ULID>` (`chr_`, `loc_`, `voc_`, ...): sortable by creation time, strictly increasing in a
  process, never reused. The prefix says what the id points at, and schemas check it.
- **Strict schemas.** Unknown fields are an error, never silently dropped, so an older app cannot lose data from a newer
  project (a newer `schemaVersion` is refused outright). Every defaulted field is written explicitly.
- **A file must live where its kind and id say** (`entities/characters/<id>/entity.json`, `jobs/<id>.json`, ...);
  loading fails otherwise.
- **Migrations run on the raw parsed JSON of the whole project** (`RawFiles`), one version step at a time, before
  validation. `MIGRATIONS` is empty at version 1.
- **Serialisation is deterministic** (sorted keys, 2 spaces, trailing newline). Save validates everything first and
  writes nothing if any value is invalid. Save removes managed JSON of deleted items but never deletes scripts or media.
- **Two layers of validation:** per-file schemas (`loadProject`/`saveProject`) and cross-file consistency
  (`validateProject`: dangling ids, alias conflicts, timeline clips must reference *accepted* artifacts).
- **I/O is behind `FsPort`.** `core` has an in-memory implementation; `@tapestry/fs-node` has the disk one (atomic
  temp-file-and-rename writes, refuses paths escaping the project folder).
- **What a job is for** is its `targetId` and capability: a shot's video or spoken line (`speech`), a scene's
  `music`, an entity's picture (`image`, its "look") or an entity's screen test (`video` targeting the entity, a
  draft drawn from its look; not a take of any shot, never in the film). Using a picture accepts it and adds it to the entity's
  canonical sheet; the first entry is the main picture (role face/place/prop), the others rank after every main picture
  (role body/other). Files the person brings in are jobs of provider `import`, born `rendered`, so they are chosen and
  deleted like made ones. Renaming keeps the old name in `aliases`; merging moves the other entity's jobs to the kept
  one (`targetId`) and its names to `aliases`. A character's voice is a voice entity linked by `voiceId`: either a built-in voice
  (`providerVoice`), or a voice described in `style` whose chosen sample (an accepted speech job targeting the
  character) is its canonical sheet, with the sample's words in `sampleText`; the sample wins.
  Costumes (`wardrobe`) and times of day (`timeVariants`) are variants whose `references` are exactly their pictures
  in use, main first; a picture job says which one it shows in `request.variant`, and `Scene.looks` holds the scene's
  `[[look: Name = version]]` notes (`usual` = none). `Scene.music` comes from `[[music: ...]]` notes; `RequestReference.label` names who a picture shows. All additive and
  optional: format version 1, no migration.
- **Drafts and finals (plan 09b).** `GenerationRequest.quality` is `draft` or `final` (absent means `final`, a direct
  render) and `Job.sourceJobId` names the accepted draft a final follows. Both are optional, so old projects load
  unchanged and the format stays at version 1 without a migration. The final is a *fresh render* with the draft's prompt,
  references and seed (`finalRequestFromDraft`), never a refinement of the draft file: measurements showed refining
  changes faces (see `providers.md`). `validateProject` reports a `sourceJobId` that is missing or points at itself.
  Cost and time estimates for finishing a selection of shots (`estimateFinishing`) are pure functions in `core`; their
  accepted-share assumptions are guesses until a preview has been made.
- **The queue owns job and artifact files while the app runs.** `saveProject(fs, data, { leaveQueueFiles: true })` neither
  writes nor deletes them (it still validates everything), so a save from older in-memory data cannot overwrite or
  remove what the queue has just stored. The service merges the queue's state into memory instead.
- `GenerationRequest`, `Capability` and `JobState` are defined in `core` (not `providers`) because jobs persist them.
- **Fixtures** in `fixtures/` are generated from `@tapestry/core/testing` builders. After changing a schema, run
  `UPDATE_FIXTURES=1 pnpm test` and review the diff; the normal test run fails if fixtures drift from the code.

## Script and song text (implemented in plan 05, `packages/script`)

- **Screenplays** are Fountain (`.fountain`, `.txt`, `.spmd`), parsed from the public syntax description; Final Draft
  `.fdx` is converted to Fountain first (paragraph structure only). Notes and boneyard are blanked, never deleted, so
  every range stays a valid offset into the editor text.
- **Songs** (`*.song.md`): `# Title`, `## Section [8 bars, 90 bpm, 30 sec, Am]`, `@Singer` (applies to the lyric lines
  below it), `[instrument: direction]` or `[instrument off]`, plain lines are lyrics, `//` comments. Unknown settings
  are warnings, not errors.
- **Mentions** (names that should become entities) come from dialogue cues (characters), scene headings (places),
  CAPITALISED words in action (character at a sentence start or a known cue name, otherwise prop; sound words and
  camera words are stop words), `@` lines (voices) and bracket lines (instruments). Each is resolved, ambiguous or
  unresolved against the alias index, and only entities of an allowed kind count. The editor offers to create the
  unresolved ones.
- **Unit ids are not written into the text.** Scenes and sections are re-matched on every parse by their heading
  (`alignKeys`: order-preserving exact matches, then moved items, then lightly renamed ones with at least half the
  words in common). Matched units keep their id, shots, arrangement entries and `scoresSceneId`; text-derived fields
  are refreshed. A heavily rewritten heading is a new unit: the old one is not carried over.
- **Beats** (action paragraph plus following dialogue) are exposed per scene for shot planning (plan 08). Deriving
  scenes does not create shots.
- Analysing a 120-page screenplay takes about 3 ms (test asserts under 20 ms); golden tests cover 5 screenplays and 2
  songs (`UPDATE_GOLDEN=1 pnpm test` rewrites them; review the diff).
- **Acts** are Fountain level-one sections (`# Act One`); a scene belongs to the latest one above it, and the scene list
  groups, searches and folds by act. Deeper sections (`## ...`) are parsed but not used yet.
- **`.tapestry/workspace.json`** remembers where a person was working (active scene id, cursor, folded acts) and
  whether they work with drafts first (`useDrafts`). It is local
  to one person on one computer and not part of the film: leave `.tapestry/` out of version control and sharing. A
  missing or damaged file just means starting fresh.
- **Shots come from the script, not from markup.** `planShots` makes one shot per action paragraph and one per spoken line,
  in order. `deriveScenes` matches them to the stored shots by wording (so a shot keeps its id, and the footage made for
  it, while text around it changes; a reworded shot becomes a new one) and stores them in the scene unit. A shot keeps
  its own duration across edits.
- **Directions** are Fountain notes beginning `direction:` (or `dir:`); a direction belongs to the shot above it, or the
  first shot when it comes first. The text goes into `Shot.direction`. Other `[[notes]]` are private. `exportScreenplay`
  removes all notes, directions and boneyard (optionally keeping directions for the crew) and closes the gaps.
