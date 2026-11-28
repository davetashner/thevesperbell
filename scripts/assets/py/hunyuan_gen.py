# Hunyuan3D 2.1 backend of `pnpm asset:gen-model` (mw-e37.436), run with the port's own venv:
#
#   ~/llm/3d/venvs/hunyuan21/bin/python scripts/assets/py/hunyuan_gen.py <image> <out dir> \
#       [--seed N] [--steps 30] [--octree 256] [--preset low] [--skip-texture]
#
# Drives the Apple Silicon port (github.com/VladimirTalyzin/hunyuan3d-2.1-mac-rocm, cloned at
# $HY3D_PORT, default ~/llm/3d/src/hunyuan3d-2.1-mac-rocm) through the same handlers its UI uses:
# background removal (rembg u2net), shape (DiT + VAE on MPS), then the PBR paint pipeline. The
# textured mesh is written as OBJ + MTL + PNG, because the port's textured GLB flips V twice (its
# issue #1). The last stdout line is JSON: {"mesh", "rawTriangles", "shapeSeconds", "textureSeconds"}.
#
# Licence: Tencent Hunyuan 3D 2.1 Community License. It excludes the EU, the UK and South Korea, and
# its outputs may not be used or displayed there (docs/research/local-image-to-3d.md).
import argparse
import json
import os
import shutil
import sys
import time
from pathlib import Path


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('image')
    ap.add_argument('out_dir')
    ap.add_argument('--seed', type=int, default=1234)
    ap.add_argument('--steps', type=int, default=30)
    ap.add_argument('--guidance', type=float, default=5.0)
    ap.add_argument('--octree', type=int, default=256)
    ap.add_argument('--preset', default='low', choices=('safe', 'low', 'normal'))
    ap.add_argument('--skip-texture', action='store_true')
    args = ap.parse_args()

    port = Path(os.environ.get('HY3D_PORT', Path.home() / 'llm/3d/src/hunyuan3d-2.1-mac-rocm'))
    out = Path(args.out_dir).resolve()
    out.mkdir(parents=True, exist_ok=True)
    image_path = Path(args.image).resolve()
    os.chdir(port)
    sys.path.insert(0, str(port))

    from PIL import Image
    import gradio_app  # sets up the backend, sys.path for hy3dshape/hy3dpaint and the patches

    t0 = time.time()
    raw_glb, state, log_text, _ = gradio_app.generate_3d(
        Image.open(image_path), True, args.steps, args.guidance, args.octree, args.seed, False, 'en')
    if not raw_glb or not state:
        raise SystemExit(f'shape generation failed:\n{log_text}')
    shape_seconds = time.time() - t0
    raw_tris = int(state['original_faces'])
    shape_out = out / 'shape.glb'
    shutil.copyfile(raw_glb, shape_out)
    print(f'[gen-model] shape: {raw_tris} triangles in {shape_seconds:.1f} s', flush=True)

    mesh = shape_out
    texture_seconds = 0.0
    if not args.skip_texture:
        gradio_app.unload_shape_pipeline()
        import paint

        t1 = time.time()
        saved = paint.texture_mesh(str(shape_out), state['image'], gradio_app.BACKEND, preset=args.preset,
                                   use_remesh=True, output_dir=str(out))
        texture_seconds = time.time() - t1
        mesh = Path(saved['obj'])
        print(f'[gen-model] texture: {texture_seconds:.1f} s -> {mesh}', flush=True)

    print(json.dumps({'mesh': str(mesh), 'rawTriangles': raw_tris,
                      'shapeSeconds': round(shape_seconds, 1), 'textureSeconds': round(texture_seconds, 1)}))


main()
