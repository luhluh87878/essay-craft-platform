import React, { useMemo, useState } from 'react';
import {
  BookMarked,
  Check,
  Edit3,
  Inbox,
  Layers,
  MessageSquareText,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CoachRole,
  ExtractionProposal,
  KnowledgeItem,
  Language,
  ReviewCategory,
  ReviewSchedule,
  VaultCategory,
} from '../types';
import {
  acceptOrMergeProposal,
  createKnowledgeItemWithSchedule,
  deleteKnowledgeItemAndSchedule,
  dismissProposal,
  updateKnowledgeItem,
} from '../services/firestoreService';
import {
  buildBulkKnowledgeImportPrompt,
  buildTransformExperiencePrompt,
} from '../services/promptBuilders';
import { extractJsonFromPaste } from '../services/promptPasteUtils';
import { PromptCopyPasteBox } from './PromptCopyPasteBox';
import { SpeakInlineButton } from './ReadAloudBar';

interface KnowledgeVaultViewProps {
  language: Language;
  ownerId: string | null;
  knowledgeItems: KnowledgeItem[];
  reviewSchedules: ReviewSchedule[];
  proposals: ExtractionProposal[];
  onRequireAuth: () => Promise<string | null>;
  onOpenCoach: (role: CoachRole, snapshot?: string) => void;
}

const VAULT_CATEGORIES: { id: VaultCategory; label: string; desc: string }[] = [
  {
    id: 'personal_experience',
    label: 'A. 個人經驗',
    desc: '生活事件、學習經歷、興趣、觀察與反思',
  },
  {
    id: 'reading_material',
    label: 'B. 閱讀素材',
    desc: '書籍、人物、歷史、文學作品與閱讀筆記',
  },
  {
    id: 'perspective_material',
    label: 'C. 觀點素材',
    desc: '社會議題、教育、科技、人際關係與個人想法',
  },
  {
    id: 'language_material',
    label: 'D. 語言素材',
    desc: '國文佳句、英文單字片語句型、修辭與表達方式',
  },
];

const REVIEW_CATEGORY_OPTIONS: { id: ReviewCategory; label: string }[] = [
  { id: 'zh_technique', label: '國文寫作技巧' },
  { id: 'en_expression', label: '英文單字、片語與句型' },
  { id: 'common_error', label: '個人常見錯誤' },
  { id: 'great_expression', label: '優秀句子與段落' },
  { id: 'personal_reading', label: '個人經驗及閱讀素材' },
  { id: 'writing_concept', label: '寫作觀念與知識' },
];

