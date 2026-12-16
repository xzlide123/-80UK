import {
  BIG_NINE_80_PARTS,
  BikePartSpec,
  BikeSystemId,
  MaintenanceRoutine,
  PartId,
} from '../data/bigNine80Data';

export interface QuizQuestion {
  id: string;
  targetPartId: PartId;
  promptType: 'locate_by_name' | 'locate_by_cue';
  promptTitle: string;
  promptHint: string;
  explanation: string;
}

export type TerrainType = 'commute' | 'xc_dry' | 'mud_rock';

export type MaintenanceLogCategory =
  | 'quick_wash'
  | 'drivetrain_deep'
  | 'full_overhaul'
  | 'custom';

export interface MaintenanceLogEntry {
  id: string;
  dateIso: string;
  category: MaintenanceLogCategory;
  title: string;
  odometerKm?: number;
  note?: string;
}

export interface LastServiceKmMap {
  quickWash: number;
  drivetrainDeep: number;
  chainCheck: number;
}

export interface PersistedWorkshopState {
  completedSteps: Record<string, boolean>;
  completedStepTimestamps: Record<string, string>;
  lastMaintenanceAt: string | null;
  masteredPartIds: PartId[];
  bestQuizScore: number;
  odometerKm: number;
  riderWeightKg: number;
  preferredTerrain: TerrainType;
  lastServiceKm: LastServiceKmMap;
  maintenanceLogs: MaintenanceLogEntry[];
  soundEnabled: boolean;
}

export interface BikeSetupRecommendation {
  frontPsi: number;
  rearPsi: number;
  frontBar: string;
  rearBar: string;
  forkPreloadTurns: string;
  sagTargetMm: string;
  terrainTip: string;
}

export interface MaintenanceIntervalItem {
  id: keyof LastServiceKmMap;
  label: string;
  intervalKm: number;
  sinceLastKm: number;
  remainingKm: number;
  percentUsed: number;
  status: 'ok' | 'soon' | 'due';
  actionHint: string;
}

const STORAGE_KEY = 'merida_bignine80_workshop_v1';

/**
 * Compute target 3D exploded offset for a component given global explode factor (0..1),
 * optional system isolation, and whether this part is currently highlighted/focused.
 */
export function computeExplodeOffset(
  explodeVector: [number, number, number],
  globalExplode: number,
  isHighlighted: boolean,
  focusExtra = 0.14
): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, globalExplode));
  const boost = isHighlighted && clamped > 0.05 ? focusExtra : 0;
  const factor = clamped + boost;
  return [
    Number((explodeVector[0] * factor).toFixed(4)),
    Number((explodeVector[1] * factor).toFixed(4)),
    Number((explodeVector[2] * factor).toFixed(4)),
  ];
}

/**
 * Filter Big.Nine 80 parts by mechanical system.
 */
export function getPartsBySystem(
  parts: BikePartSpec[],
  system: BikeSystemId
): BikePartSpec[] {
  if (system === 'all') return parts;
  return parts.filter((p) => p.system === system);
}

/**
 * Compute completion progress metrics for a maintenance routine.
 */
export function computeRoutineProgress(
  routine: MaintenanceRoutine,
  completedSteps: Record<string, boolean>
): { completedCount: number; totalCount: number; percent: number } {
  const totalCount = routine.steps.length;
  if (totalCount === 0) {
    return { completedCount: 0, totalCount: 0, percent: 0 };
  }
  const completedCount = routine.steps.reduce(
    (acc, step) => acc + (completedSteps[step.id] ? 1 : 0),
    0
  );
  const percent = Math.round((completedCount / totalCount) * 100);
  return { completedCount, totalCount, percent };
}

/**
 * Collect unique tools required across all steps of a maintenance routine.
 */
export function aggregateRoutineTools(routine: MaintenanceRoutine): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const step of routine.steps) {
    for (const tool of step.tools) {
      if (!seen.has(tool)) {
        seen.add(tool);
        ordered.push(tool);
      }
    }
  }
  return ordered;
}

/**
 * Deterministic pseudo-random shuffle (Mulberry32) so tests are reproducible and
 * quiz sessions have varied order on mobile.
 */
