import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  HelpCircle,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { BIG_NINE_80_PARTS, PartId } from '../data/bigNine80Data';
import { QuizQuestion } from '../utils/bikeLogic';

interface MemoryQuizPanelProps {
  questions: QuizQuestion[];
  currentIndex: number;
  score: number;
  bestScore: number;
  answeredPartId: PartId | null;
  isCorrect: boolean | null;
  isFinished: boolean;
  onSubmitAnswer: (partId: PartId) => void;
  onNextQuestion: () => void;
  onRestartQuiz: () => void;
}

export const MemoryQuizPanel: React.FC<MemoryQuizPanelProps> = ({
  questions,
  currentIndex,
  score,
  bestScore,
  answeredPartId,
  isCorrect,
  isFinished,
  onSubmitAnswer,
  onNextQuestion,
  onRestartQuiz,
}) => {
  const [showQuickPick, setShowQuickPick] = useState(false);
  const currentQ = questions[currentIndex];
  const answeredPart = answeredPartId
    ? BIG_NINE_80_PARTS.find((p) => p.id === answeredPartId)
    : null;

  return (
    <aside
      aria-label="大九80 构造记忆测验"
      className="glass-sheet pointer-events-auto fixed left-2.5 right-2.5 bottom-[78px] z-30 rounded-3xl p-4 md:left-1/2 md:right-auto md:bottom-[86px] md:w-[660px] md:-translate-x-1/2"
    >
      {isFinished ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-medium text-indigo-700">本轮构造记忆测验已完成</p>
            <h2 className="mt-0.5 font-display text-lg font-bold text-slate-900">
              得分{' '}
              <span className="font-mono-num text-indigo-700">
                {score} / {questions.length}
              </span>
              <span className="ml-2 text-xs font-normal text-slate-500">
                历史最佳 {Math.max(bestScore, score)} / {questions.length}
              </span>
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              {score === questions.length
                ? '你已全面掌握美利达大九80的核心机械构造，可以自信上手居家拆洗！'
                : '可以再来一轮或切回分解图重点巩固薄弱部件。'}
            </p>
          </div>
          <button
            type="button"
            onClick={onRestartQuiz}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl bg-slate-900 px-5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>再来一轮</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Header Meta */}
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
            <div className="flex items-center gap-2">
              <span className="font-mono-num font-semibold text-slate-900">
                第 {currentIndex + 1} / {questions.length} 题
              </span>
              <span aria-hidden="true">·</span>
              <span data-testid="quiz-score" className="font-mono-num text-indigo-700 font-semibold">
                已答对 {score} 题
              </span>
              <span aria-hidden="true">·</span>
              <span>最佳 {bestScore}</span>
            </div>
            <button
              type="button"
              onClick={() => setShowQuickPick((v) => !v)}
              className="flex min-h-[32px] items-center gap-1 rounded-xl bg-white/60 px-2.5 text-xs font-medium text-slate-700 hover:bg-white transition-colors cursor-pointer"
            >
              <HelpCircle className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
              <span>{showQuickPick ? '收起列表' : '列表点选'}</span>
            </button>
          </div>

          {/* Question Prompt */}
          <div>
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 leading-snug">
              {currentQ.promptTitle}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">{currentQ.promptHint}</p>
          </div>

          {/* Feedback Banner when answered */}
          {answeredPartId !== null && (
            <div
              className={`rounded-2xl border p-3 text-xs leading-relaxed ${
                isCorrect
                  ? 'border-emerald-200/80 bg-emerald-50/80 text-emerald-950'
                  : 'border-amber-200/80 bg-amber-50/80 text-amber-950'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold">
                  {isCorrect ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
                      <span>定位准确！</span>
                    </>
                  ) : (
                    <>
                      <XCircle className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
                      <span>
                        你点了【{answeredPart?.name ?? '其他部件'}】，3D模型已绿色高亮正确位置
                      </span>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onNextQuestion}
                  className="flex min-h-[36px] items-center gap-1 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{currentIndex + 1 >= questions.length ? '查看成绩' : '下一题'}</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <p className="mt-1.5 opacity-90">{currentQ.explanation}</p>
            </div>
          )}

          {/* Optional Quick-Pick Part Buttons (handy on small phones for internal parts like BB) */}
          {showQuickPick && answeredPartId === null && (
            <div className="grid max-h-[140px] grid-cols-2 gap-1.5 overflow-y-auto pt-1 sm:grid-cols-3 workshop-scroll">
              {BIG_NINE_80_PARTS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSubmitAnswer(p.id)}
                  className="min-h-[36px] truncate rounded-xl border border-white/80 bg-white/65 px-2.5 text-left text-xs font-medium text-slate-800 hover:border-indigo-400 hover:bg-white cursor-pointer"
                >
                  {p.name}
                </button>
              ))}
            </div>
          )}

          {answeredPartId === null && !showQuickPick && (
            <p className="text-[11px] text-slate-500">
              提示：直接用手指旋转并点击上方 3D 模型中的目标部件；隐藏在车架内部的部件（如中轴）可点击右上角“列表点选”或先放大查看。
            </p>
          )}
        </div>
      )}
    </aside>
  );
};
