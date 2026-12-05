# Seamless-by-construction tiles for `pnpm asset:gen-image` (mw-e37.445), run with mflux's own venv:
#
#   ~/llm/imagegen/uv-tools/mflux/bin/python scripts/assets/py/flux2_seamless.py generate \
#       --prompt-file F --seed N --steps 4 --width 1024 --height 1024 --output out.png \
#       [--model flux2-klein-4b] [--quantize 8] [--wrap both|x] [--roll random|none]
#   ~/llm/imagegen/uv-tools/mflux/bin/python scripts/assets/py/flux2_seamless.py measure <image>…
#
# generate: FLUX.2-klein through mflux's Flux2Klein in this process, patched at runtime (mflux itself is
# not edited) so the picture wraps:
#   1. Latent roll while denoising. FLUX.2 is a transformer: it has no conv padding to make circular, and
#      it treats the latent's edges as the picture's edges. So each step rolls the latent (wrapping round)
#      by a new random offset before the model sees it and rolls the prediction back after: the wrap
#      seam sits somewhere inside the frame on every step, and the model joins it up like any other
#      part of the picture. The last step averages two rolls half a tile apart, so the final frame's
#      edges leave no line (--roll random, the default; one extra transformer pass, about 3.1 s an image
#      at 1024² on klein-4b instead of 2.6 s). Tried and dropped (docs/art/local-image-bakeoff.md):
#      averaging a plain and a half-rolled prediction on every step blurs wherever the two disagree,
#      which early on is everywhere; rolling on alternate steps leaves the last step's frame edge as a
#      band. --roll none is the plain model (the VAE wrap alone joins the pixels but not the content:
#      stones cut off at the seam).
#   2. Circular padding in the VAE decoder: every 3×3 conv pads by wrapping round the far edge instead of
#      with zeros, so the decoder draws the edge pixels from the latent across the seam.
# --wrap x wraps left-right only (trims).
#
# measure: the seam metric for any image, generated here or not. Prints one JSON object per image.
#
# Both commands print their result as the last stdout line, one JSON object (generate: {"image",
# "seconds", "seam"}; measure: {"seams": [{"image", "x", "y"}, ...]}). gen-image.ts runs them from the
# repo root and records the seam metric in each candidate's vN.json.
import argparse
import json
import sys
import time
from pathlib import Path


def seam_metric(path: str) -> dict:
    """How visible the wrap seams are.

    x / y: the mean RGB difference between the last and the first column (row), as a share of the mean
    difference between neighbouring columns (rows) inside the image. About 1 means the wrap is no
    harder an edge than any other pair of columns; a raw untiled picture scores 5-20.
    """
    import numpy as np
    from PIL import Image

    img = np.asarray(Image.open(path).convert('RGB'), dtype=np.float64)
    h, w, _ = img.shape
    dx = np.abs(np.diff(img, axis=1)).mean()
    dy = np.abs(np.diff(img, axis=0)).mean()
    wrap_x = np.abs(img[:, -1] - img[:, 0]).mean()
    wrap_y = np.abs(img[-1] - img[0]).mean()
    return {
        'x': round(float(wrap_x / dx), 3),
        'y': round(float(wrap_y / dy), 3),
    }


# Convs that pad by wrapping, by id() -> (pad h, pad w, wrap axes). mlx modules are dicts, so not hashable.
WRAPPED: dict[int, tuple[int, int, str]] = {}


def install_circular_padding() -> None:
    """Routes mlx's nn.Conv2d through a circular pad for the convs in WRAPPED.

    Patched on the base class because mflux's conv subclasses transpose NCHW <-> NHWC around
    super().__call__: the pad has to happen inside, on the NHWC tensor just before mx.conv2d.
    """
    import mlx.core as mx
    from mlx import nn

    original = nn.Conv2d.__call__
    if getattr(original, 'circular', False):
        return

    def call(self, x):
        spec = WRAPPED.get(id(self))
        if spec is None:
            return original(self, x)
        ph, pw, wrap = spec
        if pw:
            x = mx.concatenate([x[:, :, -pw:], x, x[:, :, :pw]], axis=2)
        if ph:
            x = (
                mx.concatenate([x[:, -ph:], x, x[:, :ph]], axis=1)
                if wrap == 'both'
                else mx.pad(x, ((0, 0), (ph, ph), (0, 0), (0, 0)))
            )
        return original(self, x)

    call.circular = True
    nn.Conv2d.__call__ = call