export function buildQuizQuestions(
  parts: BikePartSpec[] = BIG_NINE_80_PARTS,
  count = 8,
  seed = 80
): QuizQuestion[] {
  let state = seed >>> 0;
  const nextRand = () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const pool = [...parts];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const chosen = pool.slice(0, Math.min(count, pool.length));
  return chosen.map((part, idx) => {
    const useCue = idx % 2 === 1;
    return {
      id: `q_${part.id}_${idx}`,
      targetPartId: part.id,
      promptType: useCue ? 'locate_by_cue' : 'locate_by_name',
      promptTitle: useCue
        ? `请点击 3D 模型中对应的部件：${part.memoryCue}`
        : `请在 3D 模型中找出【${part.name}】`,
      promptHint: useCue
        ? `所属系统：${part.systemLabel} · 型号参考：${part.modelSpec.split('·')[0].trim()}`
        : `所属系统：${part.systemLabel} · 扭矩：${part.torqueSpec}`,
      explanation: `${part.name}（${part.modelSpec}）。${part.memoryCue}`,
    };
  });
}

export function gradeQuizAnswer(
  question: QuizQuestion,
  chosenPartId: PartId
): { isCorrect: boolean; targetPartId: PartId } {
  return {
    isCorrect: question.targetPartId === chosenPartId,
    targetPartId: question.targetPartId,
  };
}

/**
 * Compute recommended 29x2.2" inner-tube tire PSI and RockShox Judy TK Coil 100mm
 * preload turns & SAG guidance based on rider weight and riding terrain.
 */
export function computeBikeSetupRecommendation(
  weightKg: number,
  terrain: TerrainType
): BikeSetupRecommendation {
  const clampedWeight = Math.max(45, Math.min(120, Math.round(weightKg)));
  const weightDelta = clampedWeight - 70;

  let baseFront = 29;
  let baseRear = 32;
  let terrainTip = '干硬土路 XC：建议将前叉锁死打开，后拨 Shadow+ 稳链器保持 ON 减少链条拍打。';

  if (terrain === 'commute') {
    baseFront = 36;
    baseRear = 39;
    terrainTip = '铺装通勤：较高胎压可显著降低 K1080 胎块滚阻，平路爬坡可顺时针旋转右叉肩锁死前叉。';
  } else if (terrain === 'mud_rock') {
    baseFront = 26;
    baseRear = 29;
    terrainTip = '泥泞碎石：降低胎压增强 29×2.2" 抓地力，注意不低于 24 PSI 以防内胎蛇咬爆胎。';
  }

  const frontPsi = Math.max(24, Math.min(48, Math.round(baseFront + weightDelta * 0.24)));
  const rearPsi = Math.max(26, Math.min(50, Math.round(baseRear + weightDelta * 0.27)));

  let forkPreloadTurns = '中位（从最软端顺时针旋入 3–4 圈）';
  if (clampedWeight < 62) {
    forkPreloadTurns = '偏软（从最软端顺时针旋入 1–2 圈）';
  } else if (clampedWeight > 82) {
    forkPreloadTurns = '偏硬（从最软端顺时针旋入 5–6 圈）';
  }

  const sagTargetMm = terrain === 'commute' ? '15–20 mm (15%–20%)' : '20–25 mm (20%–25%)';

  return {
    frontPsi,
    rearPsi,
    frontBar: (frontPsi * 0.06895).toFixed(1),
    rearBar: (rearPsi * 0.06895).toFixed(1),
    forkPreloadTurns,
    sagTargetMm,
    terrainTip,
  };
}

/**
 * Evaluate mileage-based maintenance intervals for Merida BIG.NINE 80 (Deore 1x12).
 */
