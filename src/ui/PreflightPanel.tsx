import type { RendererPreflightResult } from "../core/renderer";
import type { GamePhase } from "../core/types";

interface PreflightPanelProps {
  readonly preflight: RendererPreflightResult | null;
  readonly checking: boolean;
  readonly phase: GamePhase;
  readonly onRefresh: () => void;
}

function StatusDot({ ok, unknown }: { readonly ok: boolean; readonly unknown?: boolean }) {
  const cls = unknown ? "dot dot-pending" : ok ? "dot dot-ok" : "dot dot-fail";
  return <span className={cls} aria-hidden="true" />;
}

export function PreflightPanel({
  preflight,
  checking,
  phase,
  onRefresh,
}: PreflightPanelProps) {
  const unknown = preflight === null;

  return (
    <section className="preflight-grid" aria-label="启动前校验与隐式约定">
      <div className="panel-card">
        <div className="panel-card-header">
          <h2>实时状态校验</h2>
          <button
            type="button"
            className="btn-link"
            disabled={checking || phase !== "idle"}
            onClick={onRefresh}
          >
            {checking ? "检测中..." : "刷新检测"}
          </button>
        </div>

        <ul className="check-list">
          <li>
            <StatusDot ok={Boolean(preflight?.bridgeReachable)} unknown={unknown} />
            <span>
              RemoteBridge 服务连通
              {preflight?.appVersion ? (
                <em className="meta-note"> (v{preflight.appVersion})</em>
              ) : null}
            </span>
          </li>
          <li>
            <StatusDot ok={Boolean(preflight?.hasLevel)} unknown={unknown} />
            <span>
              编辑器已加载关卡
              {preflight?.levelTitle ? (
                <em className="meta-note"> · {preflight.levelTitle}</em>
              ) : null}
            </span>
          </li>
          <li>
            <StatusDot ok={Boolean(preflight?.isChartEmpty)} unknown={unknown} />
            <span>
              当前关卡为空谱面
              {preflight?.hasLevel && preflight.trackCount !== undefined ? (
                <em className="meta-note">
                  {" "}
                  ({preflight.trackCount} 轨道 / {preflight.noteCount} Note)
                </em>
              ) : null}
            </span>
          </li>
        </ul>
      </div>

      <div className="panel-card">
        <div className="panel-card-header">
          <h2>编辑器隐式约定</h2>
          <span className="badge-subtle">需手动确认</span>
        </div>

        <ul className="convention-list">
          <li>
            音乐保持<strong>暂停在 0.000s</strong>（开局自动归零时间）
          </li>
          <li>
            编辑器流速设为<strong> 7.0</strong>（空隙与高度以此换算）
          </li>
          <li>
            保持默认相机视角，游玩期间请勿在编辑器中手动编辑或撤销
          </li>
        </ul>
      </div>
    </section>
  );
}
