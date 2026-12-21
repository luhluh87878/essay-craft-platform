import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Feather,
  GitCompare,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type {
  Essay,
  EssayReview,
  Language,
  ReviewRecord,
  ReviewSchedule,
  WritingProfile,
} from '../types';
import { EditorialLineChart, EditorialRadarChart } from './SvgCharts';
import { buildEssayComparisonPrompt } from '../services/promptBuilders';
import { extractJsonFromPaste } from '../services/promptPasteUtils';
import { PromptCopyPasteBox } from './PromptCopyPasteBox';

interface AnalyticsViewProps {
  language: Language;
  essays: Essay[];
  reviews: EssayReview[];
  writingProfile: WritingProfile | null;
  reviewSchedules: ReviewSchedule[];
  reviewRecords: ReviewRecord[];
  onGoToPractice: () => void;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  language,
  essays,
  reviews,
  writingProfile,
  reviewSchedules,
  reviewRecords,
  onGoToPractice,
}) => {
  const accentColor = language === 'zh' ? '#9A3412' : '#0F5156';

  const langEssays = useMemo(
    () =>
      essays
        .filter((e) => e.language === language)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [essays, language]
  );

  const langReviews = useMemo(
    () =>
      reviews
        .filter((r) => r.language === language)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [reviews, language]
  );

  const langSchedules = useMemo(
    () =>
      reviewSchedules.filter(
        (s) => s.language === language || s.language === 'both'
      ),
    [reviewSchedules, language]
  );

  const langRecords = useMemo(
    () =>
      reviewRecords.filter(
        (r) => r.language === language || r.language === 'both'
      ),
    [reviewRecords, language]
  );

  const [showCompareBox, setShowCompareBox] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [compareResult, setCompareResult] = useState<{
    summary: string;
    concreteImprovements: string[];
    preservedStrengths: string[];
    remainingFocus: string[];
  } | null>(null);

  const scorePoints = useMemo(
    () =>
      langReviews.map((r, idx) => ({
        label: `第${idx + 1}篇`,
        value: r.overallScore,
        sublabel: new Date(r.createdAt).toLocaleDateString('zh-TW'),
      })),
    [langReviews]
  );

  const dimensionComparisonAxes = useMemo(() => {
    if (langReviews.length === 0) return [];
    const first = langReviews[0];
    const latest = langReviews[langReviews.length - 1];
    return latest.dimensionScores.map((dim) => {
      const baseDim = first.dimensionScores.find((d) => d.key === dim.key);
      return {
        label: dim.label,
        value: dim.score,
        baseline: langReviews.length > 1 ? baseDim?.score : undefined,
      };
    });
  }, [langReviews]);

  const errorImprovementRows = useMemo(() => {
    if (langReviews.length < 2) return [];
    const mid = Math.ceil(langReviews.length / 2);
    const early = langReviews.slice(0, mid);
    const recent = langReviews.slice(mid);
    const tagSet = new Set<string>();
    langReviews.forEach((r) =>
      (r.errorCategoriesDetected || []).forEach((t) => tagSet.add(t))
    );
    return Array.from(tagSet).map((tag) => {
      const earlyRate =
        early.filter((r) => (r.errorCategoriesDetected || []).includes(tag)).length /
        early.length;
      const recentRate =
        recent.filter((r) => (r.errorCategoriesDetected || []).includes(tag)).length /
        recent.length;
      return {
        tag,
        earlyPct: Math.round(earlyRate * 100),
        recentPct: Math.round(recentRate * 100),
        improved: recentRate < earlyRate,
      };
    });
  }, [langReviews]);

  const totalWords = useMemo(
    () => langEssays.reduce((acc, e) => acc + (e.wordCount || 0), 0),
    [langEssays]
  );

  const reviewedEssays = useMemo(
    () => langEssays.filter((e) => Boolean(e.latestReviewId)),
    [langEssays]
  );
  const earlyEssay = reviewedEssays[0] || null;
  const recentEssay =
    reviewedEssays.length >= 2
      ? reviewedEssays[reviewedEssays.length - 1]
      : null;

  const comparisonPromptText = useMemo(() => {
    if (!earlyEssay || !recentEssay) return '';
    return buildEssayComparisonPrompt({
      language,
      earlyEssay,
      recentEssay,
    });
  }, [language, earlyEssay, recentEssay]);

  const handleApplyComparePaste = (pastedText: string) => {
    setCompareError(null);
    try {
      const raw = extractJsonFromPaste(pastedText) as Record<string, unknown>;
      setCompareResult({
        summary: String(raw.summary || ''),
        concreteImprovements: Array.isArray(raw.concreteImprovements)
          ? raw.concreteImprovements.map(String)
          : [],
        preservedStrengths: Array.isArray(raw.preservedStrengths)
          ? raw.preservedStrengths.map(String)
          : [],
        remainingFocus: Array.isArray(raw.remainingFocus)
          ? raw.remainingFocus.map(String)
          : [],
      });
      setShowCompareBox(false);
    } catch (err) {
      setCompareError(
        err instanceof Error ? err.message : '比較結果 JSON 解析失敗。'
      );
      throw err;
    }
  };

  if (langReviews.length === 0) {
    return (
      <div className="editorial-card p-8 sm:p-12 text-center space-y-4">
        <BarChart3 className="w-10 h-10 text-[#A1A1AA] mx-auto" />
        <div className="space-y-1.5 max-w-lg mx-auto">
          <h2 className="font-serif-zh text-xl font-bold text-[#18181B]">
            尚無{language === 'zh' ? '國文' : '英文'}成長分析數據
          </h2>
          <p className="text-sm text-[#52525B] leading-relaxed">
            本系統所有圖表與趨勢指標皆 100% 採用你的真實批改與複習紀錄，絕不使用預設假數據。完成第一篇{language === 'zh' ? '國文' : '英文'}作文批改後即可建立基準點，累積 2 篇以上將自動繪製成長曲線與早近期文章比較。
          </p>
        </div>
        <button
          type="button"
          onClick={onGoToPractice}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1E3A5F] hover:bg-[#162C49] text-white text-sm font-medium cursor-pointer"
        >
          <Feather className="w-4 h-4" />
          <span>開始撰寫或上傳{language === 'zh' ? '國文' : '英文'}作文</span>
        </button>
      </div>
    );
  }

  const avgScore = Math.round(
    langReviews.reduce((s, r) => s + r.overallScore, 0) / langReviews.length
  );
  const firstScore = langReviews[0].overallScore;
  const latestScore = langReviews[langReviews.length - 1].overallScore;
  const scoreDelta = latestScore - firstScore;
  const masteredPct =
    langSchedules.length > 0
      ? Math.round(
          (langSchedules.filter((s) => s.status === 'mastered').length /
            langSchedules.length) *
            100
        )
      : 0;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif-zh text-2xl font-bold text-[#18181B]">
          {language === 'zh' ? '國文' : '英文'}真實成長數據分析
        </h2>
        <p className="text-xs sm:text-sm text-[#52525B] mt-1">
          所有指標皆依據你的真實作文批改、錯題追蹤與間隔複習紀錄即時計算。
        </p>
      </div>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="editorial-card p-4">
          <div className="text-xs text-[#71717A] mb-1">累計寫作量</div>
          <div className="text-2xl font-bold text-[#18181B]">
            {langEssays.length} <span className="text-xs font-normal text-[#71717A]">篇</span>
          </div>
          <p className="text-[11px] text-[#71717A] mt-0.5">
            累計 {totalWords.toLocaleString()} {language === 'zh' ? '字' : 'words'}
          </p>
        </div>

        <div className="editorial-card p-4">
          <div className="text-xs text-[#71717A] mb-1">歷次平均分數</div>
          <div className="text-2xl font-bold text-[#1E3A5F]">{avgScore}</div>
          <p className="text-[11px] text-[#71717A] mt-0.5">
            共 {langReviews.length} 次深度批改
          </p>
        </div>

        <div className="editorial-card p-4">
          <div className="text-xs text-[#71717A] mb-1">首篇至最新變化</div>
          <div
            className={`text-2xl font-bold ${
              langReviews.length < 2
                ? 'text-[#71717A]'
                : scoreDelta >= 0
                ? 'text-emerald-700'
                : 'text-amber-700'
            }`}
          >
            {langReviews.length < 2
              ? '基準建立'
              : scoreDelta > 0
              ? `+${scoreDelta}`
              : `${scoreDelta}`}
          </div>
          <p className="text-[11px] text-[#71717A] mt-0.5">
            {langReviews.length < 2
              ? '再完成 1 篇即可對比進步幅度'
              : `${firstScore} 分 → ${latestScore} 分`}
          </p>
        </div>

        <div className="editorial-card p-4">
          <div className="text-xs text-[#71717A] mb-1">複習掌握比例</div>
          <div className="text-2xl font-bold text-[#18181B]">{masteredPct}%</div>
          <p className="text-[11px] text-[#71717A] mt-0.5">
            已複習 {langRecords.length} 次 · 共 {langSchedules.length} 知識點
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <section className="lg:col-span-3 editorial-card p-6 space-y-3">
          <h3 className="text-sm font-bold text-[#18181B]">歷次作文分數趨勢</h3>
          <EditorialLineChart points={scorePoints} accentColor={accentColor} />
          {langReviews.length === 1 && (
            <p className="text-xs text-[#71717A]">
              目前已記錄第 1 篇基準點，完成第 2 篇作文批改後將呈現完整折線變化。
            </p>
          )}
        </section>

        <section className="lg:col-span-2 editorial-card p-6 space-y-3">
          <h3 className="text-sm font-bold text-[#18181B]">
            各項寫作能力變化（早期基準 vs 最新）
          </h3>
          <EditorialRadarChart
            axes={dimensionComparisonAxes}
            accentColor={accentColor}
          />
        </section>
      </div>

      <section className="editorial-card p-6 space-y-3">
        <h3 className="text-sm font-bold text-[#18181B]">
          常見錯誤改善情形（前期 vs 近期出現率）
        </h3>
        {errorImprovementRows.length === 0 ? (
          <p className="text-xs text-[#71717A]">
            累積至少 2 篇批改紀錄後，系統將自動比對各類錯誤在前期與近期文章中的出現頻率變化。
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {errorImprovementRows.map((row) => (
              <div
                key={row.tag}
                className="p-3.5 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] flex items-center justify-between gap-2"
              >
                <div>
                  <div className="text-xs font-bold text-[#18181B]">{row.tag}</div>
                  <div className="text-[11px] text-[#71717A] mt-0.5">
                    前期 {row.earlyPct}% → 近期 {row.recentPct}%
                  </div>
                </div>
                {row.improved ? (
                  <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-emerald-700">
                    <TrendingDown className="w-4 h-4" /> 減少
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-amber-700">
                    <TrendingUp className="w-4 h-4" /> 需持續留意
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="editorial-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#18181B] flex items-center gap-2">
              <GitCompare className="w-4 h-4 text-[#1E3A5F]" />
              <span>早期文章 vs 近期文章實戰比較</span>
            </h3>
            <p className="text-xs text-[#71717A] mt-0.5">
              直接對照你真實寫過的最早與最近文章，檢視具體進步與保留下的個人風格。
            </p>
          </div>
          {earlyEssay && recentEssay && (
            <button
              type="button"
              onClick={() => setShowCompareBox((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E3A5F] text-white text-xs font-medium cursor-pointer shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>產生 AI 實質進步比較提示詞</span>
            </button>
          )}
        </div>

        {showCompareBox && earlyEssay && recentEssay && (
          <PromptCopyPasteBox
            title="早期 vs 近期文章比較提示詞"
            promptText={comparisonPromptText}
            submitLabel="匯入進步對照報告"
            error={compareError}
            onSubmitPaste={handleApplyComparePaste}
            onCancel={() => setShowCompareBox(false)}
          />
        )}

        {earlyEssay && recentEssay ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                { label: '早期代表作', essay: earlyEssay },
                { label: '近期代表作', essay: recentEssay },
              ].map(({ label, essay }) => (
                <div
                  key={essay.id}
                  className="p-4 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#1E3A5F]">{label}</span>
                    <span className="font-bold text-[#18181B]">
                      {essay.latestOverallScore} 分 · {essay.wordCount}{' '}
                      {language === 'zh' ? '字' : 'words'}
                    </span>
                  </div>
                  <div className="font-serif-zh text-sm font-bold text-[#18181B]">
                    《{essay.title}》
                  </div>
                  <p className="text-xs text-[#52525B] line-clamp-5 whitespace-pre-line leading-relaxed">
                    {essay.fullText}
                  </p>
                </div>
              ))}
            </div>

            {compareResult && (
              <div className="p-5 rounded-xl bg-white border border-[#1E3A5F]/30 space-y-3 text-xs sm:text-sm">
                <p className="font-medium text-[#18181B] leading-relaxed">
                  {compareResult.summary}
                </p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-emerald-50/60 border border-emerald-200/70">
                    <div className="font-bold text-emerald-900 mb-1">明確進步處</div>
                    <ul className="list-disc list-inside space-y-1 text-emerald-950">
                      {compareResult.concreteImprovements.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="p-3 rounded-lg bg-sky-50/60 border border-sky-200/70">
                    <div className="font-bold text-sky-900 mb-1">保留的個人強項</div>
                    <ul className="list-disc list-inside space-y-1 text-sky-950">
                      {compareResult.preservedStrengths.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="p-3 rounded-lg bg-amber-50/60 border border-amber-200/70">
                    <div className="font-bold text-amber-900 mb-1">下階段突破重點</div>
                    <ul className="list-disc list-inside space-y-1 text-amber-950">
                      {compareResult.remainingFocus.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-[#71717A]">
            目前僅有 1 篇已批改文章，完成第 2 篇後即可自動啟動早期與近期文章實戰並排比較。
          </p>
        )}
      </section>

      {writingProfile && writingProfile.evolutionHistory.length > 0 && (
        <section className="editorial-card p-6 space-y-3">
          <h3 className="text-sm font-bold text-[#18181B]">個人風格演進節點</h3>
          <div className="space-y-2.5">
            {writingProfile.evolutionHistory.map((ev, i) => (
              <div
                key={i}
                className="p-3 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] text-xs"
              >
                <div className="font-semibold text-[#18181B]">
                  {new Date(ev.date).toLocaleDateString('zh-TW')} · 《{ev.essayTitle}》
                </div>
                <p className="text-[#52525B] mt-1">{ev.summary}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