export function computeMaintenanceHealth(
  odometerKm: number,
  lastServiceKm: LastServiceKmMap
): MaintenanceIntervalItem[] {
  const safeOdo = Math.max(0, Math.round(odometerKm));
  const defs: Array<{
    id: keyof LastServiceKmMap;
    label: string;
    intervalKm: number;
    actionHint: string;
  }> = [
    {
      id: 'quickWash',
      label: '骑后快洗与链条上油',
      intervalKm: 150,
      actionHint: '冲洗泥沙、擦拭 Judy 镀铬内管并给 12 速链条逐节滴油擦干',
    },
    {
      id: 'drivetrainDeep',
      label: 'Deore 1×12 传动深度拆洗',
      intervalKm: 500,
      actionHint: '拆链条摇瓶深洗、拆洗 10-51T 飞轮与上下 13T 导轮',
    },
    {
      id: 'chainCheck',
      label: '12速链条磨损与整车复检',
      intervalKm: 1500,
      actionHint: '量尺检查拉伸（≥0.5% 即换链），并复检 BSA 中轴与碗组间隙',
    },
  ];

  return defs.map((def) => {
    const lastKm = Math.max(0, Math.min(safeOdo, Math.round(lastServiceKm[def.id] ?? 0)));
    const sinceLastKm = Math.max(0, safeOdo - lastKm);
    const remainingKm = Math.max(0, def.intervalKm - sinceLastKm);
    const percentUsed = Math.min(100, Math.round((sinceLastKm / def.intervalKm) * 100));
    const status: 'ok' | 'soon' | 'due' =
      sinceLastKm >= def.intervalKm ? 'due' : percentUsed >= 75 ? 'soon' : 'ok';
    return {
      id: def.id,
      label: def.label,
      intervalKm: def.intervalKm,
      sinceLastKm,
      remainingKm,
      percentUsed,
      status,
      actionHint: def.actionHint,
    };
  });
}

export function getLatestTimestamp(
  timestamps: Record<string, string>,
  extraDates: string[] = []
): string | null {
  let latestMs = -Infinity;
  let latestIso: string | null = null;
  for (const val of [...Object.values(timestamps), ...extraDates]) {
    const ms = Date.parse(val);
    if (!Number.isNaN(ms) && ms > latestMs) {
      latestMs = ms;
      latestIso = val;
    }
  }
  return latestIso;
}

/**
 * Pure transition for toggling a maintenance step completion state, recording its
 * completion timestamp and updating the most recent maintenance timestamp.
 */
export function toggleMaintenanceStep(
  state: PersistedWorkshopState,
  stepId: string,
  nowIso: string = new Date().toISOString()
): PersistedWorkshopState {
  const wasDone = Boolean(state.completedSteps[stepId]);
  const nextCompleted = { ...state.completedSteps };
  const nextTimestamps = { ...state.completedStepTimestamps };

  if (!wasDone) {
    nextCompleted[stepId] = true;
    nextTimestamps[stepId] = nowIso;
    const prevMs = state.lastMaintenanceAt ? Date.parse(state.lastMaintenanceAt) : -Infinity;
    const nowMs = Date.parse(nowIso);
    const nextLast =
      !Number.isNaN(nowMs) && (Number.isNaN(prevMs) || nowMs >= prevMs)
        ? nowIso
        : state.lastMaintenanceAt;
    return {
      ...state,
      completedSteps: nextCompleted,
      completedStepTimestamps: nextTimestamps,
      lastMaintenanceAt: nextLast,
    };
  }

  const removedTs = nextTimestamps[stepId];
  delete nextCompleted[stepId];
  delete nextTimestamps[stepId];

  const logDates = state.maintenanceLogs.map((l) => l.dateIso);
  const nextLast =
    removedTs && state.lastMaintenanceAt === removedTs
      ? getLatestTimestamp(nextTimestamps, logDates)
      : state.lastMaintenanceAt;

  return {
    ...state,
    completedSteps: nextCompleted,
    completedStepTimestamps: nextTimestamps,
    lastMaintenanceAt: nextLast,
  };
}

/**
 * Add a manual maintenance log entry, automatically syncing odometer, matching service
 * interval baselines, and the bike's lastMaintenanceAt timestamp.
 */
