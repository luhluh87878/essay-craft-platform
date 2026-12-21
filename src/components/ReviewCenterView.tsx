import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  Play,
  Repeat,
} from 'lucide-react';
import type {
  KnowledgeItem,
  ReviewCategory,
  ReviewExercise,
  ReviewMode,
  ReviewRecord,
  ReviewSchedule,
  SrsRating,
} from '../types';
import { isDueForReview } from '../services/srsEngine';
import {
  buildEvaluateReviewResponsePrompt,
  buildReviewExercisePrompt,
} from '../services/promptBuilders';
import { extractJsonFromPaste } from '../services/promptPasteUtils';
import { recordReviewCompletion } from '../services/firestoreService';
import { PromptCopyPasteBox } from './PromptCopyPasteBox';

interface ReviewCenterViewProps {
  ownerId: string | null;
  knowledgeItems: KnowledgeItem[];
  reviewSchedules: ReviewSchedule[];
  reviewRecords: ReviewRecord[];
  onGoToVault: () => void;
  onRequireAuth: () => Promise<string | null>;
}

const REVIEW_CATEGORIES: { id: ReviewCategory; label: string }[] = [
  { id: 'zh_technique', label: '1. 國文寫作技巧' },
  { id: 'en_expression', label: '2. 英文單字、片語與句型' },
  { id: 'common_error', label: '3. 個人常見錯誤' },
  { id: 'great_expression', label: '4. 優秀句子與段落' },
  { id: 'personal_reading', label: '5. 個人經驗及閱讀素材' },
  { id: 'writing_concept', label: '6. 寫作觀念與知識' },
];

const REVIEW_MODES: { id: ReviewMode; label: string; desc: string }[] = [
  { id: 'flashcard', label: 'A. 記憶卡片', desc: '先主動回想，再查看答案與應用' },
  { id: 'quiz', label: 'B. 快速測驗', desc: '選擇題、填空或文法精準判斷' },
  { id: 'active_writing', label: 'C. 主動寫作', desc: '親自寫出句子或段落並取得回饋' },
  { id: 'error_detection', label: 'D. 錯誤辨識', desc: '找出問題句子並寫出正確修正' },
  { id: 'contextual_application', label: 'E. 情境應用', desc: '在全新微題目中活用既有技巧或素材' },
];

