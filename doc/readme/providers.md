# Providers and models

## Provider interface (implemented in `packages/providers`; the code is authoritative)

A provider declares `id`, `capabilities`, a config schema, terms/license URLs, and implements:

- `estimate(request) -> {cost?, seconds?, notes}` — pure, no network, so approval can show it.
- `submit(request) -> remoteJobRef` — starts work; must be safe to retry on transient errors.
- `poll(remoteJobRef) -> {status, progress?, artifacts?, error?}` — resumable after app restart.
- `cancel(remoteJobRef)`.
- `limits` — e.g. max reference images/videos/audio, max duration, resolutions. The composer uses these to pick references.

Requests are provider-neutral (`kind`, prompt text, references with roles, duration, seed, style params, audio inputs) and
adapters translate. Provider-specific escape hatches live in a namespaced `extras` bag, never in the core request.

## Model/hardware facts (research as of 2026-10; all UNVERIFIED unless marked)

- **MiniMax H3**: omni-modal video + native stereo audio, up to 15 s clips; open weights released 2026-08-03 under a
  community license reportedly excluding US/EU/UK/South Korea. ~33B-param dense transformer; quantised (INT8/FP8/GGUF)
  variants exist with ComfyUI-native workflows. Reference-to-video accepts up to 9 images, 3 videos, 3 audio clips (12
  files total). Open weights output 768p short edge by default; sources conflict on whether 2K ("Regenerate-2K") is
  local or hosted-only. Mac support: not documented.
- **Local feasibility**: see "Measured on M4 Pro" below, which replaces the earlier guesses. Memory is the hard limit
  (about 15 to 30 GB per video model); custom CUDA kernels often do not run, and FP8 weights fail on Metal (use GGUF
  or 4-bit). Remote providers stay first-class, above all for recurring characters.
- **Draft vs final** (measured 2026-11, plan 10b, one rater): *direct render is the default.* A cheap draft is a
  preview of framing and movement only. Refining a draft with the same model keeps both but changes faces and hands
  (6 of 10 shots kept); structure-conditioned re-renders lose who is in the shot; a plain 2x enlargement of the draft
  loses to a direct render (7 of 10 shots, the rest tied). Different models make different films, so a final from
  another model cannot be trusted to match an approved draft. UNVERIFIED: whether a cloud model that accepts reference
  video can follow a local draft; test before designing for it.
- **Audio**: per-clip native audio will not keep a voice consistent across clips. Treat dialogue/music/SFX as separate
  tracks (speech and music providers) assembled on the timeline.
- **Music**: open candidates to evaluate in plan 14 — ACE-Step, MusicGen/AudioCraft (note: check weights license),
  hosted APIs (Suno/Udio-style services typically restrict API access and impose terms; check before building).

## Measured on M4 Pro (20-core GPU, 48 GB, macOS 15.7.2), 2026-11-12 to 2026-11-17

Source: `spikes/mac/results/` (runs, logs, findings) and `spikes/draft-final/`. One 4 s clip at about 832x448 or 832x480
and 24 fps unless noted. Quality was judged by the agent from frames and, for the plan 10b clips, by one person.

| Model (runtime) | Time per clip | Peak memory | Notes |
|---|---|---|---|
| LTX 2.3 distilled int4 (ltx-2-mlx) | about 168 s | 15 to 18 GB | In-sync audio, good camera moves. Identity not controlled by text. Best choice for a local queue. |
| MiniMax H3 Q8 GGUF, turbo LoRA (stable-diffusion.cpp) | 15 to 18 min | about 22 GB | Best pictures. With reference images (r2v) Maria and Tom stay recognisable across shots, two-person shots included. Audio unusable (random languages, static). Full 20 steps: 47 to 53 min, not clearly better. About 69 GB of weights. |
| Wan 2.2 5B Q8 GGUF (ComfyUI, MPS) | about 21 min | about 30 GB | No audio; mostly ignores camera directions. |
| Wan 2.1 1.3B fp16 (ComfyUI, MPS) | about 59 min | about 34 GB | Worst pictures; not worth it. |
| FLUX.2 klein 4B 4-bit (mflux), image | 26 s per 1024 px image | 12.5 GB | Reference images and looks. |
| Kokoro 82M (mlx-audio), speech | about 3 s per line | under 7 GB | Clean and accurate. |
| F5-TTS (MLX), voice cloning | 17 to 26 s per line | about 2.6 GB | Recognisable, not identical; weights non-commercial. Needs mlx below 0.23. |
| ACE-Step 1.5 (MIT), music | 34 to 46 s per 30 s piece (1.7B planner); xl 110 to 124 s | 46 to 48 GB footprint unlimited (xl 58 GB); 34 GB with MLX's cache capped at 4 GB, 31 GB at 0 | Rated 3.7 of 5 with the 1.7B planner, 2.6 without it; the slower sft and large xl variants were not clearly better. The tense cue often missed its mood. |
| MusicGen small and medium, music | 82 s for 30 s | 5.9 GB | Rated 2.5 to 2.8, no vocals, non-commercial weights: not recommended. |
| Real-ESRGAN 2x (MPS) | about 18 s | 2.6 GB | Sharpens only; visibly softer than a direct render. |

