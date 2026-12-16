import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Gauge,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  computeBikeSetupRecommendation,
  computeMaintenanceHealth,
  formatMaintenanceDate,
  LastServiceKmMap,
  MaintenanceLogCategory,
  MaintenanceLogEntry,
  TerrainType,
} from '../utils/bikeLogic';

interface BikeStatusModalProps {
  open: boolean;
  onClose: () => void;
  odometerKm: number;
  riderWeightKg: number;
  preferredTerrain: TerrainType;
  lastServiceKm: LastServiceKmMap;
  maintenanceLogs: MaintenanceLogEntry[];
  lastMaintenanceAt: string | null;
  onChangeRiderSetup: (weightKg: number, terrain: TerrainType) => void;
  onChangeOdometerKm: (km: number) => void;
  onMarkServiceDone: (serviceId: keyof LastServiceKmMap) => void;
  onAddLog: (entry: Omit<MaintenanceLogEntry, 'id'>) => void;
  onDeleteLog: (id: string) => void;
}

const TERRAIN_OPTIONS: Array<{ id: TerrainType; label: string; desc: string }> = [
  { id: 'commute', label: '铺装通勤', desc: '柏油/绿道低滚阻' },
  { id: 'xc_dry', label: '干硬土路 XC', desc: '综合林道/郊野' },
  { id: 'mud_rock', label: '泥泞碎石', desc: '高抓地/颠簸下坡' },
];

const LOG_CATEGORIES: Array<{ id: MaintenanceLogCategory; label: string; defaultTitle: string }> = [
  { id: 'quick_wash', label: '骑后快洗', defaultTitle: '骑后快洗、镀铬内管护理与链条滴油' },
  { id: 'drivetrain_deep', label: '传动深洗', defaultTitle: 'Deore 1×12 链条/10-51T飞轮/13T导轮深度拆洗' },
  { id: 'full_overhaul', label: '全车大保', defaultTitle: 'BSA中轴、碗组、前叉与油刹全车大保养' },
  { id: 'custom', label: '自定义', defaultTitle: '' },
];

const CATEGORY_LABELS: Record<MaintenanceLogCategory, string> = {
  quick_wash: '骑后快洗',
  drivetrain_deep: '传动深洗',
  full_overhaul: '全车大保',
  custom: '维修/更换',
};

