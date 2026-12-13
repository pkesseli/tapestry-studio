# 09d — The whole film with local models: check on the Mac, then walk through it

## Status
Built 2026-12-13 and tested end to end in practice mode (`e2e/whole-film.spec.ts` makes a real film file): cast
pictures and voices, keyframes from pictures, spoken lines, scene music, "Make the film". Not yet run on the Mac.

## Needs human
- Pull on the Mac and restart the model server (`caffeinate -is pnpm model-server`), so it has the keyframe step.
- Walk through the whole process with the agent in the running app, with the Mac; the refinements come from that.

## Steps (a Mac session)
1. Check `mflux-generate-flux2-edit` exists in `~/tapestry-spikes/mflux/.venv/bin`; if not, upgrade mflux in that venv
   (`uv pip install --python .venv/bin/python -U mflux`) and record versions in `spikes/mac/INSTALL-LOG.md`.
2. Make one picture with `pnpm model-check --make image`, then a final from it:
   `pnpm model-check --make video-final --ref <that picture>`. Confirm the job log shows the keyframe step and
   `--image <keyframe> 0 1.0`, and that the person in the video looks like the picture. Fix flags in
   `packages/model-server/src/keyframe.ts` and `models.ts` if the tools disagree with their docs.
3. Same for `--make video-draft --ref ...` (half-size `generate --distilled` from the keyframe). In the app, "Make
   angles" in the Library uses the same edit command for pictures (`picture-edit.ts`): check a profile still looks
   like the main picture.
4. Record times and what identity looks like in `doc/readme/providers.md`, "The local film path"; remove UNVERIFIED
   where checked.
5. Voices from words: upgrade mlx-audio in `~/tapestry-spikes/mlx-audio`
   (`uv pip install --python .venv/bin/python -U mlx-audio`), restart the server, then from the laptop
   `pnpm model-check --make speech --describe "hoarse, low and slow, an old sailor" --prompt "Is anyone there?"` and
   `pnpm model-check --make speech --sample model-check-out/speech-speech.wav --sample-text "Is anyone there?" --prompt "Fine. Then I will go on alone."`.
   Check that both sound like the description and like each other; record times and memory in providers.md and fix
   flags in `packages/model-server/src/qwen-tts.ts` if mlx-audio disagrees.
6. Optional: try `ltx-2-mlx a2v --distilled` with a Kokoro line and a keyframe (lip sync). Record whether it runs on
   the int4 pack and how long it takes; do not wire it into the server yet.

## Acceptance
- A shot of a character with a picture comes back from the Mac with that character recognisable in its first frame.
- The film made in the app from Mac shots has the spoken lines and the music audible and in sync with the shots.
