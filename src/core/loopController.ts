import { FlappyBirdEngine } from "./engine";
import type { IGameRenderer, RenderMetrics } from "./renderer";
import type { GameConfig, GameEvent, GameFrameSnapshot } from "./types";

export interface LoopCallbacks {
  readonly onSnapshot: (snapshot: GameFrameSnapshot) => void;
  readonly onMetrics: (metrics: RenderMetrics) => void;
  readonly onEvent?: (event: GameEvent) => void;
  readonly onChartTimeDrift?: (actualChartTimeMilli: number) => void;
  readonly onFatalError?: (message: string) => void;
}

export class GameLoopController {
  private readonly engine: FlappyBirdEngine;
  private renderer: IGameRenderer;
  private readonly callbacks: LoopCallbacks;

  private targetRenderFps = 30;
  private rafId: number | null = null;
  private lastTickMs = 0;

  private activeSessionId = 0;
  private isRenderInFlight = false;
  private lastRenderStartMs = 0;
  private needsFinalRender = false;
  private pendingGameOverNotice: { frame: GameFrameSnapshot; isNewBest: boolean } | null = null;

  private framesRendered = 0;
  private lastLatencyMs = 0;
  private avgLatencyMs = 0;
  private renderTimestamps: number[] = [];

  constructor(
    config: GameConfig,
    renderer: IGameRenderer,
    callbacks: LoopCallbacks,
    initialBestScore = 0,
  ) {
    this.engine = new FlappyBirdEngine(config, { initialBestScore });
    this.renderer = renderer;
    this.callbacks = callbacks;

    this.engine.subscribe((event) => {
      this.callbacks.onEvent?.(event);
      if (event.type === "gameover") {
        this.needsFinalRender = true;
        this.pendingGameOverNotice = {
          frame: this.engine.getSnapshot(),
          isNewBest: event.isNewBest,
        };
      }
    });
  }

  public setRenderer(renderer: IGameRenderer): void {
    this.renderer = renderer;
  }

  public setConfig(config: GameConfig): void {
    this.engine.setConfig(config);
    this.callbacks.onSnapshot(this.engine.getSnapshot());
  }

  public setTargetRenderFps(fps: number): void {
    this.targetRenderFps = fps;
  }

  public getSnapshot(): GameFrameSnapshot {
    return this.engine.getSnapshot();
  }

  public async start(): Promise<void> {
    this.stopRaf();
    const sessionId = ++this.activeSessionId;
    this.resetMetrics();

    const preflight = await this.renderer.checkPreflight();
    if (!preflight.ok) {
      throw new Error(preflight.reason ?? "启动前校验未通过。");
    }

    const initialFrame = this.engine.startReady();
    await this.renderer.initialize(initialFrame);

    if (sessionId !== this.activeSessionId) {
      return;
    }

    this.callbacks.onSnapshot(initialFrame);
    this.startRaf(sessionId);
  }

  public async restart(): Promise<void> {
    this.stopRaf();
    this.activeSessionId++;
    this.pendingGameOverNotice = null;
    this.needsFinalRender = false;

    await this.renderer.cleanup();
    await this.start();
  }

  public async abortAndClean(): Promise<void> {
    this.stopRaf();
    this.activeSessionId++;
    this.pendingGameOverNotice = null;
    this.needsFinalRender = false;
    this.isRenderInFlight = false;

    try {
      await this.renderer.cleanup();
    } finally {
      const idleSnapshot = this.engine.resetToIdle();
      this.callbacks.onSnapshot(idleSnapshot);
      this.resetMetrics();
    }
  }

  public flap(): boolean {
    const flapped = this.engine.flap();
    if (flapped) {
      this.callbacks.onSnapshot(this.engine.getSnapshot());
    }
    return flapped;
  }

  public dispose(): void {
    this.stopRaf();
    this.activeSessionId++;
  }

