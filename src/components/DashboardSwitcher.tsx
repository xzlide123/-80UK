import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  BookOpen,
  Brain,
  ClipboardCheck,
  Gauge,
  Layers,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { WorkspaceTab } from './TopBar';
import { formatMaintenanceDate } from '../utils/bikeLogic';

interface DashboardSwitcherProps {
  open: boolean;
  activeTab: WorkspaceTab;
  explodePct: number;
  xrayMode: boolean;
  routineCompleted: number;
  routineTotal: number;
  routineName: string;
  lastMaintenanceAt: string | null;
  bestQuizScore: number;
  masteredCount: number;
  frontPsi: number;
  rearPsi: number;
  odometerKm: number;
  dueCount: number;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onSelectTab: (tab: WorkspaceTab) => void;
  onOpenBikeStatus: () => void;
  onOpenCatalog: () => void;
  onOpenTorque: () => void;
  onClose: () => void;
}

interface RadialGaugeProps {
  percent: number;
  color: string;
  label: string;
}

const RadialGauge: React.FC<RadialGaugeProps> = ({ percent, color, label }) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = 20;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ * (1 - clamped / 100);

  return (
    <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
      <svg className="h-12 w-12 -rotate-90" viewBox="0 0 48 48" aria-hidden="true">
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          stroke="rgba(148, 163, 184, 0.25)"
          strokeWidth="4"
        />
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 220ms cubic-bezier(0.16, 1, 0.3, 1)' }}
        />
      </svg>
      <span className="font-mono-num absolute text-[11px] font-bold text-slate-900">
        {label}
      </span>
    </div>
  );
};