export function addMaintenanceLogEntry(
  state: PersistedWorkshopState,
  input: Omit<MaintenanceLogEntry, 'id'> & { id?: string }
): PersistedWorkshopState {
  const id = input.id ?? `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const entry: MaintenanceLogEntry = {
    id,
    dateIso: input.dateIso,
    category: input.category,
    title: input.title.trim(),
    odometerKm:
      typeof input.odometerKm === 'number' && Number.isFinite(input.odometerKm)
        ? Math.max(0, Math.round(input.odometerKm))
        : undefined,
    note: input.note?.trim() || undefined,
  };

  const nextLogs = [entry, ...state.maintenanceLogs].slice(0, 60);
  const nextOdometer =
    entry.odometerKm !== undefined ? Math.max(state.odometerKm, entry.odometerKm) : state.odometerKm;
  const serviceMarkKm = entry.odometerKm ?? nextOdometer;

  const nextLastServiceKm: LastServiceKmMap = { ...state.lastServiceKm };
  if (entry.category === 'quick_wash') {
    nextLastServiceKm.quickWash = Math.max(nextLastServiceKm.quickWash, serviceMarkKm);
  } else if (entry.category === 'drivetrain_deep') {
    nextLastServiceKm.quickWash = Math.max(nextLastServiceKm.quickWash, serviceMarkKm);
    nextLastServiceKm.drivetrainDeep = Math.max(nextLastServiceKm.drivetrainDeep, serviceMarkKm);
  } else if (entry.category === 'full_overhaul') {
    nextLastServiceKm.quickWash = Math.max(nextLastServiceKm.quickWash, serviceMarkKm);
    nextLastServiceKm.drivetrainDeep = Math.max(nextLastServiceKm.drivetrainDeep, serviceMarkKm);
    nextLastServiceKm.chainCheck = Math.max(nextLastServiceKm.chainCheck, serviceMarkKm);
  }

  const prevMs = state.lastMaintenanceAt ? Date.parse(state.lastMaintenanceAt) : -Infinity;
  const entryMs = Date.parse(entry.dateIso);
  const nextLast =
    !Number.isNaN(entryMs) && (Number.isNaN(prevMs) || entryMs >= prevMs)
      ? entry.dateIso
      : state.lastMaintenanceAt;

  return {
    ...state,
    odometerKm: nextOdometer,
    lastServiceKm: nextLastServiceKm,
    maintenanceLogs: nextLogs,
    lastMaintenanceAt: nextLast,
  };
}

export function deleteMaintenanceLogEntry(
  state: PersistedWorkshopState,
  entryId: string
): PersistedWorkshopState {
  const removed = state.maintenanceLogs.find((l) => l.id === entryId);
  const nextLogs = state.maintenanceLogs.filter((l) => l.id !== entryId);
  const nextLast =
    removed && state.lastMaintenanceAt === removed.dateIso
      ? getLatestTimestamp(
          state.completedStepTimestamps,
          nextLogs.map((l) => l.dateIso)
        )
      : state.lastMaintenanceAt;

  return {
    ...state,
    maintenanceLogs: nextLogs,
    lastMaintenanceAt: nextLast,
  };
}

/**
 * Reset completion status and per-step timestamps for a single routine while
 * preserving the historical lastMaintenanceAt date for the bike.
 */
export function resetRoutineSteps(
  state: PersistedWorkshopState,
  routine: MaintenanceRoutine
): PersistedWorkshopState {
  const nextCompleted = { ...state.completedSteps };
  const nextTimestamps = { ...state.completedStepTimestamps };
  for (const s of routine.steps) {
    delete nextCompleted[s.id];
    delete nextTimestamps[s.id];
  }
  return {
    ...state,
    completedSteps: nextCompleted,
    completedStepTimestamps: nextTimestamps,
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Format an ISO timestamp as local YYYY-MM-DD HH:mm for completed step display.
 */
export function formatStepCompletionTime(isoString: string | null | undefined): string {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(
    d.getHours()
  )}:${pad2(d.getMinutes())}`;
}

/**
 * Format an ISO timestamp as compact MM-DD HH:mm for desktop step index rows.
 */
