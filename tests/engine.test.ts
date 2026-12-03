import { describe, expect, it } from "vitest";
import { FlappyBirdEngine } from "../src/core/engine";
import { DIFFICULTY_PRESETS } from "../src/core/presets";
import type { GameEvent } from "../src/core/types";

describe("FlappyBirdEngine", () => {
  it("transitions idle -> ready -> playing -> gameover on ground hit", () => {
    const events: GameEvent[] = [];
    const engine = new FlappyBirdEngine(DIFFICULTY_PRESETS.normal, {
      rng: () => 0.5,
    });
    engine.subscribe((e) => events.push(e));

    expect(engine.getPhase()).toBe("idle");
    expect(engine.flap()).toBe(false);

    const ready = engine.startReady();
    expect(ready.phase).toBe("ready");
    expect(ready.score).toBe(0);
    expect(ready.pipes).toHaveLength(0);

    // Ready state gently bobs without spawning pipes
    const bobbed = engine.step(0.05);
    expect(bobbed.phase).toBe("ready");
    expect(bobbed.pipes).toHaveLength(0);

    // First flap enters playing and spawns initial pipe
    expect(engine.flap()).toBe(true);
    expect(engine.getPhase()).toBe("playing");
    expect(engine.getSnapshot().pipes.length).toBe(1);
    expect(events[0]).toEqual({ type: "flap" });

    // Let gravity pull bird to the ground
    for (let i = 0; i < 120 && engine.getPhase() === "playing"; i++) {
      engine.step(0.03);
    }

    const endSnap = engine.getSnapshot();
    expect(endSnap.phase).toBe("gameover");
    expect(endSnap.gameOverReason).toBe("ground");
    expect(events.some((e) => e.type === "gameover" && e.reason === "ground")).toBe(true);
  });

  it("clamps bird at ceiling instead of dying", () => {
    const engine = new FlappyBirdEngine(DIFFICULTY_PRESETS.normal, {
      rng: () => 0.5,
    });
    engine.startReady();
    engine.flap();

    for (let i = 0; i < 30; i++) {
      engine.flap();
      engine.step(0.03);
    }

    const snap = engine.getSnapshot();
    expect(snap.phase).toBe("playing");
    expect(snap.bird.y).toBeLessThanOrEqual(
      DIFFICULTY_PRESETS.normal.world.maxY - DIFFICULTY_PRESETS.normal.birdHeight / 2 + 1e-6,
    );
  });

  it("awards score when bird safely passes through a pipe gap", () => {
    const events: GameEvent[] = [];
    // rng = 0.5 places gap center right in the middle (~2.5325)
    const engine = new FlappyBirdEngine(DIFFICULTY_PRESETS.relaxed, {
      rng: () => 0.5,
    });
    engine.subscribe((e) => events.push(e));

    engine.startReady();
    engine.flap();

    // Keep flapping whenever bird falls below gap center (~2.53)
    for (let i = 0; i < 300; i++) {
      const snap = engine.getSnapshot();
      if (snap.phase !== "playing") break;
      if (snap.bird.y < 2.45) {
        engine.flap();
      }
      engine.step(0.02);
      if (engine.getSnapshot().score >= 1) {
        break;
      }
    }

    const finalSnap = engine.getSnapshot();
    expect(finalSnap.phase).toBe("playing");
    expect(finalSnap.score).toBeGreaterThanOrEqual(1);
    expect(finalSnap.bestScore).toBeGreaterThanOrEqual(1);
    expect(events.some((e) => e.type === "score" && e.score === 1)).toBe(true);
  });

  it("detects collision with a pipe pillar", () => {
    // rng = 0.0 puts gap low; keeping bird high guarantees collision with upper pillar
    const engine = new FlappyBirdEngine(DIFFICULTY_PRESETS.normal, {
      rng: () => 0.0,
    });
    engine.startReady();
    engine.flap();

    for (let i = 0; i < 300 && engine.getPhase() === "playing"; i++) {
      if (engine.getSnapshot().bird.y < 4.4) {
        engine.flap();
      }
      engine.step(0.02);
    }

    const snap = engine.getSnapshot();
    expect(snap.phase).toBe("gameover");
    expect(snap.gameOverReason).toBe("pipe");
  });
});
