# TRELLIS.2 backend of `pnpm asset:gen-model` (mw-e37.436), run with the port's own venv:
#
#   ~/llm/3d/src/trellis-mac/.venv/bin/python scripts/assets/py/trellis_gen.py <image> <out dir> \
#       [--seed N] [--pipeline-type 512|1024|1024_cascade] [--texture-size 1024]
#
# Runs the Apple Silicon port's generate.py (github.com/shivampkumar/trellis-mac, cloned at
# $TRELLIS_PORT, default ~/llm/3d/src/trellis-mac) in this process, with one change: background
# removal loads ZhengPeng7/BiRefNet (MIT) instead of briaai/RMBG-2.0 (CC BY-NC 4.0, non-commercial),
# so nothing non-commercial touches a shipped asset. The image encoder is facebook/dinov3 (gated on
# Hugging Face; the owner accepts the DINOv3 licence and runs `hf auth login` once).
# The last stdout line is JSON: {"mesh", "seconds"}.
import argparse
import json
import os
import runpy
import sys
import time
from pathlib import Path

BIREFNET_MIT = 'ZhengPeng7/BiRefNet'


def swap_rembg() -> None:
    from trellis2.pipelines import rembg

    original = rembg.BiRefNet.__init__

    def init(self, model_name: str = BIREFNET_MIT, *args, **kwargs):
        if model_name == 'briaai/RMBG-2.0':
            print(f'[gen-model] background removal: {BIREFNET_MIT} (MIT) instead of {model_name}', flush=True)
            model_name = BIREFNET_MIT
        original(self, model_name, *args, **kwargs)

    rembg.BiRefNet.__init__ = init


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('image')
    ap.add_argument('out_dir')
    ap.add_argument('--seed', type=int, default=42)
    ap.add_argument('--pipeline-type', default='1024_cascade')
    ap.add_argument('--texture-size', default='1024')
    args = ap.parse_args()

    port = Path(os.environ.get('TRELLIS_PORT', Path.home() / 'llm/3d/src/trellis-mac'))
    out = Path(args.out_dir).resolve()
    out.mkdir(parents=True, exist_ok=True)
    image = str(Path(args.image).resolve())
    os.chdir(port)
    sys.path[:0] = [str(port), str(port / 'TRELLIS.2')]
    swap_rembg()

    t0 = time.time()
    sys.argv = ['generate.py', image, '--seed', str(args.seed), '--output', str(out / 'trellis'),
                '--pipeline-type', args.pipeline_type, '--texture-size', args.texture_size]
    runpy.run_path(str(port / 'generate.py'), run_name='__main__')
    mesh = out / 'trellis.glb'
    if not mesh.exists():
        raise SystemExit(f'generate.py wrote no {mesh}')
    print(json.dumps({'mesh': str(mesh), 'seconds': round(time.time() - t0, 1)}))


main()
