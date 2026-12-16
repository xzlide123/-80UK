import React from 'react';
import {
  Brain,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Eye,
  Gauge,
  GitBranch,
  Layers,
  LayoutGrid,
  Pause,
  Play,
  RotateCcw,
  Tag,
} from 'lucide-react';
import {
  BikeSystemId,
  CAMERA_PRESETS,
  CameraPreset,
  SYSTEM_FILTERS,
} from '../data/bigNine80Data';
import { WorkspaceTab } from './TopBar';
import { FRAME_COLORWAYS, FrameColorwayId } from '../three/proceduralTextures';

interface BottomControlDockProps {
  activeTab: WorkspaceTab;
  onChangeTab: (tab: WorkspaceTab) => void;
  dashboardOpen: boolean;
  onToggleDashboard: () => void;
  onOpenBikeStatus: () => void;
  hasDueMaintenance: boolean;
  explodeAmount: number;
  onChangeExplode: (val: number, isPreset?: boolean) => void;
  activeSystem: BikeSystemId;
  onChangeSystem: (sys: BikeSystemId) => void;
  colorwayId: FrameColorwayId;
  onChangeColorway: (id: FrameColorwayId) => void;
  showLeaderLines: boolean;
  onToggleLeaderLines: () => void;
  xrayMode: boolean;
  onToggleXray: () => void;
  isSpinning: boolean;
  onToggleSpin: () => void;
  showPartLabels: boolean;
  onTogglePartLabels: () => void;
  onSelectCameraPreset: (preset: CameraPreset) => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}

