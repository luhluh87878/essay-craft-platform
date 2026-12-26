import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  Feather,
  FolderKanban,
  Infinity as InfinityIcon,
  Repeat,
  Settings2,
  Trash2,
} from 'lucide-react';
import { deleteEssayCompletely } from '../services/apiClient';
import type {
  CoachRole,
  Essay,
  EssayPrompt,
  EssayReview,
  KnowledgeItem,
  Language,
  ReviewRecord,
  ReviewSchedule,
  RubricMode,
  UserProfile,
  WritingProfile,
} from '../types';
import { BUILTIN_PROMPTS } from '../data/pastPrompts';
import { isDueForReview } from '../services/srsEngine';
import { updateUserPreferences } from '../services/firestoreService';

interface DashboardProfileViewProps {
  language: Language;
  userId: string | null;
  userProfile: UserProfile | null;
  writingProfile: WritingProfile | null;
  essays: Essay[];
  reviews: EssayReview[];
  knowledgeItems: KnowledgeItem[];
  reviewSchedules: ReviewSchedule[];
  reviewRecords: ReviewRecord[];
  zhPlaylistCount: number;
  enPlaylistCount: number;
  onStartLoopPlayback: (lang: Language) => void;
  onStartDiagnostic: (prompt: EssayPrompt) => void;
  onOpenEssay: (essayId: string) => void;
  onGoToSection: (section: 'practice' | 'style' | 'knowledge' | 'review' | 'analytics') => void;
  onOpenCoach: (role: CoachRole) => void;
  onRequireAuth: () => Promise<string | null>;
}

const CONFIDENCE_LABELS: Record<
  string,
  { label: string; desc: string; tone: string }