export function formatShortStepTime(isoString: string | null | undefined): string {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(
    d.getMinutes()
  )}`;
}

/**
 * Format the most recent maintenance ISO timestamp as local YYYY-MM-DD (or 暂无记录).
 */
export function formatMaintenanceDate(isoString: string | null | undefined): string {
  if (!isoString) return '暂无记录';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '暂无记录';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function getDefaultPersistedState(): PersistedWorkshopState {
  return {
    completedSteps: {},
    completedStepTimestamps: {},
    lastMaintenanceAt: null,
    masteredPartIds: [],
    bestQuizScore: 0,
    odometerKm: 0,
    riderWeightKg: 70,
    preferredTerrain: 'xc_dry',
    lastServiceKm: {
      quickWash: 0,
      drivetrainDeep: 0,
      chainCheck: 0,
    },
    maintenanceLogs: [],
    soundEnabled: true,
  };
}

export function loadPersistedState(): PersistedWorkshopState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return getDefaultPersistedState();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultPersistedState();
    const parsed = JSON.parse(raw) as Partial<PersistedWorkshopState>;
    const defaults = getDefaultPersistedState();

    const completedStepTimestamps: Record<string, string> = {};
    if (parsed.completedStepTimestamps && typeof parsed.completedStepTimestamps === 'object') {
      for (const [k, v] of Object.entries(parsed.completedStepTimestamps)) {
        if (typeof v === 'string' && !Number.isNaN(Date.parse(v))) {
          completedStepTimestamps[k] = v;
        }
      }
    }

    const maintenanceLogs: MaintenanceLogEntry[] = Array.isArray(parsed.maintenanceLogs)
      ? parsed.maintenanceLogs.filter(
          (item): item is MaintenanceLogEntry =>
            Boolean(item) &&
            typeof item.id === 'string' &&
            typeof item.title === 'string' &&
            typeof item.dateIso === 'string' &&
            !Number.isNaN(Date.parse(item.dateIso))
        )
      : [];

    const rawLast =
      typeof parsed.lastMaintenanceAt === 'string' &&
      !Number.isNaN(Date.parse(parsed.lastMaintenanceAt))
        ? parsed.lastMaintenanceAt
        : getLatestTimestamp(
            completedStepTimestamps,
            maintenanceLogs.map((l) => l.dateIso)
          );

    const parsedServiceKm = parsed.lastServiceKm;
    const lastServiceKm: LastServiceKmMap = {
      quickWash:
        typeof parsedServiceKm?.quickWash === 'number' && parsedServiceKm.quickWash >= 0
          ? parsedServiceKm.quickWash
          : 0,
      drivetrainDeep:
        typeof parsedServiceKm?.drivetrainDeep === 'number' && parsedServiceKm.drivetrainDeep >= 0
          ? parsedServiceKm.drivetrainDeep
          : 0,
      chainCheck:
        typeof parsedServiceKm?.chainCheck === 'number' && parsedServiceKm.chainCheck >= 0
          ? parsedServiceKm.chainCheck
          : 0,
    };

    const preferredTerrain: TerrainType =
      parsed.preferredTerrain === 'commute' ||
      parsed.preferredTerrain === 'xc_dry' ||
      parsed.preferredTerrain === 'mud_rock'
        ? parsed.preferredTerrain
        : defaults.preferredTerrain;

    return {
      completedSteps:
        parsed.completedSteps && typeof parsed.completedSteps === 'object'
          ? parsed.completedSteps
          : {},
      completedStepTimestamps,
      lastMaintenanceAt: rawLast,
      masteredPartIds: Array.isArray(parsed.masteredPartIds)
        ? (parsed.masteredPartIds as PartId[])
        : [],
      bestQuizScore: typeof parsed.bestQuizScore === 'number' ? parsed.bestQuizScore : 0,
      odometerKm:
        typeof parsed.odometerKm === 'number' && parsed.odometerKm >= 0
          ? Math.round(parsed.odometerKm)
          : defaults.odometerKm,
      riderWeightKg:
        typeof parsed.riderWeightKg === 'number' &&
        parsed.riderWeightKg >= 45 &&
        parsed.riderWeightKg <= 120
          ? Math.round(parsed.riderWeightKg)
          : defaults.riderWeightKg,
      preferredTerrain,
      lastServiceKm,
      maintenanceLogs,
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : defaults.soundEnabled,
    };
  } catch {
    return getDefaultPersistedState();
  }
}

export function savePersistedState(state: PersistedWorkshopState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}
