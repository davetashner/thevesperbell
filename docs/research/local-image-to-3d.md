# Local image-to-3D on the Mac Studio

2026-11-28, bead mw-e37.436. The question: can this Mac Studio turn an approved flat reference image into a
game-budget GLB locally, without the Meshy or Tripo APIs, and which open model should do it?

**Short answer.** The pipeline works end to end: `pnpm asset:gen-model` turns one image into a GLB within the
style bible §13.2 budget in about 80 s. Only Hunyuan3D 2.1 ran, because the TRELLIS.2 ports need a gated
Meta model the owner must unlock first. Hunyuan's licence forbids using or displaying its outputs in the EU,
the UK and South Korea, so its meshes cannot ship in a public web game or be committed to this public repo.
The recommendation is to unlock TRELLIS.2 (MIT) and run the same three images through it before generating
any real props. Hunyuan stays an evaluation backend only.

## Setup (outside the repo)

Everything lives under `~/llm/3d` (`GEN3D_ROOT`):

| Path | What |
|---|---|
| `src/hunyuan3d-2.1-mac-rocm` | the Hunyuan port at commit `6f4b63b` (2026-08-09), with upstream `Tencent-Hunyuan/Hunyuan3D-2.1` `82920d6` cloned inside it and its weights in `weights/` (14 GB) |
| `venvs/hunyuan21` | Python 3.12 venv (uv) with torch, the port's `requirements_mac.txt` and its pybind11 `mesh_inpaint_processor` |
| `src/trellis-mac` | the TRELLIS.2 port at `d58628f` (2026-04-28), with its own `.venv` (Python 3.12, `SKIP_METAL=1`) |
| `hf` | `HF_HOME` for both: `facebook/dinov2-giant` (Apache-2.0) and, once fetched, the TRELLIS weights |
| `eval/2026-11-28` | this evaluation's candidates, turntables and provenance; not committed (see Licences) |

Blender 5.3.0 came from `brew install --cask blender` (it installs to `/Applications/Blender.app` and links
`/opt/homebrew/bin/blender`).

What the installs touched outside `~/llm/3d`:

- the uv cache in `~/Library/Caches/uv`;
- `/Applications/Blender.app` and the Homebrew prefix.

To stay inside those paths, I skipped two of the port installers' steps:

- **Hunyuan:** I ran `install.sh` step by step, so it never ran `git lfs install` (which edits `~/.gitconfig`)
  and never downloaded `dinov2-giant` into `~/.cache/huggingface`. Its `rembg` downloads `u2net.onnx` to
  `~/.u2net`, which is rembg's default.
- **TRELLIS:** I pre-created the `.venv` from `~/.local/bin/python3.12`, so uv did not download its own
  Python 3.11.

Neither installer uses sudo or `curl | bash`.

## The runner

```
pnpm asset:gen-model <image> <asset-id> [--class small|medium|large|arch] [--backend hunyuan21|trellis2]
                     [--seed N] [--height M] [--texture 512]
```

1. **Generate.** The backend's own venv runs a wrapper in `scripts/assets/py/` (`hunyuan_gen.py` or
   `trellis_gen.py`) on a copy of the image (`vN.input.png`). The wrapper writes `vN.raw/` and prints a JSON
   line naming the mesh.
2. **Reduce.** Headless Blender runs `scripts/assets/py/reduce_glb.py`:
   - it joins the meshes, stands the model on the ground and scales it to `--height`;
   - it collapse-decimates a copy to 95 % of the class ceiling and hardens edges above 40°;
   - it unwraps the copy (Smart UV Project) and bakes the high mesh's base colour onto one 512² texture
     (Cycles, selected-to-active, works from either vertex colours or a texture);
   - it exports `vN.glb` with one matte material.
