import type {
  GameConfig,
  GameEvent,
  GameFrameSnapshot,
  GameOverReason,
  GamePhase,
  PipeSnapshot,
} from "./types";

interface MutablePipe {
  id: number;
  x: number;
  width: number;
  gapBottom: number;
  gapTop: number;
  passed: boolean;
}

const MAX_DT_SEC = 0.05;
const READY_BOB_AMPLITUDE = 0.22;
const READY_BOB_ANGULAR_SPEED = 4.5;

export class FlappyBirdEngine {
  private config: GameConfig;
  private readonly rng: () => number;
  private readonly listeners = new Set<(event: GameEvent) => void>();

  private phase: GamePhase = "idle";
  private birdY: number;
  private birdVelocityY = 0;
  private pipes: MutablePipe[] = [];
  private nextPipeId = 1;
  private score = 0;
  private bestScore: number;
  private elapsedSec = 0;
  private gameOverReason?: GameOverReason;

  constructor(
    config: GameConfig,
    options?: {
      rng?: () => number;
      initialBestScore?: number;
    },
  ) {
    this.config = config;
    this.rng = options?.rng ?? Math.random;
    this.bestScore = Math.max(0, options?.initialBestScore ?? 0);
    this.birdY = config.initialBirdY;
  }

  public getPhase(): GamePhase {
    return this.phase;
  }

  public getConfig(): GameConfig {
    return this.config;
  }

  public setConfig(config: GameConfig): void {
    this.config = config;
    if (this.phase === "idle" || this.phase === "ready") {
      this.birdY = config.initialBirdY;
    }
  }