export const DashboardSwitcher: React.FC<DashboardSwitcherProps> = ({
  open,
  activeTab,
  explodePct,
  xrayMode,
  routineCompleted,
  routineTotal,
  routineName,
  lastMaintenanceAt,
  bestQuizScore,
  masteredCount,
  frontPsi,
  rearPsi,
  odometerKm,
  dueCount,
  soundEnabled,
  onToggleSound,
  onSelectTab,
  onOpenBikeStatus,
  onOpenCatalog,
  onOpenTorque,
  onClose,
}) => {
  const maintenancePct = routineTotal > 0 ? Math.round((routineCompleted / routineTotal) * 100) : 0;
  const quizPct = Math.round((bestQuizScore / 8) * 100);
  const statusGaugePct =
    dueCount > 0 ? 100 : Math.max(24, Math.min(100, Math.round(((frontPsi + rearPsi) / 96) * 100)));

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="仪表盘功能切换卡片"
          className="fixed inset-0 z-40 flex items-end justify-center px-3 pb-[84px] sm:pb-[92px]"
        >
          {/* Click-outside light frosted scrim */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-900/20 backdrop-blur-[3px]"
          />

          {/* Floating Glass Cockpit Dashboard Deck */}
          <motion.div
            data-testid="dashboard-switcher-deck"
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="glass-sheet relative z-10 w-full max-w-[820px] rounded-3xl p-4 sm:p-5"
          >
            {/* Deck Header */}
            <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-slate-900/8">
              <div>
                <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                  功能仪表盘切换
                </h2>
                <p className="text-[11px] text-slate-500">
                  点选卡片直达对应工作区 · 实时同步当前大九80状态
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭功能仪表盘"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-2xl bg-white/60 text-slate-600 hover:bg-white transition-colors cursor-pointer"
              >
                <X className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
            </div>

            {/* 4 Cockpit Telemetry Mode Cards (2x2 on mobile, 4-col on desktop) */}
            <div className="mt-3.5 grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
              {/* Card 1: 3D Anatomy Explore */}
              <button
                type="button"
                onClick={() => {
                  onSelectTab('explore');
                  onClose();
                }}
                aria-label="切换到构造分解3D视图"
                className={`group flex flex-col justify-between rounded-2xl p-3.5 text-left transition-all cursor-pointer ${
                  activeTab === 'explore'
                    ? 'bg-blue-600/12 ring-2 ring-blue-600/80 shadow-sm'
                    : 'bg-white/62 hover:bg-white/88 border border-white/80'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <RadialGauge
                    percent={explodePct}
                    color="#0F62C5"
                    label={`${explodePct}%`}
                  />
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-xl transition-colors ${
                      activeTab === 'explore'
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-900/6 text-slate-600 group-hover:bg-blue-600/10 group-hover:text-blue-700'
                    }`}
                  >
                    <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>
                <div className="mt-3">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-display text-sm font-bold text-slate-900">
                      构造分解
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-blue-700 transition-colors" aria-hidden="true" />
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-600 truncate">
                    {xrayMode ? '车架透视已开启' : '14部件 3D交互'}
                  </p>
                </div>
              </button>

              {/* Card 2: Step-by-Step Maintenance */}
              <button
                type="button"
                onClick={() => {
                  onSelectTab('maintenance');
                  onClose();
                }}
                aria-label="切换到拆洗保养步骤"
                className={`group flex flex-col justify-between rounded-2xl p-3.5 text-left transition-all cursor-pointer ${
                  activeTab === 'maintenance'
                    ? 'bg-emerald-600/12 ring-2 ring-emerald-600/80 shadow-sm'
                    : 'bg-white/62 hover:bg-white/88 border border-white/80'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <RadialGauge
                    percent={maintenancePct}
                    color="#059669"
                    label={`${routineCompleted}/${routineTotal}`}
                  />
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-xl transition-colors ${
                      activeTab === 'maintenance'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-900/6 text-slate-600 group-hover:bg-emerald-600/10 group-hover:text-emerald-700'
                    }`}
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>
                <div className="mt-3">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-display text-sm font-bold text-slate-900">
                      拆洗保养
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-emerald-700 transition-colors" aria-hidden="true" />
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-600 truncate">
                    {lastMaintenanceAt ? formatMaintenanceDate(lastMaintenanceAt) : routineName}
                  </p>
                </div>
              </button>

              {/* Card 3: Anatomy Memory Quiz */}
              <button
                type="button"
                onClick={() => {
                  onSelectTab('quiz');
                  onClose();
                }}
                aria-label="切换到构造记忆测验"
                className={`group flex flex-col justify-between rounded-2xl p-3.5 text-left transition-all cursor-pointer ${
                  activeTab === 'quiz'
                    ? 'bg-indigo-600/12 ring-2 ring-indigo-600/80 shadow-sm'
                    : 'bg-white/62 hover:bg-white/88 border border-white/80'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <RadialGauge
                    percent={quizPct}
                    color="#4F46E5"
                    label={`${bestQuizScore}/8`}
                  />
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-xl transition-colors ${
                      activeTab === 'quiz'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-900/6 text-slate-600 group-hover:bg-indigo-600/10 group-hover:text-indigo-700'
                    }`}
                  >
                    <Brain className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>
                <div className="mt-3">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-display text-sm font-bold text-slate-900">
                      记忆测验
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-indigo-700 transition-colors" aria-hidden="true" />
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-600 truncate">
                    已掌握 {masteredCount}/14 部件
                  </p>
                </div>
              </button>

              {/* Card 4: Tire PSI, Fork Preload & Logbook */}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenBikeStatus();
                }}
                aria-label="打开车况调校与保养日志"
                className={`group flex flex-col justify-between rounded-2xl p-3.5 text-left transition-all cursor-pointer ${
                  dueCount > 0
                    ? 'bg-amber-50/85 border border-amber-300/80 hover:bg-amber-50'
                    : 'bg-white/62 hover:bg-white/88 border border-white/80'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <RadialGauge
                    percent={statusGaugePct}
                    color={dueCount > 0 ? '#D97706' : '#0284C7'}
                    label={`${frontPsi}/${rearPsi}`}
                  />
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-xl transition-colors ${
                      dueCount > 0
                        ? 'bg-amber-500 text-white'
                        : 'bg-slate-900/6 text-slate-600 group-hover:bg-sky-600/10 group-hover:text-sky-700'
                    }`}
                  >
                    <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>
                <div className="mt-3">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-display text-sm font-bold text-slate-900">
                      车况日志
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-sky-700 transition-colors" aria-hidden="true" />
                  </div>
                  <p className="mt-0.5 font-mono-num text-[11px] text-slate-600 truncate">
                    {dueCount > 0 ? `${dueCount} 项待保养` : `${odometerKm} km · PSI`}
                  </p>
                </div>
              </button>
            </div>

            {/* Compact Bottom Utility Strip inside Switcher */}
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2 pt-3 border-t border-slate-900/8">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCatalog();
                }}
                className="flex min-h-[42px] items-center justify-between rounded-xl bg-white/55 px-3.5 text-xs font-medium text-slate-800 hover:bg-white/90 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 whitespace-nowrap">
                  <BookOpen className="h-3.5 w-3.5 text-blue-700 shrink-0" aria-hidden="true" />
                  <span>14 部件目录</span>
                </span>
                <span className="font-mono-num text-[11px] text-slate-500 whitespace-nowrap">14 项</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenTorque();
                }}
                className="flex min-h-[42px] items-center justify-between rounded-xl bg-white/55 px-3.5 text-xs font-medium text-slate-800 hover:bg-white/90 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 whitespace-nowrap">
                  <Wrench className="h-3.5 w-3.5 text-slate-700 shrink-0" aria-hidden="true" />
                  <span>扭矩与工具</span>
                </span>
                <span className="font-mono-num text-[11px] text-slate-500 whitespace-nowrap">N·m</span>
              </button>
              <button
                type="button"
                onClick={onToggleSound}
                aria-pressed={soundEnabled}
                aria-label="切换机械音效设置"
                className={`flex min-h-[42px] items-center justify-between rounded-xl px-3.5 text-xs font-medium transition-colors cursor-pointer ${
                  soundEnabled
                    ? 'bg-blue-600/12 text-blue-900 hover:bg-blue-600/18'
                    : 'bg-white/55 text-slate-600 hover:bg-white/90'
                }`}
              >
                <span className="flex items-center gap-2 whitespace-nowrap">
                  {soundEnabled ? (
                    <Volume2 className="h-3.5 w-3.5 text-blue-700 shrink-0" aria-hidden="true" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  )}
                  <span>机械音效</span>
                </span>
                <span className="font-mono-num text-[11px] font-semibold whitespace-nowrap">
                  {soundEnabled ? '已开启' : '已静音'}
                </span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