export const BottomControlDock: React.FC<BottomControlDockProps> = ({
  activeTab,
  onChangeTab,
  dashboardOpen,
  onToggleDashboard,
  onOpenBikeStatus,
  hasDueMaintenance,
  explodeAmount,
  onChangeExplode,
  activeSystem,
  onChangeSystem,
  colorwayId,
  onChangeColorway,
  showLeaderLines,
  onToggleLeaderLines,
  xrayMode,
  onToggleXray,
  isSpinning,
  onToggleSpin,
  showPartLabels,
  onTogglePartLabels,
  onSelectCameraPreset,
  isCollapsed,
  onToggleCollapse,
}) => {
  const explodePct = Math.round(explodeAmount * 100);

  return (
    <div className="pointer-events-none fixed bottom-0 left-0 right-0 z-30 flex flex-col items-center px-2.5 sm:px-4 pb-safe">
      {/* Collapsible Frosted-Glass 3D Controls Tray (Explore Mode Only) */}
      {activeTab === 'explore' && (
        <div className="pointer-events-auto flex w-full max-w-[1160px] flex-col items-center mb-2">
          {/* Minimalist Glass Collapse / Expand Handle */}
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-expanded={!isCollapsed}
            aria-label={isCollapsed ? '展开分解与视角控制栏' : '收起分解与视角控制栏'}
            className="glass-card mb-1.5 flex min-h-[32px] items-center gap-1.5 rounded-full px-3.5 text-xs font-medium text-slate-700 hover:bg-white/85 transition-colors cursor-pointer"
          >
            {isCollapsed ? (
              <>
                <ChevronUp className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                <span>展开 3D 控制 ({explodePct}%)</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                <span>收起控制</span>
              </>
            )}
          </button>

          {!isCollapsed && (
            <div className="glass-surface w-full rounded-3xl p-2.5 sm:p-3">
              {/* Row 1: Exploded View Precision Slider + Quick Presets */}
              <div className="flex items-center gap-2 sm:gap-3">
                <div className="flex items-center gap-1.5 shrink-0 pl-1">
                  <span className="text-xs font-semibold text-slate-800 whitespace-nowrap">
                    分解
                  </span>
                  <span className="font-mono-num text-xs font-semibold text-blue-700 w-8 text-right">
                    {explodePct}%
                  </span>
                </div>

                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={explodePct}
                  aria-label="爆炸分解度滑块"
                  onChange={(e) => onChangeExplode(Number(e.target.value) / 100)}
                  className="explode-slider flex-1 min-w-[76px]"
                />

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onChangeExplode(0, true)}
                    className={`min-h-[32px] rounded-xl px-2.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      explodePct === 0
                        ? 'bg-slate-900 text-white'
                        : 'bg-white/65 text-slate-700 hover:bg-white'
                    }`}
                  >
                    整车
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeExplode(0.55, true)}
                    className={`hidden sm:inline-flex items-center min-h-[32px] rounded-xl px-2.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      explodePct >= 40 && explodePct <= 70
                        ? 'bg-slate-900 text-white'
                        : 'bg-white/65 text-slate-700 hover:bg-white'
                    }`}
                  >
                    半拆
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeExplode(1, true)}
                    className={`min-h-[32px] rounded-xl px-2.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      explodePct >= 90
                        ? 'bg-blue-600 text-white'
                        : 'bg-white/65 text-slate-700 hover:bg-white'
                    }`}
                  >
                    全分解
                  </button>
                </div>
              </div>

              {/* Row 2: System Filters, Colorways, Camera Presets, Inspection Toggles */}
              <div className="mt-2 flex items-center gap-1.5 overflow-x-auto border-t border-slate-900/8 pt-2 workshop-scroll xl:justify-between">
                <div
                  role="group"
                  aria-label="按系统筛选部件"
                  className="flex items-center gap-1 shrink-0"
                >
                  {SYSTEM_FILTERS.map((sf) => {
                    const active = activeSystem === sf.id;
                    return (
                      <button
                        key={sf.id}
                        type="button"
                        onClick={() => onChangeSystem(sf.id)}
                        className={`min-h-[34px] rounded-xl px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'bg-white/60 text-slate-700 hover:bg-white'
                        }`}
                      >
                        {sf.label}
                      </button>
                    );
                  })}
                </div>

                <div className="h-4 w-px bg-slate-900/10 shrink-0 xl:hidden" aria-hidden="true" />

                <div className="flex items-center gap-1 shrink-0">
                  {/* Real Big.Nine 80 Factory Paint Colorways */}
                  <div
                    role="group"
                    aria-label="实车涂装配色"
                    className="flex items-center gap-0.5 rounded-xl bg-white/60 px-1.5 min-h-[34px] shrink-0 border border-white/80"
                  >
                    {FRAME_COLORWAYS.map((cw) => {
                      const active = colorwayId === cw.id;
                      return (
                        <button
                          key={cw.id}
                          type="button"
                          onClick={() => onChangeColorway(cw.id)}
                          aria-pressed={active}
                          aria-label={`涂装：${cw.label}`}
                          title={cw.label}
                          className={`flex h-6 w-6 items-center justify-center rounded-full transition-all cursor-pointer ${
                            active
                              ? 'ring-2 ring-blue-600 ring-offset-1 bg-white'
                              : 'hover:scale-105 opacity-80 hover:opacity-100'
                          }`}
                        >
                          <span
                            className="h-4 w-4 rounded-full border border-black/15"
                            style={{ backgroundColor: cw.swatchHex }}
                          />
                        </button>
                      );
                    })}
                  </div>

                  {CAMERA_PRESETS.slice(0, 4).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectCameraPreset(preset)}
                      className="min-h-[34px] rounded-xl bg-white/65 border border-white/80 px-2 text-xs font-medium text-slate-700 hover:bg-white whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={onToggleXray}
                    aria-pressed={xrayMode}
                    aria-label="切换车架透视内走线"
                    title="透视车架（查看内走线与中轴/舵管）"
                    className={`flex min-h-[34px] items-center gap-1 rounded-xl border px-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      xrayMode
                        ? 'border-blue-600/60 bg-blue-600/14 text-blue-800'
                        : 'border-white/80 bg-white/65 text-slate-700 hover:bg-white'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>透视</span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleSpin}
                    aria-pressed={isSpinning}
                    aria-label="切换传动与轮组动态试转"
                    title="试转传动链条、曲柄、飞轮与轮组"
                    className={`flex min-h-[34px] items-center gap-1 rounded-xl border px-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      isSpinning
                        ? 'border-emerald-600/60 bg-emerald-600/14 text-emerald-800'
                        : 'border-white/80 bg-white/65 text-slate-700 hover:bg-white'
                    }`}
                  >
                    {isSpinning ? (
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>试转</span>
                  </button>

                  <button
                    type="button"
                    onClick={onTogglePartLabels}
                    aria-pressed={showPartLabels}
                    aria-label="切换3D部件悬浮标注"
                    title="在3D模型上显示14个部件名称标注"
                    className={`flex min-h-[34px] items-center gap-1 rounded-xl border px-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      showPartLabels
                        ? 'border-blue-600/60 bg-blue-600/14 text-blue-800'
                        : 'border-white/80 bg-white/65 text-slate-700 hover:bg-white'
                    }`}
                  >
                    <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>标注</span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleLeaderLines}
                    aria-pressed={showLeaderLines}
                    aria-label="切换分解轴线"
                    title="分解引导线"
                    className={`flex min-h-[34px] items-center gap-1 rounded-xl border px-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      showLeaderLines
                        ? 'border-blue-600/60 bg-blue-600/14 text-blue-800'
                        : 'border-white/80 bg-white/65 text-slate-700 hover:bg-white'
                    }`}
                  >
                    <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>轴线</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onChangeExplode(0, true);
                      onChangeSystem('all');
                      onSelectCameraPreset(CAMERA_PRESETS[0]);
                    }}
                    aria-label="重置3D视角与分解状态"
                    title="重置视角"
                    className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-xl border border-white/80 bg-white/65 text-slate-600 hover:bg-white shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Unified Floating Frosted-Glass Bottom Navigation Bar (Mobile & Desktop) */}
      <nav
        aria-label="底部主导航与仪表盘切换"
        className="pointer-events-auto glass-surface mb-1.5 grid w-full max-w-[440px] grid-cols-5 items-center rounded-full px-1.5 py-1"
      >
        <button
          type="button"
          onClick={() => onChangeTab('explore')}
          aria-current={activeTab === 'explore' ? 'page' : undefined}
          className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
            activeTab === 'explore'
              ? 'bg-blue-600/12 text-blue-700 font-semibold'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Layers className="h-4.5 w-4.5" aria-hidden="true" />
          <span>构造</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeTab('maintenance')}
          aria-current={activeTab === 'maintenance' ? 'page' : undefined}
          className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
            activeTab === 'maintenance'
              ? 'bg-emerald-600/12 text-emerald-700 font-semibold'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ClipboardCheck className="h-4.5 w-4.5" aria-hidden="true" />
          <span>保养</span>
        </button>

        {/* Center Signature Dashboard Card Switcher Hub */}
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={onToggleDashboard}
            aria-expanded={dashboardOpen}
            aria-label={dashboardOpen ? '关闭功能仪表盘切换' : '打开功能仪表盘切换'}
            className={`flex h-12 w-12 flex-col items-center justify-center rounded-full transition-all cursor-pointer shadow-md ${
              dashboardOpen
                ? 'bg-blue-600 text-white scale-95 ring-4 ring-blue-600/20'
                : 'bg-slate-900 text-white hover:bg-blue-700'
            }`}
          >
            <LayoutGrid
              className={`h-5 w-5 transition-transform duration-200 ${
                dashboardOpen ? 'rotate-45' : ''
              }`}
              aria-hidden="true"
            />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onChangeTab('quiz')}
          aria-current={activeTab === 'quiz' ? 'page' : undefined}
          className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
            activeTab === 'quiz'
              ? 'bg-indigo-600/12 text-indigo-700 font-semibold'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Brain className="h-4.5 w-4.5" aria-hidden="true" />
          <span>测验</span>
        </button>

        <button
          type="button"
          onClick={onOpenBikeStatus}
          aria-label="打开车况调校与保养日志"
          className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
            hasDueMaintenance
              ? 'bg-amber-500/14 text-amber-800 font-semibold'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Gauge className="h-4.5 w-4.5" aria-hidden="true" />
          <span>车况</span>
        </button>
      </nav>
    </div>
  );
};
