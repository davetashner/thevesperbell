import { describe, expect, it } from 'vitest';
import { expectedSourceDirs, validateMirroring } from './mirroring.ts';

describe('source/runtime folder mirroring', () => {
  it('maps runtime paths (standard, low-tier models, and audio) to expected assets/source directories', () => {
    expect(expectedSourceDirs('public/assets/texture/tex-stone-01.ktx2', 'tex-stone-01')).toEqual([
      'assets/source/texture/tex-stone-01',
    ]);
    expect(
      expectedSourceDirs('public/assets/model/low/model-prop-crate-01.glb', 'model-prop-crate-01'),
    ).toEqual(['assets/source/model/model-prop-crate-01']);
    expect(
      expectedSourceDirs('public/assets/audio/music/music-theme-01.ogg', 'music-theme-01'),
    ).toEqual([
      'assets/source/music/music-theme-01',
      'assets/source/audio/music/music-theme-01',
    ]);
    expect(expectedSourceDirs('texture/tex-rel-01.ktx2', 'tex-rel-01')).toEqual([
      'assets/source/texture/tex-rel-01',
    ]);
  });

  it('flags missing source directories, deduplicates multi-file assets, and skips procedural packs', () => {
    const sourceDirs = new Set([
      'assets/source/texture/tex-stone-01',
      'assets/source/audio/music/music-ok-01',
    ]);
    const issues = validateMirroring(
      [
        { assetId: 'tex-stone-01', path: 'public/assets/texture/tex-stone-01.ktx2', procedural: false },
        { assetId: 'music-ok-01', path: 'public/assets/audio/music/music-ok-01.ogg', procedural: false },
        { assetId: 'vfx-ring-01', path: 'public/assets/vfx/vfx-ring-01.png', procedural: true },
        { assetId: 'music-miss-01', path: 'public/assets/audio/music/music-miss-01.ogg', procedural: false },
        { assetId: 'music-miss-01', path: 'public/assets/audio/music/music-miss-01.m4a', procedural: false },
      ],
      sourceDirs,
    );
    expect(issues).toEqual([
      {
        rule: 'mirroring:missing-source',
        target: 'music-miss-01',
        message:
          'music-miss-01: runtime asset public/assets/audio/music/music-miss-01.ogg has no matching source folder assets/source/music/music-miss-01/',
      },
    ]);
  });
});
