import type { GameFrameSnapshot, PipeSnapshot } from "../core/types";

/**
 * Fixed editor speed assumed by rendering geometry calculations.
 * Matches T3Speed.SpeedRate formula in TAKANA_Cubic:
 *   2.8125 / (sin((0.85 + 0.056 * Speed) * PI) + 1)
 */
export const ASSUMED_EDITOR_SPEED = 7.0;

export const SPEED_RATE_AT_7 =
  2.8125 / (Math.sin((0.85 + 0.056 * ASSUMED_EDITOR_SPEED) * Math.PI) + 1);

/** Screen top world Y on z = 0 for TAKANA_Cubic's default camera. */
export const CAMERA_TOP_WORLD_Y = 5.065;

/** Visible time window (ms) from judgement line (0ms) to top of screen at Speed 7.0 (~561ms). */
export const VISIBLE_TOP_TIME_MS = Math.round((CAMERA_TOP_WORLD_Y / SPEED_RATE_AT_7) * 1000);

/**
 * Track and hold timing invariants when chartTime is paused at 0ms:
 * - Track brackets [-100ms, 2000ms] so it stays instantiated at 0ms and contains all holds.
 * - Bottom hold starts at currentTime + 1ms (= 1ms) so it stays visible and does not trigger combo.
 * - Top hold ends at 1500ms (~13.55 world units > camera top 5.065, while < UpperThreshold 15).
 */
export const TRACK_TIME_START_MS = -100;
export const TRACK_TIME_END_MS = 2000;
export const PIPE_BOTTOM_START_MS = 1;
export const PIPE_TOP_END_MS = 1500;
export const PIPE_MIN_BOTTOM_END_MS = 20;
export const PIPE_MAX_TOP_START_MS = VISIBLE_TOP_TIME_MS - 10;
export const PIPE_MIN_GAP_MS = 40;
export const PIPE_POOL_SIZE = 5;
export const PIPE_PARK_X = 12.0;
export const SCORE_DRAFT_BASE_MS = -5000;

export interface TakanaPipeSlotPayload {
  readonly active: boolean;
  readonly x: number;
  readonly bottomEndMs: number;
  readonly topStartMs: number;
}

export interface TakanaFramePayload {
  readonly birdMs: number;
  readonly score: number;
  readonly pipes: readonly TakanaPipeSlotPayload[];
}

export interface TakanaInitPayload {
  readonly birdX: number;
  readonly birdWidth: number;
  readonly birdMs: number;
  readonly pipeWidth: number;
  readonly pipePoolSize: number;
  readonly pipeParkX: number;
  readonly trackStartMs: number;
  readonly trackEndMs: number;
  readonly pipeBottomStartMs: number;
  readonly pipeTopEndMs: number;
  readonly scoreDraftBaseMs: number;
}

export function worldYToTimeMs(worldY: number): number {
  const raw = Math.round((worldY / SPEED_RATE_AT_7) * 1000);
  return Math.max(1, Math.min(TRACK_TIME_END_MS - 10, raw));
}

export function mapPipeGapToTimes(
  gapBottomY: number,
  gapTopY: number,
): { bottomEndMs: number; topStartMs: number } {
  const rawBottom = worldYToTimeMs(gapBottomY);
  const rawTop = worldYToTimeMs(gapTopY);

  const bottomEndMs = Math.max(
    PIPE_MIN_BOTTOM_END_MS,
    Math.min(PIPE_MAX_TOP_START_MS - PIPE_MIN_GAP_MS, rawBottom),
  );
  const topStartMs = Math.max(
    bottomEndMs + PIPE_MIN_GAP_MS,
    Math.min(PIPE_MAX_TOP_START_MS, rawTop),
  );

  return { bottomEndMs, topStartMs };
}

/**
 * Maintains a stable mapping from logical pipe IDs to fixed pre-allocated track pool slots
 * so moving pipes never jump or flicker between TAKANA_Cubic tracks.
 */
export class PipeSlotAllocator {
  private readonly poolSize: number;
  private readonly slotToPipeId: (number | null)[];

  constructor(poolSize = PIPE_POOL_SIZE) {
    this.poolSize = poolSize;
    this.slotToPipeId = new Array<number | null>(poolSize).fill(null);
  }

  public reset(): void {
    this.slotToPipeId.fill(null);
  }

  public mapPipes(pipes: readonly PipeSnapshot[]): TakanaPipeSlotPayload[] {
    const activeById = new Map<number, PipeSnapshot>();
    for (const pipe of pipes) {
      activeById.set(pipe.id, pipe);
    }

    // Release slots whose pipes have despawned
    for (let i = 0; i < this.poolSize; i++) {
      const assignedId = this.slotToPipeId[i];
      if (assignedId !== null && !activeById.has(assignedId)) {
        this.slotToPipeId[i] = null;
      }
    }

    // Assign newly spawned pipes to free slots
    for (const pipe of pipes) {
      if (this.slotToPipeId.includes(pipe.id)) {
        continue;
      }
      const freeIndex = this.slotToPipeId.indexOf(null);
      if (freeIndex !== -1) {
        this.slotToPipeId[freeIndex] = pipe.id;
      }
    }

    return this.slotToPipeId.map((pipeId) => {
      if (pipeId === null) {
        return {
          active: false,
          x: PIPE_PARK_X,
          bottomEndMs: 160,
          topStartMs: 360,
        };
      }

      const pipe = activeById.get(pipeId)!;
      const { bottomEndMs, topStartMs } = mapPipeGapToTimes(pipe.gapBottom, pipe.gapTop);
      return {
        active: true,
        x: Math.round(pipe.x * 1000) / 1000,
        bottomEndMs,
        topStartMs,
      };
    });
  }
}

export function buildInitPayload(
  initialFrame: GameFrameSnapshot,
  pipeWidth: number,
): TakanaInitPayload {
  return {
    birdX: initialFrame.bird.x,
    birdWidth: initialFrame.bird.width,
    birdMs: worldYToTimeMs(initialFrame.bird.y),
    pipeWidth,
    pipePoolSize: PIPE_POOL_SIZE,
    pipeParkX: PIPE_PARK_X,
    trackStartMs: TRACK_TIME_START_MS,
    trackEndMs: TRACK_TIME_END_MS,
    pipeBottomStartMs: PIPE_BOTTOM_START_MS,
    pipeTopEndMs: PIPE_TOP_END_MS,
    scoreDraftBaseMs: SCORE_DRAFT_BASE_MS,
  };
}

export function buildFramePayload(
  frame: GameFrameSnapshot,
  allocator: PipeSlotAllocator,
): TakanaFramePayload {
  return {
    birdMs: worldYToTimeMs(frame.bird.y),
    score: frame.score,
    pipes: allocator.mapPipes(frame.pipes),
  };
}
