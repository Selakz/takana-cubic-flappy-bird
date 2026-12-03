export type GamePhase = "idle" | "ready" | "playing" | "gameover";

export type DifficultyPreset = "relaxed" | "normal" | "hard";

export type GameOverReason = "ground" | "pipe";

export interface WorldBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

export interface GameConfig {
  readonly world: WorldBounds;
  readonly birdX: number;
  readonly initialBirdY: number;
  readonly birdWidth: number;
  readonly birdHeight: number;
  readonly birdHitboxInsetX: number;
  readonly birdHitboxInsetY: number;
  readonly gravity: number;
  readonly flapVelocity: number;
  readonly maxFallSpeed: number;
  readonly pipeSpeed: number;
  readonly pipeWidth: number;
  readonly pipeGap: number;
  readonly pipeSpacing: number;
  readonly pipeMinEdgeMargin: number;
  readonly spawnMarginX: number;
  readonly despawnMarginX: number;
}

export interface BirdSnapshot {
  readonly x: number;
  readonly y: number;
  readonly velocityY: number;
  readonly width: number;
  readonly height: number;
}

export interface PipeSnapshot {
  readonly id: number;
  readonly x: number;
  readonly width: number;
  readonly gapBottom: number;
  readonly gapTop: number;
  readonly passed: boolean;
}

export interface GameFrameSnapshot {
  readonly phase: GamePhase;
  readonly bird: BirdSnapshot;
  readonly pipes: readonly PipeSnapshot[];
  readonly score: number;
  readonly bestScore: number;
  readonly elapsedSec: number;
  readonly gameOverReason?: GameOverReason;
}

export type GameEvent =
  | { readonly type: "flap" }
  | { readonly type: "score"; readonly score: number }
  | {
      readonly type: "gameover";
      readonly score: number;
      readonly bestScore: number;
      readonly isNewBest: boolean;
      readonly reason: GameOverReason;
    };
