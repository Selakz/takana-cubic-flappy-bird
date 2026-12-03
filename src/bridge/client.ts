import type {
  I18NStringPayload,
  RemoteExecuteRequest,
  RemoteExecuteResponse,
  RemoteHealthResponse,
  RemoteLevelResponse,
  RemoteResetResponse,
} from "./types";

export class RemoteBridgeError extends Error {
  public readonly statusCode: number;
  public readonly stage?: string;

  constructor(message: string, statusCode: number, stage?: string) {
    super(message);
    this.name = "RemoteBridgeError";
    this.statusCode = statusCode;
    this.stage = stage;
  }
}

export function pickI18nText(value: I18NStringPayload | null | undefined, fallback = "Untitled"): string {
  if (!value) {
    return fallback;
  }
  return value.zh_Hans || value["zh-Hans"] || value.en || value.ja || value.zh_Hant || fallback;
}

export class RemoteBridgeClient {
  private port: number;

  constructor(port = 53100) {
    this.port = port;
  }

  public getPort(): number {
    return this.port;
  }

  public setPort(port: number): void {
    this.port = port;
  }

  public async getHealth(): Promise<RemoteHealthResponse> {
    return this.requestJson<RemoteHealthResponse>("/health", { method: "GET" });
  }

  public async getLevel(): Promise<RemoteLevelResponse> {
    return this.requestJson<RemoteLevelResponse>("/level", { method: "GET" });
  }

  public async resetSession(): Promise<RemoteResetResponse> {
    return this.requestJson<RemoteResetResponse>("/reset", { method: "POST" });
  }

  public async executeJs<T = unknown>(
    code: string,
    timeoutMs = 5000,
  ): Promise<{ response: RemoteExecuteResponse<T>; latencyMs: number }> {
    const start = performance.now();
    const payload: RemoteExecuteRequest = {
      code,
      language: "js",
      timeoutMs,
    };

    const response = await this.requestJson<RemoteExecuteResponse<T>>("/execute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const latencyMs = performance.now() - start;

    if (!response.success) {
      throw new RemoteBridgeError(
        response.error ?? `Script execution failed at stage "${response.stage}".`,
        200,
        response.stage,
      );
    }

    return { response, latencyMs };
  }

  private buildUrl(endpoint: string): string {
    return `/bridge/${this.port}${endpoint}`;
  }

  private async requestJson<T>(endpoint: string, init: RequestInit): Promise<T> {
    let res: Response;
    try {
      res = await fetch(this.buildUrl(endpoint), {
        ...init,
        cache: "no-store",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new RemoteBridgeError(`无法连接到本地代理服务：${msg}`, 0, "network_error");
    }

    const rawText = await res.text();
    let parsed: unknown = null;
    if (rawText) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = null;
      }
    }

    if (!res.ok) {
      const obj = parsed as { error?: string; stage?: string } | null;
      const fallbackMessage =
        res.status === 502
          ? `无法连接到 TAKANA_Cubic RemoteBridge (127.0.0.1:${this.port})，请确认编辑器已开启远程服务且端口一致。`
          : `HTTP ${res.status} 请求失败`;
      throw new RemoteBridgeError(obj?.error ?? fallbackMessage, res.status, obj?.stage);
    }

    return parsed as T;
  }
}
