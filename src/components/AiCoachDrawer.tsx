import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardPaste,
  Copy,
  Loader2,
  MessageSquareText,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CoachConversation,
  CoachRole,
  EssayReview,
  Language,
  WritingProfile,
} from '../types';
import { importCoachTurn } from '../services/apiClient';
import { buildCoachPrompt } from '../services/promptBuilders';
import { copyTextToClipboard } from '../services/promptPasteUtils';
import { deleteCoachConversation } from '../services/firestoreService';

interface AiCoachDrawerProps {
  open: boolean;
  onClose: () => void;
  language: Language;
  initialRole: CoachRole;
  contextType: 'global' | 'essay' | 'knowledge' | 'review' | 'style';
  contextId?: string;
  contextSnapshot?: string;
  writingProfile: WritingProfile | null;
  recentReviews: EssayReview[];
  conversations: CoachConversation[];
  onRequireAuth: () => Promise<string | null>;
}

const COACH_ROLES: { id: CoachRole; label: string; tagline: string; starter: string }[] = [
  {
    id: 'thinking',
    label: '思考教練',
    tagline: '破題思辨、打破平庸立意',
    starter: '這個題目我目前只有一個很平淡的想法，可以引導我找到更深的切入角度嗎？',
  },
  {
    id: 'grading',
    label: '批改教練',
    tagline: '拆解批改建議、帶你親手修改',
    starter: '請幫我分析這篇文章目前最該優先動手修改的段落邏輯是什麼？',
  },
  {
    id: 'material',
    label: '素材教練',
    tagline: '從真實經驗挖掘多元觀點（絕不捏造）',
    starter: '我想把一段生活經歷寫進作文，可以透過提問幫我找出值得描寫的細節嗎？',
  },
  {
    id: 'language',
    label: '語言教練',
    tagline: '精準用詞、修辭與英文句型變化',
    starter: '這句話我覺得寫得太口語單調，可以提示我 2 種不浮誇但更有張力的改寫方向嗎？',
  },
  {
    id: 'exam',
    label: '考試教練',
    tagline: '學測審題策略、時間分配與得分關鍵',
    starter: '面對這類學測題型，我在前 5 分鐘審題與架構規劃上應該優先檢查哪些事？',
  },
  {
    id: 'style',
    label: '風格教練',
    tagline: '強化個人辨識度、避免範文腔',
    starter: '根據我過去的文章，如何在保留個人語氣的情況下進一步拉高文章格局？',
  },
];