export const ReviewCenterView: React.FC<ReviewCenterViewProps> = ({
  ownerId,
  knowledgeItems,
  reviewSchedules,
  reviewRecords,
  onGoToVault,
  onRequireAuth,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<ReviewCategory | 'all'>('all');
  const [activeScheduleId, setActiveScheduleId] = useState<string | null>(null);
  const [activeMode, setActiveMode] = useState<ReviewMode>('flashcard');

  const [revealed, setRevealed] = useState(false);
  const [exercise, setExercise] = useState<ReviewExercise | null>(null);
  const [exerciseError, setExerciseError] = useState<string | null>(null);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [userResponse, setUserResponse] = useState('');
  const [evalError, setEvalError] = useState<string | null>(null);
  const [evalResult, setEvalResult] = useState<{
    isCorrect: boolean;
    suggestedRating: SrsRating;
    feedback: string;
    improvedExample?: string;
  } | null>(null);
  const [savingRating, setSavingRating] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number>(Date.now());

  const itemMap = useMemo(
    () => new Map(knowledgeItems.map((i) => [i.id, i])),
    [knowledgeItems]
  );

  const validSchedules = useMemo(
    () => reviewSchedules.filter((s) => itemMap.has(s.knowledgeItemId)),
    [reviewSchedules, itemMap]
  );

  const dueSchedules = useMemo(
    () =>
      validSchedules
        .filter((s) => isDueForReview(s))
        .sort((a, b) => a.nextReviewAt.localeCompare(b.nextReviewAt)),
    [validSchedules]
  );

  const masteredSchedules = useMemo(
    () => validSchedules.filter((s) => s.status === 'mastered'),
    [validSchedules]
  );

  const needsAttentionSchedules = useMemo(
    () =>
      validSchedules.filter(
        (s) => s.status === 'needs_attention' || s.masteryScore < 45
      ),
    [validSchedules]
  );

  const filteredQueue = useMemo(() => {
    const base =
      selectedCategory === 'all'
        ? validSchedules
        : validSchedules.filter((s) => s.reviewCategory === selectedCategory);
    return [...base].sort((a, b) => {
      const aDue = isDueForReview(a) ? 0 : 1;
      const bDue = isDueForReview(b) ? 0 : 1;
      if (aDue !== bDue) return aDue - bDue;
      return a.masteryScore - b.masteryScore;
    });
  }, [validSchedules, selectedCategory]);

  const activeSchedule = activeScheduleId
    ? validSchedules.find((s) => s.id === activeScheduleId) || null
    : null;
  const activeItem = activeSchedule
    ? itemMap.get(activeSchedule.knowledgeItemId) || null
    : null;

  const exercisePromptText = useMemo(() => {
    if (!activeItem || activeMode === 'flashcard') return '';
    return buildReviewExercisePrompt({ item: activeItem, mode: activeMode });
  }, [activeItem, activeMode]);

  const evaluatePromptText = useMemo(() => {
    if (!activeItem || !exercise || !userResponse.trim()) return '';
    return buildEvaluateReviewResponsePrompt({
      item: activeItem,
      mode: activeMode,
      exercise,
      userResponse: userResponse.trim(),
    });
  }, [activeItem, activeMode, exercise, userResponse]);

  const startReviewFor = async (sched: ReviewSchedule, mode?: ReviewMode) => {
    const uid = ownerId || (await onRequireAuth());
    if (!uid) return;
    const chosenMode = mode || sched.recommendedMode || 'flashcard';
    setActiveScheduleId(sched.id);
    setActiveMode(chosenMode);
    setRevealed(false);
    setExercise(null);
    setExerciseError(null);
    setSelectedOption(null);
    setUserResponse('');
    setEvalResult(null);
    setEvalError(null);
    setSessionNotice(null);
    setStartedAt(Date.now());
  };

  const handleModeSwitch = (mode: ReviewMode) => {
    setActiveMode(mode);
    setRevealed(false);
    setExercise(null);
    setExerciseError(null);
    setSelectedOption(null);
    setUserResponse('');
    setEvalResult(null);
    setEvalError(null);
  };

  const handleParseExercisePaste = (pastedText: string) => {
    setExerciseError(null);
    try {
      const raw = extractJsonFromPaste(pastedText) as Record<string, unknown>;
      const parsed: ReviewExercise = {
        mode: activeMode,
        instruction: String(raw.instruction || '請根據題目完成練習'),
        question: String(raw.question || activeItem?.title || ''),
        ...(Array.isArray(raw.options) && raw.options.length >= 2
          ? {
              options: raw.options.slice(0, 4).map(String),
              correctOptionIndex: Math.max(
                0,
                Math.min(3, Number(raw.correctOptionIndex) || 0)
              ),
            }
          : {}),
        correctAnswer: raw.correctAnswer ? String(raw.correctAnswer) : undefined,
        hint: raw.hint ? String(raw.hint) : undefined,
        faultyText: raw.faultyText ? String(raw.faultyText) : undefined,
        contextScenario: raw.contextScenario ? String(raw.contextScenario) : undefined,
        targetConstraint: raw.targetConstraint ? String(raw.targetConstraint) : undefined,
      };
      setExercise(parsed);
    } catch (err) {
      setExerciseError(err instanceof Error ? err.message : '題目 JSON 解析失敗。');
      throw err;
    }
  };

  const handleCheckQuizOption = (idx: number) => {
    if (!exercise) return;
    setSelectedOption(idx);
    const isCorrect = idx === exercise.correctOptionIndex;
    setEvalResult({
      isCorrect,
      suggestedRating: isCorrect ? 'good' : 'again',
      feedback: isCorrect
        ? `答對了！正確答案：${exercise.options?.[idx]}`
        : `這題答錯了。正確答案為：${
            exercise.options?.[exercise.correctOptionIndex ?? 0] ||
            exercise.correctAnswer ||
            ''
          }`,
    });
  };

  const handleParseEvalPaste = (pastedText: string) => {
    setEvalError(null);
    try {
      const raw = extractJsonFromPaste(pastedText) as Record<string, unknown>;
      const validRatings = new Set(['again', 'hard', 'good', 'easy']);
      const ratingStr = String(raw.suggestedRating || '');
      const isCorrect = Boolean(raw.isCorrect);
      setEvalResult({
        isCorrect,
        suggestedRating: validRatings.has(ratingStr)
          ? (ratingStr as SrsRating)
          : isCorrect
          ? 'good'
          : 'again',
        feedback: String(raw.feedback || '已完成本次複習檢核。'),
        improvedExample: raw.improvedExample ? String(raw.improvedExample) : undefined,
      });
    } catch (err) {
      setEvalError(err instanceof Error ? err.message : '批閱 JSON 解析失敗。');
      throw err;
    }
  };

  const handleSubmitRating = async (rating: SrsRating) => {
    if (!activeSchedule || !ownerId) return;
    setSavingRating(true);
    try {
      const durationSeconds = Math.round((Date.now() - startedAt) / 1000);
      const result = await recordReviewCompletion({
        ownerId,
        schedule: activeSchedule,
        mode: activeMode,
        rating,
        promptShown: exercise?.question || activeItem?.title,
        userResponse:
          activeMode === 'quiz' && selectedOption !== null
            ? exercise?.options?.[selectedOption]
            : userResponse || undefined,
        aiFeedback: evalResult?.feedback,
        durationSeconds,
      });
      setSessionNotice(
        `已保存複習結果！下次複習排定於 ${result.nextIntervalDays} 天後，目前掌握度 ${result.nextMasteryScore}%。`
      );
      setActiveScheduleId(null);
    } finally {
      setSavingRating(false);
    }
  };

  // === ACTIVE REVIEW RUNNER ===
  if (activeSchedule && activeItem) {
    return (
      <div className="space-y-5 max-w-3xl mx-auto">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setActiveScheduleId(null)}
            className="text-xs font-medium text-[#52525B] hover:text-[#18181B] cursor-pointer"
          >
            ← 返回複習首頁
          </button>
          <span className="text-xs text-[#71717A]">
            目前掌握度 {activeSchedule.masteryScore}% · 間隔 {activeSchedule.intervalDays} 天
          </span>
        </div>

        <div className="editorial-card p-2 flex flex-wrap gap-1">
          {REVIEW_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => handleModeSwitch(m.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition ${
                activeMode === m.id
                  ? 'bg-[#1E3A5F] text-white'
                  : 'text-[#52525B] hover:bg-[#F4F3EF]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="editorial-card p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E5E4DF]">
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded bg-[#F4F3EF] border border-[#E5E4DF]">
              {REVIEW_CATEGORIES.find((c) => c.id === activeItem.reviewCategory)?.label}
            </span>
            <span className="text-xs text-[#71717A]">
              {REVIEW_MODES.find((m) => m.id === activeMode)?.desc}
            </span>
          </div>

          {activeMode === 'flashcard' && (
            <div className="space-y-5">
              <div className="p-6 rounded-xl bg-[#FAFAF8] border border-[#E5E4DF] space-y-3">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#1E3A5F]">
                  主動回想提示
                </span>
                <h3 className="font-serif-zh text-xl font-bold text-[#18181B]">
                  {activeItem.title}
                </h3>
                {activeItem.applicableTopics.length > 0 && (
                  <p className="text-xs text-[#52525B]">
                    請回想：這個知識點的核心要點是什麼？如何運用在「
                    {activeItem.applicableTopics.join('、')}」等作文題目中？
                  </p>
                )}
                {activeItem.exampleError && (
                  <p className="text-xs text-[#9A3412] bg-red-50/70 p-2.5 rounded border border-red-200/70">
                    回想這句錯在哪裡並口頭修正：{activeItem.exampleError}
                  </p>
                )}
              </div>

              {!revealed ? (
                <button
                  type="button"
                  onClick={() => setRevealed(true)}
                  className="w-full py-3 rounded-lg bg-[#1E3A5F] hover:bg-[#162C49] text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                  <span>我已回想完畢，顯示答案與應用</span>
                </button>
              ) : (
                <div className="space-y-4">
                  <div className="p-5 rounded-xl bg-white border border-[#1E3A5F]/30 space-y-3">
                    <p className="text-sm text-[#18181B] leading-relaxed whitespace-pre-line">
                      {activeItem.content}
                    </p>
                    {activeItem.exampleCorrection && (
                      <p className="text-xs text-emerald-800 bg-emerald-50 p-2.5 rounded border border-emerald-200">
                        正確修正：{activeItem.exampleCorrection}
                      </p>
                    )}
                    {activeItem.zhApplication && (
                      <p className="text-xs text-[#3F3F46]">
                        <span className="font-semibold text-[#9A3412]">國文應用：</span>
                        {activeItem.zhApplication}
                      </p>
                    )}
                    {activeItem.enApplication && (
                      <p className="text-xs text-[#3F3F46]">
                        <span className="font-semibold text-[#0F5156]">英文應用：</span>
                        {activeItem.enApplication}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[#52525B] text-center">
                      根據你剛才的回想表現評定（將動態調整下次複習天數）
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        { r: 'again' as SrsRating, label: '忘記了', sub: '1 天後重練', cls: 'border-red-300 text-red-800 hover:bg-red-50' },
                        { r: 'hard' as SrsRating, label: '勉強想起', sub: '縮短延長幅', cls: 'border-amber-300 text-amber-800 hover:bg-amber-50' },
                        { r: 'good' as SrsRating, label: '順利回想', sub: '照曲線推進', cls: 'border-emerald-300 text-emerald-800 hover:bg-emerald-50' },
                        { r: 'easy' as SrsRating, label: '完全精通', sub: '加速拉長間隔', cls: 'border-sky-300 text-sky-800 hover:bg-sky-50' },
                      ].map((btn) => (
                        <button
                          key={btn.r}
                          type="button"
                          disabled={savingRating}
                          onClick={() => handleSubmitRating(btn.r)}
                          className={`p-3 rounded-lg border bg-white text-center cursor-pointer transition ${btn.cls}`}
                        >
                          <div className="text-xs font-bold">{btn.label}</div>
                          <div className="text-[10px] opacity-80 mt-0.5">{btn.sub}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeMode !== 'flashcard' && (
            <div className="space-y-4">
              {!exercise ? (
                <PromptCopyPasteBox
                  title={`產生「${REVIEW_MODES.find((m) => m.id === activeMode)?.label}」練習題`}
                  subtitle={`依據《${activeItem.title}》自動帶入知識內容。複製提示詞給 AI 後，貼回 JSON 即可作答。`}
                  promptText={exercisePromptText}
                  submitLabel="匯入練習題目"
                  error={exerciseError}
                  onSubmitPaste={handleParseExercisePaste}
                />
              ) : (
                <div className="space-y-4">
                  <div className="p-4 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#1E3A5F]">
                        {exercise.instruction}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setExercise(null);
                          setEvalResult(null);
                          setUserResponse('');
                          setSelectedOption(null);
                        }}
                        className="text-[11px] text-[#71717A] hover:underline cursor-pointer"
                      >
                        重新出題
                      </button>
                    </div>
                    <p className="text-sm font-medium text-[#18181B] whitespace-pre-line leading-relaxed">
                      {exercise.question}
                    </p>
                    {exercise.faultyText && (
                      <div className="p-3 rounded bg-red-50/70 border border-red-200 text-sm text-[#18181B]">
                        {exercise.faultyText}
                      </div>
                    )}
                    {exercise.contextScenario && (
                      <div className="p-3 rounded bg-white border border-[#E5E4DF] text-xs text-[#3F3F46]">
                        情境：{exercise.contextScenario}
                      </div>
                    )}
                    {exercise.targetConstraint && (
                      <p className="text-xs text-[#52525B]">
                        運用條件：{exercise.targetConstraint}
                      </p>
                    )}
                  </div>

                  {activeMode === 'quiz' && exercise.options && exercise.options.length > 0 ? (
                    <div className="space-y-2">
                      {exercise.options.map((opt, idx) => {
                        const picked = selectedOption === idx;
                        const isRight = idx === exercise.correctOptionIndex;
                        let style = 'border-[#E5E4DF] bg-white hover:bg-[#FAFAF8]';
                        if (selectedOption !== null) {
                          if (isRight) style = 'border-emerald-500 bg-emerald-50 text-emerald-950';
                          else if (picked) style = 'border-red-400 bg-red-50 text-red-900';
                        }
                        return (
                          <button
                            key={idx}
                            type="button"
                            disabled={selectedOption !== null}
                            onClick={() => handleCheckQuizOption(idx)}
                            className={`w-full p-3.5 rounded-lg border text-left text-sm transition cursor-pointer ${style}`}
                          >
                            {String.fromCharCode(65 + idx)}. {opt}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <textarea
                        rows={4}
                        value={userResponse}
                        onChange={(e) => setUserResponse(e.target.value)}
                        placeholder={
                          activeMode === 'error_detection'
                            ? '請先指出原句錯在哪裡，再寫出你的修正後句子...'
                            : '請親筆寫出你的句子或段落作答...'
                        }
                        className="w-full p-3 text-sm border border-[#E5E4DF] rounded-lg focus:outline-none focus:border-[#1E3A5F]"
                      />
                      {userResponse.trim().length > 0 && !evalResult && (
                        <PromptCopyPasteBox
                          title="產生 AI 批閱作答提示詞"
                          subtitle="將你的作答交給 AI 檢核是否真正掌握此知識點。"
                          promptText={evaluatePromptText}
                          submitLabel="匯入批閱回饋"
                          error={evalError}
                          onSubmitPaste={handleParseEvalPaste}
                        />
                      )}
                    </div>
                  )}

                  {evalResult && (
                    <div className="space-y-4 pt-2 border-t border-[#E5E4DF]">
                      <div
                        className={`p-4 rounded-lg border text-xs sm:text-sm space-y-2 ${
                          evalResult.isCorrect
                            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                            : 'bg-amber-50/70 border-amber-200 text-amber-950'
                        }`}
                      >
                        <div className="font-bold">
                          {evalResult.isCorrect ? '作答達標' : '還需要再修正加強'}
                        </div>
                        <p className="leading-relaxed whitespace-pre-line">
                          {evalResult.feedback}
                        </p>
                        {evalResult.improvedExample && (
                          <div className="p-2.5 rounded bg-white/80 border border-black/10 text-xs text-[#18181B]">
                            <span className="font-semibold">參考寫法：</span>
                            {evalResult.improvedExample}
                          </div>
                        )}
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs text-[#52525B]">
                          確認本次複習熟練度（系統建議：
                          <span className="font-bold text-[#1E3A5F]">
                            {evalResult.suggestedRating === 'again'
                              ? '重練'
                              : evalResult.suggestedRating === 'hard'
                              ? '勉強'
                              : evalResult.suggestedRating === 'good'
                              ? '熟悉'
                              : '精通'}
                          </span>
                          ）
                        </p>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {(['again', 'hard', 'good', 'easy'] as SrsRating[]).map((r) => (
                            <button
                              key={r}
                              type="button"
                              disabled={savingRating}
                              onClick={() => handleSubmitRating(r)}
                              className={`py-2.5 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                                evalResult.suggestedRating === r
                                  ? 'bg-[#1E3A5F] text-white border-[#1E3A5F]'
                                  : 'bg-white text-[#18181B] border-[#E5E4DF] hover:bg-[#FAFAF8]'
                              }`}
                            >
                              {r === 'again'
                                ? '忘記 / 重練 (1天)'
                                : r === 'hard'
                                ? '勉強答對'
                                : r === 'good'
                                ? '掌握良好'
                                : '完全精通'}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // === REVIEW CENTER DASHBOARD ===
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-serif-zh text-2xl font-bold text-[#18181B]">
            間隔重複複習中心
          </h2>
          <p className="text-xs sm:text-sm text-[#52525B] mt-1">
            依 1 / 3 / 7 / 14 / 30 天基礎遺忘曲線並隨表現動態調整，透過 5 種主動複習模式把批改建議內化為長期能力。
          </p>
        </div>
        {dueSchedules.length > 0 && (
          <button
            type="button"
            onClick={() => startReviewFor(dueSchedules[0])}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1E3A5F] hover:bg-[#162C49] text-white text-sm font-medium cursor-pointer shrink-0"
          >
            <Play className="w-4 h-4" />
            <span>立即開始今日待複習 ({dueSchedules.length})</span>
          </button>
        )}
      </div>

      {sessionNotice && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{sessionNotice}</span>
        </div>
      )}

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="editorial-card p-4">
          <div className="text-xs text-[#71717A] mb-1">今日待複習</div>
          <div className="text-2xl font-bold text-[#9A3412]">{dueSchedules.length}</div>
          <p className="text-[11px] text-[#71717A] mt-0.5">已達排程時間項目</p>
        </div>
        <div className="editorial-card p-4">
          <div className="text-xs text-[#71717A] mb-1">已穩定掌握</div>
          <div className="text-2xl font-bold text-emerald-700">{masteredSchedules.length}</div>
          <p className="text-[11px] text-[#71717A] mt-0.5">掌握度 ≥ 80% 且間隔 ≥ 14 天</p>
        </div>
        <div className="editorial-card p-4">
          <div className="text-xs text-[#71717A] mb-1">需要加強項目</div>
          <div className="text-2xl font-bold text-amber-700">{needsAttentionSchedules.length}</div>
          <p className="text-[11px] text-[#71717A] mt-0.5">答錯率偏高或掌握度 &lt; 45%</p>
        </div>
        <div className="editorial-card p-4">
          <div className="text-xs text-[#71717A] mb-1">累計複習完成</div>
          <div className="text-2xl font-bold text-[#1E3A5F]">{reviewRecords.length}</div>
          <p className="text-[11px] text-[#71717A] mt-0.5">
            答對率{' '}
            {reviewRecords.length > 0
              ? `${Math.round(
                  (reviewRecords.filter((r) => r.isCorrect).length /
                    reviewRecords.length) *
                    100
                )}%`
              : '—'}
          </p>
        </div>
      </section>

      <section className="editorial-card p-5 space-y-3">
        <h3 className="text-sm font-bold text-[#18181B]">六大複習分類待複習分布</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {REVIEW_CATEGORIES.map((cat) => {
            const total = validSchedules.filter((s) => s.reviewCategory === cat.id).length;
            const due = dueSchedules.filter((s) => s.reviewCategory === cat.id).length;
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(active ? 'all' : cat.id)}
                className={`p-3 rounded-lg border text-left transition cursor-pointer flex items-center justify-between ${
                  active
                    ? 'border-[#1E3A5F] bg-[#1E3A5F]/5'
                    : 'border-[#E5E4DF] bg-[#FAFAF8] hover:border-[#A1A1AA]'
                }`}
              >
                <div>
                  <div className="text-xs font-bold text-[#18181B]">{cat.label}</div>
                  <div className="text-[11px] text-[#71717A] mt-0.5">共 {total} 項</div>
                </div>
                <span
                  className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                    due > 0
                      ? 'bg-[#9A3412] text-white'
                      : 'bg-white border border-[#E5E4DF] text-[#71717A]'
                  }`}
                >
                  待複習 {due}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="editorial-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#18181B]">
            可複習知識清單（{filteredQueue.length}）
          </h3>
          {selectedCategory !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className="text-xs text-[#1E3A5F] hover:underline cursor-pointer"
            >
              顯示全部六類
            </button>
          )}
        </div>

        {filteredQueue.length === 0 ? (
          <div className="py-10 text-center space-y-3">
            <Repeat className="w-8 h-8 text-[#A1A1AA] mx-auto" />
            <p className="text-sm font-medium text-[#3F3F46]">
              目前尚無排入複習的知識項目
            </p>
            <p className="text-xs text-[#71717A] max-w-md mx-auto">
              在「知識與素材庫」新增項目，或完成作文批改後匯入萃取的錯題與技巧，系統即會自動建立間隔複習排程。
            </p>
            <button
              type="button"
              onClick={onGoToVault}
              className="px-4 py-2 rounded-lg bg-[#1E3A5F] text-white text-xs font-medium cursor-pointer"
            >
              前往知識與素材庫
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#E5E4DF]">
            {filteredQueue.map((sched) => {
              const item = itemMap.get(sched.knowledgeItemId);
              if (!item) return null;
              const due = isDueForReview(sched);
              return (
                <div
                  key={sched.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {due ? (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-orange-50 text-[#9A3412] border border-orange-200">
                          今日到期
                        </span>
                      ) : (
                        <span className="text-[10px] px-2 py-0.5 rounded bg-[#F4F3EF] text-[#71717A]">
                          下次：{new Date(sched.nextReviewAt).toLocaleDateString('zh-TW')}
                        </span>
                      )}
                      {sched.status === 'needs_attention' && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-2 py-0.5 rounded bg-red-50 text-red-800 border border-red-200">
                          <AlertCircle className="w-3 h-3" /> 需加強
                        </span>
                      )}
                      <span className="text-xs font-bold text-[#18181B]">
                        {item.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-[#71717A]">
                      <span>掌握度 {sched.masteryScore}%</span>
                      <span>間隔 {sched.intervalDays} 天</span>
                      <span>已複習 {sched.repetitionCount} 次</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => startReviewFor(sched, sched.recommendedMode)}
                      className="px-3 py-1.5 rounded-lg bg-[#1E3A5F] text-white text-xs font-medium cursor-pointer"
                    >
                      開始複習
                    </button>
                    <button
                      type="button"
                      onClick={() => startReviewFor(sched, 'active_writing')}
                      className="px-2.5 py-1.5 rounded-lg border border-[#E5E4DF] text-xs text-[#3F3F46] hover:bg-[#FAFAF8] cursor-pointer"
                    >
                      主動寫作
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {reviewRecords.length > 0 && (
        <section className="editorial-card p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[#18181B]">
            <Clock className="w-4 h-4 text-[#52525B]" />
            <span>最近複習完成紀錄</span>
          </div>
          <div className="divide-y divide-[#E5E4DF]">
            {[...reviewRecords]
              .sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt))
              .slice(0, 8)
              .map((rec) => {
                const item = itemMap.get(rec.knowledgeItemId);
                return (
                  <div
                    key={rec.id}
                    className="py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-[#18181B]">
                        {item?.title || '已刪除項目'}
                      </span>
                      <span className="text-[#71717A] ml-2">
                        {REVIEW_MODES.find((m) => m.id === rec.mode)?.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded font-medium ${
                          rec.isCorrect
                            ? 'bg-emerald-50 text-emerald-800'
                            : 'bg-red-50 text-red-800'
                        }`}
                      >
                        {rec.previousIntervalDays}天 → {rec.newIntervalDays}天
                      </span>
                      <span className="text-[#71717A]">
                        {new Date(rec.reviewedAt).toLocaleDateString('zh-TW')}
                      </span>
                    </div>
                  </div>
                );
              })}
          </div>
        </section>
      )}
    </div>
  );
};
