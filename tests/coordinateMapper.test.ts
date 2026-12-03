import { describe, expect, it } from "vitest";
import {
  CAMERA_TOP_WORLD_Y,
  PIPE_BOTTOM_START_MS,
  PIPE_MIN_BOTTOM_END_MS,
  PIPE_MIN_GAP_MS,
  PIPE_PARK_X,
  PIPE_POOL_SIZE,
  PIPE_TOP_END_MS,
  PipeSlotAllocator,
  SPEED_RATE_AT_7,
  VISIBLE_TOP_TIME_MS,
  mapPipeGapToTimes,
  worldYToTimeMs,
} from "../src/renderer/coordinateMapper";
import type { PipeSnapshot } from "../src/core/types";

describe("coordinateMapper (Speed 7.0)", () => {
  it("matches TAKANA_Cubic Speed 7.0 SpeedRate and visible height window", () => {
    expect(SPEED_RATE_AT_7).toBeCloseTo(9.04672, 4);
    expect(VISIBLE_TOP_TIME_MS).toBe(Math.round((CAMERA_TOP_WORLD_Y / SPEED_RATE_AT_7) * 1000));
    expect(VISIBLE_TOP_TIME_MS).toBeGreaterThan(550);
    expect(VISIBLE_TOP_TIME_MS).toBeLessThan(570);
    expect(PIPE_BOTTOM_START_MS).toBe(1);
    expect(PIPE_TOP_END_MS).toBeGreaterThan(VISIBLE_TOP_TIME_MS * 2);
  });

  it("clamps worldYToTimeMs to >= 1ms so notes stay visible at chartTime = 0", () => {
    expect(worldYToTimeMs(0)).toBe(1);
    expect(worldYToTimeMs(-1)).toBe(1);
    expect(worldYToTimeMs(CAMERA_TOP_WORLD_Y)).toBe(VISIBLE_TOP_TIME_MS);
  });

  it("preserves safe gap invariants when mapping pipe gaps to hold times", () => {
    const normal = mapPipeGapToTimes(1.5, 3.05);
    expect(normal.bottomEndMs).toBeGreaterThanOrEqual(PIPE_MIN_BOTTOM_END_MS);
    expect(normal.topStartMs - normal.bottomEndMs).toBeGreaterThanOrEqual(PIPE_MIN_GAP_MS);
    expect(normal.topStartMs).toBeLessThan(PIPE_TOP_END_MS);

    const degenerate = mapPipeGapToTimes(-5, 0.01);
    expect(degenerate.bottomEndMs).toBe(PIPE_MIN_BOTTOM_END_MS);
    expect(degenerate.topStartMs - degenerate.bottomEndMs).toBeGreaterThanOrEqual(PIPE_MIN_GAP_MS);
  });

  it("keeps pipe slot assignments stable and parks unused slots offscreen", () => {
    const allocator = new PipeSlotAllocator(PIPE_POOL_SIZE);
    const pipe1: PipeSnapshot = {
      id: 1,
      x: 4.0,
      width: 0.85,
      gapBottom: 1.5,
      gapTop: 3.05,
      passed: false,
    };
    const pipe2: PipeSnapshot = {
      id: 2,
      x: 7.4,
      width: 0.85,
      gapBottom: 2.0,
      gapTop: 3.55,
      passed: false,
    };

    const first = allocator.mapPipes([pipe1, pipe2]);
    expect(first).toHaveLength(PIPE_POOL_SIZE);
    expect(first[0].active).toBe(true);
    expect(first[0].x).toBe(4.0);
    expect(first[1].active).toBe(true);
    expect(first[1].x).toBe(7.4);
    expect(first[2].active).toBe(false);
    expect(first[2].x).toBe(PIPE_PARK_X);

    // Despawn pipe1, add pipe3 -> pipe2 MUST stay in slot 1, pipe3 reuses slot 0
    const pipe3: PipeSnapshot = {
      id: 3,
      x: 5.5,
      width: 0.85,
      gapBottom: 1.2,
      gapTop: 2.75,
      passed: false,
    };
    const second = allocator.mapPipes([{ ...pipe2, x: 3.2 }, pipe3]);
    expect(second[1].active).toBe(true);
    expect(second[1].x).toBe(3.2);
    expect(second[0].active).toBe(true);
    expect(second[0].x).toBe(5.5);
  });
});
