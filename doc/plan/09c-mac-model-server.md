# 09c — Models on the Mac, used from the development laptop

## Needs human
- On the Mac: start the server when you decide the Mac may be used (it is a shared computer; the server only works
  while you run it), and keep it on power. Allow incoming connections for `node` if macOS asks.
- Accept model licences if a model must be re-downloaded (rules as in `spikes/README.md`).

## Goal
Run the chosen models on the Mac (M4 Pro, 48 GB) behind a small token-protected HTTP server, and use them from the
Windows laptop: the app makes drafts and finals there and shows the footage here.

## Already built and tested (on Windows, with a fake model)
- `packages/model-server`: the server. One job at a time, jobs kept on disk, restart safe, timeouts, cancel, no shell,
  token on every call, listens on `127.0.0.1` unless told otherwise. `--fake` makes placeholder media.
- The `mac` provider in `packages/providers/src/remote/` (protocol in `protocol.ts`); it passes the provider contract
  against the real server over HTTP.
- App: with `TAPESTRY_MODEL_SERVER_URL` set it uses the server instead of practice mode (`app/src/main/engine.ts`).
- `pnpm model-server` and `pnpm model-check` (health, and `--make video-draft|video-final|image|speech|music`).
- Runners for the real models in `models.ts` and `h3.ts`, written from `spikes/mac/INSTALL-LOG.md`.
  **Every real command is UNVERIFIED** until run once on the Mac. That is the work of this plan.

| Runner | Model | Measured on the Mac (2026-12-06) | Notes |
|---|---|---|---|
| `ltx-draft` | LTX 2.3 distilled int4, stage 1 (`ltx_stage.py`) | works, 78 s | 416x224 preview |
| `ltx-final` | LTX 2.3 distilled int4, full | works, 165 to 168 s | 832x448 (480 snaps to 448); framing and movement match the draft |
| `h3-r2v` | MiniMax H3 turbo with reference pictures | works, 869 s | only with `--model minimax-h3-r2v`; Maria stayed recognisable; licence: see providers.md |
| `flux2-klein` | FLUX.2 klein 4B (mflux) | works, 33 s | |
| `kokoro` | Kokoro 82M (mlx-audio) | works, 9 s | voice in `extras.mac.voice`; needs spaCy's `en_core_web_sm` (INSTALL-LOG) |
| `ace-step` | ACE-Step 1.5 turbo, 1.7B planner | works, 51 s for 30 s | `packages/model-server/mac/acestep_generate.py`; 34 GB peak with the cache capped |

