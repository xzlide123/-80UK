import React, { useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Focus,
  Layers,
  List,
  Wrench,
  X,
} from 'lucide-react';
import {
  BIG_NINE_80_PARTS,
  BikePartSpec,
  PartId,
} from '../data/bigNine80Data';

interface PartInspectorSheetProps {
  selectedPart: BikePartSpec | null;
  catalogOpen: boolean;
  dockCollapsed?: boolean;
  masteredPartIds: PartId[];
  onSelectPart: (partId: PartId) => void;
  onFocusPart3D: (part: BikePartSpec) => void;
  onExplodePart3D: (part: BikePartSpec) => void;
  onSimulateBoltTorque: (torqueSpec: string, mode?: 'tighten' | 'loosen') => void;
  onClose: () => void;
  onOpenCatalog: () => void;
}

type DetailSubTab = 'stack' | 'disassembly' | 'cleaning';

export const PartInspectorSheet: React.FC<PartInspectorSheetProps> = ({
  selectedPart,
  catalogOpen,
  dockCollapsed = false,
  masteredPartIds,
  onSelectPart,
  onFocusPart3D,
  onExplodePart3D,
  onSimulateBoltTorque,
  onClose,
  onOpenCatalog,
}) => {
  const [subTab, setSubTab] = useState<DetailSubTab>('stack');
  const [torqueFlash, setTorqueFlash] = useState(false);

  if (!selectedPart && !catalogOpen) return null;

  const handleTightenClick = () => {
    if (!selectedPart) return;
    onSimulateBoltTorque(selectedPart.torqueSpec, 'tighten');
    setTorqueFlash(true);
    window.setTimeout(() => setTorqueFlash(false), 750);
  };

  const masteredSet = new Set(masteredPartIds);
  const currentIdx = selectedPart
    ? BIG_NINE_80_PARTS.findIndex((p) => p.id === selectedPart.id)
    : -1;

  const handleStepPart = (delta: number) => {
    if (currentIdx < 0) return;
    const nextIdx = (currentIdx + delta + BIG_NINE_80_PARTS.length) % BIG_NINE_80_PARTS.length;
    onSelectPart(BIG_NINE_80_PARTS[nextIdx].id);
  };

  return (
    <aside
      aria-label={selectedPart ? `${selectedPart.name} 构造与拆洗详情` : '14部件目录'}
      className={`glass-sheet pointer-events-auto fixed left-2.5 right-2.5 bottom-[78px] z-30 flex max-h-[54vh] flex-col rounded-3xl md:top-20 md:right-5 md:left-auto md:max-h-none md:w-[390px] ${
        dockCollapsed ? 'md:bottom-[118px]' : 'md:bottom-[216px]'
      }`}
    >
      {/* Mobile Drag Handle */}
      <div className="flex justify-center pt-2.5 pb-1 md:hidden">
        <div className="h-1 w-10 rounded-full bg-slate-400/50" />
      </div>

      {catalogOpen || !selectedPart ? (
        <>
          <div className="flex items-center justify-between border-b border-slate-900/8 px-4 py-3">
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900">
                大九80 全车 14 个核心部件目录
              </h2>
              <p className="text-xs text-slate-500">
                点击任意部件，3D模型自动聚焦并显示分解与拆洗步骤
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭部件目录"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-2xl bg-white/55 text-slate-600 hover:bg-white transition-colors cursor-pointer"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-3 py-2 workshop-scroll divide-y divide-slate-900/6">
            {BIG_NINE_80_PARTS.map((part) => {
              const isMastered = masteredSet.has(part.id);
              return (
                <button
                  key={part.id}
                  type="button"
                  onClick={() => onSelectPart(part.id)}
                  className="flex w-full min-h-[54px] items-center justify-between gap-3 rounded-2xl px-2.5 py-2.5 text-left hover:bg-white/65 transition-colors cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono-num font-semibold text-blue-700">
                        {String(part.orderIndex).padStart(2, '0')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{part.systemLabel}</span>
                      {isMastered && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-700 font-medium">已牢记</span>
                        </>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-sm font-semibold text-slate-900">
                      {part.name}
                    </p>
                    <p className="truncate text-xs text-slate-500">{part.modelSpec}</p>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <>
          {/* Selected Part Header */}
          <div className="border-b border-slate-900/8 px-4 pt-2.5 pb-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono-num font-semibold text-blue-700">
                    {String(selectedPart.orderIndex).padStart(2, '0')} / 14
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedPart.systemLabel}</span>
                </div>
                <h2 className="mt-0.5 font-display text-base font-bold text-slate-900 leading-snug">
                  {selectedPart.name}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
                  {selectedPart.modelSpec}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭部件详情"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-2xl bg-white/55 text-slate-600 hover:bg-white shrink-0 transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* Quick 3D Action Row */}
            <div className="mt-2.5 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onFocusPart3D(selectedPart)}
                className="flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-2.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                <Focus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>3D特写</span>
              </button>
              <button
                type="button"
                onClick={() => onExplodePart3D(selectedPart)}
                className="flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-blue-600/35 bg-blue-600/12 px-2.5 text-xs font-medium text-blue-800 hover:bg-blue-600/18 whitespace-nowrap cursor-pointer"
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span>局部分解</span>
              </button>
              <button
                type="button"
                onClick={onOpenCatalog}
                aria-label="返回14部件列表"
                className="flex min-h-[36px] items-center justify-center gap-1 rounded-xl border border-white/80 bg-white/65 px-2.5 text-xs font-medium text-slate-700 hover:bg-white whitespace-nowrap cursor-pointer"
              >
                <List className="h-3.5 w-3.5" aria-hidden="true" />
                <span>目录</span>
              </button>
              <button
                type="button"
                onClick={() => handleStepPart(-1)}
                aria-label="上一个部件"
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl border border-white/80 bg-white/65 text-slate-700 hover:bg-white cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => handleStepPart(1)}
                aria-label="下一个部件"
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl border border-white/80 bg-white/65 text-slate-700 hover:bg-white cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Scrollable Detail Content */}
          <div className="flex-1 overflow-y-auto px-4 py-3.5 workshop-scroll space-y-4">
            {/* Memory Cue Box */}
            <div className="rounded-2xl border border-blue-200/70 bg-blue-50/70 p-3">
              <p className="text-xs font-semibold text-blue-900">构造记忆口诀</p>
              <p className="mt-1 text-xs leading-relaxed text-blue-950">
                {selectedPart.memoryCue}
              </p>
            </div>

            {/* Key Workshop Metadata (Clean unboxed rows) */}
            <dl className="space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2 border-b border-slate-900/6 pb-2">
                <dt className="text-slate-500 shrink-0">推荐扭矩</dt>
                <dd className="flex items-center gap-2 text-right">
                  <span className="font-mono-num font-semibold text-slate-900">
                    {selectedPart.torqueSpec}
                  </span>
                  <button
                    type="button"
                    onClick={handleTightenClick}
                    aria-label={`模拟拧紧${selectedPart.name}螺丝`}
                    className={`inline-flex min-h-[28px] items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      torqueFlash
                        ? 'bg-emerald-600 text-white'
                        : 'bg-blue-600/12 text-blue-800 hover:bg-blue-600/20'
                    }`}
                  >
                    <Wrench className="h-3 w-3" aria-hidden="true" />
                    <span>{torqueFlash ? '达标咔哒!' : '拧紧试听'}</span>
                  </button>
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3 border-b border-slate-900/6 pb-2">
                <dt className="text-slate-500 shrink-0">所需工具</dt>
                <dd className="text-slate-800 text-right">{selectedPart.tools.join(' · ')}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3 border-b border-slate-900/6 pb-2">
                <dt className="text-slate-500 shrink-0">润滑规范</dt>
                <dd className="text-slate-800 text-right">{selectedPart.lubrication}</dd>
              </div>
            </dl>

            {/* Sub-Tabs for Exploded Stack / Disassembly / Cleaning */}
            <div
              role="tablist"
              aria-label="部件详情子标签"
              className="grid grid-cols-3 gap-1 rounded-2xl bg-slate-900/6 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={subTab === 'stack'}
                onClick={() => setSubTab('stack')}
                className={`min-h-[34px] rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                  subTab === 'stack'
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                分解层级
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={subTab === 'disassembly'}
                onClick={() => setSubTab('disassembly')}
                className={`min-h-[34px] rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                  subTab === 'disassembly'
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                拆装步骤
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={subTab === 'cleaning'}
                onClick={() => setSubTab('cleaning')}
                className={`min-h-[34px] rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                  subTab === 'cleaning'
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                清洗与禁忌
              </button>
            </div>

            {subTab === 'stack' && (
              <div>
                <p className="text-xs leading-relaxed text-slate-600">{selectedPart.summary}</p>
                <ol className="mt-3 space-y-1.5">
                  {selectedPart.explodedStack.map((layer, idx) => (
                    <li
                      key={layer}
                      className="flex items-start gap-2.5 rounded-xl border border-white/80 bg-white/60 px-3 py-2 text-xs text-slate-800"
                    >
                      <span className="font-mono-num font-semibold text-blue-700 shrink-0">
                        L{idx + 1}
                      </span>
                      <span>{layer}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {subTab === 'disassembly' && (
              <ol className="space-y-2">
                {selectedPart.disassemblySteps.map((step, idx) => (
                  <li
                    key={step}
                    className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-800"
                  >
                    <span className="font-mono-num font-semibold text-slate-900 shrink-0">
                      0{idx + 1}.
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            )}

            {subTab === 'cleaning' && (
              <div className="space-y-3">
                <p className="text-xs leading-relaxed text-slate-700">
                  {selectedPart.cleaningGuide}
                </p>
                <div className="rounded-2xl border border-amber-200/80 bg-amber-50/80 p-3 text-xs leading-relaxed text-amber-950">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-900">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>避坑与安全警示</span>
                  </div>
                  <p className="mt-1">{selectedPart.warning}</p>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </aside>
  );
};