  public subscribe(listener: (event: GameEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public startReady(): GameFrameSnapshot {
    this.phase = "ready";
    this.birdY = this.config.initialBirdY;
    this.birdVelocityY = 0;
    this.pipes = [];
    this.nextPipeId = 1;
    this.score = 0;
    this.elapsedSec = 0;
    this.gameOverReason = undefined;
    return this.getSnapshot();
  }

  public resetToIdle(): GameFrameSnapshot {
    this.phase = "idle";
    this.birdY = this.config.initialBirdY;
    this.birdVelocityY = 0;
    this.pipes = [];
    this.score = 0;
    this.elapsedSec = 0;
    this.gameOverReason = undefined;
    return this.getSnapshot();
  }

  public flap(): boolean {
    if (this.phase === "ready") {
      this.phase = "playing";
      this.birdVelocityY = this.config.flapVelocity;
      this.spawnPipe(this.getPipeSpawnX());
      this.emit({ type: "flap" });
      return true;
    }

    if (this.phase === "playing") {
      this.birdVelocityY = this.config.flapVelocity;
      this.emit({ type: "flap" });
      return true;
    }

    return false;
  }

  public step(rawDtSec: number): GameFrameSnapshot {
    const dt = Math.max(0, Math.min(rawDtSec, MAX_DT_SEC));
    if (dt === 0) {
      return this.getSnapshot();
    }

    if (this.phase === "ready") {
      this.elapsedSec += dt;
      this.birdY =
        this.config.initialBirdY +
        Math.sin(this.elapsedSec * READY_BOB_ANGULAR_SPEED) * READY_BOB_AMPLITUDE;
      return this.getSnapshot();
    }

    if (this.phase !== "playing") {
      return this.getSnapshot();
    }

    this.elapsedSec += dt;

    // Bird vertical integration
    this.birdVelocityY = Math.max(
      this.config.maxFallSpeed,
      this.birdVelocityY + this.config.gravity * dt,
    );
    this.birdY += this.birdVelocityY * dt;

    const birdHalfH = this.config.birdHeight / 2;
    const ceilingY = this.config.world.maxY - birdHalfH;
    if (this.birdY > ceilingY) {
      this.birdY = ceilingY;
      if (this.birdVelocityY > 0) {
        this.birdVelocityY = 0;
      }
    }

    // Scroll pipes left
    const dx = this.config.pipeSpeed * dt;
    for (const pipe of this.pipes) {
      pipe.x -= dx;
    }

    // Despawn offscreen pipes
    const despawnEdgeX = this.config.world.minX - this.config.despawnMarginX;
    while (this.pipes.length > 0 && this.pipes[0].x + this.pipes[0].width / 2 < despawnEdgeX) {
      this.pipes.shift();
    }

    // Spawn next pipe when spacing allows
    const spawnX = this.getPipeSpawnX();
    const lastPipe = this.pipes[this.pipes.length - 1];
    if (!lastPipe || spawnX - lastPipe.x >= this.config.pipeSpacing) {
      this.spawnPipe(spawnX);
    }

    // Ground collision check
    const groundY = this.config.world.minY + birdHalfH;
    if (this.birdY <= groundY) {
      this.birdY = groundY;
      this.birdVelocityY = 0;
      this.triggerGameOver("ground");
      return this.getSnapshot();
    }

    // Pipe AABB collision check
    if (this.checkPipeCollision()) {
      this.triggerGameOver("pipe");
      return this.getSnapshot();
    }

    // Score check
    for (const pipe of this.pipes) {
      if (!pipe.passed && pipe.x < this.config.birdX) {
        pipe.passed = true;
        this.score += 1;
        if (this.score > this.bestScore) {
          this.bestScore = this.score;
        }
        this.emit({ type: "score", score: this.score });
      }
    }

    return this.getSnapshot();
  }

  public getSnapshot(): GameFrameSnapshot {
    const pipes: PipeSnapshot[] = this.pipes.map((pipe) => ({
      id: pipe.id,
      x: pipe.x,
      width: pipe.width,
      gapBottom: pipe.gapBottom,
      gapTop: pipe.gapTop,
      passed: pipe.passed,
    }));

    return {
      phase: this.phase,
      bird: {
        x: this.config.birdX,
        y: this.birdY,
        velocityY: this.birdVelocityY,
        width: this.config.birdWidth,
        height: this.config.birdHeight,
      },
      pipes,
      score: this.score,
      bestScore: this.bestScore,
      elapsedSec: this.elapsedSec,
      gameOverReason: this.gameOverReason,
    };
  }

  private getPipeSpawnX(): number {
    return this.config.world.maxX + this.config.pipeWidth / 2 + this.config.spawnMarginX;
  }

  private spawnPipe(x: number): void {
    const halfGap = this.config.pipeGap / 2;
    const minCenter = this.config.world.minY + this.config.pipeMinEdgeMargin + halfGap;
    const maxCenter = this.config.world.maxY - this.config.pipeMinEdgeMargin - halfGap;
    const clampedMax = Math.max(minCenter, maxCenter);
    const gapCenter = minCenter + this.rng() * (clampedMax - minCenter);

    this.pipes.push({
      id: this.nextPipeId++,
      x,
      width: this.config.pipeWidth,
      gapBottom: gapCenter - halfGap,
      gapTop: gapCenter + halfGap,
      passed: false,
    });
  }

  private checkPipeCollision(): boolean {
    const halfW = Math.max(0.05, this.config.birdWidth / 2 - this.config.birdHitboxInsetX);
    const halfH = Math.max(0.04, this.config.birdHeight / 2 - this.config.birdHitboxInsetY);
    const birdLeft = this.config.birdX - halfW;
    const birdRight = this.config.birdX + halfW;
    const birdBottom = this.birdY - halfH;
    const birdTop = this.birdY + halfH;

    for (const pipe of this.pipes) {
      const pipeLeft = pipe.x - pipe.width / 2;
      const pipeRight = pipe.x + pipe.width / 2;
      if (birdRight <= pipeLeft || birdLeft >= pipeRight) {
        continue;
      }

      if (birdBottom < pipe.gapBottom || birdTop > pipe.gapTop) {
        return true;
      }
    }

    return false;
  }

  private triggerGameOver(reason: GameOverReason): void {
    this.phase = "gameover";
    this.gameOverReason = reason;
    const isNewBest = this.score > 0 && this.score >= this.bestScore;
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
    }
    this.emit({
      type: "gameover",
      score: this.score,
      bestScore: this.bestScore,
      isNewBest,
      reason,
    });
  }

  private emit(event: GameEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}
