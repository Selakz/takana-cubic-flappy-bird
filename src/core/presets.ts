import type { DifficultyPreset, GameConfig, WorldBounds } from "./types";

/**
 * Matches TAKANA_Cubic's default Main Camera projection on z = 0:
 * Camera at (0, 2.25, -4.875), vertical FOV 60 deg, 16:9 viewport.
 * Visible X in [-5.0, +5.0], Y from judgement line (0) to camera top (~5.065).
 */
export const DEFAULT_WORLD_BOUNDS: WorldBounds = {
  minX: -5.0,
  maxX: 5.0,
  minY: 0.0,
  maxY: 5.065,
};

const BASE_CONFIG = {
  world: DEFAULT_WORLD_BOUNDS,
  birdX: -2.2,
  initialBirdY: 2.6,
  birdWidth: 0.65,
  birdHeight: 0.28,
  birdHitboxInsetX: 0.08,
  birdHitboxInsetY: 0.04,
  maxFallSpeed: -6.5,
  pipeWidth: 0.85,
  pipeMinEdgeMargin: 0.55,
  spawnMarginX: 0.5,
  despawnMarginX: 0.6,
} as const;

export const DIFFICULTY_PRESETS: Record<DifficultyPreset, GameConfig> = {
  relaxed: {
    ...BASE_CONFIG,
    gravity: -8.5,
    flapVelocity: 3.4,
    pipeSpeed: 1.95,
    pipeGap: 1.85,
    pipeSpacing: 3.7,
  },
  normal: {
    ...BASE_CONFIG,
    gravity: -10.5,
    flapVelocity: 3.85,
    pipeSpeed: 2.35,
    pipeGap: 1.55,
    pipeSpacing: 3.4,
  },
  hard: {
    ...BASE_CONFIG,
    gravity: -12.5,
    flapVelocity: 4.25,
    pipeSpeed: 2.85,
    pipeGap: 1.3,
    pipeSpacing: 3.1,
  },
};

export const DIFFICULTY_LABELS: Record<DifficultyPreset, string> = {
  relaxed: "轻松",
  normal: "标准",
  hard: "困难",
};
