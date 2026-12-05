# Local image model bake-off (mflux on the Mac Studio)

2026-11-27, bead mw-e37.435. The question: which open-weight model should `pnpm asset:gen-image` use by
default, so image generate beads run on our own machine instead of paid APIs?

## Setup

- Machine: Mac Studio, M5 Ultra, 256 GB unified memory. mflux 0.24.0 (MLX), installed with `uv tool install`,
  weights in `~/llm/imagegen/hf` (assets/prompts/README.md, Tooling).
- All three models are Apache-2.0 and not gated on their Hugging Face cards (checked 2026-11-27). mflux pins
  each repo to a commit, recorded in every `vN.json`.
- Same three committed prompt files on every model, one image each, seed 42, run through the runner itself
  (so each prompt opens with the verbatim style-bible §14 preamble plus its §14.1 add-on; the runner drops the
  `REFERENCE IMAGES:` line because local models take no reference images):
  - tileable texture: `assets/prompts/texture/tex-stone-breakwater-01.md` (1024×1024)
  - environment concept: `assets/prompts/environment/env-gilded-tern-deck-01.md` (1536×864)
  - prop sheet: `assets/prompts/prop/prop-harbour-cask-set-01.md` (1536×1024)
- Timings are wall-clock for the whole `mflux` process (load, encode, sample, decode), with weights already
  downloaded and in the page cache. The first-ever run of a model adds the download and is not counted.
- 8-bit quantisation for all three. Images below are 768 px WebP copies; the originals are outside the repo.

## Results

| Model (steps) | Texture | Environment | Prop sheet | Peak memory |
|---|---|---|---|---|
| `z-image-turbo` (9) | 10.4 s | 12.7 s | 14.4 s | 26 GB |
| `flux2-klein-4b` (4) | 4.0 s | 4.7 s | 5.2 s | 9.7 GB |
| `qwen-image` = Qwen-Image-2512 (25) | 90.1 s | 134.9 s | 153.6 s | 37 GB |

Briar Glen proving batch (8 tileables and trims, 2 seeds each, same prompts on both models): Z-Image-Turbo
averaged 13.1 s per image, FLUX.2-klein-4b 3.7 s.

### Tileable texture: `tex-stone-breakwater-01`

| Z-Image-Turbo | FLUX.2-klein-4b | Qwen-Image |
|---|---|---|
| ![](bakeoff/tex-stone-breakwater-01--z-image-turbo.webp) | ![](bakeoff/tex-stone-breakwater-01--flux2-klein-4b.webp) | ![](bakeoff/tex-stone-breakwater-01--qwen-image.webp) |
| A scene, not a surface: a camp fire, a wall in perspective. | A flat block surface with mason's marks; the only usable texture. Baked light streak top left. | A scene: steps, a camp fire, sea behind. Mason's marks drawn well. |

### Environment concept: `env-gilded-tern-deck-01`

| Z-Image-Turbo | FLUX.2-klein-4b | Qwen-Image |
|---|---|---|
| ![](bakeoff/env-gilded-tern-deck-01--z-image-turbo.webp) | ![](bakeoff/env-gilded-tern-deck-01--flux2-klein-4b.webp) | ![](bakeoff/env-gilded-tern-deck-01--qwen-image.webp) |
| Wrong viewpoint (looks at another ship from a quay), a magic glow orb nobody asked for. | Good painterly frame, but a timber village, not Wendmouth's stone quays. | Closest to the brief: on deck, the companionway hutch with its grating, rope coils on the rail, stone quays and a crane behind. Too dark and saturated. |

### Prop sheet: `prop-harbour-cask-set-01`

| Z-Image-Turbo | FLUX.2-klein-4b | Qwen-Image |
|---|---|---|
| ![](bakeoff/prop-harbour-cask-set-01--z-image-turbo.webp) | ![](bakeoff/prop-harbour-cask-set-01--flux2-klein-4b.webp) | ![](bakeoff/prop-harbour-cask-set-01--qwen-image.webp) |
| Clean grid on parchment, but generic barrels coloured from the preamble palette (green, purple); none of the systemic cues. | Five items, one a tankard; loose layout. | Seven props with the cues: rope coil on the lid, cradled cask, glossy oil drips, pale cracked breakable barrel. Background is a grey board, not flat parchment. |

