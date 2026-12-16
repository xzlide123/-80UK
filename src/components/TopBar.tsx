import React, { useState } from 'react';
import { BookOpen, Download, Volume2, VolumeX, Wrench } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { formatMaintenanceDate } from '../utils/bikeLogic';

export type WorkspaceTab = 'explore' | 'maintenance' | 'quiz';

interface TopBarProps {
  lastMaintenanceAt: string | null;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onOpenTorqueRef: () => void;
  onOpenCatalog: () => void;
}

/**
 * Minimalist floating frosted-glass header. Primary navigation lives in the
 * bottom navigation dock & dashboard card switcher so the upper 3D canvas stays
 * clean, airy, and unobstructed.
 */
export const TopBar: React.FC<TopBarProps> = ({
  lastMaintenanceAt,
  soundEnabled,
  onToggleSound,
  onOpenTorqueRef,
  onOpenCatalog,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  return (
    <>
      <header className="pointer-events-none fixed top-0 left-0 right-0 z-30 flex items-start justify-between gap-2 px-3 sm:px-6 pt-safe">
        {/* Minimalist Floating Glass Brand Lockup with Custom App Icon */}
        <div className="pointer-events-auto glass-surface flex items-center gap-2 sm:gap-2.5 rounded-2xl px-2 py-1.5 sm:px-3.5 sm:py-2 min-w-0">
          <div className="relative h-8 w-8 sm:h-9 sm:w-9 shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-[#0A3D8F] to-[#1877E8] shadow-sm ring-1 ring-white/60">
            <img
              src="/src/assets/images/bignine80_app_icon_1797388974708.jpg"
              alt="美利达大九80 应用图标"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
          <div className="flex flex-col justify-center min-w-0">
            <h1 className="font-display text-[13px] sm:text-base font-bold tracking-tight text-slate-900 whitespace-nowrap leading-tight">
              美利达大九80
            </h1>
            <p
              data-testid="explore-last-maintenance"
              className="mt-0.5 flex items-center gap-1 sm:gap-1.5 text-[10.5px] sm:text-[11px] text-slate-600 whitespace-nowrap truncate"
            >
              <span className="hidden sm:inline">29&quot; XC · Deore 1×12</span>
              <span aria-hidden="true" className="hidden sm:inline text-slate-400">
                ·
              </span>
              <span>
                最近保养{' '}
                <span
                  className={`font-mono-num ${
                    lastMaintenanceAt ? 'font-semibold text-blue-700' : 'text-slate-500'
                  }`}
                >
                  {formatMaintenanceDate(lastMaintenanceAt)}
                </span>
              </span>
            </p>
          </div>
        </div>

        {/* Minimalist Floating Utility Actions */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={install}
              aria-label="安装到手机桌面"
              className="glass-surface flex min-h-[40px] sm:min-h-[42px] items-center gap-1.5 rounded-2xl px-2.5 sm:px-3 text-xs font-semibold text-blue-700 hover:bg-white/85 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">安装应用</span>
            </button>
          )}
          {!isInstalled && !isInstallable && isIOS && (
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              aria-label="添加到主屏幕指南"
              className="glass-surface flex min-h-[40px] sm:min-h-[42px] items-center gap-1.5 rounded-2xl px-2.5 sm:px-3 text-xs font-medium text-slate-700 hover:bg-white/85 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">加到桌面</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleSound}
            aria-pressed={soundEnabled}
            aria-label={soundEnabled ? '关闭机械音效' : '开启机械音效'}
            title={soundEnabled ? '机械音效：已开启' : '机械音效：已静音'}
            className={`glass-surface flex min-h-[40px] min-w-[40px] sm:min-h-[42px] sm:px-3 items-center justify-center gap-1.5 rounded-2xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              soundEnabled
                ? 'text-blue-700 hover:bg-white/85'
                : 'text-slate-400 hover:text-slate-700 hover:bg-white/85'
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <VolumeX className="h-4 w-4" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{soundEnabled ? '音效开' : '已静音'}</span>
          </button>
          <button
            type="button"
            onClick={onOpenCatalog}
            aria-label="打开14部件目录"
            className="glass-surface flex min-h-[40px] sm:min-h-[42px] items-center gap-1 sm:gap-1.5 rounded-2xl px-2.5 sm:px-3.5 text-xs font-medium text-slate-800 hover:bg-white/85 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BookOpen className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
            <span>目录</span>
          </button>
          <button
            type="button"
            onClick={onOpenTorqueRef}
            aria-label="查看扭矩与工具速查表"
            className="glass-dark flex min-h-[40px] sm:min-h-[42px] items-center gap-1 sm:gap-1.5 rounded-2xl px-2.5 sm:px-4 text-xs font-medium text-white hover:bg-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
            <span>扭矩</span>
          </button>
        </div>
      </header>

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="glass-sheet w-full max-w-sm rounded-3xl p-6">
            <h2 className="font-display text-base font-bold text-slate-900">
              添加到手机主屏幕离线使用
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-700">
              1. 点击浏览器底部的<strong>分享</strong>按钮。<br />
              2. 下滑并点击<strong>添加到主屏幕</strong>，洗车时即可像原生 App 一样离线查阅 3D 分解图。
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 min-h-[44px] w-full rounded-2xl bg-slate-900 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
            >
              知道了
            </button>
          </div>
        </div>
      )}
    </>
  );
};
