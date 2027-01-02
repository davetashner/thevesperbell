// Headless glTF/GLB inspection via @gltf-transform/core (no renderer, mw-e37.2).
// Extracts triangle count, material count, max skeleton bone count, and embedded texture dimensions.
import { ImageUtils, type Document } from '@gltf-transform/core';
import { countTriangles, nodeIo } from '../build/pipeline.ts';
import type { GltfStats, GltfTextureInfo } from './budgets.ts';
import { parseKtx2Dimensions } from './textures.ts';

export type GltfInspectResult =
  | { readonly ok: true; readonly stats: GltfStats }
  | { readonly ok: false; readonly error: string };

/** Extracts geometry, material, bone, and texture metrics from a parsed glTF Document. */
export function extractGltfStats(doc: Document): GltfStats {
  const root = doc.getRoot();
  const bones = root
    .listSkins()
    .reduce((max, skin) => Math.max(max, skin.listJoints().length), 0);
  const textures: GltfTextureInfo[] = root.listTextures().map((tex, index) => {
    const name = tex.getName() || tex.getURI() || `#${String(index)}`;
    const mimeType = tex.getMimeType();
    const image = tex.getImage();
    if (image === null || image.byteLength === 0) {
      throw new Error(`texture ${name} has no image data`);
    }
    let width: number;
    let height: number;
    if (mimeType === 'image/ktx2') {
      const dims = parseKtx2Dimensions(image);
      if (dims === null) throw new Error(`texture ${name} has an invalid KTX2 header`);
      width = dims.width;
      height = dims.height;
    } else {
      const size = ImageUtils.getSize(image, mimeType);
      if (size === null) throw new Error(`texture ${name} (${mimeType}) has unreadable dimensions`);
      [width, height] = size;
    }
    return { name, width, height, mimeType };
  });
  return {
    triangles: countTriangles(doc),
    materials: root.listMaterials().length,
    bones,
    textures,
  };
}

/** Reads and inspects a .glb/.gltf file; returns a structured parse error instead of crashing. */
export async function inspectGltfFile(absPath: string): Promise<GltfInspectResult> {
  try {
    const doc = await (await nodeIo()).read(absPath);
    return { ok: true, stats: extractGltfStats(doc) };
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
}
