"""Generate one piece of music from free text with ACE-Step 1.5, for the model server's `ace-step` runner.

The server runs it with the Python of the ACE-Step virtual environment (see spikes/mac/INSTALL-LOG.md), never from
inside the downloaded ACE-Step folder:

    ~/tapestry-spikes/ace-step/src/.venv/bin/python packages/model-server/mac/acestep_generate.py \
        --prompt "Tense low strings, slowly building" --seconds 30 --seed 1 --out music.wav

Adapted from spikes/mac/scripts/acestep_cue.py: the turbo music model (8 steps) with the 1.7B planning language model,
which writes the song's structure and audio codes before the music model renders it. Without `--lyrics` the piece is
instrumental.
"""

import argparse
import shutil
import sys
import tempfile
from pathlib import Path

import mlx.core as mx
from acestep.handler import AceStepHandler
from acestep.inference import GenerationConfig, GenerationParams, generate_music
from acestep.llm_inference import LLMHandler

# The ACE-Step checkout; its checkpoints/ folder holds the downloaded models.
DEFAULT_ROOT = Path.home() / "tapestry-spikes" / "ace-step" / "src"

# Music model folder under checkpoints/ and its reference settings (ACE-Step docs/en/INFERENCE.md: turbo 8 steps,
# guidance baked in, shift 3).
DIT_CONFIG = "acestep-v15-turbo"

# Diffusion steps of the turbo music model.
DIT_STEPS = 8

# Guidance scale; 1.0 because guidance is distilled into the turbo model.
DIT_GUIDANCE = 1.0

# Timestep shift the turbo model was trained with.
DIT_SHIFT = 3.0

# Planning language model folder under checkpoints/.
LM_PATH = "acestep-5Hz-lm-1.7B"

# Upper bound for MLX's buffer cache in bytes. Without it MLX keeps freed buffers and the spike saw a 46 GB footprint
# on a 48 GB Mac; 4 GB leaves room for a video job.
CACHE_LIMIT_BYTES = 4 * 1024**3

# Longest piece the server asks for, in seconds; ACE-Step itself allows up to 10 minutes.
MAX_SECONDS = 600


def limit_mlx_cache(limit: int) -> None:
    """Cap MLX's buffer cache, using whichever API this MLX version has.

    Args:
        limit: The cache limit in bytes.
    """
    setter = getattr(mx, "set_cache_limit", None) or mx.metal.set_cache_limit
    setter(limit)


def generate(root: Path, prompt: str, seconds: int, seed: int, lyrics: str, out: Path) -> None:
    """Load the models, render the piece and write it as a WAV file.

    Args:
        root: The ACE-Step checkout (with checkpoints/).
        prompt: Free-text description of the music (style, instruments, mood).
        seconds: Length of the piece in seconds.
        seed: Random seed, so a run can be repeated.
        lyrics: Song text with optional [Verse]/[Chorus] tags; empty for an instrumental.
        out: Where to write the WAV file.
    """
    limit_mlx_cache(CACHE_LIMIT_BYTES)
    dit_handler = AceStepHandler()
    message, ok = dit_handler.initialize_service(project_root=str(root), config_path=DIT_CONFIG, device="auto")
    if not ok:
        sys.exit(f"music model failed to load: {message}")
    llm_handler = LLMHandler()
    message, ok = llm_handler.initialize(
        checkpoint_dir=str(root / "checkpoints"), lm_model_path=LM_PATH, backend="mlx", device="auto"
    )
    if not ok:
        sys.exit(f"language model failed to load: {message}")

    params = GenerationParams(
        task_type="text2music",
        thinking=True,
        caption=prompt,
        lyrics=lyrics,
        instrumental=not lyrics,
        vocal_language="en" if lyrics else "unknown",
        duration=seconds,
        inference_steps=DIT_STEPS,
        guidance_scale=DIT_GUIDANCE,
        shift=DIT_SHIFT,
        seed=seed,
    )
    config = GenerationConfig(batch_size=1, use_random_seed=False, seeds=[seed], audio_format="wav")
    with tempfile.TemporaryDirectory() as save_dir:
        result = generate_music(dit_handler, llm_handler, params=params, config=config, save_dir=save_dir)
        if not result.success:
            sys.exit(f"generation failed: {result.status_message}")
        out.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(result.audios[0]["path"], out)


def main() -> None:
    """Parse command-line arguments and render one piece."""
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--prompt", required=True)
    parser.add_argument("--seconds", type=int, default=30)
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--lyrics", default="")
    parser.add_argument("--root", type=Path, default=DEFAULT_ROOT)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    if not 1 <= args.seconds <= MAX_SECONDS:
        sys.exit(f"--seconds must be between 1 and {MAX_SECONDS}")
    generate(args.root, args.prompt, args.seconds, args.seed, args.lyrics, args.out)


if __name__ == "__main__":
    main()