- **Plan 10b numbers** (LTX 2.3 distilled): a half-resolution draft takes about 70 s (4 steps 42 s, 2 steps 28 s); the
  refine stage about 107 s, so draft plus refine (about 177 s) is no faster than a direct render. 2-step drafts were
  unreadable; edge-only drafts show framing but not acting; flat-colour blocks show nothing useful.
- **Seeds matter**: the same shot at three seeds varied from 2 to 5 out of 5 on identity, so "make several, pick one" is
  worth supporting. The same seed keeps the draft's framing and movement.
- **Licences**: MiniMax H3 terms are disputed between sources (region limits); a human read and approved them for
  testing only. Check again before shipping or recommending it. F5-TTS and MusicGen weights are non-commercial.

## Models on a second computer

`packages/model-server` runs local models on the Mac; the `mac` provider sends it work over HTTPS (protocol in
`packages/providers/src/remote/protocol.ts`) on the home network, never the internet. The server makes a self-signed
certificate on first start and clients pin exactly that certificate (`pinnedFetch`), chosen 2026-12-06 over an SSH
tunnel so the Mac needs no Remote Login; every call also needs a token. One job runs at a time because one model fills
the memory.

Runners measured through the server on the Mac, 2026-12-06 (`pnpm model-check`, wall time per job, models on disk):
speech 9 s, image 33 s, video draft 78 s, video final 165 to 168 s, music 51 s for 30 s, MiniMax H3 with one reference
picture 869 s. Two finals in a row: free memory never below 78 %, no swap, identical bytes.

- **LTX sizes snap to 64** in the two-stage pipeline: 832x480 is rendered as 832x448, the draft as 416x224.
- **Draft and final match** in framing and movement for the same prompt and seed. A final resumed from the draft's
  saved latent (`spikes/mac/scripts/ltx_stage.py final`) is identical to a direct final and takes 109 s instead of
  165 s; the server does not do this yet, because a final request does not name its draft.
- **Kokoro** needs spaCy's `en_core_web_sm` installed in its venv beforehand; otherwise its first run tries to install it
  with `uv pip` and stops with "No virtual environment found".

Verified from the Windows laptop over Wi-Fi, 2026-12-07: all six runners ready; speech 6 s, image 28 s, music 38 s
end to end; in the app a draft (83 s) and its final (192 s) of a Demo Film shot, still there after an app restart; and
a draft whose app was closed mid-render was picked up as ready when the app reopened (the server keeps the job, the
queue resumes polling it).

**Using it from Windows.** On the Mac, in the repository: `caffeinate -is pnpm model-server` (Ctrl+C stops it); it
prints its address and the certificate's SHA-256 fingerprint. Copy `~/.tapestry-server/cert.pem` and `token` from the
Mac to `%USERPROFILE%\.tapestry-server\` once (and again if the Mac ever makes new ones), check the fingerprint, and
never commit them or leave them in a shared folder: the token is a password.

```powershell
$c = [Security.Cryptography.X509Certificates.X509Certificate2]::new("$HOME\.tapestry-server\cert.pem")
-join ([Security.Cryptography.SHA256]::Create().ComputeHash($c.RawData) | ForEach-Object { $_.ToString('X2') })