export const BikeStatusModal: React.FC<BikeStatusModalProps> = ({
  open,
  onClose,
  odometerKm,
  riderWeightKg,
  preferredTerrain,
  lastServiceKm,
  maintenanceLogs,
  lastMaintenanceAt,
  onChangeRiderSetup,
  onChangeOdometerKm,
  onMarkServiceDone,
  onAddLog,
  onDeleteLog,
}) => {
  const [modalTab, setModalTab] = useState<'setup' | 'logs'>('setup');
  const [logCategory, setLogCategory] = useState<MaintenanceLogCategory>('quick_wash');
  const [logTitle, setLogTitle] = useState<string>(LOG_CATEGORIES[0].defaultTitle);
  const [logOdoInput, setLogOdoInput] = useState<string>(String(odometerKm));
  const [logNote, setLogNote] = useState<string>('');
  const [formError, setFormError] = useState<string>('');

  const setupRec = useMemo(
    () => computeBikeSetupRecommendation(riderWeightKg, preferredTerrain),
    [riderWeightKg, preferredTerrain]
  );

  const healthItems = useMemo(
    () => computeMaintenanceHealth(odometerKm, lastServiceKm),
    [odometerKm, lastServiceKm]
  );

  if (!open) return null;

  const handleCategoryChange = (cat: MaintenanceLogCategory) => {
    setLogCategory(cat);
    const preset = LOG_CATEGORIES.find((c) => c.id === cat);
    if (preset && preset.defaultTitle) {
      setLogTitle(preset.defaultTitle);
    } else if (cat === 'custom') {
      setLogTitle('');
    }
    setFormError('');
  };

  const handleSubmitLog = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = logTitle.trim();
    if (!trimmed) {
      setFormError('请填写保养或更换项目名称');
      return;
    }
    const parsedOdo = logOdoInput.trim() === '' ? odometerKm : Number(logOdoInput);
    if (Number.isNaN(parsedOdo) || parsedOdo < 0) {
      setFormError('里程数需为非负数字');
      return;
    }
    onAddLog({
      dateIso: new Date().toISOString(),
      category: logCategory,
      title: trimmed,
      odometerKm: Math.round(parsedOdo),
      note: logNote.trim() || undefined,
    });
    setLogNote('');
    setFormError('');
    setLogOdoInput(String(Math.max(odometerKm, Math.round(parsedOdo))));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bike-status-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/35 backdrop-blur-[3px] p-0 sm:p-4"
    >
      <div className="glass-sheet flex max-h-[90vh] w-full max-w-2xl flex-col rounded-t-3xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-900/8 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0A3D8F] to-[#1877E8] text-white shadow-sm">
              <Gauge className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="bike-status-modal-title"
                className="font-display text-base font-bold text-slate-900"
              >
                大九80 车况调校与保养日志
              </h2>
              <p className="text-xs text-slate-500">
                29×2.2&quot; 胎压 · Judy TK 预压 · 里程保养倒计时 · 本地持久化
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭车况与保养日志弹窗"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-2xl bg-white/55 text-slate-600 hover:bg-white cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div className="flex border-b border-slate-900/8 bg-white/35 px-5">
          <button
            type="button"
            onClick={() => setModalTab('setup')}
            className={`flex min-h-[44px] items-center gap-1.5 border-b-2 px-3 text-sm font-medium transition-colors cursor-pointer ${
              modalTab === 'setup'
                ? 'border-blue-600 text-slate-900 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Gauge className="h-4 w-4" aria-hidden="true" />
            <span>胎压前叉与里程预警</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setModalTab('logs');
              setLogOdoInput(String(odometerKm));
            }}
            className={`flex min-h-[44px] items-center gap-1.5 border-b-2 px-3 text-sm font-medium transition-colors cursor-pointer ${
              modalTab === 'logs'
                ? 'border-blue-600 text-slate-900 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <ClipboardList className="h-4 w-4" aria-hidden="true" />
            <span>保养记录本 ({maintenanceLogs.length})</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 workshop-scroll">
          {modalTab === 'setup' ? (
            <>
              {/* Section 1: Tire PSI & RockShox Judy Coil Preload Calculator */}
              <section className="rounded-2xl border border-white/80 bg-white/55 p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                    K1080 29×2.2&quot; 胎压 &amp; RockShox Judy TK 预压速算
                  </h3>
                  <span className="font-mono-num text-xs font-semibold text-slate-900">
                    骑手含装备体重：{riderWeightKg} kg
                  </span>
                </div>

                {/* Weight Slider */}
                <div className="flex items-center gap-3">
                  <span className="text-xs text-slate-500 font-mono-num shrink-0">45 kg</span>
                  <input
                    type="range"
                    min={45}
                    max={120}
                    step={1}
                    value={riderWeightKg}
                    aria-label="骑手含装备体重滑块"
                    onChange={(e) => onChangeRiderSetup(Number(e.target.value), preferredTerrain)}
                    className="explode-slider flex-1"
                  />
                  <span className="text-xs text-slate-500 font-mono-num shrink-0">120 kg</span>
                </div>

                {/* Terrain Selector */}
                <div className="grid grid-cols-3 gap-2" role="group" aria-label="选择骑行路况">
                  {TERRAIN_OPTIONS.map((opt) => {
                    const active = preferredTerrain === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeRiderSetup(riderWeightKg, opt.id)}
                        className={`flex min-h-[48px] flex-col items-center justify-center rounded-2xl border px-2 py-1.5 text-center transition-colors cursor-pointer ${
                          active
                            ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                            : 'border-white/80 bg-white/70 text-slate-700 hover:bg-white'
                        }`}
                      >
                        <span className="text-xs font-semibold">{opt.label}</span>
                        <span
                          className={`text-[10px] ${
                            active ? 'text-blue-100' : 'text-slate-500'
                          }`}
                        >
                          {opt.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Computed Output Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <div
                    data-testid="front-psi-card"
                    className="rounded-2xl border border-white/80 bg-white/75 p-3"
                  >
                    <p className="text-[11px] font-medium text-slate-500">前轮推荐胎压</p>
                    <p className="mt-1 font-mono-num text-xl font-bold text-slate-900">
                      {setupRec.frontPsi} <span className="text-xs font-medium text-slate-500">PSI</span>
                    </p>
                    <p className="font-mono-num text-[11px] text-slate-500">约 {setupRec.frontBar} Bar</p>
                  </div>
                  <div
                    data-testid="rear-psi-card"
                    className="rounded-2xl border border-white/80 bg-white/75 p-3"
                  >
                    <p className="text-[11px] font-medium text-slate-500">后轮推荐胎压</p>
                    <p className="mt-1 font-mono-num text-xl font-bold text-blue-700">
                      {setupRec.rearPsi} <span className="text-xs font-medium text-blue-600">PSI</span>
                    </p>
                    <p className="font-mono-num text-[11px] text-slate-500">约 {setupRec.rearBar} Bar</p>
                  </div>
                  <div className="col-span-2 sm:col-span-1 rounded-2xl border border-white/80 bg-white/75 p-3">
                    <p className="text-[11px] font-medium text-slate-500">Judy 100mm SAG 目标</p>
                    <p className="mt-1 font-mono-num text-sm font-bold text-slate-900">
                      {setupRec.sagTargetMm}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-600">{setupRec.forkPreloadTurns}</p>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-slate-600">{setupRec.terrainTip}</p>
              </section>

              {/* Section 2: Odometer & Maintenance Interval Countdown */}
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                    累计里程与保养倒计时
                  </h3>
                  <div className="flex items-center gap-1.5">
                    <label htmlFor="odometer-input" className="text-xs text-slate-600">
                      当前总里程
                    </label>
                    <input
                      id="odometer-input"
                      type="number"
                      min={0}
                      max={99999}
                      value={odometerKm}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (!Number.isNaN(v) && v >= 0) onChangeOdometerKm(Math.round(v));
                      }}
                      className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-right font-mono-num text-xs font-semibold text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                    <span className="text-xs text-slate-500">km</span>
                    <button
                      type="button"
                      onClick={() => onChangeOdometerKm(odometerKm + 25)}
                      className="min-h-[34px] rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      +25
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeOdometerKm(odometerKm + 100)}
                      className="min-h-[34px] rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      +100
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {healthItems.map((item) => {
                    const barColor =
                      item.status === 'due'
                        ? 'bg-red-600'
                        : item.status === 'soon'
                        ? 'bg-amber-500'
                        : 'bg-emerald-600';
                    const badgeStyle =
                      item.status === 'due'
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : item.status === 'soon'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-200';
                    const statusText =
                      item.status === 'due'
                        ? '建议立即保养'
                        : item.status === 'soon'
                        ? `还剩 ${item.remainingKm} km`
                        : `状态良好 · 余 ${item.remainingKm} km`;

                    return (
                      <div
                        key={item.id}
                        className="rounded-2xl border border-white/80 bg-white/65 p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-slate-900">{item.label}</p>
                            <p className="text-xs text-slate-500">{item.actionHint}</p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded-md border px-2 py-0.5 font-mono-num text-[11px] font-semibold ${badgeStyle}`}
                            >
                              {statusText}
                            </span>
                            <button
                              type="button"
                              onClick={() => onMarkServiceDone(item.id)}
                              className="flex min-h-[34px] items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>已保养重置</span>
                            </button>
                          </div>
                        </div>
                        <div className="mt-2.5 flex items-center gap-2.5">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full transition-all ${barColor}`}
                              style={{ width: `${item.percentUsed}%` }}
                            />
                          </div>
                          <span className="font-mono-num text-[11px] text-slate-500 shrink-0">
                            {item.sinceLastKm} / {item.intervalKm} km
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          ) : (
            <>
              {/* Summary Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/80 bg-white/60 px-4 py-3 text-xs">
                <span className="flex items-center gap-1.5 font-medium text-slate-700">
                  <CalendarClock className="h-4 w-4 text-blue-700" aria-hidden="true" />
                  <span>
                    最近一次保养日期：
                    <strong className="font-mono-num text-slate-900">
                      {formatMaintenanceDate(lastMaintenanceAt)}
                    </strong>
                  </span>
                </span>
                <span className="font-mono-num text-slate-600">
                  当前表显：<strong className="text-slate-900">{odometerKm} km</strong>
                </span>
              </div>

              {/* Add Log Form */}
              <form
                onSubmit={handleSubmitLog}
                className="rounded-2xl border border-white/80 bg-white/65 p-4 space-y-3"
              >
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="保养记录分类">
                  {LOG_CATEGORIES.map((cat) => {
                    const active = logCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => handleCategoryChange(cat.id)}
                        className={`min-h-[34px] rounded-xl px-2.5 text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-blue-600 text-white'
                            : 'bg-white/75 text-slate-700 hover:bg-white'
                        }`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="log-title-input"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      保养/维修项目
                    </label>
                    <input
                      id="log-title-input"
                      type="text"
                      value={logTitle}
                      onChange={(e) => {
                        setLogTitle(e.target.value);
                        if (formError) setFormError('');
                      }}
                      placeholder="例如：更换 CN-M6100 12速链条 / 清洗后拨导轮"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="log-odo-input"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      记录里程 (km)
                    </label>
                    <input
                      id="log-odo-input"
                      type="number"
                      min={0}
                      max={99999}
                      value={logOdoInput}
                      onChange={(e) => setLogOdoInput(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-num text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="log-note-input"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    备注（链条拉伸度、来令片厚度、所用润滑油等，选填）
                  </label>
                  <input
                    id="log-note-input"
                    type="text"
                    value={logNote}
                    onChange={(e) => setLogNote(e.target.value)}
                    placeholder="例如：链条量尺 0.25%，干性链条油，前30/后33 PSI"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                {formError && (
                  <p role="alert" className="text-xs font-medium text-red-600">
                    {formError}
                  </p>
                )}

                <button
                  type="submit"
                  className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 text-sm font-medium text-white hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>记入保养档案</span>
                </button>
              </form>

              {/* Log History List */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  历史记录 ({maintenanceLogs.length})
                </h3>
                {maintenanceLogs.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-7 text-center text-xs text-slate-500">
                    暂无手动保养记录。每次洗车、换链或拆洗飞轮后记一笔，随时追溯大九80车况。
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {maintenanceLogs.map((log) => (
                      <li
                        key={log.id}
                        className="flex items-start justify-between gap-3 rounded-2xl border border-white/80 bg-white/70 px-3.5 py-3"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">
                              {CATEGORY_LABELS[log.category]}
                            </span>
                            <span className="font-mono-num text-xs text-slate-500">
                              {formatMaintenanceDate(log.dateIso)}
                            </span>
                            {log.odometerKm !== undefined && (
                              <span className="font-mono-num text-xs font-semibold text-emerald-700">
                                {log.odometerKm} km
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-sm font-semibold text-slate-900">{log.title}</p>
                          {log.note && (
                            <p className="mt-0.5 text-xs text-slate-600">{log.note}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteLog(log.id)}
                          aria-label={`删除记录「${log.title}」`}
                          className="flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
