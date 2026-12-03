import type { GameFrameSnapshot } from "./types";

export interface RendererPreflightResult {
  readonly ok: boolean;
  readonly bridgeReachable: boolean;
  readonly hasLevel: boolean;
  readonly isChartEmpty: boolean;
  readonly reason?: string;
  readonly levelTitle?: string;
  readonly trackCount?: number;
  readonly noteCount?: number;
  readonly chartTimeMilli?: number;
  readonly appVersion?: string;
  readonly apiVersion?: string;
}

export interface RenderFrameResult {
  readonly latencyMs: number;
  readonly chartTimeDrifted?: boolean;
  readonly actualChartTimeMilli?: number;
}

export interface RenderMetrics {
  readonly renderFps: number;
  readonly lastLatencyMs: number;
  readonly avgLatencyMs: number;
  readonly framesRendered: number;
}

export interface IGameRenderer {
  checkPreflight(): Promise<RendererPreflightResult>;
  initialize(initialFrame: GameFrameSnapshot): Promise<void>;
  renderFrame(frame: GameFrameSnapshot): Promise<RenderFrameResult>;
  onGameOver?(frame: GameFrameSnapshot, isNewBest: boolean): Promise<void>;
  cleanup(): Promise<void>;
}
