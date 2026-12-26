import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  Clock,
  FileText,
  FileUp,
  GitCompare,
  History,
  Image as ImageIcon,
  Infinity as InfinityIcon,
  Loader2,
  MessageSquareText,
  Pause,
  Play,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  CoachRole,
  Essay,
  EssayParagraph,
  EssayPrompt,
  EssayReview,
  EssayType,
  EssayVersion,
  ExtractionProposal,
  KnowledgeItem,
  Language,
  OutlineParagraph,
  ReviewSchedule,
  RubricMode,
  WritingProfile,
} from '../types';
import {
  BUILTIN_PROMPTS,
  CHINESE_ESSAY_TYPES,
  ENGLISH_ESSAY_TYPES,
  PARAGRAPH_ROLES_EN,
  PARAGRAPH_ROLES_ZH,
} from '../data/pastPrompts';
import {
  computeEssayDiff,
  countEssayMetrics,
  formatDuration,
  joinParagraphs,
} from '../services/textMetrics';
import {
  createCustomPrompt,
  createEssayFromPrompt,
  createEssayVersionSnapshot,
  createFreeUploadEssay,
  deleteCustomPrompt,
  deleteEssay,
  saveEssayDraft,
} from '../services/firestoreService';
import {
  deleteEssayCompletely,
  extractTextFromFile,
  importPastedEssayReview,
} from '../services/apiClient';
import {
  buildAiPromptGeneratorPrompt,
  buildAiWriteEssayPrompt,
  buildEssayReviewPrompt,
} from '../services/promptBuilders';
import { extractJsonFromPaste } from '../services/promptPasteUtils';
import { PromptCopyPasteBox } from './PromptCopyPasteBox';
import { ReadAloudBar, SpeakInlineButton } from './ReadAloudBar';
import { ReviewReportView } from './ReviewReportView';

interface PracticeCenterViewProps {
  language: Language;
  ownerId: string | null;
  preferredRubricMode: RubricMode;
  writingProfile: WritingProfile | null;
  customPrompts: EssayPrompt[];
  essays: Essay[];
  versions: EssayVersion[];
  reviews: EssayReview[];
  proposals: ExtractionProposal[];
  knowledgeItems: KnowledgeItem[];
  reviewSchedules: ReviewSchedule[];
  selectedEssayId: string | null;
  onSelectEssayId: (id: string | null) => void;
  zhPlaylistCount: number;
  enPlaylistCount: number;
  onStartLoopPlayback: (lang: Language) => void;
  onRequireAuth: () => Promise<string | null>;
  onReviewImported?: (review: EssayReview, updatedProfile: WritingProfile) => void;
  onOpenCoach: (role: CoachRole, contextSnapshot?: string, essayId?: string) => void;
}

const WORKFLOW_STEPS = [
  { step: 1, label: '選擇題目' },
  { step: 2, label: '理解要求' },
  { step: 3, label: '思考切入' },
  { step: 4, label: '建立架構' },
  { step: 5, label: '撰寫初稿' },
  { step: 6, label: 'AI 批改' },
  { step: 7, label: '查看建議' },
  { step: 8, label: '保存與複習' },
];