  private startRaf(sessionId: number): void {
    this.lastTickMs = performance.now();

    const tick = (nowMs: number) => {
      if (sessionId !== this.activeSessionId) {
        return;
      }

      const dtSec = (nowMs - this.lastTickMs) / 1000;
      this.lastTickMs = nowMs;

      const phase = this.engine.getPhase();
      if (phase === "ready" || phase === "playing") {
        const snapshot = this.engine.step(dtSec);
        this.callbacks.onSnapshot(snapshot);
        this.tryPumpRender(sessionId, nowMs, snapshot);
        this.rafId = window.requestAnimationFrame(tick);
      } else if (phase === "gameover") {
        if (this.needsFinalRender || this.pendingGameOverNotice) {
          this.tryPumpRender(sessionId, nowMs, this.engine.getSnapshot());
          this.rafId = window.requestAnimationFrame(tick);
        } else {
          this.rafId = null;
        }
      } else {
        this.rafId = null;
      }
    };

    this.rafId = window.requestAnimationFrame(tick);
  }

  private tryPumpRender(
    sessionId: number,
    nowMs: number,
    snapshot: GameFrameSnapshot,
  ): void {
    if (this.isRenderInFlight) {
      return;
    }

    const minIntervalMs = this.targetRenderFps > 0 ? 1000 / this.targetRenderFps : 0;
    const isUrgent = this.needsFinalRender || snapshot.phase === "gameover";
    if (!isUrgent && nowMs - this.lastRenderStartMs < minIntervalMs) {
      return;
    }

    this.isRenderInFlight = true;
    this.lastRenderStartMs = nowMs;
    this.needsFinalRender = false;

    const frameToSend = snapshot;
    const gameOverPayload = this.pendingGameOverNotice;
    if (gameOverPayload) {
      this.pendingGameOverNotice = null;
    }

    void this.renderer
      .renderFrame(frameToSend)
      .then(async (result) => {
        if (sessionId !== this.activeSessionId) {
          return;
        }
        this.recordMetric(result.latencyMs);
        if (result.chartTimeDrifted && result.actualChartTimeMilli !== undefined) {
          this.callbacks.onChartTimeDrift?.(result.actualChartTimeMilli);
        }
        if (gameOverPayload && this.renderer.onGameOver) {
          await this.renderer.onGameOver(gameOverPayload.frame, gameOverPayload.isNewBest);
        }
      })
      .catch((err: unknown) => {
        if (sessionId !== this.activeSessionId) {
          return;
        }
        this.stopRaf();
        this.activeSessionId++;
        const message = err instanceof Error ? err.message : String(err);
        this.callbacks.onFatalError?.(message);
      })
      .finally(() => {
        this.isRenderInFlight = false;
      });
  }

  private stopRaf(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private resetMetrics(): void {
    this.framesRendered = 0;
    this.lastLatencyMs = 0;
    this.avgLatencyMs = 0;
    this.renderTimestamps = [];
    this.callbacks.onMetrics({
      renderFps: 0,
      lastLatencyMs: 0,
      avgLatencyMs: 0,
      framesRendered: 0,
    });
  }

  private recordMetric(latencyMs: number): void {
    const now = performance.now();
    this.framesRendered += 1;
    this.lastLatencyMs = latencyMs;
    this.avgLatencyMs =
      this.framesRendered === 1 ? latencyMs : this.avgLatencyMs * 0.85 + latencyMs * 0.15;

    this.renderTimestamps.push(now);
    const cutoff = now - 1000;
    while (this.renderTimestamps.length > 0 && this.renderTimestamps[0] < cutoff) {
      this.renderTimestamps.shift();
    }

    this.callbacks.onMetrics({
      renderFps: this.renderTimestamps.length,
      lastLatencyMs: this.lastLatencyMs,
      avgLatencyMs: this.avgLatencyMs,
      framesRendered: this.framesRendered,
    });
  }
}
