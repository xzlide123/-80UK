import React from 'react';
import { X } from 'lucide-react';
import { TORQUE_QUICK_TABLE } from '../data/bigNine80Data';

interface ToolsTorqueModalProps {
  open: boolean;
  onClose: () => void;
}

const ESSENTIAL_TOOLS = [
  '2 / 3 / 4 / 5 / 6mm 内六角扳手一套（强烈建议带扭力扳手）',
  '12速链条魔术扣钳 + 链条磨损量尺（12速 0.5% 必换）',
  '12齿飞轮与中锁碟片两用套筒（TL-LR15）+ 12速飞轮链条鞭',
  '16齿 BSA 外置中轴扳手（TL-FC32）+ 梅花预压工具（TL-FC16）+ 15mm 脚踏扳手',
  'MT200 油压碟刹防抱死运输块 ×2 + 99% 异丙醇酒精',
  '环保链条脱脂剂 + 干/湿链条油 + 防水聚脲黄油 + 前叉避震硅油',
];

export const ToolsTorqueModal: React.FC<ToolsTorqueModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="美利达大九80 扭矩参数与拆洗工具速查表"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 backdrop-blur-[3px] sm:items-center sm:p-4"
    >
      <div className="glass-sheet flex max-h-[88vh] w-full max-w-2xl flex-col rounded-t-3xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-slate-900/8 px-5 py-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              美利达大九80 · 扭矩与居家工具速查
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              BIG.NINE TFS III · RockShox Judy TK · Shimano Deore 1x12 · BR-MT200
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭速查表"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-2xl bg-white/55 text-slate-600 hover:bg-white hover:text-slate-900 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4 workshop-scroll space-y-6">
          {/* Torque Table */}
          <section>
            <h3 className="text-sm font-semibold text-slate-900">核心锁紧扭矩表 (N·m)</h3>
            <div className="mt-2.5 overflow-x-auto rounded-2xl border border-white/80 bg-white/60">
              <table className="w-full text-left text-xs">
                <thead className="bg-white/70 text-slate-600 border-b border-slate-900/8">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">部位</th>
                    <th className="px-3 py-2.5 font-semibold">紧固件</th>
                    <th className="px-3 py-2.5 font-semibold">推荐扭矩</th>
                    <th className="px-3 py-2.5 font-semibold">对应工具</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-900/6 text-slate-800">
                  {TORQUE_QUICK_TABLE.map((row) => (
                    <tr key={row.part} className="hover:bg-white/75">
                      <td className="px-3 py-2.5 font-medium whitespace-nowrap">{row.part}</td>
                      <td className="px-3 py-2.5 text-slate-600">{row.fastener}</td>
                      <td className="px-3 py-2.5 font-mono-num font-semibold text-blue-700 whitespace-nowrap">
                        {row.torque}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">{row.tool}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Essential Home Tools */}
          <section>
            <h3 className="text-sm font-semibold text-slate-900">居家拆洗保养工具清单</h3>
            <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-700">
              {ESSENTIAL_TOOLS.map((tool, i) => (
                <li
                  key={tool}
                  className="flex items-start gap-2.5 rounded-xl border border-white/80 bg-white/60 px-3 py-2"
                >
                  <span className="font-mono-num font-semibold text-blue-700">
                    0{i + 1}.
                  </span>
                  <span>{tool}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Two Golden Thread Mnemonics */}
          <section className="rounded-2xl border border-amber-200/80 bg-amber-50/80 p-3.5 text-xs leading-relaxed text-amber-950">
            <p className="font-semibold text-amber-900">拆装必背双口诀（永不拧滑牙）</p>
            <p className="mt-1.5">
              1. <strong>拆脚踏</strong>：扳手放在曲柄上方，左右两侧一律<strong>朝后轮方向拧松</strong>。<br />
              2. <strong>拆 BSA 中轴</strong>：套筒卡紧左右碗杯，左右两侧一律<strong>朝前轮方向拧松</strong>（右反牙、左正牙）。
            </p>
          </section>
        </div>
      </div>
    </div>
  );
};
