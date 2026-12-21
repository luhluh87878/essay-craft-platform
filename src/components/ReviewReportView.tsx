import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  CheckCircle2,
  GitCompare,
  Info,
  MessageSquareText,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  CoachRole,
  Essay,
  EssayReview,
  ExtractionProposal,
  KnowledgeItem,
  ReviewSchedule,
} from '../types';
import { computeEssayDiff } from '../services/textMetrics';
import { importPastedExtraction } from '../services/apiClient';
import { buildKnowledgeExtractionPrompt } from '../services/promptBuilders';
import { extractJsonFromPaste } from '../services/promptPasteUtils';
import {
  acceptOrMergeProposal,
  createKnowledgeItemWithSchedule,
  dismissProposal,
} from '../services/firestoreService';
import { PromptCopyPasteBox } from './PromptCopyPasteBox';
import { ReadAloudBar, SpeakInlineButton } from './ReadAloudBar';

interface ReviewReportViewProps {
  ownerId: string;
  essay: Essay;
  review: EssayReview;
  originalText: string;
  proposals: ExtractionProposal[];
  knowledgeItems: KnowledgeItem[];
  reviewSchedules: ReviewSchedule[];
  onApplyRevisionAsDraft: (revisedText: string) => Promise<void>;
  onOpenCoach: (role: CoachRole, contextSnapshot: string) => void;
}