> = {
  insufficient: {
    label: '尚未建立風格檔案',
    desc: '完成第一篇作文批改後，系統才會開始記錄你的初步寫作特徵，絕不憑空推測。',
    tone: 'bg-zinc-100 text-zinc-700 border-zinc-200',
  },
  preliminary: {
    label: '初步分析（樣本不足 3 篇）',
    desc: '目前為早期觀察結果，隨著文章累積至 3 篇以上，將形成更穩定的長期風格判定。',
    tone: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  emerging: {
    label: '風格形成中（3–5 篇）',
    desc: '已能區分你的原有特色與近期成長軌跡，持續練習將進一步校準個人高分方向。',
    tone: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  established: {
    label: '穩定個人風格檔案',
    desc: '已具備充足跨篇樣本，批改與複習皆會精準配合你的寫作習慣與強項。',
    tone: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
};

export const DashboardProfileView: React.FC<DashboardProfileViewProps> = ({
  language,
  userId,
  userProfile,
  writingProfile,
  essays,
  reviews,
  knowledgeItems,
  reviewSchedules,
  reviewRecords,
  zhPlaylistCount,
  enPlaylistCount,
  onStartLoopPlayback,
  onStartDiagnostic,
  onOpenEssay,
  onGoToSection,
  onOpenCoach,
  onRequireAuth,
}) => {
  const [savingPref, setSavingPref] = useState(false);

  const langEssays = essays
    .filter((e) => e.language === language)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const langReviews = reviews
    .filter((r) => r.language === language)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const langItems = knowledgeItems.filter(
    (k) =>
      k.language === language ||
      k.language === 'both' ||
      (language === 'en' && Boolean(k.enApplication?.trim()))
  );
  const dueSchedules = reviewSchedules.filter((s) => isDueForReview(s));
  const masteredCount = reviewSchedules.filter((s) => s.status === 'mastered').length;

  const diagnosticPrompt = BUILTIN_PROMPTS.find(
    (p) => p.language === language && p.isDiagnostic
  );
  const diagnosticDone =
    language === 'zh'
      ? Boolean(userProfile?.onboardingStatus?.zhCompleted) || langReviews.length > 0
      : Boolean(userProfile?.onboardingStatus?.enCompleted) || langReviews.length > 0;

  const stage = writingProfile?.confidenceStage || 'insufficient';
  const stageMeta = CONFIDENCE_LABELS[stage] || CONFIDENCE_LABELS.insufficient;

  const latestReview = langReviews[0];
  const accentBtn =
    language === 'zh'
      ? 'bg-[#9A3412] hover:bg-[#7C2D12] text-white'
      : 'bg-[#0F5156] hover:bg-[#0B3E42] text-white';

  const handleToggleRubric = async (mode: RubricMode) => {
    const uid = userId || (await onRequireAuth());
    if (!uid) return;
    setSavingPref(true);
    try {
      await updateUserPreferences(uid, {
        preferredRubricMode: mode,
        targetExam: mode,
      });
    } finally {
      setSavingPref(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="editorial-card p-6 sm:p-7">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                  language === 'zh'
                    ? 'bg-orange-50 text-[#9A3412] border-orange-200'
                    : 'bg-teal-50 text-[#0F5156] border-teal-200'
                }`}
              >
                {language === 'zh' ? '國文個人學習檔案' : '英文個人學習檔案'}
              </span>
              <span
                className={`text-xs font-medium px-2.5 py-0.5 rounded-full border ${stageMeta.tone}`}
              >
                {stageMeta.label}
              </span>
            </div>
            <h2 className="font-serif-zh text-2xl sm:text-3xl font-bold text-[#18181B]">
              {userProfile
                ? `${userProfile.displayName} 的寫作能力檔案`
                : '建立你的長期個人寫作檔案'}
            </h2>
            <p className="text-sm text-[#52525B] leading-relaxed">
              {stageMeta.desc}
            </p>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onGoToSection('practice')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition cursor-pointer ${accentBtn}`}
            >
              <Feather className="w-4 h-4" />
              <span>開始新作文練習</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenCoach('style')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium border border-[#E5E4DF] bg-white hover:bg-[#F4F3EF] text-[#18181B] transition cursor-pointer"
            >
              <Compass className="w-4 h-4" />
              <span>詢問風格教練</span>
            </button>
          </div>
        </div>

        {/* Continuous Infinite Loop Playback Bar (Zh & En Separated, AI-Revised Only) */}
        <div className="mt-5 pt-4 border-t border-[#E5E4DF] flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-semibold text-[#52525B] mr-1">
            作文語音複習（僅 AI 批改修改版）：
          </span>
          <button
            type="button"
            disabled={zhPlaylistCount === 0}
            onClick={() => onStartLoopPlayback('zh')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-orange-200 bg-orange-50/70 hover:bg-orange-100 text-[#9A3412] text-xs font-semibold disabled:opacity-40 cursor-pointer transition"
          >
            <InfinityIcon className="w-3.5 h-3.5" />
            <span>無限連續播放所有國文作文 ({zhPlaylistCount})</span>
          </button>
          <button
            type="button"
            disabled={enPlaylistCount === 0}
            onClick={() => onStartLoopPlayback('en')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-teal-200 bg-teal-50/70 hover:bg-teal-100 text-[#0F5156] text-xs font-semibold disabled:opacity-40 cursor-pointer transition"
          >
            <InfinityIcon className="w-3.5 h-3.5" />
            <span>無限連續播放所有英文作文 ({enPlaylistCount})</span>
          </button>
        </div>

        {/* Onboarding Diagnostic Prompt Card */}
        {!diagnosticDone && diagnosticPrompt && (
          <div className="mt-6 p-4 sm:p-5 rounded-xl bg-[#FAFAF8] border border-[#E5E4DF] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#1E3A5F]">
                <AlertCircle className="w-4 h-4" />
                <span>
                  首次使用建議：完成{language === 'zh' ? '國文' : '英文'}初始寫作測驗
                </span>
              </div>
              <p className="text-sm font-semibold text-[#18181B]">
                診斷題目：《{diagnosticPrompt.title}》
              </p>
              <p className="text-xs text-[#52525B] leading-relaxed max-w-2xl">
                系統將根據你親筆完成的初稿建立「原有寫作特色」基準與初步六向度診斷，不憑空生成假風格。
              </p>
            </div>
            <button
              type="button"
              onClick={() => onStartDiagnostic(diagnosticPrompt)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#1E3A5F] hover:bg-[#162C49] text-white text-sm font-medium shrink-0 cursor-pointer"
            >
              <span>開始初始測驗</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </section>

      {/* Key Metrics Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="editorial-card p-4">
          <div className="flex items-center justify-between text-xs text-[#71717A] mb-2">
            <span>{language === 'zh' ? '國文' : '英文'}作文篇數</span>
            <Feather className="w-4 h-4 text-[#71717A]" />
          </div>
          <div className="text-2xl font-bold text-[#18181B]">
            {langEssays.length}
          </div>
          <p className="text-xs text-[#71717A] mt-1">
            已批改 {langReviews.length} 篇
          </p>
        </div>

        <div className="editorial-card p-4">
          <div className="flex items-center justify-between text-xs text-[#71717A] mb-2">
            <span>最近一次診斷分數</span>
            <Award className="w-4 h-4 text-[#71717A]" />
          </div>
          <div className="text-2xl font-bold text-[#18181B]">
            {latestReview ? `${latestReview.overallScore}` : '—'}
          </div>
          <p className="text-xs text-[#71717A] mt-1">
            {latestReview?.examEquivalentScore
              ? `${latestReview.examEquivalentScore.scaleLabel} ${latestReview.examEquivalentScore.score}/${latestReview.examEquivalentScore.maxScore}`
              : '尚無批改紀錄'}
          </p>
        </div>

        <div className="editorial-card p-4">
          <div className="flex items-center justify-between text-xs text-[#71717A] mb-2">
            <span>個人素材與知識點</span>
            <FolderKanban className="w-4 h-4 text-[#71717A]" />
          </div>
          <div className="text-2xl font-bold text-[#18181B]">
            {langItems.length}
          </div>
          <p className="text-xs text-[#71717A] mt-1">
            跨科累計 {knowledgeItems.length} 筆
          </p>
        </div>

        <button
          type="button"
          onClick={() => onGoToSection('review')}
          className="editorial-card p-4 text-left hover:border-[#1E3A5F] transition cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-[#71717A] mb-2">
            <span>今日待複習 / 已掌握</span>
            <Repeat className="w-4 h-4 text-[#1E3A5F]" />
          </div>
          <div className="text-2xl font-bold text-[#18181B]">
            {dueSchedules.length}{' '}
            <span className="text-sm font-normal text-[#71717A]">
              / {masteredCount}
            </span>
          </div>
          <p className="text-xs text-[#1E3A5F] mt-1 font-medium">
            累計複習 {reviewRecords.length} 次 →
          </p>
        </button>
      </section>

      {/* Two-column Profile Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 cols: Ability Snapshot + Common Errors + Strong Essay Types */}
        <div className="lg:col-span-2 space-y-6">
          {/* Six-dimension Current Ability */}
          <div className="editorial-card p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-[#18181B]">
                  {language === 'zh' ? '國文' : '英文'}核心寫作能力概況
                </h3>
                <p className="text-xs text-[#71717A] mt-0.5">
                  依據真實批改紀錄計算，絕不以假資料補齊
                </p>
              </div>
              <button
                type="button"
                onClick={() => onGoToSection('style')}
                className="text-xs font-medium text-[#1E3A5F] hover:underline cursor-pointer"
              >
                查看完整風格分析 →
              </button>
            </div>

            {latestReview ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {latestReview.dimensionScores.map((dim) => (
                  <div
                    key={dim.key}
                    className="p-3.5 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF]"
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-sm font-semibold text-[#18181B]">
                        {dim.label}
                      </span>
                      <span className="text-sm font-bold text-[#1E3A5F]">
                        {dim.score} / 100
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#E5E4DF] overflow-hidden mb-2">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, Math.max(0, dim.score))}%`,
                          backgroundColor:
                            language === 'zh' ? '#9A3412' : '#0F5156',
                        }}
                      />
                    </div>
                    <p className="text-xs text-[#52525B] line-clamp-2">
                      {dim.comment}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-8 text-center border border-dashed border-[#E5E4DF] rounded-lg bg-[#FAFAF8]">
                <BookOpen className="w-7 h-7 text-[#A1A1AA] mx-auto mb-2" />
                <p className="text-sm font-medium text-[#3F3F46]">
                  尚無{language === 'zh' ? '國文' : '英文'}能力診斷數據
                </p>
                <p className="text-xs text-[#71717A] mt-1">
                  完成並提交第一篇作文批改後，這裡將呈現六向度真實能力分布。
                </p>
              </div>
            )}
          </div>

          {/* Essay History */}
          <div className="editorial-card p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-[#18181B]">
                近期{language === 'zh' ? '國文' : '英文'}作文紀錄
              </h3>
              <button
                type="button"
                onClick={() => onGoToSection('practice')}
                className="text-xs font-medium text-[#1E3A5F] hover:underline cursor-pointer"
              >
                前往練習中心 →
              </button>
            </div>

            {langEssays.length === 0 ? (
              <p className="text-sm text-[#71717A] py-4">
                目前尚未建立任何{language === 'zh' ? '國文' : '英文'}文章。你可以從初始診斷題或歷屆學測題開始。
              </p>
            ) : (
              <div className="divide-y divide-[#E5E4DF]">
                {langEssays.slice(0, 6).map((essay) => (
                  <div
                    key={essay.id}
                    className="py-3.5 flex items-center justify-between gap-2 hover:bg-[#FAFAF8] px-2 -mx-2 rounded-lg transition"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenEssay(essay.id)}
                      className="flex-1 flex items-center justify-between gap-3 text-left min-w-0 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs px-2 py-0.5 rounded bg-[#F4F3EF] text-[#52525B] border border-[#E5E4DF]">
                            {essay.essayType}
                          </span>
                          {essay.isDiagnostic && (
                            <span className="text-[11px] px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                              初始診斷
                            </span>
                          )}
                          <span className="text-sm font-semibold text-[#18181B] truncate">
                            {essay.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 text-xs text-[#71717A] mt-1">
                          <span>
                            {essay.wordCount}{' '}
                            {language === 'zh' ? '字' : 'words'}
                          </span>
                          <span>v{essay.currentVersionNumber || 1}</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {new Date(essay.updatedAt).toLocaleDateString('zh-TW')}
                          </span>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        {typeof essay.latestOverallScore === 'number' ? (
                          <span className="text-sm font-bold text-[#1E3A5F]">
                            {essay.latestOverallScore} 分
                          </span>
                        ) : (
                          <span className="text-xs text-[#71717A]">草稿中</span>
                        )}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (
                          window.confirm(
                            `確定要刪除《${essay.title}》以及它的批改與版本紀錄嗎？此動作無法復原。`
                          )
                        ) {
                          await deleteEssayCompletely(essay.id);
                        }
                      }}
                      className="p-1.5 text-[#A1A1AA] hover:text-red-700 cursor-pointer shrink-0"
                      title="刪除文章"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Col: Recurring Issues, Strong Types & Rubric Settings */}
        <div className="space-y-6">
          {/* Recurring Errors */}
          <div className="editorial-card p-5">
            <h3 className="text-sm font-bold text-[#18181B] mb-3">
              常見寫作問題追蹤
            </h3>
            {writingProfile && writingProfile.recurringIssues.length > 0 ? (
              <ul className="space-y-2.5">
                {writingProfile.recurringIssues.slice(0, 5).map((issue) => (
                  <li
                    key={issue.tag}
                    className="p-3 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#9A3412]">
                        {issue.tag}
                      </span>
                      <span className="text-[11px] text-[#71717A]">
                        出現 {issue.count} 次
                      </span>
                    </div>
                    <p className="text-xs text-[#52525B] mt-1">
                      {issue.description}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[#71717A] leading-relaxed">
                累積文章批改後，系統會自動統計跨篇重複出現的錯誤模式，避免將單次失誤誤判為長期習慣。
              </p>
            )}
          </div>

          {/* Strong Essay Types */}
          <div className="editorial-card p-5">
            <h3 className="text-sm font-bold text-[#18181B] mb-3">
              擅長文體統計
            </h3>
            {writingProfile && writingProfile.strongEssayTypes.length > 0 ? (
              <div className="space-y-2">
                {writingProfile.strongEssayTypes.map((st) => (
                  <div
                    key={st.essayType}
                    className="flex items-center justify-between text-xs py-1.5 border-b border-[#E5E4DF] last:border-0"
                  >
                    <span className="font-medium text-[#18181B]">
                      {st.essayType}
                    </span>
                    <span className="text-[#52525B]">
                      均分 {st.averageScore}（{st.count} 篇）
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#71717A]">
                練習不同題型後，這裡會顯示你的強項文體與平均表現。
              </p>
            )}
          </div>

          {/* Preferences */}
          <div className="editorial-card p-5">
            <div className="flex items-center gap-2 mb-3">
              <Settings2 className="w-4 h-4 text-[#52525B]" />
              <h3 className="text-sm font-bold text-[#18181B]">
                預設評分依據設定
              </h3>
            </div>
            <p className="text-xs text-[#71717A] mb-3 leading-relaxed">
              支援台灣學測規範（國寫 25 分 / 英文 20 分）與通用百分制，未來也能無縫延伸至大學推甄、競賽或檢定寫作。
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={savingPref}
                onClick={() => handleToggleRubric('gsat')}
                className={`px-3 py-2 rounded-lg text-xs font-medium border transition cursor-pointer ${
                  (userProfile?.preferredRubricMode || 'gsat') === 'gsat'
                    ? 'bg-[#1E3A5F] text-white border-[#1E3A5F]'
                    : 'bg-white text-[#52525B] border-[#E5E4DF] hover:bg-[#FAFAF8]'
                }`}
              >
                學測標準優先
              </button>
              <button
                type="button"
                disabled={savingPref}
                onClick={() => handleToggleRubric('general')}
                className={`px-3 py-2 rounded-lg text-xs font-medium border transition cursor-pointer ${
                  userProfile?.preferredRubricMode === 'general'
                    ? 'bg-[#1E3A5F] text-white border-[#1E3A5F]'
                    : 'bg-white text-[#52525B] border-[#E5E4DF] hover:bg-[#FAFAF8]'
                }`}
              >
                通用百分制
              </button>
            </div>
            {diagnosticDone && (
              <div className="mt-3 pt-3 border-t border-[#E5E4DF] flex items-center gap-1.5 text-xs text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>已完成{language === 'zh' ? '國文' : '英文'}初始能力建檔</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
