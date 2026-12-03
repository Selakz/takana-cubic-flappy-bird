import { RemoteBridgeClient, RemoteBridgeError, pickI18nText } from "../bridge/client";
import type {
  IGameRenderer,
  RendererPreflightResult,
  RenderFrameResult,
} from "../core/renderer";
import type { GameFrameSnapshot } from "../core/types";
import {
  PIPE_POOL_SIZE,
  PipeSlotAllocator,
  buildFramePayload,
  buildInitPayload,
} from "./coordinateMapper";
import {
  type FrameScriptResult,
  type PreflightScriptResult,
  buildCleanupScript,
  buildFrameScript,
  buildGameOverScript,
  buildInitScript,
  buildPreflightScript,
} from "./takanaScripts";

export class TakanaBridgeRenderer implements IGameRenderer {
  private readonly client: RemoteBridgeClient;
  private readonly allocator = new PipeSlotAllocator(PIPE_POOL_SIZE);
  private readonly pipeWidth: number;
  private initialized = false;

  constructor(client: RemoteBridgeClient, pipeWidth = 0.85) {
    this.client = client;
    this.pipeWidth = pipeWidth;
  }

  public isInitialized(): boolean {
    return this.initialized;
  }

  public async checkPreflight(): Promise<RendererPreflightResult> {
    let health;
    try {
      health = await this.client.getHealth();
    } catch (err) {
      const reason =
        err instanceof Error
          ? err.message
          : `无法连接到 TAKANA_Cubic RemoteBridge (端口 ${this.client.getPort()})`;
      return {
        ok: false,
        bridgeReachable: false,
        hasLevel: false,
        isChartEmpty: false,
        reason,
      };
    }

    if (!health.ok) {
      return {
        ok: false,
        bridgeReachable: false,
        hasLevel: false,
        isChartEmpty: false,
        reason: "RemoteBridge 健康检查返回未就绪状态。",
      };
    }

    if (!health.hasLevel) {
      return {
        ok: false,
        bridgeReachable: true,
        hasLevel: false,
        isChartEmpty: false,
        appVersion: health.appVersion,
        apiVersion: health.apiVersion ?? undefined,
        reason: "TAKANA_Cubic 当前未加载任何关卡，请先打开一个空白关卡。",
      };
    }

    let levelTitle: string | undefined;
    try {
      const levelRes = await this.client.getLevel();
      if (levelRes.level?.songInfo) {
        levelTitle = pickI18nText(levelRes.level.songInfo.title, levelRes.level.songInfo.id || "未命名关卡");
      }
    } catch {
      // Non-fatal metadata read
    }

    try {
      const { response } = await this.client.executeJs<PreflightScriptResult>(
        buildPreflightScript(),
        3000,
      );
      const result = response.result;
      if (!result) {
        return {
          ok: false,
          bridgeReachable: true,
          hasLevel: true,
          isChartEmpty: false,
          levelTitle,
          appVersion: health.appVersion,
          apiVersion: health.apiVersion ?? undefined,
          reason: "无法读取当前谱面物件数量。",
        };
      }

      const isChartEmpty = result.trackCount === 0 && result.noteCount === 0;
      if (!isChartEmpty) {
        return {
          ok: false,
          bridgeReachable: true,
          hasLevel: true,
          isChartEmpty: false,
          levelTitle,
          trackCount: result.trackCount,
          noteCount: result.noteCount,
          chartTimeMilli: result.chartTimeMilli,
          appVersion: health.appVersion,
          apiVersion: health.apiVersion ?? undefined,
          reason: `当前关卡非空（包含 ${result.trackCount} 条轨道、${result.noteCount} 个 Note），为防止破坏谱面已拒绝启动，请先清空关卡。`,
        };
      }

      return {
        ok: true,
        bridgeReachable: true,
        hasLevel: true,
        isChartEmpty: true,
        levelTitle,
        trackCount: result.trackCount,
        noteCount: result.noteCount,
        chartTimeMilli: result.chartTimeMilli,
        appVersion: health.appVersion,
        apiVersion: health.apiVersion ?? undefined,
      };
    } catch (err) {
      const reason =
        err instanceof RemoteBridgeError
          ? err.message
          : err instanceof Error
            ? err.message
            : "校验当前谱面失败。";
      return {
        ok: false,
        bridgeReachable: true,
        hasLevel: health.hasLevel,
        isChartEmpty: false,
        levelTitle,
        appVersion: health.appVersion,
        apiVersion: health.apiVersion ?? undefined,
        reason,
      };
    }
  }

  public async initialize(initialFrame: GameFrameSnapshot): Promise<void> {
    this.allocator.reset();
    const initPayload = buildInitPayload(initialFrame, this.pipeWidth);
    await this.client.executeJs(buildInitScript(initPayload), 5000);
    this.initialized = true;
  }

  public async renderFrame(frame: GameFrameSnapshot): Promise<RenderFrameResult> {
    if (!this.initialized) {
      throw new Error("TAKANA_Cubic 渲染会话尚未初始化。");
    }

    const payload = buildFramePayload(frame, this.allocator);
    const { response, latencyMs } = await this.client.executeJs<FrameScriptResult>(
      buildFrameScript(payload),
      3000,
    );

    return {
      latencyMs,
      chartTimeDrifted: response.result?.chartTimeDrifted ?? false,
      actualChartTimeMilli: response.result?.actualChartTimeMilli,
    };
  }

  public async onGameOver(frame: GameFrameSnapshot, isNewBest: boolean): Promise<void> {
    if (!this.initialized) {
      return;
    }
    try {
      await this.client.executeJs(
        buildGameOverScript(frame.score, frame.bestScore, isNewBest),
        2000,
      );
    } catch {
      // Non-fatal toast notification
    }
  }

  public async cleanup(): Promise<void> {
    this.allocator.reset();
    const wasInitialized = this.initialized;
    this.initialized = false;
    if (!wasInitialized) {
      return;
    }

    await this.client.executeJs(buildCleanupScript(), 5000);
  }
}
