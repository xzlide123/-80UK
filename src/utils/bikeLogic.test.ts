import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BIG_NINE_80_PARTS,
  MAINTENANCE_ROUTINES,
  TORQUE_QUICK_TABLE,
} from '../data/bigNine80Data';
import {
  addMaintenanceLogEntry,
  aggregateRoutineTools,
  buildQuizQuestions,
  computeBikeSetupRecommendation,
  computeExplodeOffset,
  computeMaintenanceHealth,
  computeRoutineProgress,
  deleteMaintenanceLogEntry,
  formatMaintenanceDate,
  formatShortStepTime,
  formatStepCompletionTime,
  getDefaultPersistedState,
  getPartsBySystem,
  gradeQuizAnswer,
  resetRoutineSteps,
  toggleMaintenanceStep,
} from './bikeLogic';
import {
  computeExplodeDetentStep,
  computeTorqueAudioProfile,
  parseTorqueNm,
} from './mechanicalAudio';

test('Big.Nine 80 catalog has 14 unique parts with valid explode vectors and specs', () => {
  assert.equal(BIG_NINE_80_PARTS.length, 14);
  const ids = new Set(BIG_NINE_80_PARTS.map((p) => p.id));
  assert.equal(ids.size, 14);
  for (const part of BIG_NINE_80_PARTS) {
    assert.ok(part.name.length > 0);
    assert.ok(part.torqueSpec.length > 0);
    assert.ok(part.tools.length > 0);
    assert.ok(part.explodedStack.length >= 3);
    assert.equal(part.explodeVector.length, 3);
    assert.equal(part.cameraFocus.position.length, 3);
    assert.equal(part.cameraFocus.target.length, 3);
  }
});

test('All maintenance routines reference valid Big.Nine 80 part IDs', () => {
  const validIds = new Set(BIG_NINE_80_PARTS.map((p) => p.id));
  assert.equal(MAINTENANCE_ROUTINES.length, 3);
  for (const routine of MAINTENANCE_ROUTINES) {
    assert.ok(routine.steps.length >= 5);
    for (const step of routine.steps) {
      assert.ok(step.focusParts.length >= 1);
      for (const pid of step.focusParts) {
        assert.ok(validIds.has(pid), `Invalid partId ${pid} in step ${step.id}`);
      }
    }
  }
  assert.ok(TORQUE_QUICK_TABLE.length >= 10);
});

test('computeExplodeOffset clamps factor and applies focus boost only when exploded', () => {
  assert.deepEqual(computeExplodeOffset([1, -0.5, 0.2], 0, true), [0, 0, 0]);
  assert.deepEqual(computeExplodeOffset([1, -0.5, 0.2], 0.5, false), [0.5, -0.25, 0.1]);
  assert.deepEqual(computeExplodeOffset([1, -0.5, 0.2], 0.5, true, 0.1), [0.6, -0.3, 0.12]);
  assert.deepEqual(computeExplodeOffset([1, 0, 0], 1.8, false), [1, 0, 0]);
});

test('getPartsBySystem filters drivetrain and brakes accurately', () => {
  const drivetrain = getPartsBySystem(BIG_NINE_80_PARTS, 'drivetrain');
  assert.equal(drivetrain.length, 5); // BB, crankset, cassette, RD, chain
  const brakes = getPartsBySystem(BIG_NINE_80_PARTS, 'brakes');
  assert.equal(brakes.length, 2); // front + rear MT200/RT10
  const all = getPartsBySystem(BIG_NINE_80_PARTS, 'all');
  assert.equal(all.length, 14);
});