export const KnowledgeVaultView: React.FC<KnowledgeVaultViewProps> = ({
  language,
  ownerId,
  knowledgeItems,
  reviewSchedules,
  proposals,
  onRequireAuth,
  onOpenCoach,
}) => {
  const [activeTab, setActiveTab] = useState<'vault' | 'inbox'>('vault');
  const [categoryFilter, setCategoryFilter] = useState<VaultCategory | 'all'>('all');
  const [languageFilter, setLanguageFilter] = useState<'all' | 'zh' | 'en'>('all');
  const [syncingEnExt, setSyncingEnExt] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showEditor, setShowEditor] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Material form fields
  const [fTitle, setFTitle] = useState('');
  const [fContent, setFContent] = useState('');
  const [fVaultCat, setFVaultCat] = useState<VaultCategory>('personal_experience');
  const [fReviewCat, setFReviewCat] = useState<ReviewCategory>('personal_reading');
  const [fLang, setFLang] = useState<Language | 'both'>('both');
  const [fTags, setFTags] = useState('');
  const [fTopics, setFTopics] = useState('');
  const [fArguments, setFArguments] = useState('');
  const [fZhApp, setFZhApp] = useState('');
  const [fEnApp, setFEnApp] = useState('');
  const [saving, setSaving] = useState(false);

  // Copy-paste AI Experience Transformer
  const [showTransformBox, setShowTransformBox] = useState(false);
  const [transformError, setTransformError] = useState<string | null>(null);
  const [transformApplied, setTransformApplied] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [followUpQs, setFollowUpQs] = useState<string[]>([]);

  // Proposal actions
  const [busyProposalId, setBusyProposalId] = useState<string | null>(null);

  // Bulk import modal state
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkMode, setBulkMode] = useState<'direct' | 'ai'>('direct');
  const [bulkRawText, setBulkRawText] = useState('');
  const [bulkDefaultCat, setBulkDefaultCat] = useState<VaultCategory>('perspective_material');
  const [bulkDefaultLang, setBulkDefaultLang] = useState<Language | 'both'>('zh');
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number } | null>(null);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);
  const [activeBatchIdx, setActiveBatchIdx] = useState(0);
  const [importedBatchIndices, setImportedBatchIndices] = useState<number[]>([]);

  const bulkSegments = useMemo(() => {
    const raw = bulkRawText.trim();
    if (!raw) return [];
    // Split on blank lines or numbered headers like "01｜..." / "1. ..."
    const blocks = raw
      .split(/\n{2,}|(?=(?:^|\n)(?:\d{1,2}[｜|.]\s*\S))/)
      .map((b) => b.trim())
      .filter((b) => b.length >= 6);

    return blocks.map((block, idx) => {
      const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
      const firstLine = lines[0] || '';
      const hasHeader =
        lines.length > 1 &&
        (firstLine.length <= 36 || /^\d{1,2}[｜|.]/.test(firstLine));
      const title = hasHeader
        ? firstLine.replace(/^\d{1,2}[｜|.]\s*/, '').slice(0, 40)
        : firstLine.slice(0, 22) + (firstLine.length > 22 ? '…' : '');
      const content = hasHeader ? lines.slice(1).join('\n') : block;
      return {
        id: idx,
        title: title || `素材 #${idx + 1}`,
        content: content || block,
        rawBlock: block,
      };
    });
  }, [bulkRawText]);

  const bulkBatches = useMemo(() => {
    if (bulkSegments.length === 0) return [];
    const batches: { index: number; items: typeof bulkSegments; text: string }[] = [];
    let current: typeof bulkSegments = [];
    let currentChars = 0;

    for (const seg of bulkSegments) {
      const len = seg.rawBlock.length;
      if (current.length > 0 && (current.length >= 6 || currentChars + len > 1600)) {
        batches.push({
          index: batches.length,
          items: current,
          text: current.map((s) => s.rawBlock).join('\n\n'),
        });
        current = [];
        currentChars = 0;
      }
      current.push(seg);
      currentChars += len;
    }
    if (current.length > 0) {
      batches.push({
        index: batches.length,
        items: current,
        text: current.map((s) => s.rawBlock).join('\n\n'),
      });
    }
    return batches;
  }, [bulkSegments]);

  const safeBatchIdx = Math.min(activeBatchIdx, Math.max(0, bulkBatches.length - 1));
  const currentBatch = bulkBatches[safeBatchIdx];

  const bulkAiPromptText = useMemo(() => {
    if (!currentBatch) return '';
    return buildBulkKnowledgeImportPrompt(currentBatch.text, {
      index: safeBatchIdx + 1,
      total: bulkBatches.length,
    });
  }, [currentBatch, safeBatchIdx, bulkBatches.length]);

  const pendingProposals = useMemo(
    () => proposals.filter((p) => p.status === 'pending'),
    [proposals]
  );

  const itemsWithEnExtToSync = useMemo(
    () =>
      knowledgeItems.filter(
        (item) => item.language === 'zh' && Boolean(item.enApplication?.trim())
      ),
    [knowledgeItems]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return knowledgeItems
      .filter((item) => {
        if (categoryFilter !== 'all' && item.vaultCategory !== categoryFilter)
          return false;
        if (languageFilter === 'zh' && item.language !== 'zh' && item.language !== 'both')
          return false;
        if (
          languageFilter === 'en' &&
          item.language !== 'en' &&
          item.language !== 'both' &&
          !item.enApplication?.trim()
        )
          return false;
        if (!q) return true;
        return (
          item.title.toLowerCase().includes(q) ||
          item.content.toLowerCase().includes(q) ||
          item.tags.some((t) => t.toLowerCase().includes(q)) ||
          item.applicableTopics.some((t) => t.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [knowledgeItems, categoryFilter, searchQuery]);

  const transformPromptText = useMemo(
    () =>
      buildTransformExperiencePrompt({
        title: fTitle.trim() || '個人經驗素材',
        rawExperience: fContent.trim(),
        languageFocus: fLang,
      }),
    [fTitle, fContent, fLang]
  );

  const openNewModal = (presetCat?: VaultCategory) => {
    setEditingId(null);
    setFTitle('');
    setFContent('');
    const cat = presetCat || 'personal_experience';
    setFVaultCat(cat);
    setFReviewCat(
      cat === 'language_material'
        ? language === 'zh'
          ? 'zh_technique'
          : 'en_expression'
        : cat === 'perspective_material'
        ? 'writing_concept'
        : 'personal_reading'
    );
    setFLang('both');
    setFTags('');
    setFTopics('');
    setFArguments('');
    setFZhApp('');
    setFEnApp('');
    setFollowUpQs([]);
    setTransformError(null);
    setTransformApplied(false);
    setSaveError(null);
    setShowTransformBox(false);
    setShowEditor(true);
  };

  const openEditModal = (item: KnowledgeItem) => {
    setEditingId(item.id);
    setFTitle(item.title);
    setFContent(item.content);
    setFVaultCat(item.vaultCategory);
    setFReviewCat(item.reviewCategory);
    setFLang(item.language);
    setFTags(item.tags.join(', '));
    setFTopics(item.applicableTopics.join(', '));
    setFArguments(item.extensibleArguments.join('\n'));
    setFZhApp(item.zhApplication || '');
    setFEnApp(item.enApplication || '');
    setFollowUpQs([]);
    setTransformError(null);
    setTransformApplied(false);
    setSaveError(null);
    setShowTransformBox(false);
    setShowEditor(true);
  };

  const handleApplyTransformPaste = (pastedText: string) => {
    setTransformError(null);
    try {
      const res = extractJsonFromPaste(pastedText) as Record<string, unknown>;
      if (res.refinedContent) setFContent(String(res.refinedContent));
      if (Array.isArray(res.tags)) setFTags(res.tags.map(String).join(', '));
      if (Array.isArray(res.applicableTopics)) {
        setFTopics(res.applicableTopics.map(String).join(', '));
      }
      if (Array.isArray(res.extensibleArguments)) {
        setFArguments(res.extensibleArguments.map(String).join('\n'));
      }
      if (res.zhApplication) setFZhApp(String(res.zhApplication));
      if (res.enApplication) setFEnApp(String(res.enApplication));
      if (Array.isArray(res.followUpQuestions)) {
        setFollowUpQs(res.followUpQuestions.map(String));
      }
      setTransformApplied(true);
      setShowTransformBox(false);
    } catch (err) {
      setTransformError(
        err instanceof Error ? err.message : '素材轉化 JSON 解析失敗。'
      );
      throw err;
    }
  };

  const handleSaveMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    const uid = ownerId || (await onRequireAuth());
    if (!uid) return;
    if (!fTitle.trim() || !fContent.trim()) {
      setSaveError('請填寫「素材名稱」與「素材內容」。');
      return;
    }
    setSaving(true);
    try {
      const tags = fTags
        .split(/[,，、]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const applicableTopics = fTopics
        .split(/[,，、]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const extensibleArguments = fArguments
        .split(/\n+/)
        .map((s) => s.trim())
        .filter(Boolean);

      const effectiveLang: Language | 'both' =
        fLang === 'zh' && fEnApp.trim() ? 'both' : fLang;

      if (editingId) {
        await updateKnowledgeItem(editingId, {
          title: fTitle,
          content: fContent,
          vaultCategory: fVaultCat,
          reviewCategory: fReviewCat,
          language: effectiveLang,
          tags,
          applicableTopics,
          extensibleArguments,
          zhApplication: fZhApp,
          enApplication: fEnApp,
        });
      } else {
        await createKnowledgeItemWithSchedule(uid, {
          language: effectiveLang,
          vaultCategory: fVaultCat,
          reviewCategory: fReviewCat,
          title: fTitle,
          content: fContent,
          tags,
          applicableTopics,
          extensibleArguments,
          zhApplication: fZhApp,
          enApplication: fEnApp,
          source: 'manual',
        });
      }
      setShowEditor(false);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : '儲存素材失敗，請檢查連線或欄位長度。'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSyncEnExtensions = async () => {
    if (itemsWithEnExtToSync.length === 0) return;
    setSyncingEnExt(true);
    try {
      for (const item of itemsWithEnExtToSync) {
        await updateKnowledgeItem(item.id, { language: 'both' });
      }
      setBulkNotice(
        `已將 ${itemsWithEnExtToSync.length} 筆含英文延伸句子的國文素材納入「英文／雙語通用」分類！`
      );
    } finally {
      setSyncingEnExt(false);
    }
  };

  const handleDelete = async (item: KnowledgeItem) => {
    const sched = reviewSchedules.find((s) => s.knowledgeItemId === item.id);
    await deleteKnowledgeItemAndSchedule(item.id, sched?.id);
  };

  const handleAcceptProposal = async (prop: ExtractionProposal) => {
    if (!ownerId) return;
    setBusyProposalId(prop.id);
    try {
      const existing = prop.existingItemId
        ? knowledgeItems.find((k) => k.id === prop.existingItemId)
        : undefined;
      const existingSched = existing
        ? reviewSchedules.find((s) => s.knowledgeItemId === existing.id)
        : undefined;
      await acceptOrMergeProposal(
        ownerId,
        prop,
        prop.proposedItem,
        existing,
        existingSched
      );
    } finally {
      setBusyProposalId(null);
    }
  };

  const handleBulkDirectImport = async () => {
    if (bulkSegments.length === 0) {
      setBulkError('請先貼上素材內容（以空行或編號分段）。');
      return;
    }
    const uid = ownerId || (await onRequireAuth());
    if (!uid) return;
    setBulkError(null);
    setBulkSaving(true);
    setBulkProgress({ done: 0, total: bulkSegments.length });
    try {
      const reviewCat: ReviewCategory =
        bulkDefaultCat === 'language_material'
          ? 'great_expression'
          : bulkDefaultCat === 'perspective_material'
          ? 'writing_concept'
          : 'personal_reading';
      let done = 0;
      for (const seg of bulkSegments) {
        await createKnowledgeItemWithSchedule(uid, {
          language: bulkDefaultLang,
          vaultCategory: bulkDefaultCat,
          reviewCategory: reviewCat,
          title: seg.title,
          content: seg.content,
          tags: [],
          applicableTopics: [],
          extensibleArguments: [],
          zhApplication: '',
          enApplication: '',
          source: 'manual',
        });
        done += 1;
        setBulkProgress({ done, total: bulkSegments.length });
      }
      setBulkNotice(`已成功批次匯入 ${done} 筆素材並加入複習排程！`);
      setBulkRawText('');
      setShowBulkModal(false);
    } catch (err) {
      setBulkError(
        err instanceof Error ? err.message : '批次匯入過程發生錯誤，請稍後再試。'
      );
    } finally {
      setBulkSaving(false);
      setBulkProgress(null);
    }
  };

  const handleBulkAiImport = async (pasted: string) => {
    const uid = ownerId || (await onRequireAuth());
    if (!uid) return;
    setBulkError(null);
    const parsed = extractJsonFromPaste(pasted) as
      | { items?: Array<Record<string, unknown>> }
      | Array<Record<string, unknown>>;
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.items)
      ? parsed.items
      : null;
    if (!list || list.length === 0) {
      setBulkError('找不到有效的 items 陣列，請確認貼上的 AI 回覆為完整 JSON 格式。');
      return;
    }

    setBulkSaving(true);
    setBulkProgress({ done: 0, total: list.length });
    try {
      const validVaultCats: VaultCategory[] = [
        'personal_experience',
        'reading_material',
        'perspective_material',
        'language_material',
      ];
      const validReviewCats: ReviewCategory[] = [
        'zh_technique',
        'en_expression',
        'common_error',
        'great_expression',
        'personal_reading',
        'writing_concept',
      ];

      let done = 0;
      for (const raw of list) {
        const vCat = validVaultCats.includes(raw.vaultCategory as VaultCategory)
          ? (raw.vaultCategory as VaultCategory)
          : 'perspective_material';
        const rCat = validReviewCats.includes(raw.reviewCategory as ReviewCategory)
          ? (raw.reviewCategory as ReviewCategory)
          : 'personal_reading';
        const rawEnApp = String(raw.enApplication || '').trim();
        const parsedLang: Language | 'both' =
          raw.language === 'en' || raw.language === 'both' ? raw.language : 'zh';
        const lang: Language | 'both' =
          parsedLang === 'zh' && rawEnApp ? 'both' : parsedLang;
        await createKnowledgeItemWithSchedule(uid, {
          language: lang,
          vaultCategory: vCat,
          reviewCategory: rCat,
          title: String(raw.title || `AI 整理素材 #${done + 1}`).slice(0, 180),
          content: String(raw.content || '').slice(0, 10000),
          tags: Array.isArray(raw.tags) ? raw.tags.map(String).slice(0, 12) : [],
          applicableTopics: Array.isArray(raw.applicableTopics)
            ? raw.applicableTopics.map(String).slice(0, 12)
            : [],
          extensibleArguments: Array.isArray(raw.extensibleArguments)
            ? raw.extensibleArguments.map(String).slice(0, 12)
            : [],
          zhApplication: String(raw.zhApplication || ''),
          enApplication: String(raw.enApplication || ''),
          aiCritique: raw.aiCritique ? String(raw.aiCritique) : undefined,
          upgradedVersion: raw.upgradedVersion ? String(raw.upgradedVersion) : undefined,
          source: 'ai_extracted',
        });
        done += 1;
        setBulkProgress({ done, total: list.length });
      }
      const nextImported = Array.from(new Set([...importedBatchIndices, safeBatchIdx]));
      setImportedBatchIndices(nextImported);

      if (bulkBatches.length <= 1 || nextImported.length >= bulkBatches.length) {
        setBulkNotice(
          `已成功完成全部批次，匯入 ${done} 筆含 AI 批改評價與升級示範的素材！`
        );
        setBulkRawText('');
        setImportedBatchIndices([]);
        setActiveBatchIdx(0);
        setShowBulkModal(false);
      } else {
        const nextIdx = bulkBatches.findIndex((b) => !nextImported.includes(b.index));
        if (nextIdx >= 0) setActiveBatchIdx(nextIdx);
        setBulkNotice(
          `第 ${safeBatchIdx + 1} 批（共 ${done} 筆含 AI 評價）已存入素材庫！請繼續處理下一批。`
        );
      }
    } catch (err) {
      setBulkError(
        err instanceof Error ? err.message : '儲存 AI 整理結果失敗，請稍後再試。'
      );
    } finally {
      setBulkSaving(false);
      setBulkProgress(null);
    }
  };

  return (
    <div className="space-y-6">
      {bulkNotice && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-2">
          <span>{bulkNotice}</span>
          <button
            type="button"
            onClick={() => setBulkNotice(null)}
            className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-serif-zh text-2xl font-bold text-[#18181B]">
            個人知識與素材資料庫
          </h2>
          <p className="text-xs sm:text-sm text-[#52525B] mt-1">
            累積真實生活經驗、閱讀筆記、觀點思辨與國英語言表達，並自動連動至間隔複習排程。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenCoach('material', `目前共有 ${knowledgeItems.length} 份素材`)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E4DF] bg-white hover:bg-[#FAFAF8] text-xs font-medium cursor-pointer"
          >
            <MessageSquareText className="w-3.5 h-3.5 text-[#1E3A5F]" />
            <span>素材教練</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setBulkError(null);
              setShowBulkModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#1E3A5F] text-[#1E3A5F] bg-white hover:bg-[#F0F4F8] text-xs font-medium cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>批次匯入大量素材</span>
          </button>
          <button
            type="button"
            onClick={() => openNewModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E3A5F] hover:bg-[#162C49] text-white text-xs font-medium cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>新增個人素材</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-[#E5E4DF]">
        <button
          type="button"
          onClick={() => setActiveTab('vault')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition cursor-pointer ${
            activeTab === 'vault'
              ? 'border-[#1E3A5F] text-[#1E3A5F]'
              : 'border-transparent text-[#71717A] hover:text-[#18181B]'
          }`}
        >
          四大素材與知識庫 ({knowledgeItems.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('inbox')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition flex items-center gap-2 cursor-pointer ${
            activeTab === 'inbox'
              ? 'border-[#1E3A5F] text-[#1E3A5F]'
              : 'border-transparent text-[#71717A] hover:text-[#18181B]'
          }`}
        >
          <Inbox className="w-4 h-4" />
          <span>批改萃取待審核</span>
          {pendingProposals.length > 0 && (
            <span className="px-2 py-0.5 text-[11px] rounded-full bg-[#9A3412] text-white font-semibold">
              {pendingProposals.length}
            </span>
          )}
        </button>
      </div>

      {activeTab === 'inbox' ? (
        <section className="space-y-3">
          {pendingProposals.length === 0 ? (
            <div className="editorial-card p-8 text-center text-sm text-[#71717A]">
              目前沒有待審核的 AI 萃取項目。每次完成作文深度批改後，精選去重的新知識與錯題提案會出現在這裡。
            </div>
          ) : (
            pendingProposals.map((prop) => (
              <div key={prop.id} className="editorial-card p-5 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#F4F3EF] border border-[#E5E4DF]">
                    {prop.operation === 'merge_existing'
                      ? '合併至既有知識（不重複建卡）'
                      : '新知識項目'}
                  </span>
                  <span className="text-xs text-[#71717A]">
                    {prop.language === 'zh' ? '國文' : '英文'} ·{' '}
                    {prop.proposedItem.reviewCategory}
                  </span>
                </div>
                <h3 className="text-base font-bold text-[#18181B]">
                  {prop.proposedItem.title}
                </h3>
                <p className="text-xs sm:text-sm text-[#3F3F46] whitespace-pre-line">
                  {prop.proposedItem.content}
                </p>
                <p className="text-xs text-[#71717A]">萃取理由：{prop.reason}</p>
                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    disabled={busyProposalId === prop.id}
                    onClick={() => handleAcceptProposal(prop)}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#1E3A5F] text-white text-xs font-medium cursor-pointer disabled:opacity-60"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>
                      {prop.operation === 'merge_existing' ? '確認合併更新' : '確認入庫並排入複習'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={busyProposalId === prop.id}
                    onClick={() => dismissProposal(prop.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E5E4DF] text-xs text-[#71717A] hover:text-[#18181B] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>略過</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </section>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {VAULT_CATEGORIES.map((cat) => {
              const count = knowledgeItems.filter(
                (i) => i.vaultCategory === cat.id
              ).length;
              const active = categoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(active ? 'all' : cat.id)}
                  className={`editorial-card p-4 text-left transition cursor-pointer ${
                    active ? 'border-[#1E3A5F] ring-1 ring-[#1E3A5F]' : 'hover:border-[#A1A1AA]'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-sm font-bold text-[#18181B]">
                      {cat.label}
                    </span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[#F4F3EF]">
                      {count}
                    </span>
                  </div>
                  <p className="text-xs text-[#71717A] leading-relaxed">
                    {cat.desc}
                  </p>
                </button>
              );
            })}
          </div>

          {itemsWithEnExtToSync.length > 0 && (
            <div className="p-3 rounded-lg bg-[#F0F4F8] border border-[#CBD5E1] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <span className="text-[#1E3A5F]">
                偵測到 <strong>{itemsWithEnExtToSync.length}</strong> 筆國文素材附有英文延伸句子，可一鍵納入英文／雙語通用分類。
              </span>
              <button
                type="button"
                disabled={syncingEnExt}
                onClick={handleSyncEnExtensions}
                className="px-3 py-1.5 rounded-lg bg-[#1E3A5F] text-white font-medium cursor-pointer disabled:opacity-50 shrink-0"
              >
                {syncingEnExt ? '同步納入中...' : '全部納入英文素材分類'}
              </button>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: '全部語科' },
                  { id: 'zh', label: '國文素材' },
                  { id: 'en', label: '英文素材（含國文延伸英文句）' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLanguageFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition ${
                    languageFilter === tab.id
                      ? 'bg-[#1E3A5F] text-white border-[#1E3A5F]'
                      : 'bg-white text-[#52525B] border-[#E5E4DF] hover:border-[#A1A1AA]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜尋素材名稱、內容、標籤或適用題目主題..."
                className="w-full pl-10 pr-4 py-2 text-sm bg-white border border-[#E5E4DF] rounded-lg focus:outline-none focus:border-[#1E3A5F]"
              />
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <div className="editorial-card p-10 text-center space-y-3">
              <BookMarked className="w-8 h-8 text-[#A1A1AA] mx-auto" />
              <p className="text-sm font-medium text-[#3F3F46]">
                尚未有符合條件的個人素材或知識項目
              </p>
              <p className="text-xs text-[#71717A] max-w-md mx-auto">
                你可以記錄一段真實生活經驗，並透過「產生素材轉化提示詞」延伸成適用於國文與英文題目的論點與示範。
              </p>
              <button
                type="button"
                onClick={() => openNewModal('personal_experience')}
                className="px-4 py-2 rounded-lg bg-[#1E3A5F] text-white text-xs font-medium cursor-pointer"
              >
                新增第一筆個人經驗素材
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredItems.map((item) => {
                const sched = reviewSchedules.find(
                  (s) => s.knowledgeItemId === item.id
                );
                const catMeta = VAULT_CATEGORIES.find(
                  (c) => c.id === item.vaultCategory
                );
                return (
                  <article
                    key={item.id}
                    className="editorial-card p-5 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#F4F3EF] border border-[#E5E4DF]">
                            {catMeta?.label}
                          </span>
                          <span className="text-[11px] text-[#71717A]">
                            {item.language === 'both'
                              ? '國英通用'
                              : item.language === 'zh'
                              ? '國文'
                              : '英文'}
                          </span>
                          {sched && (
                            <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                              掌握度 {sched.masteryScore}%
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="p-1 text-[#71717A] hover:text-[#18181B] cursor-pointer"
                            title="編輯"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item)}
                            className="p-1 text-[#A1A1AA] hover:text-red-700 cursor-pointer"
                            title="刪除"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <h3 className="font-serif-zh text-base font-bold text-[#18181B]">
                        {item.title}
                      </h3>

                      <p className="text-xs text-[#3F3F46] leading-relaxed whitespace-pre-line">
                        {item.content}
                      </p>

                      {item.applicableTopics.length > 0 && (
                        <div className="text-[11px] text-[#52525B]">
                          <span className="font-semibold text-[#18181B]">適用主題：</span>
                          {item.applicableTopics.join('、')}
                        </div>
                      )}

                      {item.extensibleArguments.length > 0 && (
                        <div className="text-[11px] text-[#52525B]">
                          <span className="font-semibold text-[#18181B]">可延伸觀點：</span>
                          {item.extensibleArguments.join('；')}
                        </div>
                      )}

                      {(item.aiCritique || item.upgradedVersion) && (
                        <div className="p-3 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] space-y-2 text-[11px]">
                          {item.aiCritique && (
                            <div>
                              <span className="font-semibold text-[#9A3412]">
                                AI 批改評價：
                              </span>
                              <span className="text-[#3F3F46] leading-relaxed">
                                {item.aiCritique}
                              </span>
                            </div>
                          )}
                          {item.upgradedVersion && (
                            <div className="pt-1.5 border-t border-[#E5E4DF]">
                              <span className="font-semibold text-[#0F5156]">
                                佳句升級示範：
                              </span>
                              <span className="text-[#18181B] leading-relaxed">
                                {item.upgradedVersion}
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      {(item.zhApplication || item.enApplication) && (
                        <div className="p-3 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] space-y-1.5 text-xs">
                          {item.zhApplication && (
                            <p className="text-[#27272A]">
                              <span className="font-semibold text-[#9A3412]">國文應用：</span>
                              {item.zhApplication}{' '}
                              <span className="ml-1.5">
                                <SpeakInlineButton
                                  text={item.zhApplication}
                                  language="zh"
                                  label="朗讀"
                                />
                              </span>
                            </p>
                          )}
                          {item.enApplication && (
                            <p className="text-[#27272A]">
                              <span className="font-semibold text-[#0F5156]">英文應用：</span>
                              {item.enApplication}{' '}
                              <span className="ml-1.5">
                                <SpeakInlineButton
                                  text={item.enApplication}
                                  language="en"
                                  label="朗讀"
                                />
                              </span>
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    {item.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-2 border-t border-[#E5E4DF]">
                        {item.tags.map((t) => (
                          <span
                            key={t}
                            className="text-[10px] px-2 py-0.5 rounded-full bg-[#F4F3EF] text-[#52525B]"
                          >
                            #{t}
                          </span>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Material Editor & Copy-Paste AI Experience Transformer Modal */}
      {showEditor && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E5E4DF] max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-serif-zh text-lg font-bold">
                {editingId ? '編輯個人素材' : '新增個人素材與知識'}
              </h3>
              <button
                type="button"
                onClick={() => setShowEditor(false)}
                className="text-[#71717A] hover:text-[#18181B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMaterial} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">
                    素材四大分類
                  </label>
                  <select
                    value={fVaultCat}
                    onChange={(e) => setFVaultCat(e.target.value as VaultCategory)}
                    className="w-full px-2.5 py-2 text-xs border border-[#E5E4DF] rounded-lg"
                  >
                    {VAULT_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">
                    複習六大分類
                  </label>
                  <select
                    value={fReviewCat}
                    onChange={(e) => setFReviewCat(e.target.value as ReviewCategory)}
                    className="w-full px-2.5 py-2 text-xs border border-[#E5E4DF] rounded-lg"
                  >
                    {REVIEW_CATEGORY_OPTIONS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">
                    適用語科
                  </label>
                  <select
                    value={fLang}
                    onChange={(e) => setFLang(e.target.value as Language | 'both')}
                    className="w-full px-2.5 py-2 text-xs border border-[#E5E4DF] rounded-lg"
                  >
                    <option value="both">國文與英文雙用</option>
                    <option value="zh">國文專用</option>
                    <option value="en">英文專用</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-1">
                  素材名稱 *
                </label>
                <input
                  required
                  type="text"
                  value={fTitle}
                  onChange={(e) => setFTitle(e.target.value)}
                  placeholder="例如：高二社團成發前一天音響故障的危機處理"
                  className="w-full px-3 py-2 text-sm border border-[#E5E4DF] rounded-lg"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-medium text-[#52525B]">
                    素材內容（請填寫真實經驗、閱讀內容或句子）*
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (fContent.trim().length < 10) {
                        setTransformError('請先寫下至少 10 字的真實經驗再產生提示詞。');
                        return;
                      }
                      setTransformError(null);
                      setShowTransformBox((v) => !v);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#1E3A5F] text-white text-[11px] font-medium cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>產生 AI 轉化提示詞（複製貼上）</span>
                  </button>
                </div>
                <textarea
                  required
                  rows={4}
                  value={fContent}
                  onChange={(e) => setFContent(e.target.value)}
                  placeholder="寫下真實發生的經過、細節感受、或書籍觀點..."
                  className="w-full px-3 py-2 text-sm border border-[#E5E4DF] rounded-lg"
                />
              </div>

              {showTransformBox && (
                <PromptCopyPasteBox
                  title="素材轉化提示詞（絕不捏造個人經歷）"
                  promptText={transformPromptText}
                  submitLabel="套用 AI 轉化結果"
                  error={transformError}
                  onSubmitPaste={handleApplyTransformPaste}
                  onCancel={() => setShowTransformBox(false)}
                />
              )}

              {followUpQs.length > 0 && (
                <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200 text-xs text-amber-900 space-y-1">
                  <p className="font-semibold">
                    為了不捏造你的經歷，AI 建議你可自行補充以下真實細節：
                  </p>
                  <ul className="list-disc list-inside space-y-0.5">
                    {followUpQs.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">
                    標籤（逗號分隔）
                  </label>
                  <input
                    type="text"
                    value={fTags}
                    onChange={(e) => setFTags(e.target.value)}
                    placeholder="成長, 團隊合作, 挫折反思"
                    className="w-full px-3 py-1.5 text-xs border border-[#E5E4DF] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">
                    適用作文主題（逗號分隔）
                  </label>
                  <input
                    type="text"
                    value={fTopics}
                    onChange={(e) => setFTopics(e.target.value)}
                    placeholder="面對失敗, 壓力調適, 溝通與信任"
                    className="w-full px-3 py-1.5 text-xs border border-[#E5E4DF] rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-1">
                  可延伸觀點（每行一條）
                </label>
                <textarea
                  rows={2}
                  value={fArguments}
                  onChange={(e) => setFArguments(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-[#E5E4DF] rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#9A3412] mb-1">
                    國文應用方式
                  </label>
                  <textarea
                    rows={3}
                    value={fZhApp}
                    onChange={(e) => setFZhApp(e.target.value)}
                    placeholder="如何切入學測國寫情意或知性題..."
                    className="w-full px-3 py-1.5 text-xs border border-[#E5E4DF] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0F5156] mb-1">
                    英文應用方式
                  </label>
                  <textarea
                    rows={3}
                    value={fEnApp}
                    onChange={(e) => setFEnApp(e.target.value)}
                    placeholder="Key English phrasing & paragraph angle..."
                    className="w-full px-3 py-1.5 text-xs border border-[#E5E4DF] rounded-lg"
                  />
                </div>
              </div>

              {transformApplied && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                  已成功套用 AI 素材轉化結果至下方欄位！請確認後點擊「{editingId ? '儲存更新' : '存入素材庫並加入複習'}」即可保存。
                </div>
              )}

              {saveError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                  {saveError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E5E4DF]">
                <button
                  type="button"
                  onClick={() => setShowEditor(false)}
                  className="px-4 py-2 text-xs font-medium border border-[#E5E4DF] rounded-lg cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-medium bg-[#1E3A5F] text-white rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {saving ? '儲存中...' : editingId ? '儲存更新' : '存入素材庫並加入複習'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showBulkModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-[#E5E4DF] max-w-3xl w-full p-6 space-y-4 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-serif-zh text-lg font-bold text-[#18181B]">
                  批次匯入大量佳句與筆記素材
                </h3>
                <p className="text-xs text-[#71717A] mt-0.5">
                  一次貼上多段佳句、生活經驗或閱讀摘錄，系統會自動切分並存入個人素材庫，寫作批改時也能直接融入。
                </p>
              </div>
              <button
                type="button"
                onClick={() => !bulkSaving && setShowBulkModal(false)}
                className="text-[#71717A] hover:text-[#18181B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex gap-2 border-b border-[#E5E4DF]">
              <button
                type="button"
                onClick={() => setBulkMode('direct')}
                className={`px-3 py-2 text-xs font-medium border-b-2 cursor-pointer ${
                  bulkMode === 'direct'
                    ? 'border-[#1E3A5F] text-[#1E3A5F]'
                    : 'border-transparent text-[#71717A]'
                }`}
              >
                方式一：自動分段一鍵匯入（免 AI）
              </button>
              <button
                type="button"
                onClick={() => setBulkMode('ai')}
                className={`px-3 py-2 text-xs font-medium border-b-2 cursor-pointer ${
                  bulkMode === 'ai'
                    ? 'border-[#1E3A5F] text-[#1E3A5F]'
                    : 'border-transparent text-[#71717A]'
                }`}
              >
                方式二：AI 智慧分類與標籤批次匯入
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#18181B] mb-1">
                貼上全部素材內容（支援空行分段或 01｜標題、1. 標題 等編號格式）
              </label>
              <textarea
                rows={8}
                value={bulkRawText}
                onChange={(e) => setBulkRawText(e.target.value)}
                placeholder="直接把整份佳句、摺紙/西洋棋/健身/攝影心得或思辨筆記全部貼在這裡..."
                className="w-full px-3 py-2 text-xs border border-[#E5E4DF] rounded-lg leading-relaxed"
              />
            </div>

            {bulkMode === 'direct' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#18181B] mb-1">
                      預設素材分類
                    </label>
                    <select
                      value={bulkDefaultCat}
                      onChange={(e) => setBulkDefaultCat(e.target.value as VaultCategory)}
                      className="w-full px-2.5 py-1.5 text-xs border border-[#E5E4DF] rounded-lg"
                    >
                      {VAULT_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#18181B] mb-1">
                      適用語科
                    </label>
                    <select
                      value={bulkDefaultLang}
                      onChange={(e) => setBulkDefaultLang(e.target.value as Language | 'both')}
                      className="w-full px-2.5 py-1.5 text-xs border border-[#E5E4DF] rounded-lg"
                    >
                      <option value="zh">國文作文</option>
                      <option value="en">英文作文</option>
                      <option value="both">國／英雙語通用（推薦）</option>
                    </select>
                  </div>
                </div>

                {bulkSegments.length > 0 && (
                  <div className="p-3 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] space-y-1.5">
                    <div className="text-xs font-semibold text-[#1E3A5F]">
                      已自動辨識出 {bulkSegments.length} 筆素材預覽：
                    </div>
                    <div className="max-h-32 overflow-y-auto space-y-1 text-[11px] text-[#52525B]">
                      {bulkSegments.slice(0, 15).map((s) => (
                        <div key={s.id} className="truncate">
                          • <strong className="text-[#18181B]">{s.title}</strong> — {s.content}
                        </div>
                      ))}
                      {bulkSegments.length > 15 && (
                        <div className="text-[#71717A]">
                          …另外還有 {bulkSegments.length - 15} 筆將一併匯入
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {bulkProgress && (
                  <div className="text-xs text-[#1E3A5F] font-medium">
                    正在寫入素材庫與複習排程：{bulkProgress.done} / {bulkProgress.total} ...
                  </div>
                )}

                {bulkError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                    {bulkError}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2 border-t border-[#E5E4DF]">
                  <button
                    type="button"
                    disabled={bulkSaving}
                    onClick={() => setShowBulkModal(false)}
                    className="px-4 py-2 text-xs font-medium border border-[#E5E4DF] rounded-lg cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    disabled={bulkSaving || bulkSegments.length === 0}
                    onClick={handleBulkDirectImport}
                    className="px-4 py-2 text-xs font-medium bg-[#1E3A5F] text-white rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {bulkSaving
                      ? `匯入中 (${bulkProgress?.done ?? 0}/${bulkProgress?.total ?? 0})...`
                      : `一鍵全部存入 (${bulkSegments.length} 筆)`}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {bulkProgress && (
                  <div className="text-xs text-[#1E3A5F] font-medium">
                    正在寫入 AI 分類與批改評價：{bulkProgress.done} / {bulkProgress.total} ...
                  </div>
                )}
                {bulkBatches.length > 0 ? (
                  <div className="space-y-3">
                    <div className="p-3 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#1E3A5F]">
                          系統已自動切分為 {bulkBatches.length} 批（每批約 6 段以內，確保 AI 完整產出每則批改評價與升級示範）
                        </span>
                        <span className="text-[#71717A]">
                          已完成 {importedBatchIndices.length} / {bulkBatches.length} 批
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {bulkBatches.map((b) => {
                          const isDone = importedBatchIndices.includes(b.index);
                          const isActive = b.index === safeBatchIdx;
                          return (
                            <button
                              key={b.index}
                              type="button"
                              onClick={() => {
                                setBulkError(null);
                                setActiveBatchIdx(b.index);
                              }}
                              className={`px-2.5 py-1 rounded text-xs font-medium border cursor-pointer transition ${
                                isActive
                                  ? 'bg-[#1E3A5F] text-white border-[#1E3A5F]'
                                  : isDone
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-white text-[#52525B] border-[#E5E4DF] hover:border-[#A1A1AA]'
                              }`}
                            >
                              {isDone ? '✓ ' : ''}第 {b.index + 1} 批（{b.items.length} 則）
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <PromptCopyPasteBox
                      key={`batch_${safeBatchIdx}`}
                      title={`第 ${safeBatchIdx + 1} / ${bulkBatches.length} 批：複製提示詞 → 貼回 AI 輸出的 JSON`}
                      subtitle="本批提示詞會要求 AI 為本批每一則素材產出分類、嚴格批改評價（aiCritique）與佳句升級示範（upgradedVersion）。"
                      promptText={bulkAiPromptText}
                      submitLabel={`解析並存入第 ${safeBatchIdx + 1} 批素材與評價`}
                      busy={bulkSaving}
                      error={bulkError}
                      onSubmitPaste={handleBulkAiImport}
                    />
                  </div>
                ) : (
                  <div className="p-3 rounded-lg bg-[#FAFAF8] border border-[#E5E4DF] text-xs text-[#71717A]">
                    請先在上方貼入要讓 AI 分段批改整理的文字內容，系統會自動分批並生成提示詞。
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
