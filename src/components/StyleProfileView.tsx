import React from 'react';
import {
  AlertCircle,
  Compass,
  Feather,
  GitCommitHorizontal,
  MessageSquareText,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { CoachRole, Language, WritingProfile } from '../types';
import { EditorialRadarChart } from './SvgCharts';

interface StyleProfileViewProps {
  language: Language;
  writingProfile: WritingProfile | null;
  onGoToPractice: () => void;
  onOpenCoach: (role: CoachRole, snapshot?: string) => void;
}

const STYLE_DIM_LABELS: { key: keyof WritingProfile['dimensions']; label: string }[] = [
  { key: 'thoughtDepth', label: '思想深度' },
  { key: 'structureAbility', label: '結構能力' },
  { key: 'languageExpression', label: '語言表達' },
  { key: 'literaryExpression', label: '文學表現' },
  { key: 'contentSpecificity', label: '內容具體度' },
  { key: 'personalVoice', label: '個人辨識度' },
];

export const StyleProfileView: React.FC<StyleProfileViewProps> = ({
  language,
  writingProfile,
  onGoToPractice,
  onOpenCoach,
}) => {
  const accentColor = language === 'zh' ? '#9A3412' : '#0F5156';
  const count = writingProfile?.analyzedEssayCount || 0;
  const stage = writingProfile?.confidenceStage || 'insufficient';

  if (!writingProfile || count === 0) {
    return (
      <div className="editorial-card p-8 sm:p-12 text-center space-y-4">
        <Compass className="w-10 h-10 text-[#A1A1AA] mx-auto" />
        <div className="space-y-1.5 max-w-lg mx-auto">
          <h2 className="font-serif-zh text-xl font-bold text-[#18181B]">
            尚未建立{language === 'zh' ? '國文' : '英文'}個人寫作風格檔案
          </h2>
          <p className="text-sm text-[#52525B] leading-relaxed">
            我們不會在沒有真實文章前替你編造寫作風格。完成第一篇{language === 'zh' ? '國文' : '英文'}作文批改後，系統將先建立「初步分析」，並隨著文章累積逐步鎖定你的原有特色與後天成長軌跡。
          </p>
        </div>
        <button
          type="button"
          onClick={onGoToPractice}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1E3A5F] hover:bg-[#162C49] text-white text-sm font-medium cursor-pointer"
        >
          <Feather className="w-4 h-4" />
          <span>前往撰寫第一篇作文</span>
        </button>
      </div>
    );
  }

  const baselineDims = writingProfile.evolutionHistory[0]?.dimensions;
  const radarAxes = STYLE_DIM_LABELS.map((d) => ({
    label: d.label,
    value: writingProfile.dimensions[d.key] ?? 0,
    baseline:
      writingProfile.evolutionHistory.length > 1
        ? baselineDims?.[d.key]
        : undefined,
  }));

  return (
    <div className="space-y-6">
      {/* Header + Confidence Banner */}
      <section className="editorial-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#F4F3EF] border border-[#E5E4DF]">
                {language === 'zh' ? '國文獨立風格檔案' : '英文獨立風格檔案'}
              </span>
              <span
                className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                  stage === 'preliminary'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : stage === 'emerging'
                    ? 'bg-sky-50 text-sky-800 border-sky-200'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                }`}
              >
                {stage === 'preliminary'
                  ? `初步分析（基於 ${count} 篇文章）`
                  : stage === 'emerging'
                  ? `風格形成中（基於 ${count} 篇文章）`
                  : `穩定長期風格（基於 ${count} 篇文章）`}
              </span>
            </div>
            <h2 className="font-serif-zh text-2xl font-bold text-[#18181B]">
              個人寫作風格剖析
            </h2>
          </div>

          <button
            type="button"
            onClick={() =>
              onOpenCoach(
                'style',
                `語科：${language}\n樣本數：${count}\n總結：${writingProfile.styleSummary}\n原有特色：${writingProfile.innateTraits.join('、')}\n後天優勢：${writingProfile.cultivatedStrengths.join('、')}`
              )
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#1E3A5F] text-[#1E3A5F] hover:bg-[#1E3A5F]/5 text-xs font-semibold cursor-pointer shrink-0"
          >
            <MessageSquareText className="w-3.5 h-3.5" />
            <span>與風格教練討論發展方向</span>
          </button>
        </div>

        {stage === 'preliminary' && (
          <div className="p-3.5 rounded-lg bg-amber-50/70 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              目前樣本數少於 3 篇，以下分析屬於「初步觀察」。系統採用跨篇證據累積與指數移動平均機制，不會因為單篇作文或一次 AI 修改就推翻你的長期風格判定。
            </span>
          </div>
        )}

        <p className="text-sm text-[#27272A] leading-relaxed">
          {writingProfile.styleSummary}
        </p>
      </section>

      {/* Six-Dimension Radar + Numeric Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <section className="lg:col-span-2 editorial-card p-6 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#18181B] mb-1">
              六大風格維度畫像
            </h3>
            <p className="text-xs text-[#71717A] mb-4">
              {writingProfile.evolutionHistory.length > 1
                ? '實線為目前長期指標，虛線為早期初始基準'
                : '累積 2 篇以上將疊加早期基準虛線對照'}
            </p>
          </div>
          <EditorialRadarChart axes={radarAxes} accentColor={accentColor} />
        </section>

        <section className="lg:col-span-3 editorial-card p-6 space-y-3">
          <h3 className="text-sm font-bold text-[#18181B]">
            各維度長期平穩分數
          </h3>
          <div className="space-y-3">
            {STYLE_DIM_LABELS.map((d) => {
              const val = Math.round(writingProfile.dimensions[d.key] ?? 0);
              const base =
                writingProfile.evolutionHistory.length > 1
                  ? Math.round(baselineDims?.[d.key] ?? val)
                  : null;
              const delta = base !== null ? val - base : null;
              return (
                <div key={d.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#18181B]">{d.label}</span>
                    <span className="font-medium text-[#52525B]">
                      {val} / 100
                      {delta !== null && delta !== 0 && (
                        <span
                          className={`ml-1.5 font-semibold ${
                            delta > 0 ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          ({delta > 0 ? `+${delta}` : delta})
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="h-2 bg-[#F4F3EF] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, Math.max(0, val))}%`,
                        backgroundColor: accentColor,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Innate Original Traits vs Cultivated Strengths */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="editorial-card p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#9A3412]" />
            <h3 className="text-sm font-bold text-[#18181B]">
              原有寫作特色（鎖定保留基準）
            </h3>
          </div>
          <p className="text-xs text-[#71717A]">
            來自你早期原稿的天然寫作質地，AI 修改文章時會刻意保留這些個人辨識度。
          </p>
          <ul className="space-y-2">
            {writingProfile.innateTraits.map((t, idx) => (
              <li
                key={idx}
                className="p-3 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] text-xs sm:text-sm text-[#27272A]"
              >
                {t}
              </li>
            ))}
          </ul>
        </section>

        <section className="editorial-card p-6 space-y-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-700" />
            <h3 className="text-sm font-bold text-[#18181B]">
              後天培養出的寫作優勢
            </h3>
          </div>
          <p className="text-xs text-[#71717A]">
            隨著多篇實戰與複習逐漸內化的新能力，與原有特色分開紀錄。
          </p>
          {writingProfile.cultivatedStrengths.length === 0 ? (
            <p className="text-xs text-[#71717A] py-4">
              持續完成 2 篇以上練習與複習後，系統會記錄你穩定養成的新優勢。
            </p>
          ) : (
            <ul className="space-y-2">
              {writingProfile.cultivatedStrengths.map((s, idx) => (
                <li
                  key={idx}
                  className="p-3 rounded-lg bg-emerald-50/40 border border-emerald-200/70 text-xs sm:text-sm text-[#18181B]"
                >
                  {s}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Recurring Issues + Future Directions */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="editorial-card p-6 space-y-3">
          <h3 className="text-sm font-bold text-[#18181B]">
            反覆出現的寫作問題（跨篇追蹤）
          </h3>
          {writingProfile.recurringIssues.length === 0 ? (
            <p className="text-xs text-[#71717A]">目前尚無跨篇反覆出現的嚴重問題。</p>
          ) : (
            <div className="space-y-2">
              {writingProfile.recurringIssues.map((issue) => (
                <div
                  key={issue.tag}
                  className="p-3 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF]"
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-[#9A3412]">{issue.tag}</span>
                    <span className="text-[#71717A]">累計 {issue.count} 篇</span>
                  </div>
                  <p className="text-xs text-[#52525B] mt-1">{issue.description}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="editorial-card p-6 space-y-3">
          <h3 className="text-sm font-bold text-[#18181B]">
            未來適合發展的個人高分方向
          </h3>
          <ol className="space-y-2 list-decimal list-inside text-xs sm:text-sm text-[#27272A]">
            {writingProfile.recommendedDirections.map((dir, idx) => (
              <li
                key={idx}
                className="p-3 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] leading-relaxed"
              >
                {dir}
              </li>
            ))}
          </ol>
        </section>
      </div>

      {/* Style Evolution Timeline */}
      <section className="editorial-card p-6 space-y-4">
        <div className="flex items-center gap-2">
          <GitCommitHorizontal className="w-4 h-4 text-[#1E3A5F]" />
          <h3 className="text-sm font-bold text-[#18181B]">
            訓練後的風格演進紀錄
          </h3>
        </div>
        <div className="space-y-3 border-l-2 border-[#E5E4DF] pl-4 ml-1">
          {[...writingProfile.evolutionHistory].reverse().map((ev, idx) => (
            <div key={idx} className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-[#18181B]">
                  《{ev.essayTitle}》
                </span>
                <span className="text-[#71717A]">
                  {new Date(ev.date).toLocaleDateString('zh-TW')}
                </span>
              </div>
              <p className="text-xs text-[#52525B] leading-relaxed">{ev.summary}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