test('computeRoutineProgress and aggregateRoutineTools calculate accurately', () => {
  const quickWash = MAINTENANCE_ROUTINES[0];
  const progress0 = computeRoutineProgress(quickWash, {});
  assert.equal(progress0.completedCount, 0);
  assert.equal(progress0.totalCount, 5);
  assert.equal(progress0.percent, 0);

  const progress2 = computeRoutineProgress(quickWash, {
    qw_1: true,
    qw_2: true,
    unrelated: true,
  });
  assert.equal(progress2.completedCount, 2);
  assert.equal(progress2.percent, 40);

  const tools = aggregateRoutineTools(quickWash);
  assert.ok(tools.length >= 6);
  assert.equal(new Set(tools).size, tools.length);
});

test('buildQuizQuestions is deterministic for a given seed and gradeQuizAnswer grades accurately', () => {
  const q1 = buildQuizQuestions(BIG_NINE_80_PARTS, 8, 2026);
  const q2 = buildQuizQuestions(BIG_NINE_80_PARTS, 8, 2026);
  assert.equal(q1.length, 8);
  assert.deepEqual(
    q1.map((q) => q.targetPartId),
    q2.map((q) => q.targetPartId)
  );

  const first = q1[0];
  assert.equal(gradeQuizAnswer(first, first.targetPartId).isCorrect, true);
  const wrongId = BIG_NINE_80_PARTS.find((p) => p.id !== first.targetPartId)!.id;
  assert.equal(gradeQuizAnswer(first, wrongId).isCorrect, false);
});

test('toggleMaintenanceStep records completion timestamp and updates lastMaintenanceAt', () => {
  const t1 = new Date(2026, 11, 1, 9, 5).toISOString();
  const t2 = new Date(2026, 11, 2, 18, 30).toISOString();

  let state = getDefaultPersistedState();
  assert.equal(state.lastMaintenanceAt, null);

  state = toggleMaintenanceStep(state, 'qw_1', t1);
  assert.equal(state.completedSteps.qw_1, true);
  assert.equal(state.completedStepTimestamps.qw_1, t1);
  assert.equal(state.lastMaintenanceAt, t1);

  state = toggleMaintenanceStep(state, 'qw_2', t2);
  assert.equal(state.completedStepTimestamps.qw_2, t2);
  assert.equal(state.lastMaintenanceAt, t2);

  // Unchecking the latest step falls back to the latest remaining completed step
  state = toggleMaintenanceStep(state, 'qw_2', t2);
  assert.equal(state.completedSteps.qw_2, undefined);
  assert.equal(state.completedStepTimestamps.qw_2, undefined);
  assert.equal(state.lastMaintenanceAt, t1);

  // Resetting a routine clears step checkmarks & per-step timestamps but retains lastMaintenanceAt
  const resetState = resetRoutineSteps(state, MAINTENANCE_ROUTINES[0]);
  assert.equal(resetState.completedSteps.qw_1, undefined);
  assert.equal(resetState.completedStepTimestamps.qw_1, undefined);
  assert.equal(resetState.lastMaintenanceAt, t1);
});

test('maintenance date and step time formatters output expected local strings', () => {
  const sample = new Date(2026, 11, 2, 8, 7).toISOString();
  assert.equal(formatStepCompletionTime(sample), '2026-12-02 08:07');
  assert.equal(formatShortStepTime(sample), '12-02 08:07');
  assert.equal(formatMaintenanceDate(sample), '2026-12-02');
  assert.equal(formatStepCompletionTime(null), '');
  assert.equal(formatMaintenanceDate(null), '暂无记录');
  assert.equal(formatMaintenanceDate('invalid-date'), '暂无记录');
});

test('computeBikeSetupRecommendation scales PSI and Judy preload with rider weight and terrain', () => {
  const dry70 = computeBikeSetupRecommendation(70, 'xc_dry');
  const commute70 = computeBikeSetupRecommendation(70, 'commute');
  const mud90 = computeBikeSetupRecommendation(90, 'mud_rock');
  const dry55 = computeBikeSetupRecommendation(55, 'xc_dry');

  assert.ok(commute70.frontPsi > dry70.frontPsi);
  assert.ok(dry70.rearPsi > dry70.frontPsi);
  assert.ok(mud90.rearPsi > dry55.rearPsi);
  assert.ok(dry55.forkPreloadTurns.includes('偏软'));
  assert.ok(mud90.forkPreloadTurns.includes('偏硬'));
});

