import { useState, type FormEvent } from "react";
import { DIFFICULTY_LABELS } from "../core/presets";
import type { RenderMetrics } from "../core/renderer";
import type { DifficultyPreset, GamePhase } from "../core/types";

interface SettingsBarProps {
  readonly port: number;
  readonly difficulty: DifficultyPreset;
  readonly targetRenderFps: number;
  readonly muted: boolean;
  readonly phase: GamePhase;
  readonly metrics: RenderMetrics;
  readonly onPortChange: (port: number) => void;
  readonly onDifficultyChange: (difficulty: DifficultyPreset) => void;
  readonly onTargetRenderFpsChange: (fps: number) => void;
  readonly onToggleMute: () => void;
}

const FPS_OPTIONS = [
  { label: "15 FPS", value: 15 },
  { label: "30 FPS", value: 30 },
  { label: "60 FPS", value: 60 },
  { label: "无限制", value: 0 },
] as const;

export function SettingsBar({
  port,
  difficulty,
  targetRenderFps,
  muted,
  phase,
  metrics,
  onPortChange,
  onDifficultyChange,
  onTargetRenderFpsChange,
  onToggleMute,
}: SettingsBarProps) {
  const [portDraft, setPortDraft] = useState(String(port));
  const isLocked = phase !== "idle";

  const commitPort = () => {
    const parsed = Number.parseInt(portDraft.trim(), 10);
    if (Number.isInteger(parsed) && parsed >= 1024 && parsed <= 65535) {
      onPortChange(parsed);
      setPortDraft(String(parsed));
    } else {
      setPortDraft(String(port));
    }
  };

  const handlePortSubmit = (e: FormEvent) => {
    e.preventDefault();
    commitPort();
  };

  return (
    <section className="settings-bar" aria-label="控制设置">
      <form className="setting-group" onSubmit={handlePortSubmit}>
        <label className="setting-label" htmlFor="bridge-port-input">
          RemoteBridge 端口
        </label>
        <div className="port-input-wrap">
          <span className="port-prefix">127.0.0.1:</span>
          <input
            id="bridge-port-input"
            className="port-input"
            type="number"
            min={1024}
            max={65535}
            disabled={isLocked}
            value={portDraft}
            onChange={(e) => setPortDraft(e.target.value)}
            onBlur={commitPort}
          />
        </div>
      </form>

      <div className="setting-group">
        <label className="setting-label" htmlFor="difficulty-select">
          难度
        </label>
        <select
          id="difficulty-select"
          className="setting-select"
          disabled={isLocked}
          value={difficulty}
          onChange={(e) => onDifficultyChange(e.target.value as DifficultyPreset)}
        >
          {(Object.keys(DIFFICULTY_LABELS) as DifficultyPreset[]).map((key) => (
            <option key={key} value={key}>
              {DIFFICULTY_LABELS[key]}
            </option>
          ))}
        </select>
      </div>

      <div className="setting-group">
        <label className="setting-label" htmlFor="fps-select">
          推送帧率上限
        </label>
        <select
          id="fps-select"
          className="setting-select"
          value={targetRenderFps}
          onChange={(e) => onTargetRenderFpsChange(Number(e.target.value))}
        >
          {FPS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <button
        type="button"
        className={`btn-chip ${muted ? "is-muted" : ""}`}
        onClick={onToggleMute}
        title="切换网页端合成音效"
      >
        {muted ? "音效：关" : "音效：开"}
      </button>

      <div className="telemetry-pills">
        <span className="telemetry-pill">
          <span className="telemetry-key">Render</span>
          <strong>{metrics.renderFps}</strong>
          <span className="telemetry-unit">fps</span>
        </span>
        <span className="telemetry-pill">
          <span className="telemetry-key">RTT</span>
          <strong>{metrics.avgLatencyMs > 0 ? metrics.avgLatencyMs.toFixed(1) : "--"}</strong>
          <span className="telemetry-unit">ms</span>
        </span>
      </div>
    </section>
  );
}