export const AiCoachDrawer: React.FC<AiCoachDrawerProps> = ({
  open,
  onClose,
  language,
  initialRole,
  contextType,
  contextId,
  contextSnapshot,
  writingProfile,
  recentReviews,
  conversations,
  onRequireAuth,
}) => {
  const [role, setRole] = useState<CoachRole>(initialRole);
  const [question, setQuestion] = useState('');
  const [pastedReply, setPastedReply] = useState('');
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setRole(initialRole);
  }, [initialRole]);

  const activeConversation = conversations.find(
    (c) =>
      c.coachRole === role &&
      c.language === language &&
      (contextId ? c.contextId === contextId : true)
  );

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [activeConversation?.messages.length, open]);

  const roleMeta = COACH_ROLES.find((r) => r.id === role) || COACH_ROLES[0];

  const generatedPrompt = useMemo(() => {
    const q = question.trim() || roleMeta.starter;
    return buildCoachPrompt({
      coachRole: role,
      language,
      writingProfile,
      recentReviews: recentReviews.filter((r) => r.language === language).slice(0, 3),
      contextSnapshot,
      historyMessages: activeConversation?.messages || [],
      userMessage: q,
    });
  }, [
    question,
    roleMeta.starter,
    role,
    language,
    writingProfile,
    recentReviews,
    contextSnapshot,
    activeConversation?.messages,
  ]);

  if (!open) return null;

  const handleCopyPrompt = async (customQ?: string) => {
    if (customQ) setQuestion(customQ);
    const promptToCopy = customQ
      ? buildCoachPrompt({
          coachRole: role,
          language,
          writingProfile,
          recentReviews: recentReviews.filter((r) => r.language === language).slice(0, 3),
          contextSnapshot,
          historyMessages: activeConversation?.messages || [],
          userMessage: customQ,
        })
      : generatedPrompt;
    const ok = await copyTextToClipboard(promptToCopy);
    if (ok) {
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 2500);
    }
  };

  const handleSaveTurn = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = question.trim() || roleMeta.starter;
    const reply = pastedReply.trim();
    if (!reply) return;
    const uid = await onRequireAuth();
    if (!uid) return;

    setSaving(true);
    setError(null);
    try {
      await importCoachTurn({
        conversationId: activeConversation?.id,
        coachRole: role,
        language,
        contextType,
        contextId,
        userMessage: q,
        assistantReply: reply,
      });
      setQuestion('');
      setPastedReply('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : '儲存教練回覆失敗，請稍後重試。'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30 backdrop-blur-[1px]">
      <div className="w-full max-w-md bg-white h-full border-l border-[#E5E4DF] flex flex-col shadow-xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E5E4DF] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MessageSquareText className="w-5 h-5 text-[#1E3A5F]" />
            <div>
              <h3 className="font-serif-zh text-base font-bold text-[#18181B]">
                AI 個人寫作教練（複製提示詞模式）
              </h3>
              <p className="text-[11px] text-[#71717A]">
                蘇格拉底式引導 · 帶入你的{language === 'zh' ? '國文' : '英文'}個人學習檔案
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {activeConversation && (
              <button
                type="button"
                onClick={() => deleteCoachConversation(activeConversation.id)}
                className="p-1.5 text-[#A1A1AA] hover:text-red-700 cursor-pointer"
                title="清除此教練對話紀錄"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-[#71717A] hover:text-[#18181B] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 6 Role Selector */}
        <div className="px-4 py-3 border-b border-[#E5E4DF] bg-[#FAFAF8] space-y-2">
          <div className="grid grid-cols-3 gap-1.5">
            {COACH_ROLES.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setRole(r.id)}
                className={`px-2 py-1.5 rounded-md text-xs font-medium border transition cursor-pointer ${
                  role === r.id
                    ? 'bg-[#1E3A5F] text-white border-[#1E3A5F]'
                    : 'bg-white text-[#52525B] border-[#E5E4DF] hover:text-[#18181B]'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-[#52525B]">
            <span className="font-semibold text-[#18181B]">{roleMeta.label}：</span>
            {roleMeta.tagline}（優先提問引導，不直接代寫）
          </p>
        </div>

        {/* Message History */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3">
          {!activeConversation || activeConversation.messages.length === 0 ? (
            <div className="py-4 space-y-3">
              <p className="text-xs text-[#71717A] leading-relaxed">
                在下方輸入你的問題並點「複製教練提示詞」，貼到你常用的 AI 後，再把 AI 的回覆貼回儲存即可累積完整指導紀錄：
              </p>
              <button
                type="button"
                onClick={() => handleCopyPrompt(roleMeta.starter)}
                className="w-full p-3 rounded-lg border border-[#E5E4DF] bg-[#FAFAF8] hover:border-[#1E3A5F] text-left text-xs text-[#18181B] leading-relaxed cursor-pointer"
              >
                一鍵填入並複製起手題：「{roleMeta.starter}」
              </button>
            </div>
          ) : (
            activeConversation.messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${
                  m.role === 'user' ? 'justify-end' : 'justify-start'
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-[#1E3A5F] text-white'
                      : 'bg-[#F4F3EF] text-[#18181B] border border-[#E5E4DF]'
                  }`}
                >
                  {m.content}
                </div>
              </div>
            ))
          )}
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Prompt Copy & Paste Reply Panel */}
        <form
          onSubmit={handleSaveTurn}
          className="p-3 border-t border-[#E5E4DF] bg-[#FAFAF8] space-y-2.5"
        >
          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={`1. 輸入你想問${roleMeta.label}的問題...`}
              className="flex-1 px-3 py-2 text-xs bg-white border border-[#E5E4DF] rounded-lg focus:outline-none focus:border-[#1E3A5F] resize-none"
            />
            <button
              type="button"
              onClick={() => handleCopyPrompt()}
              className="px-3 py-2 rounded-lg bg-[#1E3A5F] hover:bg-[#162C49] text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              {copiedPrompt ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>已複製</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>複製提示詞</span>
                </>
              )}
            </button>
          </div>

          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              value={pastedReply}
              onChange={(e) => setPastedReply(e.target.value)}
              placeholder="2. 將 AI 教練回覆貼在這裡以保存對話紀錄..."
              className="flex-1 px-3 py-2 text-xs bg-white border border-[#E5E4DF] rounded-lg focus:outline-none focus:border-[#1E3A5F] resize-none"
            />
            <button
              type="submit"
              disabled={saving || !pastedReply.trim()}
              className="px-3 py-2 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer shrink-0"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ClipboardPaste className="w-3.5 h-3.5" />
              )}
              <span>記錄回覆</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
