import { useCallback, useEffect, useRef, useState } from "react";
import { WebAudioSfx } from "./audio/sfx";
import { RemoteBridgeClient } from "./bridge/client";
import { GameLoopController } from "./core/loopController";
import { DIFFICULTY_PRESETS } from "./core/presets";
import type { RenderMetrics, RendererPreflightResult } from "./core/renderer";
import type { DifficultyPreset, GameFrameSnapshot } from "./core/types";
import { TakanaBridgeRenderer } from "./renderer/takanaRenderer";
import { ControlStage } from "./ui/ControlStage";
import { PreflightPanel } from "./ui/PreflightPanel";
import { SettingsBar } from "./ui/SettingsBar";

const STORAGE_KEY = "takana-cubic-flappy-bird:prefs:v1";

interface PersistedPrefs {
  port: number;
  difficulty: DifficultyPreset;
  targetRenderFps: number;
  muted: boolean;
  bestScore: number;
}

function loadPrefs(): PersistedPrefs {
  const defaults: PersistedPrefs = {
    port: 53100,
    difficulty: "normal",
    targetRenderFps: 30,
    muted: false,
    bestScore: 0,
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedPrefs>;
    return {
      port:
        typeof parsed.port === "number" && parsed.port >= 1024 && parsed.port <= 65535
          ? parsed.port
          : defaults.port,
      difficulty:
        parsed.difficulty === "relaxed" ||
        parsed.difficulty === "normal" ||
        parsed.difficulty === "hard"
          ? parsed.difficulty
          : defaults.difficulty,
      targetRenderFps:
        typeof parsed.targetRenderFps === "number" && parsed.targetRenderFps >= 0
          ? parsed.targetRenderFps
          : defaults.targetRenderFps,
      muted: typeof parsed.muted === "boolean" ? parsed.muted : defaults.muted,
      bestScore:
        typeof parsed.bestScore === "number" && parsed.bestScore >= 0
          ? Math.floor(parsed.bestScore)
          : defaults.bestScore,
    };
  } catch {
    return defaults;
  }
}

