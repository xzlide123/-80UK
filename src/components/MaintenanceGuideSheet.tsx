import React, { useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  Clock,
  RotateCcw,
} from 'lucide-react';
import {
  MAINTENANCE_ROUTINES,
  MaintenanceRoutine,
  MaintenanceStep,
} from '../data/bigNine80Data';
import {
  aggregateRoutineTools,
  computeRoutineProgress,
  formatMaintenanceDate,
  formatShortStepTime,
  formatStepCompletionTime,
} from '../utils/bikeLogic';

interface MaintenanceGuideSheetProps {
  activeRoutineId: MaintenanceRoutine['id'];
  activeStepIndex: number;
  completedSteps: Record<string, boolean>;
  completedStepTimestamps: Record<string, string>;
  lastMaintenanceAt: string | null;
  onSelectRoutine: (id: MaintenanceRoutine['id']) => void;
  onSelectStep: (idx: number) => void;
  onToggleStepComplete: (stepId: string) => void;
  onResetRoutine: (routine: MaintenanceRoutine) => void;
  onSyncStep3D: (step: MaintenanceStep) => void;
}

export const MaintenanceGuideSheet: React.FC<MaintenanceGuideSheetProps> = ({
  activeRoutineId,
  activeStepIndex,
  completedSteps,
  completedStepTimestamps,
  lastMaintenanceAt,
  onSelectRoutine,
  onSelectStep,
  onToggleStepComplete,
  onResetRoutine,
  onSyncStep3D,
}) => {
  const [compactMobile, setCompactMobile] = useState(false);
  const [showTools, setShowTools] = useState(false);

  const routine =
    MAINTENANCE_ROUTINES.find((r) => r.id === activeRoutineId) ?? MAINTENANCE_ROUTINES[0];
  const step = routine.steps[Math.min(activeStepIndex, routine.steps.length - 1)];
  const progress = computeRoutineProgress(routine, completedSteps);
  const allTools = aggregateRoutineTools(routine);
  const isStepDone = Boolean(completedSteps[step.id]);
  const stepCompletedTime = formatStepCompletionTime(completedStepTimestamps[step.id]);
  const lastMaintenanceDate = formatMaintenanceDate(lastMaintenanceAt);

  return (
    <aside
      aria-label="拆洗保养分步指导面板"
      className={`glass-sheet pointer-events-auto fixed left-2.5 right-2.5 bottom-[78px] z-30 flex flex-col rounded-3xl transition-transform md:top-20 md:right-5 md:bottom-[86px] md:left-auto md:w-[410px] ${
        compactMobile ? 'max-h-[176px]' : 'max-h-[56vh] md:max-h-none'
      }`}
    >
      {/* Header + Routine Switcher */}
      <div className="border-b border-slate-900/8 px-4 pt-3.5 pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-slate-900">
              拆洗保养分步指导
            </h2>
            <p className="text-xs text-slate-500">
              {routine.frequency} · 预计 {routine.estimatedMinutes} 分钟
            </p>
            <p
              data-testid="last-maintenance-date"
              className="mt-1 flex items-center gap-1.5 text-xs font-medium text-slate-600"
            >
              <CalendarDays className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
              <span>最近一次保养：</span>
              <span
                className={`font-mono-num ${
                  lastMaintenanceAt ? 'font-semibold text-emerald-700' : 'text-slate-400'
                }`}
              >
                {lastMaintenanceDate}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onResetRoutine(routine)}
              aria-label="重置当前保养勾选进度"
              title="重置进度"
              className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl bg-white/55 text-slate-600 hover:bg-white cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setCompactMobile((v) => !v)}
              aria-label={compactMobile ? '展开保养步骤面板' : '收起以便观察3D模型'}
              className="flex md:hidden min-h-[38px] min-w-[38px] items-center justify-center rounded-xl bg-white/55 text-slate-600 hover:bg-white cursor-pointer"
            >
              {compactMobile ? (
                <ChevronUp className="h-5 w-5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* 3 Routine Tabs */}
        <div
          role="tablist"
          aria-label="选择保养方案"
          className="mt-2.5 grid grid-cols-3 gap-1 rounded-2xl bg-slate-900/6 p-1"
        >
          {MAINTENANCE_ROUTINES.map((r) => {
            const active = r.id === routine.id;
            const shortLabel =
              r.id === 'quick_wash'
                ? '骑后快洗'
                : r.id === 'drivetrain_deep'
                ? '传动深洗'
                : '全车大保';
            return (
              <button
                key={r.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectRoutine(r.id)}
                className={`min-h-[36px] rounded-xl px-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {shortLabel}
              </button>
            );
          })}
        </div>

        {/* Progress Bar */}
        <div className="mt-2.5 flex items-center gap-2.5">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-900/10">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-200"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
          <span
            data-testid="maintenance-progress"
            className="font-mono-num text-xs font-semibold text-slate-700 shrink-0"
          >
            {progress.completedCount}/{progress.totalCount} 步
          </span>
        </div>
      </div>

      {/* Active Step Body */}
      {!compactMobile && (
        <div className="flex-1 overflow-y-auto px-4 py-3.5 workshop-scroll space-y-3.5">
          {/* Collapsible Required Tools Checklist */}
          <div className="rounded-2xl border border-white/80 bg-white/55">
            <button
              type="button"
              onClick={() => setShowTools((v) => !v)}
              aria-expanded={showTools}
              className="flex min-h-[40px] w-full items-center justify-between px-3 text-xs font-medium text-slate-800 cursor-pointer"
            >
              <span>本方案所需工具清单 ({allTools.length} 项)</span>
              {showTools ? (
                <ChevronUp className="h-4 w-4 text-slate-500" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-500" aria-hidden="true" />
              )}
            </button>
            {showTools && (
              <div className="border-t border-slate-900/6 px-3 py-2 text-xs text-slate-600 leading-relaxed">
                {allTools.join(' · ')}
              </div>
            )}
          </div>

          {/* Step Header */}
          <div>
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span className="font-mono-num font-semibold text-emerald-700">
                步骤 {activeStepIndex + 1} / {routine.steps.length}
              </span>
              <span>约 {step.durationMin} 分钟</span>
            </div>
            <h3 className="mt-1 font-display text-base font-bold text-slate-900">
              {step.title}
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              本步工具：{step.tools.join(' · ')}
              {step.torque ? ` · 扭矩 ${step.torque}` : ''}
            </p>
            {isStepDone && stepCompletedTime && (
              <p
                data-testid="step-completed-time"
                className="mt-2 flex items-center gap-1.5 rounded-xl border border-emerald-200/80 bg-emerald-50/80 px-2.5 py-1.5 text-xs font-medium text-emerald-800"
              >
                <Clock className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                <span>已完成时间：</span>
                <span className="font-mono-num font-semibold">{stepCompletedTime}</span>
              </p>
            )}
          </div>

          {/* Step Instructions */}
          <ol className="space-y-2">
            {step.instructions.map((line, i) => (
              <li
                key={line}
                className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-800"
              >
                <span className="font-mono-num font-semibold text-slate-900 shrink-0">
                  0{i + 1}.
                </span>
                <span>{line}</span>
              </li>
            ))}
          </ol>

          {step.warning && (
            <div className="rounded-2xl border border-amber-200/80 bg-amber-50/80 p-3 text-xs leading-relaxed text-amber-950">
              <div className="flex items-center gap-1.5 font-semibold text-amber-900">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>注意事项</span>
              </div>
              <p className="mt-1">{step.warning}</p>
            </div>
          )}

          {/* Step Quick Overview Dots/List on Desktop */}
          <div className="hidden md:block border-t border-slate-900/6 pt-3">
            <p className="text-xs font-semibold text-slate-500 mb-2">全部步骤索引</p>
            <div className="space-y-1">
              {routine.steps.map((s, idx) => {
                const done = Boolean(completedSteps[s.id]);
                const doneTime = formatShortStepTime(completedStepTimestamps[s.id]);
                const active = idx === activeStepIndex;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onSelectStep(idx)}
                    className={`flex w-full min-h-[36px] items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-600/12 text-emerald-950 font-semibold'
                        : 'text-slate-600 hover:bg-white/60'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {done ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                      ) : (
                        <Circle className="h-4 w-4 shrink-0 text-slate-300" aria-hidden="true" />
                      )}
                      <span className="truncate">
                        {idx + 1}. {s.title}
                      </span>
                    </span>
                    {done && doneTime && (
                      <span className="font-mono-num shrink-0 text-[11px] font-medium text-emerald-700">
                        {doneTime}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Footer Actions: Complete Checkbox + Prev/Next */}
      <div className="flex items-center gap-2 border-t border-slate-900/8 px-4 py-2.5 rounded-b-3xl bg-white/50">
        <button
          type="button"
          onClick={() => onToggleStepComplete(step.id)}
          aria-pressed={isStepDone}
          className={`flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl px-3 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            isStepDone
              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
              : 'bg-slate-900 text-white hover:bg-slate-800'
          }`}
        >
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          <span>{isStepDone ? '已完成此步' : '标记完成此步'}</span>
        </button>

        <button
          type="button"
          onClick={() => onSyncStep3D(step)}
          className="min-h-[44px] rounded-2xl border border-white/80 bg-white/75 px-3 text-xs font-medium text-slate-700 hover:bg-white whitespace-nowrap cursor-pointer"
        >
          聚焦3D
        </button>

        <button
          type="button"
          disabled={activeStepIndex <= 0}
          onClick={() => onSelectStep(activeStepIndex - 1)}
          aria-label="上一步"
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-2xl border border-white/80 bg-white/75 text-slate-700 hover:bg-white disabled:opacity-35 cursor-pointer"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          disabled={activeStepIndex >= routine.steps.length - 1}
          onClick={() => onSelectStep(activeStepIndex + 1)}
          aria-label="下一步"
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-2xl border border-white/80 bg-white/75 text-slate-700 hover:bg-white disabled:opacity-35 cursor-pointer"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
};