Steps 1 to 5 are done on the Mac (2026-12-06). Step 6 is now HTTPS (2026-12-06, the human's choice) instead of an SSH tunnel, so Remote
Login is not needed. Open: the acceptance checks from the laptop. The server prints the Mac's address when it starts.

## Steps for the Mac session (loop until each works)

Read `AGENTS.md`, this file and `spikes/mac/INSTALL-LOG.md`. The installs from the spike should still be under
`~/tapestry-spikes/`; check what exists before downloading anything. Same rules as the spike: local only, spend nothing,
downloaded code and weights are untrusted (never run them from inside this repository, no `curl | sh`, no `sudo`),
ask the human before downloads over 20 GB or anything needing a login or licence acceptance.

1. **Set up and prove the plumbing.**
   ```sh
   brew install node pnpm ffmpeg          # Node 24 or newer
   git pull && pnpm install --frozen-lockfile
   pnpm verify                            # should pass on macOS as it does in CI
   pnpm model-server --fake &             # then, with the token it points to:
   pnpm model-check --token "$(cat ~/.tapestry-server/token)" --make video-draft
   kill %1
   ```
2. **Real server, health first.** `pnpm model-server` lists each runner as ready or says which file is missing. Fix the
   paths in `models.ts`, `h3.ts` (or reinstall into `~/tapestry-spikes/`) until the installed models are ready.
3. **One runner at a time**, with the server running and a second terminal:
   ```sh
   T="$(cat ~/.tapestry-server/token)"
   pnpm model-check --token "$T" --make speech --prompt "Is anyone there?"
   pnpm model-check --token "$T" --make image --prompt "A ferry deck at dawn"
   pnpm model-check --token "$T" --make video-draft
   pnpm model-check --token "$T" --make video-final
   pnpm model-check --token "$T" --make video-final --model minimax-h3-r2v \
     --ref spikes/draft-final/inputs/maria.png --prompt "Maria looks out at the sea at night"
   ```
   When one fails, read `~/.tapestry-server/jobs/<id>/log.txt`, fix the command builder (and its test in
   `models.test.ts`), restart the server, and run it again. Look at or listen to every result. Compare the draft and the
   final of the same prompt and seed: framing and movement should match. If they do not, say so here (the app assumes
   they do) and check whether the final should resume from the draft's latent (`ltx_stage.py final`).
4. **Music runner.** Write `packages/model-server/mac/acestep_generate.py`, adapted from
   `spikes/mac/scripts/acestep_cue.py`: arguments `--prompt` (free text caption), `--seconds`, `--seed`, `--lyrics`
   (optional) and `--out` (wav), turbo music model with the 1.7B planner. Follow the Python rules in `AGENTS.md`. Limit
   MLX's buffer cache if you can (`mx.set_cache_limit`, untested): the spike saw a 46 GB footprint.
   Then `pnpm model-check --token "$T" --make music --prompt "Tense low strings, slowly building"`.
5. **Memory and sleep.** Run `ltx-final` twice in a row and watch memory (Activity Monitor). Each job already runs
   under `caffeinate -i`; start the server with `caffeinate -is pnpm model-server` so the Mac also stays awake between
   jobs while it is plugged in (otherwise the laptop cannot reach a sleeping Mac).
6. **Let the laptop reach it.** The server speaks HTTPS on the home network with a self-signed certificate made on first
   start (`~/.tapestry-server/tls/cert.pem`); the laptop trusts exactly that certificate, so the token and media are
   encrypted and nobody else can pose as the Mac. Copy `cert.pem` and the token to the laptop.
7. **Record and push.** Update the table above with measured times and anything surprising, mark runners that work,
   update `doc/readme/providers.md` where a fact changed, and commit in small steps (rules in `spikes/README.md`:
   title at most 50 characters, body wrapped at 72, your session's attribution trailer). Push when the human says so.

## Using it from the Windows laptop (after step 6)
On the Mac, in the repository: `caffeinate -is pnpm model-server` (Ctrl+C stops it). It prints its address, for
example `https://<mac-name>.local:8765`, and the certificate's SHA-256 fingerprint.

**Getting the two files (once).** On 2026-12-06 the Mac put `cert.pem` and `token` into the shared Google Drive
folder `Family/tapestry-model-server/`. On the laptop:
1. Copy both files from that Drive folder to `%USERPROFILE%\.tapestry-server\` (through Google Drive for desktop, or
   download them from drive.google.com). Keep the name `token` without an extension.
2. Check the certificate is the Mac's:
   ```powershell
   $c = [Security.Cryptography.X509Certificates.X509Certificate2]::new("$HOME\.tapestry-server\cert.pem")
   -join ([Security.Cryptography.SHA256]::Create().ComputeHash($c.RawData) | ForEach-Object { $_.ToString('X2') })
   ```
   It must print `61BE517E4F085897C9EA017B5AA5C70CF8F54C8E3012B8AFCF8CD33AE9637A5E` (the Mac prints the same
   fingerprint with colons when the server starts).
3. Delete the folder `tapestry-model-server` from Drive and empty it from Drive's bin. The token is a password; it must
   not stay in a shared folder. Never commit either file.

If the Mac ever makes a new certificate or token, copy them the same way again.

Then, in the repository, in each new PowerShell window:
```powershell
git pull
$env:TAPESTRY_MODEL_SERVER_URL = "https://<mac-name>.local:8765"
$env:TAPESTRY_MODEL_SERVER_TOKEN = (Get-Content -Raw "$HOME\.tapestry-server\token").Trim()
$env:TAPESTRY_MODEL_SERVER_CERT = "$HOME\.tapestry-server\cert.pem"
pnpm model-check                      # lists the models the Mac offers
pnpm model-check --make speech        # one quick real result into model-check-out/
pnpm dev                              # the app now makes drafts and finals on the Mac
```
(With the conda toolchain, run `pnpm` as `conda run -n tapestry-studio pnpm ...`.) Optional:
`TAPESTRY_VIDEO_MODEL=minimax-h3-r2v` sends video to MiniMax; it needs people with reference pictures, which the app can
only add after plan 07.

If `<name>.local` does not resolve on Windows, use the Mac's IP address (System Settings → Wi-Fi → Details); the
certificate does not depend on the name. Never forward the port on the router. `--http` serves plain HTTP on the Mac
only (for tests).

## Acceptance
- From the laptop over HTTPS: `pnpm model-check` shows the runners ready, and in the app a draft of a Demo Film
  shot is made on the Mac, accepted, and its final made, both playing in the shot panel, after an app restart too.
- `speech`, `image` and `music` each produce a real result through `model-check`.
- A job stopped by closing the laptop's connection is still there when it reconnects.

## Not in this plan
Settings screens and keychain storage of the token (plan 12), reference pictures in the app (plan 07), MiniMax in the
app without them, running the server as a background service.

## On completion
Move the measured facts to `providers.md`, keep the server's behaviour in its module docs, remove this file.