$env:TAPESTRY_MODEL_SERVER_URL = "https://<mac address>:8765"
$env:TAPESTRY_MODEL_SERVER_TOKEN = (Get-Content -Raw "$HOME\.tapestry-server\token").Trim()
$env:TAPESTRY_MODEL_SERVER_CERT = "$HOME\.tapestry-server\cert.pem"
pnpm model-check          # which models are ready; --make speech|image|music|video-draft|video-final makes one
pnpm dev                  # the app makes drafts and finals on the Mac instead of practice mode
```

Use the Mac's IP address if `<name>.local` does not resolve on Windows; the pinned certificate does not depend on the
name. Never forward the port on the router. `TAPESTRY_VIDEO_MODEL=minimax-h3-r2v` sends video to MiniMax, which needs
reference pictures (plan 07). The Mac stays a shared computer: the server only runs while someone starts it.

## The local film path (2026-12-13)

- **Consistency on the Mac:** LTX 2.3 has no identity input, so a shot whose cast has pictures first gets a keyframe:
  FLUX.2 klein (`mflux-generate-flux2-edit --image-paths`) draws the first frame from up to three pictures, and LTX
  starts from it (`generate --distilled --image <file> 0 1.0`). Both flags are from the tools' docs (ltx-2-mlx CLI on
  main, mflux README on main), UNVERIFIED on the Mac: mflux 0.24.0 may predate the edit command. Without it the server
  says so and renders from text. The Library's angles and costume pictures use the same edit command as a picture runner
  (`flux2-klein-edit`, for picture requests with references), equally UNVERIFIED; without it, they fail and say why.
- **Lip sync:** ltx-2-mlx has `a2v` (video conditioned on given audio, with a start image), documented as "dev +
  CFG"; whether it works with the distilled int4 pack is UNVERIFIED. Until then a spoken line (Kokoro) is laid over the
  shot's video, whose own sound is dropped; the last frame is held when the line is longer than the clip.
- **Voices from words:** Qwen3-TTS (Apache-2.0, Alibaba, 2026-01; source: Qwen model cards and mlx-audio README,
  read 2026-12-13). The 1.7B VoiceDesign model makes a voice from a description; the Base models copy a voice from a
  sample of about 3 s and need its transcript. The app designs a sample once, then speaks every line with Base and
  that sample, which keeps the voice the same across lines. Through mlx-audio (`--instruct`, `--ref_audio`,
  `--ref_text`): UNVERIFIED on the Mac (mlx-audio 0.6.5 there may predate Qwen3-TTS; 0.6.10 is current), speed and
  memory unmeasured. Kokoro stays for the built-in voices (about 3 s a line).
- **Assembly** runs on the laptop with ffmpeg as an external program (`@tapestry/media`): every shot becomes a
  1280x720, 24 fps, AAC piece so pieces join without re-encoding; music at 30 % under the scene. Development uses
  conda-forge's ffmpeg 9.1 in the project environment (a GPL build: fine for development, plan 19 ships an LGPL one).

## Rules for adding a provider

1. Manifest includes license/terms URL; app shows it before first use.
2. Implement against the shared contract test-suite (`packages/providers/contract`), including mock-server replay.
3. Never hard-code prices; read from provider response or a user-editable pricing table, flag as estimate.
4. Keys go to the OS keychain; never logged, never stored in the project folder.

## Implementation notes (plan 03)

- **Where things live:** `Capability`, `GenerationRequest` and `Estimate` are schemas in `core` (jobs persist them); the
  `Provider` interface, limits, registry, plug-in loader and mock live in `packages/providers`. Reference-budgeting is
  `selectReferences` (role priority: face, body, outfit, place, prop, style, mood, samples; ties keep caller order) and
  `checkRequestLimits`, which `estimate` uses so over-limit requests fail before any network call.
- **Idempotent submit:** the queue passes the job id as `idempotencyKey`; submitting twice returns the same remote ref.
  `poll` must work for refs from an earlier app run. Errors are `ProviderError(message, retryable)`.
- **Manifest** has `paid` and `local` flags; the queue uses `paid` to demand a budget cap. Secrets are config fields of
  type `secret`, resolved from the keychain by the app, never stored in the project.
- **Plug-ins** (`loadPlugins`): a folder with `plugin.json` (manifest + `entry`) and a JS module whose default export is
  `(config) => Provider`. They run with the app's permissions, so they load only from a folder the user placed them in;
  one broken plug-in is reported in `failures` and never blocks the others. Entry paths cannot leave their folder.
- **Contract suite:** `describeProviderContract` (import from `@tapestry/providers/testing`) runs every `CONTRACT_CHECKS`
  rule against an adapter fixture; a meta-test proves a deliberately broken adapter fails it. New adapters must call it.
- **Mock provider:** deterministic by request (same request, same bytes), configurable `pollsUntilDone` and `failure`
  (`transient`/`permanent`), state in an injectable `MockStore` (share one to simulate an app restart). Output is real
  media: a gradient PNG, a sine-tone WAV, and an embedded 1-second 128x72 H.264 MP4 test pattern (6.5 KB, generated once
  with ffmpeg; the command is in `mock/placeholder-video.ts`), so review screens and e2e tests can play it.
- **Outputs are in-memory bytes** (`ProviderOutput.bytes`); fine for the mock. Large real videos may need a streaming or
  temp-file variant when the first real adapter (plan 11) shows what is needed.
- `FsPort` also has `readBytes`/`writeBytes` for binary media.