export const ReviewReportView: React.FC<ReviewReportViewProps> = ({
  ownerId,
  essay,
  review,
  originalText,
  proposals,
  knowledgeItems,
  reviewSchedules,
  onApplyRevisionAsDraft,
  onOpenCoach,
}) => {
  const [severityFilter, setSeverityFilter] = useState<'all' | 'must_fix' | 'optional_polish'>('all');
  const [showDiff, setShowDiff] = useState(true);
  const [showExtractBox, setShowExtractBox] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [savedHighlightIdx, setSavedHighlightIdx] = useState<number[]>([]);
  const [editingProposalId, setEditingProposalId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<ExtractionProposal['proposedItem'] | null>(null);
  const [busyProposalId, setBusyProposalId] = useState<string | null>(null);
  const [applyingRevision, setApplyingRevision] = useState(false);

  const reviewProposals = useMemo(
    () => proposals.filter((p) => p.reviewId === review.id),
    [proposals, review.id]
  );

  const extractionPrompt = useMemo(
    () =>
      buildKnowledgeExtractionPrompt({
        essay,
        review,
        existingItems: knowledgeItems,
      }),
    [essay, review, knowledgeItems]
  );

  const filteredRevisions = useMemo(() => {
    if (severityFilter === 'all') return review.sentenceRevisions;
    return review.sentenceRevisions.filter((r) => r.severity === severityFilter);
  }, [review.sentenceRevisions, severityFilter]);

  const mustFixCount = review.sentenceRevisions.filter(
    (r) => r.severity === 'must_fix'
  ).length;
  const polishCount = review.sentenceRevisions.filter(
    (r) => r.severity === 'optional_polish'
  ).length;

  const diffChunks = useMemo(
    () =>
      computeEssayDiff(
        originalText,
        review.stylePreservingRevision,
        review.language
      ),
    [originalText, review.stylePreservingRevision, review.language]
  );

  const handleImportExtraction = async (pastedText: string) => {
    setExtracting(true);
    setExtractError(null);
    try {
      const parsed = extractJsonFromPaste(pastedText);
      await importPastedExtraction({
        reviewId: review.id,
        rawExtraction: parsed,
      });
      setShowExtractBox(false);
    } catch (err) {
      setExtractError(
        err instanceof Error ? err.message : '學習內容解析失敗，請確認 JSON 格式。'
      );
      throw err;
    } finally {
      setExtracting(false);
    }
  };

  const handleSaveHighlight = async (idx: number, quote: string, reason: string) => {
    await createKnowledgeItemWithSchedule(ownerId, {
      language: review.language,
      vaultCategory: 'language_material',
      reviewCategory: 'great_expression',
      title: quote.slice(0, 40),
      content: `${quote}\n\n【保留理由】${reason}`,
      tags: ['個人佳句', essay.essayType],
      applicableTopics: [essay.promptTitle],
      extensibleArguments: [reason],
      zhApplication: review.language === 'zh' ? quote : '',
      enApplication: review.language === 'en' ? quote : '',
      source: 'highlight',
      sourceEssayIds: [essay.id],
    });
    setSavedHighlightIdx((prev) => [...prev, idx]);
  };

  const handleApproveProposal = async (
    proposal: ExtractionProposal,
    customItem?: ExtractionProposal['proposedItem']
  ) => {
    setBusyProposalId(proposal.id);
    try {
      const existingItem = proposal.existingItemId
        ? knowledgeItems.find((k) => k.id === proposal.existingItemId)
        : undefined;
      const existingSchedule = existingItem
        ? reviewSchedules.find((s) => s.knowledgeItemId === existingItem.id)
        : undefined;
      await acceptOrMergeProposal(
        ownerId,
        proposal,
        customItem || proposal.proposedItem,
        existingItem,
        existingSchedule
      );
      setEditingProposalId(null);
      setEditDraft(null);
    } finally {
      setBusyProposalId(null);
    }
  };

  const handleDismiss = async (proposalId: string) => {
    setBusyProposalId(proposalId);
    try {
      await dismissProposal(proposalId);
    } finally {
      setBusyProposalId(null);
    }
  };

  const handleApplyRevision = async () => {
    setApplyingRevision(true);
    try {
      await onApplyRevisionAsDraft(review.stylePreservingRevision);
    } finally {
      setApplyingRevision(false);
    }
  };

  const proseClass =
    review.language === 'zh' ? 'editorial-prose-zh' : 'editorial-prose-en';

  return (
    <div className="space-y-6">
      {/* A. Overall Score, Rubric Basis & Disclaimer */}
      <section className="editorial-card p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#1E3A5F]">
              A. 整體評分與深度診斷
            </span>
            <h3 className="font-serif-zh text-xl font-bold text-[#18181B]">
              《{essay.title}》批改報告
            </h3>
            <p className="text-xs text-[#52525B]">
              評分依據：<span className="font-medium text-[#18181B]">{review.rubricName}</span>
              {review.rubricBasis ? ` — ${review.rubricBasis}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="text-right">
              <div className="text-3xl font-bold text-[#1E3A5F]">
                {review.overallScore}
                <span className="text-sm font-normal text-[#71717A]"> / 100</span>
              </div>
              {review.examEquivalentScore && (
                <div className="text-xs font-medium text-[#52525B]">
                  {review.examEquivalentScore.scaleLabel}：
                  <span className="font-bold text-[#18181B]">
                    {review.examEquivalentScore.score} / {review.examEquivalentScore.maxScore}
                  </span>{' '}
                  ({review.examEquivalentScore.gradeBand})
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() =>
                onOpenCoach(
                  'grading',
                  `文章標題：${essay.title}\n整體評分：${review.overallScore}\n總評：${review.overallDiagnosis}`
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#1E3A5F] text-[#1E3A5F] hover:bg-[#1E3A5F]/5 text-xs font-semibold cursor-pointer"
            >
              <MessageSquareText className="w-3.5 h-3.5" />
              <span>請批改教練講解</span>
            </button>
          </div>
        </div>

        {/* Mandatory AI Grading Disclaimer */}
        <div className="p-3 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] flex items-start gap-2.5 text-xs text-[#52525B]">
          <Info className="w-4 h-4 text-[#1E3A5F] shrink-0 mt-0.5" />
          <span>
            {review.rubricDisclaimer ||
              '本評分由 AI 依據公開評分指標產生，僅作為寫作診斷與學習參考，不可冒充大考中心或正式考試閱卷結果。'}
          </span>
        </div>

        <p className="text-sm text-[#27272A] leading-relaxed whitespace-pre-line">
          {review.overallDiagnosis}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {review.dimensionScores.map((dim) => (
            <div
              key={dim.key}
              className="p-3.5 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF]"
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold text-[#18181B]">
                  {dim.label}
                </span>
                <span className="text-sm font-bold text-[#1E3A5F]">
                  {dim.score}
                </span>
              </div>
              <div className="h-1.5 bg-[#E5E4DF] rounded-full overflow-hidden mb-2">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.min(100, Math.max(0, dim.score))}%`,
                    backgroundColor:
                      review.language === 'zh' ? '#9A3412' : '#0F5156',
                  }}
                />
              </div>
              <p className="text-xs text-[#52525B] leading-relaxed">
                {dim.comment}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* B. Paragraph-by-Paragraph Analysis */}
      <section className="editorial-card p-6 space-y-4">
        <span className="text-xs font-semibold uppercase tracking-wider text-[#1E3A5F]">
          B. 逐段結構與邏輯分析
        </span>
        <div className="space-y-3">
          {review.paragraphAnalyses.map((p) => (
            <div
              key={p.paragraphIndex}
              className="p-4 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-bold text-[#18181B]">
                  第 {p.paragraphIndex} 段 · {p.role}
                </span>
              </div>
              <p className="text-xs text-[#3F3F46] leading-relaxed">
                <span className="font-semibold text-[#18181B]">邏輯評估：</span>
                {p.logicAssessment}
              </p>
              {p.strengths.length > 0 && (
                <div className="text-xs text-emerald-800">
                  <span className="font-semibold">段落優點：</span>
                  {p.strengths.join('；')}
                </div>
              )}
              {p.issues.length > 0 && (
                <div className="text-xs text-[#9A3412]">
                  <span className="font-semibold">待改善處：</span>
                  {p.issues.join('；')}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* C & F. Sentence-by-Sentence Revisions */}
      <section className="editorial-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[#1E3A5F]">
              C & F. 逐句修改診斷（區分必須修正與可選優化）
            </span>
            <p className="text-xs text-[#71717A] mt-0.5">
              先處理影響語意與文法的「必須修正」，再依個人風格斟酌「可選優化」。
            </p>
          </div>
          <div className="inline-flex p-1 rounded-lg bg-[#F4F3EF] border border-[#E5E4DF] text-xs">
            <button
              type="button"
              onClick={() => setSeverityFilter('all')}
              className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                severityFilter === 'all' ? 'bg-white text-[#18181B]' : 'text-[#52525B]'
              }`}
            >
              全部 ({review.sentenceRevisions.length})
            </button>
            <button
              type="button"
              onClick={() => setSeverityFilter('must_fix')}
              className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                severityFilter === 'must_fix'
                  ? 'bg-white text-[#9A3412]'
                  : 'text-[#52525B]'
              }`}
            >
              必須修正 ({mustFixCount})
            </button>
            <button
              type="button"
              onClick={() => setSeverityFilter('optional_polish')}
              className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                severityFilter === 'optional_polish'
                  ? 'bg-white text-[#1E3A5F]'
                  : 'text-[#52525B]'
              }`}
            >
              可選優化 ({polishCount})
            </button>
          </div>
        </div>

        {filteredRevisions.length === 0 ? (
          <p className="text-xs text-[#71717A] py-4">此分類目前沒有需要修改的句子。</p>
        ) : (
          <div className="space-y-3">
            {filteredRevisions.map((rev, idx) => (
              <div
                key={rev.id || idx}
                className="p-4 rounded-lg border border-[#E5E4DF] bg-white space-y-2"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                      rev.severity === 'must_fix'
                        ? 'bg-red-50 text-red-800 border-red-200'
                        : 'bg-sky-50 text-sky-800 border-sky-200'
                    }`}
                  >
                    {rev.severity === 'must_fix' ? '必須修正' : '可選優化'}
                  </span>
                  <span className="text-xs font-medium text-[#52525B]">
                    第 {rev.paragraphIndex} 段 · {rev.issueType}
                  </span>
                </div>
                <div className={`text-sm text-[#71717A] line-through decoration-red-400/70 ${proseClass}`}>
                  {rev.originalSentence}
                </div>
                <div className={`text-sm font-medium text-[#18181B] bg-[#FAFAF8] p-2.5 rounded border border-[#E5E4DF] flex items-start justify-between gap-2 ${proseClass}`}>
                  <span>{rev.suggestedSentence}</span>
                  <span className="shrink-0 pt-0.5">
                    <SpeakInlineButton
                      text={rev.suggestedSentence}
                      language={review.language}
                      label="朗讀"
                    />
                  </span>
                </div>
                <div className="text-xs text-[#52525B] space-y-1">
                  <p>
                    <span className="font-semibold text-[#18181B]">修改方向：</span>
                    {rev.direction}
                  </p>
                  <p>
                    <span className="font-semibold text-[#18181B]">修改理由：</span>
                    {rev.reason}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* D & E. Highlights + Suggestions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="editorial-card p-6 space-y-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
            D. 值得保留的優秀句子與觀點
          </span>
          <div className="space-y-3">
            {review.highlights.map((h, idx) => {
              const saved = savedHighlightIdx.includes(idx);
              return (
                <div
                  key={idx}
                  className="p-3.5 rounded-lg bg-emerald-50/40 border border-emerald-200/70 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[11px] font-semibold text-emerald-800">
                      {h.type === 'sentence' ? '優秀表達' : '獨到觀點'}
                    </span>
                    <div className="flex items-center gap-3">
                      <SpeakInlineButton
                        text={h.quote}
                        language={review.language}
                        label="朗讀"
                      />
                      <button
                        type="button"
                        disabled={saved}
                        onClick={() => handleSaveHighlight(idx, h.quote, h.reason)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-800 hover:underline disabled:opacity-60 cursor-pointer"
                      >
                        {saved ? (
                          <>
                            <Check className="w-3 h-3" /> 已收藏
                          </>
                        ) : (
                          <>
                            <BookmarkPlus className="w-3 h-3" /> 收入素材庫
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                  <blockquote className={`text-sm text-[#18181B] font-medium ${proseClass}`}>
                    「{h.quote}」
                  </blockquote>
                  <p className="text-xs text-[#52525B]">{h.reason}</p>
                </div>
              );
            })}
          </div>
        </section>

        <section className="editorial-card p-6 space-y-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#1E3A5F]">
            E. 提升文章品質的具體建議
          </span>
          <ol className="space-y-2.5 list-decimal list-inside text-sm text-[#27272A]">
            {review.actionableSuggestions.map((s, idx) => (
              <li
                key={idx}
                className="p-3 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] leading-relaxed text-xs sm:text-sm"
              >
                {s}
              </li>
            ))}
          </ol>
        </section>
      </div>

      {/* G. Style-Preserving Revision + Diff */}
      <section className="editorial-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[#1E3A5F]">
              G. 保留你原本寫作習慣的修改版本
            </span>
            <p className="text-xs text-[#71717A] mt-0.5">
              {review.stylePreservationNotes ||
                '僅針對必須修正與不順處做最小必要調整，保留你的語氣、視角與原意，避免千篇一律的範文腔。'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowDiff((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5E4DF] text-xs font-medium text-[#18181B] hover:bg-[#FAFAF8] cursor-pointer"
            >
              <GitCompare className="w-3.5 h-3.5" />
              <span>{showDiff ? '切換為純淨修改版' : '顯示修改前後比對'}</span>
            </button>
            <button
              type="button"
              disabled={applyingRevision}
              onClick={handleApplyRevision}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1E3A5F] hover:bg-[#162C49] text-white text-xs font-medium disabled:opacity-60 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>套用至編輯器繼續微調</span>
            </button>
          </div>
        </div>

        <ReadAloudBar
          text={review.stylePreservingRevision}
          language={review.language}
          label="朗讀修改後全文"
        />

        {showDiff ? (
          <div
            className={`p-5 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] text-sm whitespace-pre-wrap ${proseClass}`}
          >
            {diffChunks.map((part, idx) => {
              if (part.added) {
                return (
                  <ins
                    key={idx}
                    className="bg-emerald-100 text-emerald-950 no-underline px-0.5 rounded"
                  >
                    {part.value}
                  </ins>
                );
              }
              if (part.removed) {
                return (
                  <del
                    key={idx}
                    className="bg-red-100 text-red-900 line-through px-0.5 rounded"
                  >
                    {part.value}
                  </del>
                );
              }
              return <span key={idx}>{part.value}</span>;
            })}
          </div>
        ) : (
          <div
            className={`p-5 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] text-sm whitespace-pre-wrap text-[#18181B] ${proseClass}`}
          >
            {review.stylePreservingRevision}
          </div>
        )}
      </section>

      {review.language === 'en' &&
        Array.isArray(review.bilingualRevision) &&
        review.bilingualRevision.length > 0 && (
          <section className="editorial-card p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-[#1E3A5F]">
                  英中對照版本（升級修改版逐段譯文）
                </span>
                <p className="text-xs text-[#71717A] mt-0.5">
                  對照英文佳句與繁體中文語意，協助吸收句型結構與搭配詞運用。
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {review.bilingualRevision.map((pair, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
                      第 {idx + 1} 段
                    </span>
                    <ReadAloudBar
                      text={pair.english}
                      language="en"
                      label="朗讀本段"
                    />
                  </div>
                  <p className="text-sm text-[#18181B] leading-relaxed font-serif">
                    {pair.english}
                  </p>
                  <p className="text-sm text-[#52525B] leading-relaxed pt-2 border-t border-[#E5E4DF]">
                    {pair.chinese}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

      {/* Module 7: Post-Review Knowledge Extraction via Prompt Copy & Paste */}
      <section className="editorial-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[#1E3A5F]">
              批改後學習內容萃取與去重審核（免金鑰提示詞模式）
            </span>
            <p className="text-xs text-[#71717A] mt-0.5">
              提示詞已自動附帶你現有的知識庫清單，讓 AI 比對去重、精選真正值得長期複習的項目。
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowExtractBox((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E3A5F] hover:bg-[#162C49] text-white text-xs font-medium cursor-pointer shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{showExtractBox ? '收合萃取提示詞' : '產生學習內容萃取提示詞'}</span>
          </button>
        </div>

        {showExtractBox && (
          <PromptCopyPasteBox
            title="知識萃取與去重提示詞"
            subtitle="複製下方提示詞給你的 AI，再將回傳的 JSON 貼上以產生待審核知識卡片。"
            promptText={extractionPrompt}
            submitLabel="解析並匯入待審核項目"
            busy={extracting}
            error={extractError}
            onSubmitPaste={handleImportExtraction}
            onCancel={() => setShowExtractBox(false)}
          />
        )}

        {extractError && !showExtractBox && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{extractError}</span>
          </div>
        )}

        {reviewProposals.length > 0 && (
          <div className="space-y-3">
            {reviewProposals.map((prop) => {
              const isEditing = editingProposalId === prop.id && editDraft;
              const isBusy = busyProposalId === prop.id;
              return (
                <div
                  key={prop.id}
                  className="p-4 rounded-lg border border-[#E5E4DF] bg-[#FAFAF8] space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-white border border-[#E5E4DF] text-[#18181B]">
                        {prop.operation === 'merge_existing'
                          ? '合併更新既有知識（防重複）'
                          : '新增學習知識點'}
                      </span>
                      <span className="text-xs text-[#52525B]">
                        {prop.proposedItem.reviewCategory}
                      </span>
                      {prop.status !== 'pending' && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                          {prop.status === 'accepted'
                            ? '已新增入庫'
                            : prop.status === 'merged'
                            ? '已合併更新'
                            : '已略過'}
                        </span>
                      )}
                    </div>
                  </div>

                  {isEditing ? (
                    <div className="space-y-2 bg-white p-3 rounded-lg border border-[#E5E4DF]">
                      <input
                        type="text"
                        value={editDraft.title}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, title: e.target.value })
                        }
                        className="w-full px-3 py-1.5 text-sm border border-[#E5E4DF] rounded-md"
                      />
                      <textarea
                        rows={3}
                        value={editDraft.content}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, content: e.target.value })
                        }
                        className="w-full px-3 py-1.5 text-xs border border-[#E5E4DF] rounded-md"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleApproveProposal(prop, editDraft)}
                          className="px-3 py-1.5 rounded-md bg-[#1E3A5F] text-white text-xs font-medium cursor-pointer"
                        >
                          儲存並確認入庫
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProposalId(null);
                            setEditDraft(null);
                          }}
                          className="px-3 py-1.5 rounded-md border border-[#E5E4DF] text-xs cursor-pointer"
                        >
                          取消
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="text-sm font-bold text-[#18181B]">
                        {prop.proposedItem.title}
                      </div>
                      <p className="text-xs text-[#3F3F46] whitespace-pre-line leading-relaxed">
                        {prop.proposedItem.content}
                      </p>
                      <p className="text-[11px] text-[#71717A]">
                        萃取理由：{prop.reason}
                      </p>
                      {prop.status === 'pending' && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleApproveProposal(prop)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#1E3A5F] text-white text-xs font-medium cursor-pointer disabled:opacity-60"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>
                              {prop.operation === 'merge_existing'
                                ? '確認合併更新'
                                : '接受並加入複習排程'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProposalId(prop.id);
                              setEditDraft({ ...prop.proposedItem });
                            }}
                            className="px-3 py-1.5 rounded-md border border-[#E5E4DF] bg-white text-xs font-medium text-[#18181B] cursor-pointer"
                          >
                            編輯後入庫
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDismiss(prop.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs text-[#71717A] hover:text-[#18181B] cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>略過</span>
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