test('computeMaintenanceHealth flags ok, soon, and due intervals accurately', () => {
  const health = computeMaintenanceHealth(620, {
    quickWash: 450, // 170km >= 150 -> due
    drivetrainDeep: 220, // 400km / 500 = 80% -> soon
    chainCheck: 0, // 620km / 1500 = 41% -> ok
  });

  assert.equal(health.length, 3);
  assert.equal(health[0].status, 'due');
  assert.equal(health[0].remainingKm, 0);
  assert.equal(health[1].status, 'soon');
  assert.equal(health[1].remainingKm, 100);
  assert.equal(health[2].status, 'ok');
  assert.equal(health[2].remainingKm, 880);
});

test('addMaintenanceLogEntry and deleteMaintenanceLogEntry sync odometer, service marks, and lastMaintenanceAt', () => {
  const t1 = new Date(2026, 11, 5, 14, 0).toISOString();
  const t2 = new Date(2026, 11, 10, 16, 30).toISOString();
  let state = getDefaultPersistedState();

  state = addMaintenanceLogEntry(state, {
    id: 'log_1',
    dateIso: t1,
    category: 'quick_wash',
    title: '雨后快洗与滴油',
    odometerKm: 180,
    note: '擦净镀铬内管',
  });
  assert.equal(state.odometerKm, 180);
  assert.equal(state.lastServiceKm.quickWash, 180);
  assert.equal(state.lastMaintenanceAt, t1);
  assert.equal(state.maintenanceLogs.length, 1);

  state = addMaintenanceLogEntry(state, {
    id: 'log_2',
    dateIso: t2,
    category: 'drivetrain_deep',
    title: '拆洗10-51T飞轮和12速链条',
    odometerKm: 520,
  });
  assert.equal(state.odometerKm, 520);
  assert.equal(state.lastServiceKm.quickWash, 520);
  assert.equal(state.lastServiceKm.drivetrainDeep, 520);
  assert.equal(state.lastMaintenanceAt, t2);
  assert.equal(state.maintenanceLogs.length, 2);

  // Deleting latest log falls back to earlier log timestamp
  state = deleteMaintenanceLogEntry(state, 'log_2');
  assert.equal(state.maintenanceLogs.length, 1);
  assert.equal(state.lastMaintenanceAt, t1);
});

test('mechanical audio helpers parse torque specs, scale ratchet acoustics, and detect explode detents', () => {
  assert.equal(parseTorqueNm('5–6 N·m'), 5.5);
  assert.equal(parseTorqueNm('40 N·m'), 40);
  assert.equal(parseTorqueNm('35–50 N·m'), 42.5);
  assert.equal(parseTorqueNm('无固定数值'), 8);

  const light = computeTorqueAudioProfile(5.5);
  const heavy = computeTorqueAudioProfile(42.5);
  assert.ok(heavy.ratchetCount > light.ratchetCount);
  assert.ok(heavy.baseFreqHz < light.baseFreqHz);
  assert.ok(heavy.clickPitchHz < light.clickPitchHz);
  assert.ok(heavy.stepMs > light.stepMs);

  const microDrag = computeExplodeDetentStep(0.11, 0.12);
  assert.equal(microDrag.crossed, false);

  const expandStep = computeExplodeDetentStep(0.1, 0.22);
  assert.equal(expandStep.crossed, true);
  assert.equal(expandStep.direction, 'expand');

  const collapseStep = computeExplodeDetentStep(0.55, 0.42);
  assert.equal(collapseStep.crossed, true);
  assert.equal(collapseStep.direction, 'collapse');

  assert.equal(getDefaultPersistedState().soundEnabled, true);
});
