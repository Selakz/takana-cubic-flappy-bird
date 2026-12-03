export interface I18NStringPayload {
  readonly en?: string;
  readonly zh_Hans?: string;
  readonly zh_Hant?: string;
  readonly ja?: string;
  readonly [key: string]: string | undefined;
}

export interface RemoteHealthResponse {
  readonly ok: boolean;
  readonly appVersion: string;
  readonly apiVersion: string | null;
  readonly hasLevel: boolean;
  readonly tscAvailable: boolean;
}

export interface RemoteDifficultyInfoPayload {
  readonly levelDisplay: string;
  readonly charter: I18NStringPayload;
  readonly isCustom: boolean;
  readonly name: string;
}

export interface RemoteSongInfoPayload {
  readonly id: string;
  readonly packId: string;
  readonly title: I18NStringPayload;
  readonly composer: I18NStringPayload;
  readonly illustrator: I18NStringPayload;
  readonly bpmDisplay: string;
  readonly description: I18NStringPayload;
  readonly difficultyInfo: RemoteDifficultyInfoPayload | null;
}

export interface RemoteLevelPayload {
  readonly levelPath: string;
  readonly difficulty: number;
  readonly openedAt: string;
  readonly openedAtUnixMs: number;
  readonly revision: number;
  readonly audioLengthMilli: number;
  readonly chartTimeMilli: number;
  readonly songInfo: RemoteSongInfoPayload;
}

export interface RemoteLevelResponse {
  readonly hasLevel: boolean;
  readonly appVersion: string;
  readonly apiVersion: string | null;
  readonly level: RemoteLevelPayload | null;
}

export interface RemoteExecuteRequest {
  readonly code: string;
  readonly language?: "ts" | "js";
  readonly timeoutMs?: number;
  readonly expectedRevision?: number;
}

export interface RemoteLogEntry {
  readonly level: string;
  readonly message: string;
}

export interface RemoteExecuteResponse<T = unknown> {
  readonly success: boolean;
  readonly stage: string;
  readonly result?: T;
  readonly hasResult: boolean;
  readonly committed: boolean;
  readonly autoCommitted: boolean;
  readonly revision: number | null;
  readonly logs: readonly RemoteLogEntry[];
  readonly error: string | null;
  readonly stack: string | null;
}

export interface RemoteResetResponse {
  readonly ok: boolean;
  readonly hasLevel: boolean;
}