3. **Build.** `pnpm assets:build --candidate` (the merged import pipeline, PR #543) writes `vN.runtime.glb` and
   `vN.runtime-low.glb`, with meshopt and WebP.
4. **Turntable.** `pnpm asset:turntable` renders `vN.runtime.glb` to `vN.turntable/`. Its `stats.json` is
   checked against the class budget:
   - small 50–400 triangles, medium 400–2k, large 2k–5k, arch ≤ 1.5k;
   - one material, textures ≤ 512.
5. **Provenance.** `vN.json` records the image hash, backend, port, weights, licence, `shippable`, seed,
   class, raw, reduced and runtime triangles, size in metres, timings per stage, any budget problems and the
   GLB hash.

The exit code is 0 within budget, 1 over budget or on failure, and 2 for bad usage. A backend whose licence
does not allow shipping (Hunyuan) runs with a warning, and its provenance says `"shippable": false`.

## Reference images

The three images are crops of approved sheets made with `pnpm asset:crop`:

| Small prop: keg | Large prop: figurehead | Architecture: arched door |
|---|---|---|
| ![](local-image-to-3d/ref-keg.webp) | ![](local-image-to-3d/ref-figurehead.webp) | ![](local-image-to-3d/ref-door.webp) |
| `prop-harbour-cask-set-01`, box 1570,145,1900,590 | `prop-breakwater-figurehead-01`, box 40,140,490,1205 | `prop-breakwater-figurehead-01`, box 1000,330,1810,1200 |

## Results

All runs used seed 1234 with weights already on disk.

### Hunyuan3D 2.1

| | Keg (small, 0.6 m) | Figurehead (large, 3 m) | Door (arch, 3 m) |
|---|---|---|---|
| Shape, raw triangles | 543,304 | 373,248 | 529,212 |
| Shape time | 35 s | 35 s | 35 s |
| PBR paint time (remeshed to 40k) | 38 s | 39 s | 39 s |
| Blender reduce + bake | 1.1 s | 1.2 s | 1.2 s |
| Build + turntable | 0.6 s | 0.6 s | 0.6 s |
| Whole run (`pnpm asset:gen-model`) | 77 s | 78 s | 79 s |
| Runtime triangles | 372 | 4,654 | 1,391 |
| Runtime size (m) | 0.49 × 0.60 × 0.52 | 1.35 × 3.00 × 2.01 | 2.97 × 2.99 × 1.42 |
| `vN.runtime.glb` | 40 KB | 167 KB | 100 KB |
| Within the §13.2 budget | yes | yes | yes |

Hunyuan's settings were 30 steps, octree 256 and the "low" paint preset (6 views at 512 px, 2048² texture).
Peak memory was 45 GB (`/usr/bin/time -l` peak footprint, first run). The first run of a session added about
20 s of model loading and the font cache, for 117 s in total.

What the turntables showed:

- **Keg.** Very good. The silhouette, staves, hoops and bung all read clearly at 372 triangles. The baked
  texture is cleaner than the port's own textured GLB, which shows the double-flipped V coordinates of the
  port's issue #1. The runner avoids that bug by baking from the OBJ instead.
- **Figurehead.** Good. The head, jaw, teeth, eye rings, moss and base all survive at 4.6k triangles. The
  amber glow of the eyes is lost because the bake keeps only base colour. Overall it is darker than the
  sheet.
- **Door.** Weak:
  - the model guessed a 1.4 m-deep block for what is a wall;
  - the 1.5k budget leaves spikes where moss and flowers were decimated;
  - the left jamb is ragged.

  Modular architecture should keep coming from kits or hand-built grey-box pieces (style bible §17.2: bulk
  environment uses CC0 kits). Image-to-3D is for props.

The turntables are not in this repo; see Licences. They are in `~/llm/3d/eval/2026-11-28/`:

- `*--hunyuan21.webp`: the runtime GLBs;
- `keg--hunyuan21-port-glb.webp`: the port's own GLB, showing the V-flip bug;
- `incoming/<id>/v1.*`: the GLBs, provenance and stats.

### TRELLIS.2 (trellis-mac)

I installed it, but it **could not run**. The TRELLIS.2 pipeline conditions on
`facebook/dinov3-vitl16-pretrain-lvd1689m`. That model is gated on Hugging Face with manual approval under
Meta's DINOv3 License, and this machine is not logged in to Hugging Face. Only the owner can accept the
licence and run `hf auth login`, so I could not do it in this session.

A run through the runner (`--backend trellis2`, the keg) got as far as "Loading pipeline..." and stopped with
`GatedRepoError: 401 … Access to model facebook/dinov3-vitl16-pretrain-lvd1689m is restricted`.

Other notes from the install:

- The ports' default background remover is `briaai/RMBG-2.0`, which is **CC BY-NC 4.0** (non-commercial) and
  also gated. `trellis_gen.py` swaps it for `ZhengPeng7/BiRefNet` (MIT) at load time. That swap is
  untested until the gate is cleared.
- The install skipped the Metal extensions (`SKIP_METAL=1`): building them needs the full Xcode Metal
  toolchain, and this machine has only the Command Line Tools. The port falls back to its KDTree texture
  baker, which is fine here because the runner re-bakes in Blender anyway.
- Open upstream issue #8: on an M2 Ultra, the macOS GPU watchdog kills the decoder and the mesh comes out
  empty. Nobody has tested an M5 Ultra. Check this first.
- The README reports about 18 GB peak and 3–5 min per image on an M4 Pro.

I did not try `trellis2mlx` (MLX, MIT, last commit 2026-10-25). It needs the same DINOv3 gate, so it is
blocked the same way. It is the fallback if trellis-mac hits the watchdog bug.

## Licences

| Piece | Licence | Use here |
|---|---|---|
| Hunyuan port wrappers | MIT | fine |
| `tencent/Hunyuan3D-2.1` weights **and outputs** | Tencent Hunyuan 3D 2.1 Community License | **evaluation only**, see below |
| `facebook/dinov2-giant` (Hunyuan paint) | Apache-2.0 | fine |
| rembg `u2net` (Hunyuan background removal) | Apache-2.0 | fine |
| RealESRGAN x4plus (Hunyuan paint upscaler) | BSD-3-Clause | fine |
| trellis-mac code | MIT | fine |
| `microsoft/TRELLIS.2-4B`, `microsoft/TRELLIS-image-large` | MIT | fine |
| `facebook/dinov3-vitl16-pretrain-lvd1689m` | DINOv3 License (gated; owner to accept) | needed by TRELLIS.2. The image encoder runs locally; its licence terms on model outputs should be read by the owner when accepting |
| `briaai/RMBG-2.0` | CC BY-NC 4.0 | **not used**; swapped for `ZhengPeng7/BiRefNet` (MIT) |
| Blender | GPL-3.0 (the tool; its outputs are ours) | fine |

The Tencent Hunyuan 3D 2.1 Community License
([LICENSE](https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1/blob/main/LICENSE)) is the blocker. Its terms:

- **Territory, §1(l):** "the worldwide territory, excluding the territory of the European Union, United
  Kingdom and South Korea".
- **§5(c):** you "must not use, reproduce, modify, distribute, or display the Tencent Hunyuan 3D 2.1 Works,
  Output or results … outside the Territory".
- **§4:** a licence is needed from Tencent above 1 million monthly active users. The port's README wrongly
  says 100 million.
- **§5(b):** no use of outputs to improve other AI models.
- **§6(d):** Tencent claims no rights in Outputs.

This machine is in the US, inside the Territory, so running the model here is allowed. Shipping its meshes
is not: the game is a public web page and this repo is public, so EU and UK players and readers would be
shown the outputs. Style bible §16 allows only generations whose terms grant "usage rights for free public
distribution". This is why the Hunyuan turntables and GLBs stay in `~/llm/3d/eval` and are not committed.

## The AC-3 fixture

`scripts/assets/gen-model-budget.test.ts` takes `tests/fixtures/gen-model/model-prop-barrel-fixture.glb`
(38 KB) through the real `buildCandidate`. It then checks the runtime file's turntable numbers (triangles,
materials, texture sizes, size) against the small-prop budget.

