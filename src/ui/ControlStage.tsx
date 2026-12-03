import type { RendererPreflightResult } from "../core/renderer";
import type { GameFrameSnapshot } from "../core/types";

interface ControlStageProps {
  readonly snapshot: GameFrameSnapshot;
  readonly preflight: RendererPreflightResult | null;
  readonly busy: boolean;
  readonly flapPulseSeq: number;
  readonly errorMessage: string | null;
  readonly driftWarning: string | null;
  readonly onStart: () => void;
  readonly onFlap: () => void;
  readonly onRestart: () => void;
  readonly onAbortAndClean: () => void;
}

const PHASE_META: Record<GameFrameSnapshot["phase"], { label: string; tone: string }> = {
  idle: { label: "待机 IDLE", tone: "tone-idle" },
  ready: { label: "就绪 READY", tone: "tone-ready" },
  playing: { label: "进行中 PLAYING", tone: "tone-playing" },
  gameover: { label: "结束 GAME OVER", tone: "tone-over" },
};

export function ControlStage({
  snapshot,
  preflight,
  busy,
  flapPulseSeq,
  errorMessage,
  driftWarning,
  onStart,
  onFlap,
  onRestart,
  onAbortAndClean,
}: ControlStageProps) {
  const { phase, score, bestScore, gameOverReason } = snapshot;
  const meta = PHASE_META[phase];
  const canStart = !busy && Boolean(preflight?.ok);
  const isFlappable = phase === "ready" || phase === "playing";

  const handlePadPointerDown = () => {
    if (isFlappable && !busy) {
      onFlap();
    }
  };

  return (
    <main className="control-stage">
      <div className="stage-hud">
        <span className={`phase-badge ${meta.tone}`}>{meta.label}</span>
        <div className="score-strip">
          <div className="score-block">
            <span className="score-label">SCORE</span>
            <span className="score-value">{score}</span>
          </div>
          <div className="score-divider" />
          <div className="score-block">
            <span className="score-label">BEST</span>
            <span className="score-value is-best">{bestScore}</span>
          </div>
        </div>
      </div>

      {errorMessage ? (
        <div className="alert-banner alert-error" role="alert">
          {errorMessage}
        </div>
      ) : null}

      {driftWarning ? (
        <div className="alert-banner alert-warn" role="status">
          {driftWarning}
        </div>
      ) : null}

      {phase === "idle" ? (
        <div className="stage-idle-box">
          <p className="stage-headline">将 TAKANA_Cubic 谱面编辑器作为游戏显示屏</p>
          <p className="stage-subtext">
            本页面仅负责核心循环与输入控制，画面实时渲染在 TAKANA_Cubic 舞台中。
          </p>
          {preflight && !preflight.ok && preflight.reason ? (
            <p className="refusal-reason">{preflight.reason}</p>
          ) : null}
          <button
            type="button"
            className="btn-primary btn-large"
            disabled={!canStart}
            onClick={onStart}
          >
            {busy ? "正在初始化场景..." : "开始游戏"}
          </button>
        </div>
      ) : null}

      {isFlappable ? (
        <div className="stage-active-box">
          <button
            key={flapPulseSeq > 0 ? `pad-${flapPulseSeq % 2}` : "pad-init"}
            type="button"
            className={`flap-pad ${phase === "ready" ? "is-ready" : "is-playing"} ${
              flapPulseSeq > 0 ? "is-pulsing" : ""
            }`}
            onPointerDown={handlePadPointerDown}
          >
            <span className="flap-pad-title">
              {phase === "ready" ? "按空格 / 点击此处起飞" : "FLAP · 拍翅"}
            </span>
            <span className="flap-pad-hint">
              支持快捷键 <kbd>Space</kbd> / <kbd>W</kbd> / <kbd>↑</kbd> · 请注视 TAKANA_Cubic 窗口
            </span>
          </button>

          <div className="stage-secondary-actions">
            <button
              type="button"
              className="btn-danger-ghost"
              disabled={busy}
              onClick={onAbortAndClean}
            >
              {busy ? "清理中..." : "中止并清空谱面"}
            </button>
          </div>
        </div>
      ) : null}

      {phase === "gameover" ? (
        <div className="stage-gameover-box">
          <p className="gameover-title">GAME OVER</p>
          <p className="gameover-detail">
            {gameOverReason === "ground" ? "坠落至判定线" : "撞上柱子"} · 本局通过{" "}
            <strong>{score}</strong> 根柱子
          </p>
          <div className="gameover-actions">
            <button
              type="button"
              className="btn-primary btn-large"
              disabled={busy}
              onClick={onRestart}
            >
              {busy ? "正在清理并重开..." : "清空并重开 (R)"}
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={busy}
              onClick={onAbortAndClean}
            >
              清空并退出
            </button>
          </div>
        </div>
      ) : null}
    </main>
  );
}
