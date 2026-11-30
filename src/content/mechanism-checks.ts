// Load-time mechanism checks (mw-e03.18): what a scene file can't check alone. Every signal graph a
// scene places must find its entities among the scene's spawns: each name a graph node binds (a
// lever's, a receiver's, a sensor's `entity`) is a spawn id, or the scene's `bindings` map it to one.
// Every checkpoint a scene marks (mw-e01.4) is a volume node of its graph. Every receiver bound to a
// lift (mw-e42.6) names one of its stops, or a direction.
// A typo fails in CI, not when the scene loads in play. A missing graph is already reported by the
// loader's reference check. Issues name the scene file, the JSON pointer and the unbound name.
// A barred door's bar (mw-e42.3) must be on one of that door's two faces, which depend on its
// profile's kind and the spawn's yaw.

import type { ContentCheck, ContentIssue } from './loader.ts';
import type { DoorDef } from './types/door.ts';
import { doorFaceIds, LIFT_DIRECTION_IDS, type SceneDef } from './types/scene.ts';
import type { SignalGraphEntry } from './types/signal-graph.ts';

/** The entity names a graph's nodes bind, in node order without repeats. */
function boundNames(graph: SignalGraphEntry): string[] {
  const names = graph.nodes.flatMap((node) => {
    const { entity } = node as { readonly entity?: string };
    return entity === undefined ? [] : [entity];
  });
  return [...new Set(names)];
}

/** The content check for scenes' signal graphs: every name they bind is a spawn of the scene. */
export const checkSceneSignals: ContentCheck = (entries) => {
  const graphs = new Map<string, SignalGraphEntry>();
  for (const { type, value } of entries) {
    if (type === 'signal-graph') graphs.set(value.id, value as SignalGraphEntry);
  }
  const issues: ContentIssue[] = [];
  for (const { type, file, value } of entries) {
    if (type !== 'scene') continue;
    const scene = value as SceneDef;
    const spawns = new Set(scene.spawns.map((spawn) => spawn.id));
    scene.signals.forEach((signal, index) => {
      const graph = graphs.get(signal.graph.id);
      if (graph === undefined) return;
      for (const name of boundNames(graph)) {
        const id = signal.bindings[name] ?? name;
        if (spawns.has(id)) continue;
        issues.push({
          file,
          pointer: `/signals/${String(index)}`,
          message: `scene:${scene.id} places signal graph "${graph.id}", whose "${name}" binds spawn "${id}", which the scene does not have`,
        });
      }
      // A receiver bound to a lift calls it to the stop its key names (mw-e42.6).
      graph.nodes.forEach((node) => {
        if (node.kind !== 'receiver' || node.entity === undefined || node.key === undefined) return;
        const id = signal.bindings[node.entity] ?? node.entity;
        const lift = scene.spawns.find((spawn) => spawn.id === id)?.lift;
        if (lift === undefined || LIFT_DIRECTION_IDS.includes(node.key)) return;
        if (lift.stops.some((stop) => stop.id === node.key)) return;
        issues.push({
          file,
          pointer: `/signals/${String(index)}`,
          message: `scene:${scene.id} places signal graph "${graph.id}", whose "${node.id}" calls lift "${id}" to "${node.key}", which is not one of its stops`,
        });
      });
      const volumes = new Set(
        graph.nodes.filter((node) => node.kind === 'volume').map((node) => node.id),
      );
      signal.checkpoints.forEach((node, at) => {
        if (volumes.has(node)) return;
        issues.push({
          file,
          pointer: `/signals/${String(index)}/checkpoints/${String(at)}`,
          message: `scene:${scene.id} marks "${node}" of signal graph "${graph.id}" as a checkpoint, but the graph has no volume "${node}"`,
        });
      });
    });
  }
  return issues;
};

/**
 * The content check for barred doors (mw-e42.3): a door spawn's bar is on one of the two faces its
 * door has (north or south, east or west by its yaw; above or below for a trapdoor). A profile the
 * content does not have is left to the reference check.
 */
export const checkSceneDoorBars: ContentCheck = (entries) => {
  const kinds = new Map<string, string>();
  for (const { type, value } of entries) {
    if (type === 'door') kinds.set(value.id, (value as DoorDef).kind);
  }
  const issues: ContentIssue[] = [];
  for (const { type, file, value } of entries) {
    if (type !== 'scene') continue;
    const scene = value as SceneDef;
    scene.spawns.forEach((spawn, index) => {
      const bar = spawn.door?.bar;
      const kind = spawn.door === undefined ? undefined : kinds.get(spawn.door.profile.id);
      if (bar === undefined || kind === undefined) return;
      const faces = doorFaceIds(kind, spawn.yaw);
      if (faces.includes(bar.face)) return;
      issues.push({
        file,
        pointer: `/spawns/${String(index)}/door/bar/face`,
        message: `scene:${scene.id} bars door "${spawn.id}" on its ${bar.face} face, but its faces are ${faces.join(' and ')}`,
      });
    });
  }
  return issues;
};
