import { SCENES, type Scene, type SceneName } from './feel-scenes';

interface SceneRule {
  paths: readonly string[];
  scenes: readonly SceneName[];
  reason: string;
}

// Match the modules that own each effect. Shared entry points such as painted.ts
// and scenes/world.ts take part in all of them, so a change there keeps the normal scene selection.
export const SCENE_RULES: readonly SceneRule[] = [
  {
    paths: [
      'game/src/day-light.ts',
      'game/src/flame-over.ts',
      'game/src/flicker.ts',
      'game/src/gpu-body-light.ts',
      'game/src/held-torch.data.json',
      'game/src/held-torch.ts',
      'game/src/her-shadow.ts',
      'game/src/light-box.ts',
      'game/src/light-layer.ts',
      'game/src/light.ts',
      'game/src/normal-maps.ts',
      'game/src/painted-emitters.ts',
      'game/src/painted-halo.json',
      'game/src/painted-light.json',
      'game/src/painted-pool.ts',
      'game/src/painted-sun-edge.ts',
      'game/src/painted-table.ts',
      'game/src/painted-windows.ts',
      'game/src/pool-casters.ts',
      'game/src/torch-compose.ts',
      'game/src/torch-worker.ts',
      'game/src/window-glow.ts',
    ],
    scenes: ['woods-torch-night', 'camp-night'],
    reason: 'Held lights, fixed lamps and night pools need the torch among the trees and the camp after dark.',
  },
  {
    paths: [
      'game/src/air-core.ts',
      'game/src/ambient.ts',
      'game/src/drift.ts',
      'game/src/idle-air.ts',
      'game/src/lightning-look.json',
      'game/src/lightning.ts',
      'game/src/mist.ts',
      'game/src/painted-air.ts',
      'game/src/painted-cloud-shade.ts',
      'game/src/painted-rain.ts',
      'game/src/rain-core.ts',
      'game/src/rain-scale.ts',
      'game/src/rain.ts',
      'game/src/sky.ts',
    ],
    scenes: ['town-rain'],
    reason: 'The rainy square exercises the streaks, the marks on the ground and the wet air.',
  },
  {
    paths: [
      'game/src/grass-shader.ts',
      'game/src/growth.ts',
      'game/src/painted-bark-core.ts',
      'game/src/painted-bark.json',
      'game/src/painted-bark.ts',
      'game/src/painted-blades-core.ts',
      'game/src/painted-blades.ts',
      'game/src/painted-cuts-core.ts',
      'game/src/painted-cuts.ts',
      'game/src/painted-flecks.ts',
      'game/src/painted-meadow.ts',
      'game/src/painted-threads-core.ts',
      'game/src/painted-threads.ts',
      'game/src/painted-wind.ts',
      'game/src/painted-woods.ts',
      'game/src/plantlook.ts',
      'game/src/swaymask.ts',
      'game/src/wind.ts',
    ],
    scenes: ['meadow-wind'],
    reason: 'The meadow exercises tall grass and other plants while the wind is blowing.',
  },
];

/** Extra scenes required by changed paths, with the files that require each one. */
export function requiredScenes(paths: readonly string[]): Map<SceneName, string[]> {
  const changed = [...new Set(paths)];
  const required = new Map<SceneName, string[]>();
  for (const rule of SCENE_RULES) {
    const files = changed.filter((path) => rule.paths.includes(path));
    if (files.length === 0) continue;
    for (const scene of rule.scenes) {
      const previous = required.get(scene) ?? [];
      required.set(scene, [...new Set([...previous, ...files])]);
    }
  }
  return required;
}

export function scenePlan(requested: readonly Scene[], paths: readonly string[], onlyScenes: boolean): { scenes: readonly Scene[]; lines: string[] } {
  const named = new Set(requested.map((scene) => scene.name));
  const missing = [...requiredScenes(paths)].filter(([name]) => !named.has(name));
  if (onlyScenes) {
    const omitted = missing.map(([name]) => name).join(', ');
    return {
      scenes: requested,
      lines: [`${omitted ? 'WARNING' : 'INFO'}: --only-scenes skipped required scenes: ${omitted || 'none'}`],
    };
  }
  return {
    scenes: [...requested, ...missing.map(([name]) => SCENES[name])],
    lines: missing.map(([name, files]) => `added scene ${name} for ${files.join(', ')}`),
  };
}