export const PracticeCenterView: React.FC<PracticeCenterViewProps> = ({
  language,
  ownerId,
  preferredRubricMode,
  writingProfile,
  customPrompts,
  essays,
  versions,
  reviews,
  proposals,
  knowledgeItems,
  reviewSchedules,
  selectedEssayId,
  onSelectEssayId,
  zhPlaylistCount,
  enPlaylistCount,
  onStartLoopPlayback,
  onRequireAuth,
  onReviewImported,
  onOpenCoach,
}) => {
  // Browser state
  const [sourceFilter, setSourceFilter] = useState<'all' | 'past_exam' | 'ai_generated' | 'custom'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [showAiPromptModal, setShowAiPromptModal] = useState(false);
  const [showFreeUploadModal, setShowFreeUploadModal] = useState(false);

  // Free Upload Essay form (no prompt required!)
  const essayTypes = language === 'zh' ? CHINESE_ESSAY_TYPES : ENGLISH_ESSAY_TYPES;
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadPromptText, setUploadPromptText] = useState('');
  const [uploadType, setUploadType] = useState<EssayType>(essayTypes[0]);
  const [uploadContent, setUploadContent] = useState('');
  const [extractingFile, setExtractingFile] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSaving, setUploadSaving] = useState(false);

  // Custom prompt form
  const [customTitle, setCustomTitle] = useState('');
  const [customType, setCustomType] = useState<EssayType>(essayTypes[0]);
  const [customPromptText, setCustomPromptText] = useState('');
  const [customMaterial, setCustomMaterial] = useState('');
  const [customImageUrl, setCustomImageUrl] = useState('');
  const [customImageDesc, setCustomImageDesc] = useState('');
  const [customSaving, setCustomSaving] = useState(false);

  // AI prompt generator (copy-paste)
  const [aiType, setAiType] = useState<EssayType>(essayTypes[0]);
  const [aiTopicHint, setAiTopicHint] = useState('');
  const [aiTargetWeakness, setAiTargetWeakness] = useState(true);
  const [aiGenError, setAiGenError] = useState<string | null>(null);
  const [aiSavingPrompt, setAiSavingPrompt] = useState(false);
  const [includeVaultInReview, setIncludeVaultInReview] = useState(true);

  // AI Write Essay (from prompt text or photo -> creates essay with intro + how-to-understand -> lands on Step 6)
  const [showAiWriteModal, setShowAiWriteModal] = useState(false);
  const [aiWriteType, setAiWriteType] = useState<EssayType>(essayTypes[0]);
  const [aiWritePromptText, setAiWritePromptText] = useState('');
  const [aiWriteHasPhoto, setAiWriteHasPhoto] = useState(true);
  const [aiWriteIncludeVault, setAiWriteIncludeVault] = useState(true);
  const [aiWriteExtracting, setAiWriteExtracting] = useState(false);
  const [aiWriteError, setAiWriteError] = useState<string | null>(null);
  const [aiWriteSaving, setAiWriteSaving] = useState(false);

  // Editor state
  const activeEssay = useMemo(
    () => essays.find((e) => e.id === selectedEssayId) || null,
    [essays, selectedEssayId]
  );

  const [step, setStep] = useState<number>(2);
  const [title, setTitle] = useState('');
  const [rubricMode, setRubricMode] = useState<RubricMode>(preferredRubricMode);
  const [understandingNotes, setUnderstandingNotes] = useState('');
  const [brainstormAngles, setBrainstormAngles] = useState<string[]>([]);
  const [newAngleInput, setNewAngleInput] = useState('');
  const [outlineParagraphs, setOutlineParagraphs] = useState<OutlineParagraph[]>([]);
  const [paragraphs, setParagraphs] = useState<EssayParagraph[]>([]);
  const [linkedMaterialIds, setLinkedMaterialIds] = useState<string[]>([]);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const [countdownLimitMin, setCountdownLimitMin] = useState<number | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [lastSavedTime, setLastSavedTime] = useState<string>('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [showVersionCompare, setShowVersionCompare] = useState(false);
  const [compareLeftId, setCompareLeftId] = useState<string>('');
  const [compareRightId, setCompareRightId] = useState<string>('');

  const dirtyRef = useRef(false);

  useEffect(() => {
    const types = language === 'zh' ? CHINESE_ESSAY_TYPES : ENGLISH_ESSAY_TYPES;
    setCustomType(types[0]);
    setAiType(types[0]);
    setUploadType(types[0]);
    setTypeFilter('all');
  }, [language]);

  useEffect(() => {
    if (!activeEssay) return;
    setStep(Math.max(2, activeEssay.currentStep || 2));
    setTitle(activeEssay.title);
    setRubricMode(activeEssay.rubricMode || preferredRubricMode);
    setUnderstandingNotes(activeEssay.understandingNotes || '');
    setBrainstormAngles(activeEssay.brainstormAngles || []);
    setOutlineParagraphs(activeEssay.outlineParagraphs || []);
    setParagraphs(activeEssay.paragraphs || []);
    setLinkedMaterialIds(activeEssay.linkedMaterialIds || []);
    setDurationSeconds(activeEssay.writingDurationSeconds || 0);
    setTimerRunning(false);
    setSaveState('idle');
    setReviewError(null);
    dirtyRef.current = false;
  }, [activeEssay?.id]);

  useEffect(() => {
    if (!timerRunning || !activeEssay) return;
    const id = window.setInterval(() => {
      setDurationSeconds((s) => s + 1);
      dirtyRef.current = true;
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, activeEssay?.id]);

  useEffect(() => {
    if (!activeEssay || !dirtyRef.current) return;
    setSaveState('saving');
    const timer = window.setTimeout(async () => {
      try {
        await saveEssayDraft(activeEssay.id, activeEssay.language, {
          title,
          rubricMode,
          currentStep: step,
          understandingNotes,
          brainstormAngles,
          outlineParagraphs,
          paragraphs,
          writingDurationSeconds: durationSeconds,
          linkedMaterialIds,
          status:
            activeEssay.latestReviewId
              ? 'reviewed'
              : joinParagraphs(paragraphs).length > 0
              ? 'drafting'
              : 'planning',
        });
        dirtyRef.current = false;
        setSaveState('saved');
        setLastSavedTime(
          new Date().toLocaleTimeString('zh-TW', {
            hour: '2-digit',
            minute: '2-digit',
          })
        );
      } catch {
        setSaveState('error');
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [
    activeEssay?.id,
    title,
    rubricMode,
    step,
    understandingNotes,
    brainstormAngles,
    outlineParagraphs,
    paragraphs,
    linkedMaterialIds,
    durationSeconds,
  ]);

  const allPrompts = useMemo(() => {
    const combined = [
      ...customPrompts.filter((p) => p.language === language),
      ...BUILTIN_PROMPTS.filter((p) => p.language === language),
    ];
    return combined.filter((p) => {
      if (sourceFilter !== 'all' && p.source !== sourceFilter) return false;
      if (typeFilter !== 'all' && p.essayType !== typeFilter) return false;
      return true;
    });
  }, [customPrompts, language, sourceFilter, typeFilter]);

  const langEssays = useMemo(
    () =>
      essays
        .filter((e) => e.language === language)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [essays, language]
  );

  const essayVersions = useMemo(
    () =>
      activeEssay
        ? versions
            .filter((v) => v.essayId === activeEssay.id)
            .sort((a, b) => b.versionNumber - a.versionNumber)
        : [],
    [versions, activeEssay?.id]
  );

  const essayReviews = useMemo(
    () =>
      activeEssay
        ? reviews
            .filter((r) => r.essayId === activeEssay.id)
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        : [],
    [reviews, activeEssay?.id]
  );

  const latestReview = essayReviews[0] || null;
  const currentFullText = useMemo(() => joinParagraphs(paragraphs), [paragraphs]);
  const liveMetrics = useMemo(
    () => countEssayMetrics(currentFullText, activeEssay?.language || language),
    [currentFullText, activeEssay?.language, language]
  );

  const aiPromptGenText = useMemo(
    () =>
      buildAiPromptGeneratorPrompt({
        language,
        essayType: aiType,
        topicHint: aiTopicHint.trim() || undefined,
        rubricMode: preferredRubricMode,
        writingProfile,
        targetWeaknesses: aiTargetWeakness,
      }),
    [language, aiType, aiTopicHint, preferredRubricMode, writingProfile, aiTargetWeakness]
  );

  const relevantVaultCount = useMemo(() => {
    const lang = activeEssay?.language || language;
    return knowledgeItems.filter(
      (k) =>
        k.language === lang ||
        k.language === 'both' ||
        (lang === 'en' && Boolean(k.enApplication?.trim()))
    ).length;
  }, [knowledgeItems, activeEssay?.language, language]);

  const reviewPromptText = useMemo(() => {
    if (!activeEssay) return '';
    return buildEssayReviewPrompt({
      essay: { ...activeEssay, title, rubricMode },
      essayText: currentFullText,
      writingProfile,
      knowledgeItems: includeVaultInReview ? knowledgeItems : undefined,
    });
  }, [activeEssay, title, rubricMode, currentFullText, writingProfile, includeVaultInReview, knowledgeItems]);

  const aiWritePromptComputed = useMemo(() => {
    return buildAiWriteEssayPrompt({
      language,
      essayType: aiWriteType,
      rubricMode: preferredRubricMode,
      promptText: aiWritePromptText,
      hasAttachedPhoto: aiWriteHasPhoto,
      knowledgeItems: aiWriteIncludeVault ? knowledgeItems : undefined,
    });
  }, [
    language,
    aiWriteType,
    preferredRubricMode,
    aiWritePromptText,
    aiWriteHasPhoto,
    aiWriteIncludeVault,
    knowledgeItems,
  ]);

  const handleAiWriteFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAiWriteError(null);
    const uid = ownerId || (await onRequireAuth());
    if (!uid) return;
    if (file.name.toLowerCase().endsWith('.txt')) {
      const text = await file.text();
      setAiWritePromptText(text.trim());
      return;
    }
    setAiWriteExtracting(true);
    try {
      const text = await extractTextFromFile(file);
      setAiWritePromptText(text.trim());
    } catch (err) {
      setAiWriteError(
        err instanceof Error ? err.message : '題目檔案解析失敗，請改用貼上文字或附上照片給 AI。'
      );
    } finally {
      setAiWriteExtracting(false);
    }
  };

  const handleImportAiWrittenEssay = async (pasted: string) => {
    const uid = ownerId || (await onRequireAuth());
    if (!uid) return;
    setAiWriteError(null);
    const parsed = extractJsonFromPaste(pasted) as {
      promptTitle?: string;
      promptText?: string;
      promptIntroduction?: string;
      howToUnderstand?: string;
      essayTitle?: string;
      essayContent?: string;
    };
    const content = (parsed.essayContent || '').trim();
    if (!content) {
      setAiWriteError('找不到 essayContent（作文內文），請確認貼上的 AI 回覆為完整 JSON。');
      return;
    }
    setAiWriteSaving(true);
    try {
      const created = await createFreeUploadEssay(uid, {
        language,
        essayType: aiWriteType,
        rubricMode: preferredRubricMode,
        title: parsed.essayTitle?.trim() || parsed.promptTitle?.trim() || 'AI 示範作文',
        promptTitle: parsed.promptTitle?.trim() || parsed.essayTitle?.trim() || '自訂／照片題目',
        promptText: parsed.promptText?.trim() || aiWritePromptText.trim() || '由 AI 依題目照片辨識整理',
        promptIntroduction: parsed.promptIntroduction?.trim(),
        howToUnderstand: parsed.howToUnderstand?.trim(),
        initialStep: 6,
        rawContent: content,
      });
      setShowAiWriteModal(false);
      setAiWritePromptText('');
      onSelectEssayId(created.id);
    } catch (err) {
      setAiWriteError(
        err instanceof Error ? err.message : '儲存 AI 作文失敗，請稍後再試。'
      );
    } finally {
      setAiWriteSaving(false);
    }
  };

  const handleStartPrompt = async (prompt: EssayPrompt) => {
    const uid = ownerId || (await onRequireAuth());
    if (!uid) return;
    const created = await createEssayFromPrompt(
      uid,
      prompt,
      preferredRubricMode,
      Boolean(prompt.isDiagnostic)
    );
    onSelectEssayId(created.id);
  };

  const handleUploadFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    const uid = ownerId || (await onRequireAuth());
    if (!uid) return;

    if (file.name.toLowerCase().endsWith('.txt')) {
      const text = await file.text();
      setUploadContent(text.trim());
      if (!uploadTitle.trim()) {
        setUploadTitle(file.name.replace(/\.txt$/i, ''));
      }
      return;
    }

    setExtractingFile(true);
    try {
      const text = await extractTextFromFile(file);
      setUploadContent(text);
      if (!uploadTitle.trim()) {
        setUploadTitle(file.name.replace(/\.(docx|pdf)$/i, ''));
      }
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : '無法解析檔案內容，請確認格式。'
      );
    } finally {
      setExtractingFile(false);
      e.target.value = '';
    }
  };

  const handleCreateFreeUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    const uid = ownerId || (await onRequireAuth());
    if (!uid) return;
    if (uploadContent.trim().length < 20) {
      setUploadError('請至少輸入或上傳 20 字以上的文章內容。');
      return;
    }
    setUploadSaving(true);
    setUploadError(null);
    try {
      const created = await createFreeUploadEssay(uid, {
        language,
        essayType: uploadType,
        rubricMode: preferredRubricMode,
        title: uploadTitle,
        promptText: uploadPromptText,
        rawContent: uploadContent,
      });
      setShowFreeUploadModal(false);
      setUploadTitle('');
      setUploadPromptText('');
      setUploadContent('');
      onSelectEssayId(created.id);
    } finally {
      setUploadSaving(false);
    }
  };

  const handleCreateCustomPrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    const uid = ownerId || (await onRequireAuth());
    if (!uid || !customTitle.trim() || !customPromptText.trim()) return;
    setCustomSaving(true);
    try {
      const prompt = await createCustomPrompt(uid, {
        language,
        source: 'custom',
        essayType: customType,
        title: customTitle,
        promptText: customPromptText,
        readingMaterial: customMaterial,
        imageUrl: customImageUrl,
        imageDescription: customImageDesc,
        rubricType: preferredRubricMode,
      });
      setShowCustomModal(false);
      setCustomTitle('');
      setCustomPromptText('');
      setCustomMaterial('');
      setCustomImageUrl('');
      setCustomImageDesc('');
      const created = await createEssayFromPrompt(uid, prompt, preferredRubricMode);
      onSelectEssayId(created.id);
    } finally {
      setCustomSaving(false);
    }
  };

  const handleImportAiPrompt = async (pastedText: string) => {
    const uid = ownerId || (await onRequireAuth());
    if (!uid) return;
    setAiSavingPrompt(true);
    setAiGenError(null);
    try {
      const parsed = extractJsonFromPaste(pastedText) as Record<string, unknown>;
      const promptTitle = String(parsed?.title || 'AI 生成練習題').trim();
      const promptText = String(parsed?.promptText || '').trim();
      if (!promptText) {
        throw new Error('JSON 中缺少 promptText 題目說明欄位。');
      }
      const prompt = await createCustomPrompt(uid, {
        language,
        source: 'ai_generated',
        essayType: aiType,
        title: promptTitle,
        promptText,
        readingMaterial: parsed?.readingMaterial
          ? String(parsed.readingMaterial)
          : undefined,
        imageDescription: parsed?.imageDescription
          ? String(parsed.imageDescription)
          : undefined,
        wordCountTarget: parsed?.wordCountTarget
          ? String(parsed.wordCountTarget)
          : undefined,
        rubricType: preferredRubricMode,
      });
      setShowAiPromptModal(false);
      setAiTopicHint('');
      const created = await createEssayFromPrompt(uid, prompt, preferredRubricMode);
      onSelectEssayId(created.id);
    } catch (err) {
      setAiGenError(
        err instanceof Error ? err.message : '題目 JSON 解析失敗，請確認格式。'
      );
      throw err;
    } finally {
      setAiSavingPrompt(false);
    }
  };

  const handleManualSnapshot = async () => {
    if (!activeEssay || !ownerId) return;
    await saveEssayDraft(activeEssay.id, activeEssay.language, {
      title,
      rubricMode,
      currentStep: step,
      understandingNotes,
      brainstormAngles,
      outlineParagraphs,
      paragraphs,
      writingDurationSeconds: durationSeconds,
      linkedMaterialIds,
    });
    await createEssayVersionSnapshot(
      ownerId,
      { ...activeEssay, paragraphs, title },
      `手動存檔 v${(activeEssay.currentVersionNumber || 0) + 1}`
    );
    setSaveState('saved');
    setLastSavedTime(
      new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' })
    );
  };

  const handleImportPastedReview = async (pastedText: string) => {
    if (!activeEssay) return;
    const uid = ownerId || (await onRequireAuth());
    if (!uid) return;

    const minChars = activeEssay.language === 'zh' ? 40 : 20;
    if (liveMetrics.wordCount < minChars) {
      const msg =
        activeEssay.language === 'zh'
          ? `目前僅 ${liveMetrics.wordCount} 字，請至少撰寫 40 字以上再匯入批改報告。`
          : `Currently ${liveMetrics.wordCount} words. Please write at least 20 words first.`;
      setReviewError(msg);
      throw new Error(msg);
    }

    setSubmittingReview(true);
    setReviewError(null);
    setTimerRunning(false);
    try {
      const parsed = extractJsonFromPaste(pastedText);
      await saveEssayDraft(activeEssay.id, activeEssay.language, {
        title,
        rubricMode,
        currentStep: 6,
        understandingNotes,
        brainstormAngles,
        outlineParagraphs,
        paragraphs,
        writingDurationSeconds: durationSeconds,
        linkedMaterialIds,
      });
      const version = await createEssayVersionSnapshot(
        uid,
        { ...activeEssay, paragraphs, title },
        activeEssay.currentVersionNumber === 0
          ? '初稿（送審）'
          : `修訂版 v${activeEssay.currentVersionNumber + 1}`
      );
      const res = await importPastedEssayReview({
        essayId: activeEssay.id,
        versionId: version.id,
        rawReview: parsed,
      });
      onReviewImported?.(res.review, res.updatedProfile);
      setStep(7);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : '批改結果解析或儲存失敗，請確認格式。';
      setReviewError(msg);
      throw err;
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleApplyRevisionAsDraft = async (revisedText: string) => {
    if (!activeEssay) return;
    const roles =
      activeEssay.language === 'zh' ? PARAGRAPH_ROLES_ZH : PARAGRAPH_ROLES_EN;
    const split = revisedText
      .split(/\n{2,}/)
      .map((s) => s.trim())
      .filter(Boolean);
    const nextParagraphs: EssayParagraph[] = split.map((content, idx) => ({
      id: `rev_${Date.now()}_${idx}`,
      role: paragraphs[idx]?.role || roles[Math.min(idx, roles.length - 1)],
      content,
    }));
    setParagraphs(nextParagraphs);
    dirtyRef.current = true;
    await saveEssayDraft(activeEssay.id, activeEssay.language, {
      paragraphs: nextParagraphs,
      status: 'revised',
      currentStep: 5,
    });
    setStep(5);
  };

  const moveParagraph = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= paragraphs.length) return;
    const copy = [...paragraphs];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setParagraphs(copy);
    dirtyRef.current = true;
  };

  const addParagraph = () => {
    const roles =
      (activeEssay?.language || language) === 'zh'
        ? PARAGRAPH_ROLES_ZH
        : PARAGRAPH_ROLES_EN;
    setParagraphs((prev) => [
      ...prev,
      {
        id: `p_${Date.now()}`,
        role: roles[Math.min(prev.length, roles.length - 1)],
        content: '',
      },
    ]);
    dirtyRef.current = true;
  };

  const removeParagraph = (idx: number) => {
    if (paragraphs.length <= 1) return;
    setParagraphs((prev) => prev.filter((_, i) => i !== idx));
    dirtyRef.current = true;
  };

  // === VIEW A: PROMPT & ESSAY BROWSER ===
  if (!activeEssay) {
    const accentBtn =
      language === 'zh'
        ? 'bg-[#9A3412] hover:bg-[#7C2D12] text-white'
        : 'bg-[#0F5156] hover:bg-[#0B3E42] text-white';

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-serif-zh text-2xl font-bold text-[#18181B]">
              {language === 'zh' ? '國文作文練習中心' : '英文作文練習中心'}
            </h2>
            <p className="text-xs sm:text-sm text-[#52525B] mt-1">
              可直接上傳自己的文章（免訂題目），或從歷屆題庫／提示詞自訂題目開始 8 步驟寫作練習。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowFreeUploadModal(true)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${accentBtn}`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>上傳／貼上我的文章（免訂題目）</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAiWriteType(essayTypes[0]);
                setAiWriteError(null);
                setShowAiWriteModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#0F5156] text-[#0F5156] bg-white hover:bg-[#0F5156]/5 text-xs font-semibold cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>AI 寫作文並破題（題目／照片）</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAiPromptModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#1E3A5F] text-[#1E3A5F] bg-white hover:bg-[#1E3A5F]/5 text-xs font-medium cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI 出題（複製提示詞）</span>
            </button>
            <button
              type="button"
              onClick={() => setShowCustomModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E4DF] bg-white hover:bg-[#F4F3EF] text-xs font-medium text-[#18181B] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>自訂題目</span>
            </button>
          </div>
        </div>

        {/* Infinite Continuous Playback Panel (Chinese & English Separated, AI-Revised Only) */}
        <section className="editorial-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#18181B]">
              作文無限連續朗讀（中英分開・僅播 AI 批改修改版）
            </h3>
            <p className="text-xs text-[#71717A] mt-0.5">
              只朗讀該語科已完成 AI 批改的修改後文章並無限循環，切換分頁也不會中斷。
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              disabled={zhPlaylistCount === 0}
              onClick={() => onStartLoopPlayback('zh')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-orange-200 bg-orange-50 hover:bg-orange-100 text-[#9A3412] text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              <InfinityIcon className="w-3.5 h-3.5" />
              <span>無限連續播放所有國文作文 ({zhPlaylistCount})</span>
            </button>
            <button
              type="button"
              disabled={enPlaylistCount === 0}
              onClick={() => onStartLoopPlayback('en')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-teal-200 bg-teal-50 hover:bg-teal-100 text-[#0F5156] text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              <InfinityIcon className="w-3.5 h-3.5" />
              <span>無限連續播放所有英文作文 ({enPlaylistCount})</span>
            </button>
          </div>
        </section>

        {/* Existing Drafts / History */}
        {langEssays.length > 0 && (
          <section className="editorial-card p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#18181B]">
              繼續撰寫或檢視歷史作文（{langEssays.length}）
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {langEssays.map((e) => (
                <div
                  key={e.id}
                  className="p-4 rounded-lg border border-[#E5E4DF] bg-[#FAFAF8] hover:border-[#1E3A5F] transition flex items-start justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onSelectEssayId(e.id)}
                    className="flex-1 text-left min-w-0 cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <span className="text-[11px] px-2 py-0.5 rounded bg-white border border-[#E5E4DF] text-[#52525B]">
                        {e.essayType}
                      </span>
                      {typeof e.latestOverallScore === 'number' && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#1E3A5F] text-white">
                          {e.latestOverallScore} 分
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-bold text-[#18181B] truncate">
                      {e.title}
                    </p>
                    <p className="text-xs text-[#71717A] mt-1">
                      {e.wordCount} {language === 'zh' ? '字' : 'words'} · 步驟{' '}
                      {e.currentStep}/8 ·{' '}
                      {new Date(e.updatedAt).toLocaleDateString('zh-TW')}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (
                        window.confirm(
                          `確定要刪除《${e.title}》以及它的批改與版本紀錄嗎？此動作無法復原。`
                        )
                      ) {
                        await deleteEssayCompletely(e.id);
                      }
                    }}
                    className="p-1.5 text-[#A1A1AA] hover:text-red-700 cursor-pointer"
                    title="刪除文章"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Prompt Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap gap-1 p-1 rounded-lg bg-[#F4F3EF] border border-[#E5E4DF] text-xs">
            {[
              { id: 'all', label: '全部來源' },
              { id: 'past_exam', label: '歷屆試題' },
              { id: 'ai_generated', label: 'AI 生成' },
              { id: 'custom', label: '我的自訂' },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSourceFilter(s.id as typeof sourceFilter)}
                className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                  sourceFilter === s.id
                    ? 'bg-white text-[#18181B]'
                    : 'text-[#52525B]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setTypeFilter('all')}
              className={`px-2.5 py-1 rounded-full text-xs border cursor-pointer ${
                typeFilter === 'all'
                  ? 'bg-[#18181B] text-white border-[#18181B]'
                  : 'bg-white text-[#52525B] border-[#E5E4DF]'
              }`}
            >
              全部題型
            </button>
            {essayTypes.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-2.5 py-1 rounded-full text-xs border cursor-pointer ${
                  typeFilter === t
                    ? 'bg-[#18181B] text-white border-[#18181B]'
                    : 'bg-white text-[#52525B] border-[#E5E4DF]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* Prompt Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {allPrompts.map((p) => (
            <div
              key={p.id}
              className="editorial-card p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#F4F3EF] border border-[#E5E4DF] text-[#18181B]">
                      {p.essayType}
                    </span>
                    <span className="text-[11px] text-[#71717A]">
                      {p.examYear ||
                        (p.source === 'ai_generated' ? 'AI 專屬出題' : '自訂題目')}
                    </span>
                  </div>
                  {p.ownerId && (
                    <button
                      type="button"
                      onClick={() => deleteCustomPrompt(p.id)}
                      className="text-[#A1A1AA] hover:text-red-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <h3 className="font-serif-zh text-lg font-bold text-[#18181B]">
                  {p.title}
                </h3>
                <p className="text-xs text-[#52525B] leading-relaxed line-clamp-3">
                  {p.promptText}
                </p>
                {p.imageDescription && (
                  <div className="p-2.5 rounded bg-[#FAFAF8] border border-[#E5E4DF] text-[11px] text-[#52525B] flex items-start gap-2">
                    <ImageIcon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span className="line-clamp-2">{p.imageDescription}</span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[#E5E4DF]">
                <span className="text-[11px] text-[#71717A]">
                  {p.wordCountTarget || '自由字數'}
                </span>
                <button
                  type="button"
                  onClick={() => handleStartPrompt(p)}
                  className="px-3.5 py-1.5 rounded-lg bg-[#1E3A5F] hover:bg-[#162C49] text-white text-xs font-medium cursor-pointer"
                >
                  以此題開始寫作
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* AI Write Essay Modal (Prompt text/file OR photo attached in AI chat -> intro + how-to-understand + essay -> Step 6) */}
        {showAiWriteModal && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl border border-[#E5E4DF] max-w-3xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-serif-zh text-lg font-bold text-[#18181B]">
                    AI 寫作文並破題（支援題目上傳或附照片給 AI）
                  </h3>
                  <p className="text-xs text-[#71717A] mt-0.5">
                    複製下方提示詞（可連同題目照片一起貼給 AI），AI 會回傳「題目介紹」、「遇到這種題目該怎麼理解與破題」與「完整作文」，貼回後會直接存進批改頁面，接著可依原流程進行批改。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => !aiWriteSaving && setShowAiWriteModal(false)}
                  className="text-xs text-[#71717A] hover:text-[#18181B] px-2 py-1 cursor-pointer"
                >
                  關閉
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#18181B] mb-1">
                    目前語科與文體（{language === 'zh' ? '國文' : '英文'}）
                  </label>
                  <select
                    value={aiWriteType}
                    onChange={(e) => setAiWriteType(e.target.value as EssayType)}
                    className="w-full px-3 py-2 text-xs border border-[#E5E4DF] rounded-lg"
                  >
                    {essayTypes.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col justify-end">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5E4DF] bg-[#FAFAF8] hover:bg-[#F4F3EF] text-xs font-medium text-[#18181B] cursor-pointer w-fit">
                    {aiWriteExtracting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FileUp className="w-3.5 h-3.5 text-[#1E3A5F]" />
                    )}
                    <span>
                      {aiWriteExtracting
                        ? '解析題目檔案中...'
                        : '上傳題目檔 (.txt / .docx / .pdf)'}
                    </span>
                    <input
                      type="file"
                      accept=".txt,.docx,.pdf"
                      onChange={handleAiWriteFileChange}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#18181B] mb-1">
                  題目內容（若要直接傳「題目照片」給 AI，此欄可留白或簡短補充）
                </label>
                <textarea
                  rows={4}
                  value={aiWritePromptText}
                  onChange={(e) => setAiWritePromptText(e.target.value)}
                  placeholder="貼上題目文字，或留白並勾選下方「我會附題目照片給 AI」..."
                  className="w-full px-3 py-2 text-xs border border-[#E5E4DF] rounded-lg leading-relaxed"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="flex items-start gap-2 p-2.5 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    checked={aiWriteHasPhoto}
                    onChange={(e) => setAiWriteHasPhoto(e.target.checked)}
                    className="mt-0.5 rounded border-[#D4D4D8] text-[#1E3A5F]"
                  />
                  <span>
                    <strong className="text-[#18181B]">我會一併傳「題目照片」給 AI</strong>
                    <span className="block text-[11px] text-[#71717A]">
                      提示詞將要求 AI 先辨識照片中的文字與圖片情境
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2 p-2.5 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    checked={aiWriteIncludeVault}
                    onChange={(e) => setAiWriteIncludeVault(e.target.checked)}
                    className="mt-0.5 rounded border-[#D4D4D8] text-[#1E3A5F]"
                  />
                  <span>
                    <strong className="text-[#18181B]">
                      寫作時參考個人素材庫（{relevantVaultCount} 筆）
                    </strong>
                    <span className="block text-[11px] text-[#71717A]">
                      讓 AI 自然融入你累積的經歷、觀點與佳句
                    </span>
                  </span>
                </label>
              </div>

              <PromptCopyPasteBox
                title="複製提示詞（連同照片或題目給 AI）→ 貼回 JSON 存入批改頁面"
                subtitle="AI 第一次回傳就會同時附上「題目介紹」、「遇到這種題目該怎麼理解」與「完整作文」，貼回後自動進入步驟 6 批改頁面。"
                promptText={aiWritePromptComputed}
                submitLabel="解析並存入批改頁面（前往 AI 批改）"
                busy={aiWriteSaving}
                error={aiWriteError}
                onSubmitPaste={handleImportAiWrittenEssay}
              />
            </div>
          </div>
        )}

        {/* Free Upload / Paste Own Article Modal (No Prompt Required) */}
        {showFreeUploadModal && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
            <form
              onSubmit={handleCreateFreeUpload}
              className="bg-white rounded-xl border border-[#E5E4DF] max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
            >
              <div>
                <h3 className="font-serif-zh text-lg font-bold text-[#18181B]">
                  上傳或貼上自己的{language === 'zh' ? '國文' : '英文'}文章（免訂題目）
                </h3>
                <p className="text-xs text-[#71717A] mt-0.5">
                  不需要先選題或自訂題目，直接上傳 `.txt / .docx / .pdf` 或貼上文章內容即可進入編輯器與複製批改提示詞。
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">
                    文章文體類型（選填）
                  </label>
                  <select
                    value={uploadType}
                    onChange={(e) => setUploadType(e.target.value as EssayType)}
                    className="w-full px-3 py-2 text-xs border border-[#E5E4DF] rounded-lg"
                  >
                    {essayTypes.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">
                    文章標題（選填，留空將自動命名）
                  </label>
                  <input
                    type="text"
                    value={uploadTitle}
                    onChange={(e) => setUploadTitle(e.target.value)}
                    placeholder="可不填（系統會自動以首行或日期命名）"
                    className="w-full px-3 py-2 text-xs border border-[#E5E4DF] rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-1">
                  題目說明／背景（選填，可完全不填）
                </label>
                <input
                  type="text"
                  value={uploadPromptText}
                  onChange={(e) => setUploadPromptText(e.target.value)}
                  placeholder="若為自由寫作或隨筆可留空"
                  className="w-full px-3 py-2 text-xs border border-[#E5E4DF] rounded-lg"
                />
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-medium text-[#52525B]">
                    文章正文 *（貼上文字或從檔案匯入）
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#1E3A5F] text-[#1E3A5F] hover:bg-[#1E3A5F]/5 text-xs font-medium cursor-pointer">
                    {extractingFile ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FileUp className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {extractingFile ? '解析檔案中...' : '匯入 .txt / .docx / .pdf'}
                    </span>
                    <input
                      type="file"
                      accept=".txt,.docx,.pdf,text/plain"
                      onChange={handleUploadFileChange}
                      className="hidden"
                    />
                  </label>
                </div>
                <textarea
                  required
                  rows={8}
                  value={uploadContent}
                  onChange={(e) => setUploadContent(e.target.value)}
                  placeholder="直接貼上你的文章內容（空行會自動分段）..."
                  className="w-full p-3 text-sm border border-[#E5E4DF] rounded-lg focus:outline-none focus:border-[#1E3A5F]"
                />
              </div>

              {uploadError && (
                <p className="text-xs text-red-700 bg-red-50 p-2.5 rounded border border-red-200">
                  {uploadError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E5E4DF]">
                <button
                  type="button"
                  onClick={() => setShowFreeUploadModal(false)}
                  className="px-4 py-2 text-xs font-medium border border-[#E5E4DF] rounded-lg cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={uploadSaving || extractingFile}
                  className="px-4 py-2 text-xs font-medium bg-[#1E3A5F] text-white rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {uploadSaving ? '建立中...' : '匯入文章並進入工作坊'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Custom Prompt Modal */}
        {showCustomModal && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
            <form
              onSubmit={handleCreateCustomPrompt}
              className="bg-white rounded-xl border border-[#E5E4DF] max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
            >
              <h3 className="font-serif-zh text-lg font-bold">
                建立{language === 'zh' ? '國文' : '英文'}自訂題目
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">
                    題目類型
                  </label>
                  <select
                    value={customType}
                    onChange={(e) => setCustomType(e.target.value as EssayType)}
                    className="w-full px-3 py-2 text-sm border border-[#E5E4DF] rounded-lg"
                  >
                    {essayTypes.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">
                    題目標題
                  </label>
                  <input
                    required
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder={language === 'zh' ? '例如：我的閱讀角落' : 'e.g., Learning from Failure'}
                    className="w-full px-3 py-2 text-sm border border-[#E5E4DF] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-1">
                  題目說明與要求 *
                </label>
                <textarea
                  required
                  rows={4}
                  value={customPromptText}
                  onChange={(e) => setCustomPromptText(e.target.value)}
                  placeholder="貼上完整題幹與寫作要求..."
                  className="w-full px-3 py-2 text-sm border border-[#E5E4DF] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-1">
                  引文 / 參考材料（選填）
                </label>
                <textarea
                  rows={3}
                  value={customMaterial}
                  onChange={(e) => setCustomMaterial(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E5E4DF] rounded-lg"
                />
              </div>
              {language === 'en' && (
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-[#52525B]">
                    圖片寫作設定（選填）
                  </label>
                  <input
                    type="url"
                    value={customImageUrl}
                    onChange={(e) => setCustomImageUrl(e.target.value)}
                    placeholder="圖片 URL (https://...)"
                    className="w-full px-3 py-1.5 text-xs border border-[#E5E4DF] rounded-lg"
                  />
                  <textarea
                    rows={2}
                    value={customImageDesc}
                    onChange={(e) => setCustomImageDesc(e.target.value)}
                    placeholder="圖片情境文字描述"
                    className="w-full px-3 py-1.5 text-xs border border-[#E5E4DF] rounded-lg"
                  />
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCustomModal(false)}
                  className="px-4 py-2 text-xs font-medium border border-[#E5E4DF] rounded-lg cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={customSaving}
                  className="px-4 py-2 text-xs font-medium bg-[#1E3A5F] text-white rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {customSaving ? '建立中...' : '建立並開始寫作'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* AI Prompt Generator Modal (Copy-Paste) */}
        {showAiPromptModal && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl border border-[#E5E4DF] max-w-xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <h3 className="font-serif-zh text-lg font-bold">
                  AI 生成{language === 'zh' ? '國文' : '英文'}練習題（複製提示詞模式）
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAiPromptModal(false)}
                  className="text-xs text-[#71717A] hover:text-[#18181B] cursor-pointer"
                >
                  關閉
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">
                    指定題型
                  </label>
                  <select
                    value={aiType}
                    onChange={(e) => setAiType(e.target.value as EssayType)}
                    className="w-full px-3 py-2 text-xs border border-[#E5E4DF] rounded-lg"
                  >
                    {essayTypes.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">
                    想練習的主題方向（選填）
                  </label>
                  <input
                    type="text"
                    value={aiTopicHint}
                    onChange={(e) => setAiTopicHint(e.target.value)}
                    placeholder="例如：人工智慧、時間與選擇..."
                    className="w-full px-3 py-2 text-xs border border-[#E5E4DF] rounded-lg"
                  />
                </div>
              </div>
              <label className="flex items-start gap-2 text-xs text-[#3F3F46] cursor-pointer">
                <input
                  type="checkbox"
                  checked={aiTargetWeakness}
                  onChange={(e) => setAiTargetWeakness(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  在提示詞中帶入我的常見寫作問題，請 AI 設計針對性題目
                </span>
              </label>

              <PromptCopyPasteBox
                title="專屬出題提示詞"
                promptText={aiPromptGenText}
                submitLabel="匯入題目並開始寫作"
                busy={aiSavingPrompt}
                error={aiGenError}
                onSubmitPaste={handleImportAiPrompt}
              />
            </div>
          </div>
        )}
      </div>
    );
  }

  // === VIEW B: 8-STEP ESSAY WORKSHOP ===
  const proseClass =
    activeEssay.language === 'zh' ? 'editorial-prose-zh' : 'editorial-prose-en';
  const roles =
    activeEssay.language === 'zh' ? PARAGRAPH_ROLES_ZH : PARAGRAPH_ROLES_EN;
  const countdownRemaining =
    countdownLimitMin !== null
      ? Math.max(0, countdownLimitMin * 60 - durationSeconds)
      : null;

  const compareLeft = essayVersions.find((v) => v.id === compareLeftId) || essayVersions[1];
  const compareRight = essayVersions.find((v) => v.id === compareRightId) || essayVersions[0];

  return (
    <div className="space-y-5">
      {/* Top Workshop Bar */}
      <div className="editorial-card p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onSelectEssayId(null)}
            className="p-2 rounded-lg border border-[#E5E4DF] hover:bg-[#FAFAF8] text-[#52525B] cursor-pointer shrink-0"
            title="返回題目列表"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[11px] px-2 py-0.5 rounded bg-[#F4F3EF] border border-[#E5E4DF] font-medium">
                {activeEssay.essayType}
              </span>
              <span className="text-[11px] text-[#71717A]">
                {saveState === 'saving'
                  ? '自動儲存中...'
                  : saveState === 'saved'
                  ? `已同步 ${lastSavedTime}`
                  : saveState === 'error'
                  ? '儲存失敗，請檢查連線'
                  : '自動儲存已啟用'}
              </span>
            </div>
            <input
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                dirtyRef.current = true;
              }}
              className="font-serif-zh text-base sm:text-lg font-bold text-[#18181B] bg-transparent border-0 focus:outline-none w-full"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-2.5 py-1.5 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] font-medium">
            {liveMetrics.wordCount} {activeEssay.language === 'zh' ? '字' : 'words'} ·{' '}
            {liveMetrics.sentenceCount} 句 · {paragraphs.length} 段
          </span>

          <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF]">
            <Clock className="w-3.5 h-3.5 text-[#52525B]" />
            <span className="font-mono font-medium">
              {countdownRemaining !== null
                ? `剩 ${formatDuration(countdownRemaining)}`
                : formatDuration(durationSeconds)}
            </span>
            <button
              type="button"
              onClick={() => setTimerRunning((r) => !r)}
              className="text-[#1E3A5F] hover:underline cursor-pointer ml-1"
              title={timerRunning ? '暫停計時' : '開始計時'}
            >
              {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>
          </div>

          <button
            type="button"
            onClick={handleManualSnapshot}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5E4DF] hover:bg-[#FAFAF8] font-medium cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>存版本</span>
          </button>

          <button
            type="button"
            onClick={() => setShowVersionCompare((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5E4DF] hover:bg-[#FAFAF8] font-medium cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            <span>版本 ({essayVersions.length})</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              if (
                window.confirm(
                  `確定要刪除《${activeEssay.title}》以及它的批改與版本紀錄嗎？此動作無法復原。`
                )
              ) {
                const idToDelete = activeEssay.id;
                onSelectEssayId(null);
                await deleteEssayCompletely(idToDelete);
              }
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 font-medium cursor-pointer"
            title="刪除這篇文章"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>刪除文章</span>
          </button>
        </div>
      </div>

      {/* 8-Step Horizontal Stepper */}
      <div className="editorial-card px-3 py-2.5 overflow-x-auto">
        <div className="flex items-center gap-1 min-w-max">
          {WORKFLOW_STEPS.map((s) => {
            const isActive = step === s.step;
            const disabled = s.step === 7 && !latestReview;
            return (
              <button
                key={s.step}
                type="button"
                disabled={disabled}
                onClick={() => {
                  if (s.step === 1) {
                    onSelectEssayId(null);
                  } else {
                    setStep(s.step);
                    dirtyRef.current = true;
                  }
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  isActive
                    ? 'bg-[#1E3A5F] text-white'
                    : 'text-[#52525B] hover:bg-[#F4F3EF]'
                }`}
              >
                {s.step}. {s.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Version History & Diff Drawer */}
      {showVersionCompare && (
        <section className="editorial-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <GitCompare className="w-4 h-4 text-[#1E3A5F]" />
              <span>歷史版本管理與修改前後比較</span>
            </h3>
            <button
              type="button"
              onClick={() => setShowVersionCompare(false)}
              className="text-xs text-[#71717A] hover:text-[#18181B] cursor-pointer"
            >
              收合
            </button>
          </div>
          {essayVersions.length < 2 ? (
            <p className="text-xs text-[#71717A]">
              目前已保存 {essayVersions.length} 個版本。點擊「存版本」或匯入 AI 批改報告即可累積多版本並在此逐字比較修改前後差異。
            </p>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={compareLeft?.id || ''}
                  onChange={(e) => setCompareLeftId(e.target.value)}
                  className="px-3 py-2 text-xs border border-[#E5E4DF] rounded-lg"
                >
                  {essayVersions.map((v) => (
                    <option key={v.id} value={v.id}>
                      比較基準：v{v.versionNumber} ({v.label} · {v.wordCount}字)
                    </option>
                  ))}
                </select>
                <select
                  value={compareRight?.id || ''}
                  onChange={(e) => setCompareRightId(e.target.value)}
                  className="px-3 py-2 text-xs border border-[#E5E4DF] rounded-lg"
                >
                  {essayVersions.map((v) => (
                    <option key={v.id} value={v.id}>
                      對照版本：v{v.versionNumber} ({v.label} · {v.wordCount}字)
                    </option>
                  ))}
                </select>
              </div>
              {compareLeft && compareRight && (
                <div
                  className={`p-4 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] text-sm whitespace-pre-wrap ${proseClass}`}
                >
                  {computeEssayDiff(
                    compareLeft.fullText,
                    compareRight.fullText,
                    activeEssay.language
                  ).map((part, idx) =>
                    part.added ? (
                      <ins
                        key={idx}
                        className="bg-emerald-100 text-emerald-950 no-underline px-0.5 rounded"
                      >
                        {part.value}
                      </ins>
                    ) : part.removed ? (
                      <del
                        key={idx}
                        className="bg-red-100 text-red-900 line-through px-0.5 rounded"
                      >
                        {part.value}
                      </del>
                    ) : (
                      <span key={idx}>{part.value}</span>
                    )
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* STEP 2 */}
      {step === 2 && (
        <section className="editorial-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif-zh text-lg font-bold">2. 審題與理解題目要求</h3>
            <button
              type="button"
              onClick={() =>
                onOpenCoach(
                  'exam',
                  `題目：${activeEssay.promptTitle}\n題幹：${activeEssay.promptText}`,
                  activeEssay.id
                )
              }
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E3A5F] hover:underline cursor-pointer"
            >
              <MessageSquareText className="w-3.5 h-3.5" />
              <span>請考試教練協助審題</span>
            </button>
          </div>
          <div className="p-4 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] space-y-2.5 text-sm leading-relaxed">
            <p className="font-medium text-[#18181B] whitespace-pre-line">
              {activeEssay.promptText}
            </p>
            {activeEssay.readingMaterial && (
              <div className="pt-2 border-t border-[#E5E4DF] text-xs text-[#3F3F46] whitespace-pre-line">
                <span className="font-semibold text-[#18181B] block mb-1">
                  參考閱讀材料：
                </span>
                {activeEssay.readingMaterial}
              </div>
            )}
            {activeEssay.imageUrl && (
              <img
                src={activeEssay.imageUrl}
                alt="寫作題目圖片"
                className="max-h-64 rounded-lg border border-[#E5E4DF]"
              />
            )}
            {activeEssay.imageDescription && (
              <div className="pt-2 border-t border-[#E5E4DF] text-xs text-[#3F3F46] whitespace-pre-line">
                <span className="font-semibold text-[#18181B] block mb-1">
                  圖片情境描述：
                </span>
                {activeEssay.imageDescription}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#52525B] mb-1">
                本篇評分標準模式
              </label>
              <select
                value={rubricMode}
                onChange={(e) => {
                  setRubricMode(e.target.value as RubricMode);
                  dirtyRef.current = true;
                }}
                className="w-full px-3 py-2 text-xs border border-[#E5E4DF] rounded-lg"
              >
                <option value="gsat">
                  {activeEssay.language === 'zh'
                    ? '台灣學測國寫標準（25 分制＋六向度）'
                    : '台灣學測英文標準（20 分制＋六向度）'}
                </option>
                <option value="general">通用進階寫作標準（百分制＋六向度）</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52525B] mb-1">
                模擬考試倒數計時（選填）
              </label>
              <select
                value={countdownLimitMin ?? ''}
                onChange={(e) =>
                  setCountdownLimitMin(e.target.value ? Number(e.target.value) : null)
                }
                className="w-full px-3 py-2 text-xs border border-[#E5E4DF] rounded-lg"
              >
                <option value="">自由正計時（不限時）</option>
                <option value="30">30 分鐘（學測英文模擬）</option>
                <option value="45">45 分鐘（學測國寫單題模擬）</option>
                <option value="60">60 分鐘（完整長文模擬）</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#52525B] mb-1">
              我的審題筆記（關鍵字、題旨限制、核心問題）
            </label>
            <textarea
              rows={4}
              value={understandingNotes}
              onChange={(e) => {
                setUnderstandingNotes(e.target.value);
                dirtyRef.current = true;
              }}
              placeholder="記下這題最容易離題的陷阱、必須回答的子題與你想傳達的核心主旨..."
              className="w-full px-3.5 py-2.5 text-sm border border-[#E5E4DF] rounded-lg focus:outline-none focus:border-[#1E3A5F]"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setStep(3);
                dirtyRef.current = true;
              }}
              className="px-4 py-2 rounded-lg bg-[#1E3A5F] text-white text-xs font-medium cursor-pointer"
            >
              下一步：思考切入角度 →
            </button>
          </div>
        </section>
      )}

      {/* STEP 3 */}
      {step === 3 && (
        <section className="editorial-card p-6 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-serif-zh text-lg font-bold">
                3. 思考切入角度與挑選個人素材
              </h3>
              <p className="text-xs text-[#71717A] mt-0.5">
                寫下 2–3 個可能的切入觀點，並從你的個人素材庫勾選本篇可運用的真實經驗或佳句。
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onOpenCoach(
                  'thinking',
                  `題目：${activeEssay.promptTitle}\n審題筆記：${understandingNotes}\n目前已想到的切入角度：${brainstormAngles.join('；')}`,
                  activeEssay.id
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#1E3A5F] text-[#1E3A5F] text-xs font-medium cursor-pointer"
            >
              <MessageSquareText className="w-3.5 h-3.5" />
              <span>召喚思考教練引導</span>
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex gap-2">
              <input
                type="text"
                value={newAngleInput}
                onChange={(e) => setNewAngleInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newAngleInput.trim()) {
                    e.preventDefault();
                    setBrainstormAngles((prev) => [...prev, newAngleInput.trim()]);
                    setNewAngleInput('');
                    dirtyRef.current = true;
                  }
                }}
                placeholder="輸入一個切入觀點或立意方向，按 Enter 新增..."
                className="flex-1 px-3 py-2 text-sm border border-[#E5E4DF] rounded-lg"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newAngleInput.trim()) return;
                  setBrainstormAngles((prev) => [...prev, newAngleInput.trim()]);
                  setNewAngleInput('');
                  dirtyRef.current = true;
                }}
                className="px-4 py-2 rounded-lg bg-[#18181B] text-white text-xs font-medium cursor-pointer"
              >
                新增角度
              </button>
            </div>
            <div className="space-y-1.5">
              {brainstormAngles.map((ang, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] text-sm"
                >
                  <span>
                    {idx + 1}. {ang}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setBrainstormAngles((prev) => prev.filter((_, i) => i !== idx));
                      dirtyRef.current = true;
                    }}
                    className="text-[#A1A1AA] hover:text-red-700 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-[#E5E4DF] space-y-2">
            <h4 className="text-xs font-bold text-[#18181B]">
              勾選個人知識與素材庫中可搭配的項目（已選 {linkedMaterialIds.length}）
            </h4>
            {knowledgeItems.length === 0 ? (
              <p className="text-xs text-[#71717A]">
                你的個人素材庫尚無項目，之後可前往「知識與素材庫」累積生活經驗、閱讀筆記與佳句。
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto">
                {knowledgeItems.map((item) => {
                  const checked = linkedMaterialIds.includes(item.id);
                  return (
                    <label
                      key={item.id}
                      className={`p-3 rounded-lg border text-xs cursor-pointer flex items-start gap-2 ${
                        checked
                          ? 'bg-[#1E3A5F]/5 border-[#1E3A5F]'
                          : 'bg-white border-[#E5E4DF]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setLinkedMaterialIds((prev) =>
                            checked
                              ? prev.filter((id) => id !== item.id)
                              : [...prev, item.id]
                          );
                          dirtyRef.current = true;
                        }}
                        className="mt-0.5"
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-[#18181B] truncate">
                          {item.title}
                        </div>
                        <div className="text-[#71717A] line-clamp-2 mt-0.5">
                          {item.content}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex justify-between">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="px-4 py-2 rounded-lg border border-[#E5E4DF] text-xs font-medium cursor-pointer"
            >
              ← 上一步
            </button>
            <button
              type="button"
              onClick={() => {
                setStep(4);
                dirtyRef.current = true;
              }}
              className="px-4 py-2 rounded-lg bg-[#1E3A5F] text-white text-xs font-medium cursor-pointer"
            >
              下一步：建立文章架構 →
            </button>
          </div>
        </section>
      )}

      {/* STEP 4 */}
      {step === 4 && (
        <section className="editorial-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-serif-zh text-lg font-bold">4. 建立文章段落架構</h3>
            <button
              type="button"
              onClick={() => {
                setOutlineParagraphs((prev) => [
                  ...prev,
                  {
                    id: `out_${Date.now()}`,
                    role: roles[Math.min(prev.length, roles.length - 1)],
                    mainPoint: '',
                    supportingDetail: '',
                  },
                ]);
                dirtyRef.current = true;
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E5E4DF] text-xs font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>新增大綱段落</span>
            </button>
          </div>

          <div className="space-y-3">
            {outlineParagraphs.map((o, idx) => (
              <div
                key={o.id}
                className="p-4 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#1E3A5F]">
                    第 {idx + 1} 段
                  </span>
                  <select
                    value={o.role}
                    onChange={(e) => {
                      const copy = [...outlineParagraphs];
                      copy[idx] = { ...o, role: e.target.value };
                      setOutlineParagraphs(copy);
                      dirtyRef.current = true;
                    }}
                    className="px-2 py-1 text-xs border border-[#E5E4DF] rounded bg-white"
                  >
                    {roles.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  value={o.mainPoint}
                  onChange={(e) => {
                    const copy = [...outlineParagraphs];
                    copy[idx] = { ...o, mainPoint: e.target.value };
                    setOutlineParagraphs(copy);
                    dirtyRef.current = true;
                  }}
                  placeholder="本段核心論點 / 敘事焦點"
                  className="w-full px-3 py-1.5 text-sm bg-white border border-[#E5E4DF] rounded-md"
                />
                <input
                  type="text"
                  value={o.supportingDetail}
                  onChange={(e) => {
                    const copy = [...outlineParagraphs];
                    copy[idx] = { ...o, supportingDetail: e.target.value };
                    setOutlineParagraphs(copy);
                    dirtyRef.current = true;
                  }}
                  placeholder="預計使用的具體例證、素材或轉折句"
                  className="w-full px-3 py-1.5 text-xs bg-white border border-[#E5E4DF] rounded-md"
                />
              </div>
            ))}
          </div>

          <div className="flex justify-between pt-2">
            <button
              type="button"
              onClick={() => setStep(3)}
              className="px-4 py-2 rounded-lg border border-[#E5E4DF] text-xs font-medium cursor-pointer"
            >
              ← 上一步
            </button>
            <button
              type="button"
              onClick={() => {
                setStep(5);
                setTimerRunning(true);
                dirtyRef.current = true;
              }}
              className="px-4 py-2 rounded-lg bg-[#1E3A5F] text-white text-xs font-medium cursor-pointer"
            >
              進入編輯器撰寫初稿 →
            </button>
          </div>
        </section>
      )}

      {/* STEP 5 & 6: 專業分段編輯器 + 複製提示詞批改 */}
      {(step === 5 || step === 6) && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            <ReadAloudBar
              text={currentFullText}
              language={activeEssay.language}
              label="朗讀全文（檢查語氣與流暢度）"
            />
            {paragraphs.map((p, idx) => (
              <div key={p.id} className="editorial-card p-4 sm:p-5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-[#1E3A5F]">
                      第 {idx + 1} 段
                    </span>
                    <select
                      value={p.role}
                      onChange={(e) => {
                        const copy = [...paragraphs];
                        copy[idx] = { ...p, role: e.target.value };
                        setParagraphs(copy);
                        dirtyRef.current = true;
                      }}
                      className="text-xs px-2 py-0.5 rounded bg-[#F4F3EF] border border-[#E5E4DF] text-[#3F3F46]"
                    >
                      {roles.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                    <SpeakInlineButton
                      text={p.content}
                      language={activeEssay.language}
                      label="朗讀本段"
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveParagraph(idx, -1)}
                      disabled={idx === 0}
                      className="p-1 text-[#71717A] hover:text-[#18181B] disabled:opacity-30 cursor-pointer"
                      title="上移段落"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveParagraph(idx, 1)}
                      disabled={idx === paragraphs.length - 1}
                      className="p-1 text-[#71717A] hover:text-[#18181B] disabled:opacity-30 cursor-pointer"
                      title="下移段落"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeParagraph(idx)}
                      disabled={paragraphs.length <= 1}
                      className="p-1 text-[#A1A1AA] hover:text-red-700 disabled:opacity-30 cursor-pointer"
                      title="刪除段落"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {outlineParagraphs[idx]?.mainPoint && (
                  <div className="text-[11px] text-[#71717A] bg-[#FAFAF8] px-2.5 py-1.5 rounded border border-[#E5E4DF]">
                    架構提示：{outlineParagraphs[idx].mainPoint}
                    {outlineParagraphs[idx].supportingDetail
                      ? `（${outlineParagraphs[idx].supportingDetail}）`
                      : ''}
                  </div>
                )}

                <textarea
                  rows={activeEssay.language === 'zh' ? 6 : 5}
                  value={p.content}
                  onChange={(e) => {
                    const copy = [...paragraphs];
                    copy[idx] = { ...p, content: e.target.value };
                    setParagraphs(copy);
                    dirtyRef.current = true;
                  }}
                  placeholder={
                    activeEssay.language === 'zh'
                      ? `在此撰寫第 ${idx + 1} 段內容...`
                      : `Write paragraph ${idx + 1} here...`
                  }
                  className={`w-full p-3 text-base text-[#18181B] bg-white border border-[#E5E4DF] rounded-lg focus:outline-none focus:border-[#1E3A5F] resize-y ${proseClass}`}
                />
              </div>
            ))}

            <button
              type="button"
              onClick={addParagraph}
              className="w-full py-2.5 rounded-lg border border-dashed border-[#D4D4D8] hover:border-[#1E3A5F] text-xs font-medium text-[#52525B] hover:text-[#1E3A5F] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>新增段落</span>
            </button>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() =>
                  onOpenCoach(
                    'language',
                    `題目：${activeEssay.promptTitle}\n目前草稿：\n${currentFullText.slice(0, 1500)}`,
                    activeEssay.id
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E4DF] bg-white hover:bg-[#FAFAF8] text-xs font-medium text-[#18181B] cursor-pointer"
              >
                <MessageSquareText className="w-4 h-4 text-[#1E3A5F]" />
                <span>卡關了？請語言教練引導</span>
              </button>

              {step === 5 && (
                <button
                  type="button"
                  onClick={() => {
                    setStep(6);
                    dirtyRef.current = true;
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E3A5F] hover:bg-[#162C49] text-white text-xs font-semibold cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>前往 Step 6：產生 AI 批改提示詞</span>
                </button>
              )}
            </div>

            {step === 6 && (
              <div className="pt-2 space-y-3">
                {(activeEssay.promptIntroduction || activeEssay.howToUnderstand) && (
                  <div className="p-4 rounded-xl bg-[#F0F4F8] border border-[#CBD5E1] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#1E3A5F]">
                        題目介紹與破題理解指南
                      </span>
                      <SpeakInlineButton
                        text={[
                          activeEssay.promptIntroduction
                            ? `題目介紹：${activeEssay.promptIntroduction}`
                            : '',
                          activeEssay.howToUnderstand
                            ? `遇到這種題目該怎麼理解：${activeEssay.howToUnderstand}`
                            : '',
                        ]
                          .filter(Boolean)
                          .join('。')}
                        language="zh"
                        label="朗讀指南"
                      />
                    </div>
                    {activeEssay.promptIntroduction && (
                      <div className="text-xs text-[#18181B] leading-relaxed whitespace-pre-line">
                        <strong className="text-[#1E3A5F] block mb-0.5">
                          題目介紹：
                        </strong>
                        {activeEssay.promptIntroduction}
                      </div>
                    )}
                    {activeEssay.howToUnderstand && (
                      <div className="text-xs text-[#18181B] leading-relaxed whitespace-pre-line pt-2 border-t border-[#CBD5E1]">
                        <strong className="text-[#0F5156] block mb-0.5">
                          遇到這種題目該怎麼理解與破題：
                        </strong>
                        {activeEssay.howToUnderstand}
                      </div>
                    )}
                  </div>
                )}

                <label className="flex items-start gap-2.5 p-3 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] cursor-pointer text-xs text-[#18181B]">
                  <input
                    type="checkbox"
                    checked={includeVaultInReview}
                    onChange={(e) => setIncludeVaultInReview(e.target.checked)}
                    className="mt-0.5 rounded border-[#D4D4D8] text-[#1E3A5F]"
                  />
                  <span>
                    <strong className="font-semibold text-[#1E3A5F]">
                      批改與升級改寫時，自動附帶我的「個人素材庫」（目前可用 {relevantVaultCount} 筆）
                    </strong>
                    <span className="block text-[#71717A] mt-0.5">
                      勾選後，提示詞會帶入你累積的個人經驗、閱讀筆記與佳句，讓 AI 在升級文章時擇優自然融入。
                    </span>
                  </span>
                </label>
                <PromptCopyPasteBox
                  title="步驟 6：AI 深度批改（複製提示詞 → 貼上批改 JSON）"
                  subtitle="本提示詞已包含你的個人風格檔案、個人素材庫（若已勾選）、嚴格評分標準與佳作升級規則。複製給 AI 後，將完整 JSON 貼回下方即可產生批改報告。"
                  promptText={reviewPromptText}
                  submitLabel="解析並儲存深度批改報告"
                  busy={submittingReview}
                  error={reviewError}
                  onSubmitPaste={handleImportPastedReview}
                />
              </div>
            )}
          </div>

          {/* Right Reference Sidebar */}
          <aside className="space-y-4">
            <div className="editorial-card p-4 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#18181B]">
                <FileText className="w-3.5 h-3.5 text-[#1E3A5F]" />
                <span>題目參考</span>
              </div>
              <p className="text-xs text-[#52525B] leading-relaxed whitespace-pre-line">
                {activeEssay.promptText}
              </p>
              {activeEssay.promptIntroduction && (
                <div className="pt-2 border-t border-[#E5E4DF] text-xs text-[#3F3F46] whitespace-pre-line">
                  <span className="font-semibold text-[#1E3A5F] block mb-0.5">
                    題目介紹：
                  </span>
                  {activeEssay.promptIntroduction}
                </div>
              )}
              {activeEssay.howToUnderstand && (
                <div className="pt-2 border-t border-[#E5E4DF] text-xs text-[#3F3F46] whitespace-pre-line">
                  <span className="font-semibold text-[#0F5156] block mb-0.5">
                    破題與理解方式：
                  </span>
                  {activeEssay.howToUnderstand}
                </div>
              )}
              {activeEssay.imageDescription && (
                <p className="text-[11px] text-[#71717A] pt-2 border-t border-[#E5E4DF] whitespace-pre-line">
                  {activeEssay.imageDescription}
                </p>
              )}
            </div>

            {linkedMaterialIds.length > 0 && (
              <div className="editorial-card p-4 space-y-2">
                <div className="text-xs font-bold text-[#18181B]">
                  本篇已連結個人素材
                </div>
                <div className="space-y-2">
                  {knowledgeItems
                    .filter((k) => linkedMaterialIds.includes(k.id))
                    .map((item) => (
                      <div
                        key={item.id}
                        className="p-2.5 rounded bg-[#FAFAF8] border border-[#E5E4DF] text-xs"
                      >
                        <div className="font-semibold text-[#18181B]">
                          {item.title}
                        </div>
                        <p className="text-[#52525B] mt-0.5 line-clamp-3">
                          {item.content}
                        </p>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* STEP 7 & 8 */}
      {(step === 7 || step === 8) && latestReview && ownerId && (
        <ReviewReportView
          ownerId={ownerId}
          essay={activeEssay}
          review={latestReview}
          originalText={
            essayVersions.find((v) => v.id === latestReview.versionId)?.fullText ||
            currentFullText
          }
          proposals={proposals}
          knowledgeItems={knowledgeItems}
          reviewSchedules={reviewSchedules}
          onApplyRevisionAsDraft={handleApplyRevisionAsDraft}
          onOpenCoach={(role, snap) => onOpenCoach(role, snap, activeEssay.id)}
        />
      )}

      {(step === 7 || step === 8) && !latestReview && (
        <div className="editorial-card p-8 text-center space-y-2">
          <CheckCircle2 className="w-7 h-7 text-[#A1A1AA] mx-auto" />
          <p className="text-sm font-medium text-[#18181B]">
            本篇文章尚未匯入 AI 批改報告
          </p>
          <button
            type="button"
            onClick={() => setStep(6)}
            className="px-4 py-2 rounded-lg bg-[#1E3A5F] text-white text-xs font-medium cursor-pointer"
          >
            前往 Step 6 產生批改提示詞
          </button>
        </div>
      )}
    </div>
  );
};