function savePrefs(prefs: PersistedPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function App() {
  const initialPrefs = useRef<PersistedPrefs>(loadPrefs()).current;

  const [port, setPort] = useState(initialPrefs.port);
  const [difficulty, setDifficulty] = useState<DifficultyPreset>(initialPrefs.difficulty);
  const [targetRenderFps, setTargetRenderFps] = useState(initialPrefs.targetRenderFps);
  const [muted, setMuted] = useState(initialPrefs.muted);

  const [preflight, setPreflight] = useState<RendererPreflightResult | null>(null);
  const [checkingPreflight, setCheckingPreflight] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [driftWarning, setDriftWarning] = useState<string | null>(null);
  const [flapPulseSeq, setFlapPulseSeq] = useState(0);
  const [metrics, setMetrics] = useState<RenderMetrics>({
    renderFps: 0,
    lastLatencyMs: 0,
    avgLatencyMs: 0,
    framesRendered: 0,
  });

  const clientRef = useRef<RemoteBridgeClient | null>(null);
  const rendererRef = useRef<TakanaBridgeRenderer | null>(null);
  const sfxRef = useRef<WebAudioSfx | null>(null);
  const controllerRef = useRef<GameLoopController | null>(null);

  if (!clientRef.current) {
    clientRef.current = new RemoteBridgeClient(initialPrefs.port);
  }
  if (!rendererRef.current) {
    rendererRef.current = new TakanaBridgeRenderer(
      clientRef.current,
      DIFFICULTY_PRESETS[initialPrefs.difficulty].pipeWidth,
    );
  }
  if (!sfxRef.current) {
    sfxRef.current = new WebAudioSfx(initialPrefs.muted);
  }

  const [snapshot, setSnapshot] = useState<GameFrameSnapshot>(() => ({
    phase: "idle",
    bird: {
      x: DIFFICULTY_PRESETS[initialPrefs.difficulty].birdX,
      y: DIFFICULTY_PRESETS[initialPrefs.difficulty].initialBirdY,
      velocityY: 0,
      width: DIFFICULTY_PRESETS[initialPrefs.difficulty].birdWidth,
      height: DIFFICULTY_PRESETS[initialPrefs.difficulty].birdHeight,
    },
    pipes: [],
    score: 0,
    bestScore: initialPrefs.bestScore,
    elapsedSec: 0,
  }));

  if (!controllerRef.current) {
    controllerRef.current = new GameLoopController(
      DIFFICULTY_PRESETS[initialPrefs.difficulty],
      rendererRef.current,
      {
        onSnapshot: (next) => setSnapshot(next),
        onMetrics: (next) => setMetrics(next),
        onEvent: (event) => {
          if (event.type === "flap") {
            sfxRef.current?.playFlap();
            setFlapPulseSeq((n) => n + 1);
          } else if (event.type === "score") {
            sfxRef.current?.playScore();
          } else if (event.type === "gameover") {
            sfxRef.current?.playGameOver();
          }
        },
        onChartTimeDrift: (actualMs) => {
          setDriftWarning(
            `检测到编辑器时间偏移至 ${actualMs}ms 并已自动归零，请确认 TAKANA_Cubic 音乐处于暂停状态！`,
          );
        },
        onFatalError: (message) => {
          setErrorMessage(`渲染通信中断：${message}`);
        },
      },
      initialPrefs.bestScore,
    );
    controllerRef.current.setTargetRenderFps(initialPrefs.targetRenderFps);
  }

  useEffect(() => {
    savePrefs({
      port,
      difficulty,
      targetRenderFps,
      muted,
      bestScore: snapshot.bestScore,
    });
  }, [port, difficulty, targetRenderFps, muted, snapshot.bestScore]);

  useEffect(() => {
    const controller = controllerRef.current;
    return () => {
      controller?.dispose();
    };
  }, []);

  const refreshPreflight = useCallback(async () => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    setCheckingPreflight(true);
    try {
      const result = await renderer.checkPreflight();
      setPreflight(result);
    } finally {
      setCheckingPreflight(false);
    }
  }, []);

  // Poll preflight only while idle so gameplay traffic stays clean
  useEffect(() => {
    if (snapshot.phase !== "idle") {
      return;
    }

    void refreshPreflight();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshPreflight();
      }
    }, 2500);

    return () => {
      window.clearInterval(timer);
    };
  }, [snapshot.phase, port, refreshPreflight]);

  const handlePortChange = useCallback((nextPort: number) => {
    setPort(nextPort);
    clientRef.current?.setPort(nextPort);
    setErrorMessage(null);
  }, []);

  const handleDifficultyChange = useCallback((nextDifficulty: DifficultyPreset) => {
    setDifficulty(nextDifficulty);
    controllerRef.current?.setConfig(DIFFICULTY_PRESETS[nextDifficulty]);
  }, []);

  const handleTargetRenderFpsChange = useCallback((nextFps: number) => {
    setTargetRenderFps(nextFps);
    controllerRef.current?.setTargetRenderFps(nextFps);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      sfxRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleStart = useCallback(async () => {
    const controller = controllerRef.current;
    if (!controller || busy) return;
    sfxRef.current?.unlock();
    setBusy(true);
    setErrorMessage(null);
    setDriftWarning(null);
    try {
      await controller.start();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
      await refreshPreflight();
    } finally {
      setBusy(false);
    }
  }, [busy, refreshPreflight]);

  const handleFlap = useCallback(() => {
    sfxRef.current?.unlock();
    controllerRef.current?.flap();
  }, []);

  const handleRestart = useCallback(async () => {
    const controller = controllerRef.current;
    if (!controller || busy) return;
    sfxRef.current?.unlock();
    setBusy(true);
    setErrorMessage(null);
    setDriftWarning(null);
    try {
      await controller.restart();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
    } finally {
      setBusy(false);
    }
  }, [busy]);

  const handleAbortAndClean = useCallback(async () => {
    const controller = controllerRef.current;
    if (!controller || busy) return;
    setBusy(true);
    setErrorMessage(null);
    setDriftWarning(null);
    try {
      await controller.abortAndClean();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(`清理谱面失败：${msg}`);
    } finally {
      setBusy(false);
      await refreshPreflight();
    }
  }, [busy, refreshPreflight]);

  // Global keyboard bindings: Space/W/ArrowUp -> flap, R -> restart after gameover
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingField =
        target?.tagName === "INPUT" ||
        target?.tagName === "SELECT" ||
        target?.tagName === "TEXTAREA";
      if (isEditingField) {
        return;
      }

      const isFlapKey = e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW";
      if (isFlapKey && (snapshot.phase === "ready" || snapshot.phase === "playing")) {
        e.preventDefault();
        if (!e.repeat) {
          handleFlap();
        }
        return;
      }

      if (e.code === "KeyR" && snapshot.phase === "gameover" && !busy) {
        e.preventDefault();
        void handleRestart();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [snapshot.phase, busy, handleFlap, handleRestart]);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-block">
          <h1>
            TAKANA<sup>3</sup> <span className="brand-x">×</span> Flappy Bird
          </h1>
          <span className="brand-tag">RemoteBridge 渲染控制台</span>
        </div>
        <div className="connection-pill">
          <span
            className={`dot ${
              preflight?.ok
                ? "dot-ok"
                : preflight?.bridgeReachable
                  ? "dot-warn"
                  : "dot-fail"
            }`}
          />
          <span>
            {preflight === null
              ? "检测连接中..."
              : preflight.ok
                ? "已就绪"
                : preflight.bridgeReachable
                  ? preflight.hasLevel
                    ? "谱面非空"
                    : "未加载关卡"
                  : "未连接编辑器"}
          </span>
        </div>
      </header>

      <SettingsBar
        port={port}
        difficulty={difficulty}
        targetRenderFps={targetRenderFps}
        muted={muted}
        phase={snapshot.phase}
        metrics={metrics}
        onPortChange={handlePortChange}
        onDifficultyChange={handleDifficultyChange}
        onTargetRenderFpsChange={handleTargetRenderFpsChange}
        onToggleMute={handleToggleMute}
      />

      <ControlStage
        snapshot={snapshot}
        preflight={preflight}
        busy={busy}
        flapPulseSeq={flapPulseSeq}
        errorMessage={errorMessage}
        driftWarning={driftWarning}
        onStart={() => void handleStart()}
        onFlap={handleFlap}
        onRestart={() => void handleRestart()}
        onAbortAndClean={() => void handleAbortAndClean()}
      />

      <PreflightPanel
        preflight={preflight}
        checking={checkingPreflight}
        phase={snapshot.phase}
        onRefresh={() => void refreshPreflight()}
      />
    </div>
  );
}