The fixture is `reduce_glb.py`'s output for a procedural 333k-triangle barrel with vertex colours, not a model
output. A Hunyuan mesh would have tested the same code path, but committing one would break the licence
above. When TRELLIS.2 runs, replace the fixture with a real small-prop output (MIT) under 300 KB.

## Recommendation

1. **Owner:**
   - accept the DINOv3 licence at https://huggingface.co/facebook/dinov3-vitl16-pretrain-lvd1689m;
   - run `HF_HOME=~/llm/3d/hf hf auth login` once.

   Then rerun the three images with `--backend trellis2` and add its column to this report. If trellis-mac
   hits the watchdog bug, try `trellis2mlx` behind the same wrapper contract.
2. **If TRELLIS.2 is close to Hunyuan on props:** make `trellis2` the default backend and start the
   prop-generation beads with it. The keg and figurehead show the reduction step already gets a
   good-looking result inside budget from a 400–550k-triangle raw mesh.
3. **Keep Hunyuan for evaluation and look development only.** Never put its output in `assets/source`,
   `public/assets` or the repo.
4. **Do not use image-to-3D for modular architecture.** Kits and grey-box pieces fit the cell grid. A
   generated wall comes out with a guessed depth.
5. **Small follow-ups to the reduction step:**
   - bake emission (glowing eyes) into the base colour;
   - add a `--depth` clamp for flat pieces.
