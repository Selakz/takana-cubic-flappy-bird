import type { TakanaFramePayload, TakanaInitPayload } from "./coordinateMapper";

export interface PreflightScriptResult {
  readonly trackCount: number;
  readonly noteCount: number;
  readonly chartTimeMilli: number;
}

export interface FrameScriptResult {
  readonly ok: boolean;
  readonly chartTimeDrifted: boolean;
  readonly actualChartTimeMilli: number;
}

export function buildPreflightScript(): string {
  return `
const ctx = getT3Context();
return {
  trackCount: ctx.chart.tracks.size,
  noteCount: ctx.chart.notes.size,
  chartTimeMilli: ctx.chartTime.value.milli,
};
`;
}

export function buildInitScript(payload: TakanaInitPayload): string {
  const serialized = JSON.stringify(payload);
  return `
const cfg = ${serialized};
const ctx = getT3Context();

if (ctx.chart.tracks.size > 0 || ctx.chart.notes.size > 0) {
  throw new Error(
    "Current chart is not empty (" +
      ctx.chart.tracks.size +
      " tracks, " +
      ctx.chart.notes.size +
      " notes)."
  );
}

ctx.chartTime.value = new T3Time(0);

const addCustomLayer = (spec) => {
  const beforeIds = new Set(ctx.chart.layersInfo.layers.map((l) => l.id));
  const added = ctx.chart.layersInfo.add(spec);
  if (!added) return undefined;
  const created = ctx.chart.layersInfo.layers.find((l) => !beforeIds.has(l.id));
  return created ? created.id : undefined;
};

const createdLayerIds = [];
const birdLayerId = addCustomLayer({
  name: "FB_Bird",
  color: { r: 1.0, g: 0.85, b: 0.25, a: 0.12 },
  isDecoration: false,
  isSelected: false,
});
if (birdLayerId !== undefined) createdLayerIds.push(birdLayerId);

const pipeLayerId = addCustomLayer({
  name: "FB_Pipes",
  color: { r: 0.14, g: 0.78, b: 0.36, a: 0.35 },
  isDecoration: false,
  isSelected: false,
});
if (pipeLayerId !== undefined) createdLayerIds.push(pipeLayerId);

const makeTrackModel = (x, width) => {
  const tStart = new T3Time(cfg.trackStartMs);
  const tEnd = new T3Time(cfg.trackEndMs);
  const posList = new MoveList();
  posList.set(tStart, new EaseMoveItem(x, Eases.Unmove));
  posList.set(tEnd, new EaseMoveItem(x, Eases.Unmove));
  const widthList = new MoveList();
  widthList.set(tStart, new EaseMoveItem(width, Eases.Unmove));
  widthList.set(tEnd, new EaseMoveItem(width, Eases.Unmove));
  return new TrackModel(tStart, tEnd, new TrackDirectMovement(posList, widthList));
};

const state = {
  cfg,
  createdLayerIds,
  birdTrack: null,
  birdNote: null,
  birdMs: cfg.birdMs,
  pipes: [],
  scoreNotes: [],
  scoreCount: 0,
};

const birdTrackModel = makeTrackModel(cfg.birdX, cfg.birdWidth);
const birdNoteModel = new HitModel(HitType.Slide, new T3Time(cfg.birdMs), false);
const birdAccepted = ctx.chart.addTrack(
  birdTrackModel,
  [birdNoteModel],
  birdLayerId,
  (track) => {
    state.birdTrack = track ?? null;
  },
  (notes) => {
    state.birdNote = notes[0] ?? null;
  },
);

if (!birdAccepted) {
  throw new Error("Failed to add bird track.");
}

for (let i = 0; i < cfg.pipePoolSize; i++) {
  const slot = {
    track: null,
    bottomHold: null,
    topHold: null,
    x: cfg.pipeParkX,
    bottomEndMs: 160,
    topStartMs: 360,
  };
  state.pipes.push(slot);

  const pipeTrackModel = makeTrackModel(cfg.pipeParkX, cfg.pipeWidth);
  const bottomHoldModel = new HoldModel(
    new T3Time(cfg.pipeBottomStartMs),
    new T3Time(slot.bottomEndMs),
    false,
  );
  const topHoldModel = new HoldModel(
    new T3Time(slot.topStartMs),
    new T3Time(cfg.pipeTopEndMs),
    false,
  );

  const accepted = ctx.chart.addTrack(
    pipeTrackModel,
    [bottomHoldModel, topHoldModel],
    pipeLayerId,
    (track) => {
      slot.track = track ?? null;
    },
    (notes) => {
      slot.bottomHold = notes[0] ?? null;
      slot.topHold = notes[1] ?? null;
    },
  );
  if (!accepted) {
    throw new Error("Failed to add pipe pool track #" + i);
  }
}

ctx.commit();
ctx.chartSelectDataset.clear();

if (!state.birdTrack || !state.birdNote) {
  throw new Error("Bird track or slide note snapshot was not initialized after commit.");
}
for (let i = 0; i < state.pipes.length; i++) {
  const slot = state.pipes[i];
  if (!slot.track || !slot.bottomHold || !slot.topHold) {
    throw new Error("Pipe slot #" + i + " snapshots were not initialized after commit.");
  }
}

globalThis.__flappyState = state;

globalThis.__flappyRender = (frame) => {
  const s = globalThis.__flappyState;
  const c = getT3Context();
  if (!s || !s.birdTrack || !s.birdNote) {
    throw new Error("Flappy renderer session is not initialized.");
  }

  const currentTime = c.chartTime.value.milli;
  let chartTimeDrifted = false;
  if (currentTime !== 0) {
    chartTimeDrifted = true;
    c.chartTime.value = new T3Time(0);
  }

  let dirty = false;
  let addedScoreDraft = false;

  if (frame.birdMs !== s.birdMs) {
    s.birdNote.timeJudge.value = new T3Time(frame.birdMs);
    s.birdMs = frame.birdMs;
    dirty = true;
  }

  const count = Math.min(s.pipes.length, frame.pipes.length);
  for (let i = 0; i < count; i++) {
    const slot = s.pipes[i];
    const target = frame.pipes[i];
    const targetX = target.active ? target.x : s.cfg.pipeParkX;
    const dx = targetX - slot.x;
    if (Math.abs(dx) > 0.0005) {
      slot.track.shift(dx);
      slot.x = targetX;
      dirty = true;
    }

    if (target.active) {
      if (target.bottomEndMs !== slot.bottomEndMs) {
        slot.bottomHold.timeEnd.value = new T3Time(target.bottomEndMs);
        slot.bottomEndMs = target.bottomEndMs;
        dirty = true;
      }
      if (target.topStartMs !== slot.topStartMs) {
        slot.topHold.timeJudge.value = new T3Time(target.topStartMs);
        slot.topStartMs = target.topStartMs;
        dirty = true;
      }
    }
  }

  while (s.scoreCount < frame.score) {
    s.scoreCount += 1;
    const draftTime = new T3Time(s.cfg.scoreDraftBaseMs - s.scoreCount);
    const draft = new DraftHitModel(HitType.Tap, draftTime, 0, 1, false);
    c.chart.addDraftNote(draft, (note) => {
      if (note) s.scoreNotes.push(note);
    });
    dirty = true;
    addedScoreDraft = true;
  }

  if (dirty) {
    c.commit();
    if (addedScoreDraft) {
      c.chartSelectDataset.clear();
    }
  }

  return {
    ok: true,
    chartTimeDrifted,
    actualChartTimeMilli: currentTime,
  };
};

globalThis.__flappyCleanup = () => {
  const s = globalThis.__flappyState;
  const c = getT3Context();
  if (!s) {
    return { cleaned: false };
  }

  let removedAny = false;
  for (const note of s.scoreNotes) {
    if (note && c.chart.notes.has(note)) {
      c.chart.removeComponent(note);
      removedAny = true;
    }
  }

  if (s.birdTrack && c.chart.tracks.has(s.birdTrack)) {
    c.chart.removeComponent(s.birdTrack);
    removedAny = true;
  }

  for (const slot of s.pipes) {
    if (slot.track && c.chart.tracks.has(slot.track)) {
      c.chart.removeComponent(slot.track);
      removedAny = true;
    }
  }

  if (removedAny) {
    c.commit();
  }
  c.chartSelectDataset.clear();

  for (const layerId of s.createdLayerIds) {
    c.chart.layersInfo.remove(layerId);
  }

  delete globalThis.__flappyState;
  delete globalThis.__flappyRender;
  delete globalThis.__flappyCleanup;

  return {
    cleaned: true,
    remainingTracks: c.chart.tracks.size,
    remainingNotes: c.chart.notes.size,
  };
};

ctx.showHeader(
  {
    en: "Flappy Bird Ready! Press Space in Web UI",
    zh_Hans: "Flappy Bird 已就绪！请在网页端按空格起飞",
  },
  0,
);

return { ok: true };
`;
}

export function buildFrameScript(payload: TakanaFramePayload): string {
  return `return globalThis.__flappyRender(${JSON.stringify(payload)});`;
}

export function buildGameOverScript(
  score: number,
  bestScore: number,
  isNewBest: boolean,
): string {
  const logType = isNewBest ? 1 : 2;
  const en = isNewBest
    ? `New Best! Score: ${score}`
    : `Game Over! Score: ${score} (Best: ${bestScore})`;
  const zh = isNewBest
    ? `新纪录！最终得分：${score}`
    : `游戏结束！得分：${score}（最高：${bestScore}）`;

  return `
const ctx = getT3Context();
ctx.showHeader(${JSON.stringify({ en, zh_Hans: zh })}, ${logType});
return { ok: true };
`;
}

export function buildCleanupScript(): string {
  return `
if (typeof globalThis.__flappyCleanup === "function") {
  return globalThis.__flappyCleanup();
}
return { cleaned: false };
`;
}