### Briar Glen cobbles, same prompt

| Z-Image-Turbo v1 | FLUX.2-klein-4b v3 | FLUX.2-klein-4b, loose tiles v3 |
|---|---|---|
| ![](bakeoff/briar-cobble--z-image-turbo.webp) | ![](bakeoff/briar-cobble--flux2-klein-4b.webp) | ![](bakeoff/briar-loose-tile--flux2-klein-4b.webp) |

## Findings

1. **The preamble is long for local text encoders.** Preamble + add-on + brief is over 512 tokens. mflux warns
   that Z-Image-Turbo ignores text past 512 tokens, so the brief's last lines (palette, wear, systemic cues) are
   cut. Qwen-Image reads the whole block and is the only model that drew every systemic cue on the prop sheet.
2. **Models take the preamble literally.** "Golden hearth light", "hearth amber" and "fire" make Z-Image-Turbo
   and Qwen-Image paint camp fires into textures and floors (7 of the 8 Z-Image Briar candidates checked by eye have a fire or
   lantern in them). "Soft warm key light from the upper left" bakes a light streak into every texture, which
   the tileable checklist forbids. FLUX.2-klein-4b is the least literal of the three.
3. **gpt-image still wins on fidelity.** None of the local outputs would pass the style-bible checklist as-is
   for shipping. They are good enough for drafts, concept exploration and series iteration at no cost.

## Recommendation

- **Tileable textures and trims: `flux2-klein-4b`** (the runner's default for the Tileable texture category).
  About 4 s an image, so generate 8–16 seeds per asset and pick. Expect to reject for baked light.
- **Prop sheets, environment and other concepts: `qwen-image`** (the runner's default for every other
  category). 1.5–2.5 min an image; it follows long, many-part briefs.
- **`z-image-turbo`: available, not a default.** Fast, but it truncates our prompts and literalises the mood
  line.
- Follow-up for the style bible (filed as a bead): the §14 preamble's lighting sentence conflicts with the §14.1
  tileable add-on ("flat even lighting"). A texture variant of the preamble, or moving the lighting sentence into
  the non-texture add-ons, would fix the baked-light failures on every model, gpt-image included.

## Follow-up: the texture preamble (style bible v1.1)

2026-12-05, bead mw-e37.439. The style bible now has a §14.2 **texture preamble** that replaces §14 for tileable
texture and trim prompts. It keeps the brushwork, bevels, palette hexes and the closing "no" list, and drops the
key/fill/rim light sentence, the "golden hearth light" mood line, the word "hearth" from the amber swatch, "fire"
from the saturation rule and the silhouette sentence. It asks instead for the surface only, edge to edge, under
even shadowless light. §14 is unchanged for every other category. `pnpm asset:gen-image` sends §14.2 for a
tileable texture even when its prompt file still opens with §14.

AC-1 check: the Briar Glen cobble brief (`tex-stone-cobble-briar-01`, the draft above with the §14.2 preamble and
without its "golden hour" palette line) on `flux2-klein-4b`, seeds 1000–1007, 1024×1024, checked by eye.

![](bakeoff/briar-cobble-texture-preamble--flux2-klein-4b.webp)

- **Baked light streak: 0 of 8** (the §14 run above had one on every klein texture). Lighting is flat; the
  painted occlusion stays in the gaps.
- **Fires, lanterns or other objects: 0 of 8.** All eight are the surface edge to edge, no perspective.
- Palette sits on the brief: weathered stone, warm honey tops, bark-brown gaps, thin moss.
- The other seven Briar Glen drafts on the same preamble (seeds 2000–2007, 56 images): no baked light streak
  and no fire or lantern in any. Brief-following problems remain, but they are not lighting: the timber trim
  grows round windows and a stone band, some slates come out as wall blocks, and the bookshelf trim is two bands
  instead of three.
- Still to watch: the raw images do not tile, so `asset:texture` blends the edges, and on irregular cobbles that
  blend shows as doubled stones along the middle cross of an offset-by-half check. That is the seam pass, not
  the preamble; regular courses (rows of slates, boards, setts) hide it best.