def wrap_vae(vae, wrap: str) -> int:
    """Circular padding on every padded conv of the VAE decoder; returns how many were patched."""
    from mlx import nn

    install_circular_padding()
    count = 0
    for _, module in vae.decoder.named_modules():
        if isinstance(module, nn.Conv2d) and tuple(module.padding) != (0, 0):
            ph, pw = module.padding
            module.padding = (0, 0)
            WRAPPED[id(module)] = (ph, pw, wrap)
            count += 1
    return count


def rolled_predict(predict, lh: int, lw: int, wrap: str, seed: int, steps: int):
    """Wraps the transformer's predict so every step sees the latent rolled to a new offset.

    Steps 1..n-1 each predict once on the latent rolled by a random offset (seeded, so a seed still
    gives one image), unrolled after. The last step, which writes the final picture, averages two
    predictions half a tile apart, so neither one's frame edge is left in the image.
    """
    import random

    import mlx.core as mx

    rng = random.Random(seed)
    offsets = [(rng.randrange(lh) if wrap == 'both' else 0, rng.randrange(lw)) for _ in range(steps)]
    half = (lh // 2 if wrap == 'both' else 0, lw // 2)
    step = {'n': 0}

    def shifted(kwargs, dy, dx):
        latents = kwargs['latents']
        b, _, c = latents.shape
        grid = latents.reshape(b, lh, lw, c)
        moved = mx.roll(grid, (dy, dx), axis=(1, 2)).reshape(b, lh * lw, c)
        noise = predict(**{**kwargs, 'latents': moved}).reshape(b, lh, lw, c)
        return mx.roll(noise, (-dy, -dx), axis=(1, 2)).reshape(b, lh * lw, c)

    def wrapped(**kwargs):
        n = step['n']
        step['n'] += 1
        dy, dx = offsets[min(n, steps - 1)]
        if n < steps - 1:
            return shifted(kwargs, dy, dx)
        return (shifted(kwargs, dy, dx) + shifted(kwargs, (dy + half[0]) % lh, (dx + half[1]) % lw)) / 2

    return wrapped


def generate(args) -> dict:
    from mflux.models.common.config.model_config import ModelConfig
    from mflux.models.flux2.variants import Flux2Klein

    configs = {'flux2-klein-4b': ModelConfig.flux2_klein_4b}
    if args.model not in configs:
        raise SystemExit(f'unknown --model {args.model}; one of {", ".join(configs)}')
    lh, lw = args.height // 16, args.width // 16
    original = Flux2Klein._predict
    if args.roll == 'random':
        Flux2Klein._predict = staticmethod(
            lambda transformer: rolled_predict(original(transformer), lh, lw, args.wrap, args.seed, args.steps)
        )
    model = Flux2Klein(model_config=configs[args.model](), quantize=args.quantize)
    # One decode over the whole latent, so the circular padding sees across the seam: no tiles, and not
    # mflux's default row-strip decoder (it runs the convs itself, with zero padding).
    model.tiling_config = None
    model.vae.decode_mode = model.vae.DECODE_LEGACY
    patched = wrap_vae(model.vae, args.wrap)
    print(f'[gen-image] seamless: {patched} decoder convs wrap ({args.wrap}), latent roll {args.roll}', flush=True)
    t0 = time.time()
    image = model.generate_image(
        seed=args.seed,
        prompt=Path(args.prompt_file).read_text(),
        num_inference_steps=args.steps,
        width=args.width,
        height=args.height,
        guidance=1.0,
    )
    image.save(path=args.output, export_json_metadata=False)
    return {'image': args.output, 'seconds': round(time.time() - t0, 1), 'seam': seam_metric(args.output)}


def main(argv: list[str]) -> None:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest='command', required=True)
    gen = sub.add_parser('generate')
    gen.add_argument('--prompt-file', required=True)
    gen.add_argument('--seed', type=int, required=True)
    gen.add_argument('--steps', type=int, default=4)
    gen.add_argument('--width', type=int, default=1024)
    gen.add_argument('--height', type=int, default=1024)
    gen.add_argument('--output', required=True)
    gen.add_argument('--model', default='flux2-klein-4b')
    gen.add_argument('--quantize', type=int, default=8)
    gen.add_argument('--wrap', choices=('both', 'x'), default='both')
    gen.add_argument('--roll', choices=('random', 'none'), default='random')
    measure = sub.add_parser('measure')
    measure.add_argument('images', nargs='+')
    args = ap.parse_args(argv)
    if args.command == 'generate':
        result = generate(args)
    else:
        result = {'seams': [{'image': p, **seam_metric(p)} for p in args.images]}
    print(json.dumps(result), flush=True)


if __name__ == '__main__':
    main(sys.argv[1:])
