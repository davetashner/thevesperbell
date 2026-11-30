// mw-e42.3: content may import the sim only as types, so the faces a door's bar can be on, and which
// two a door has, are written once in each layer. This contract keeps the two copies the same.
import { describe, expect, it } from 'vitest';
import { BAR_FACE_IDS, doorFaceIds, SCENE_YAWS } from '@content/types/scene';
import { BAR_FACES, DOOR_KINDS, doorFaces } from '@sim/index';

describe('barred door faces: content mirrors the sim (mw-e42.3)', () => {
  it('names the same faces', () => {
    expect(BAR_FACE_IDS).toEqual(BAR_FACES);
  });

  it('gives every door kind the same two faces at every yaw', () => {
    for (const kind of DOOR_KINDS) {
      for (const yaw of SCENE_YAWS) {
        expect(doorFaceIds(kind, yaw), `${kind} at ${String(yaw)}`).toEqual(
          doorFaces({ kind, yaw }),
        );
      }
    }
  });
});
