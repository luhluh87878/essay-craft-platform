import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardPaste,
  Copy,
  Sparkles,
} from 'lucide-react';
import { copyTextToClipboard } from '../services/promptPasteUtils';

interface PromptCopyPasteBoxProps {
  title: string;
  subtitle?: string;
  promptText: string;
  pastePlaceholder?: string;
  submitLabel?: string;
  busy?: boolean;
  error?: string | null;
  onSubmitPaste: (pastedText: string) => Promise<void> | void;
  onCancel?: () => void;
}

export const PromptCopyPasteBox: React.FC<PromptCopyPasteBoxProps> = ({
  title,
  subtitle,
  promptText,
  pastePlaceholder = '請將 AI（ChatGPT / Gemini / Claude 等）回覆的內容完整貼在這裡...',
  submitLabel = '解析並套用結果',
  busy = false,
  error = null,
  onSubmitPaste,
  onCancel,
}) => {
  const [copied, setCopied] = useState(false);
  const [pasted, setPasted] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(promptText);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    }
  };

  const handlePasteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!pasted.trim()) {
      setLocalError('請先貼上 AI 的回覆內容。');
      return;
    }
    try {
      await onSubmitPaste(pasted);
      setPasted('');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : '解析失敗，請確認格式。');
    }
  };

  const displayError = error || localError;

  return (
    <div className="p-4 sm:p-5 rounded-xl bg-[#FAFAF8] border border-[#1E3A5F]/25 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#1E3A5F]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{title}</span>
          </div>
          {subtitle && (
            <p className="text-xs text-[#52525B] mt-0.5 leading-relaxed">
              {subtitle}
            </p>
          )}
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="text-xs text-[#71717A] hover:text-[#18181B] cursor-pointer self-start"
          >
            關閉
          </button>
        )}
      </div>

      {/* Step 1: Copy Prompt */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#18181B]">
            步驟 1：複製專屬提示詞，貼到你常用的 AI（ChatGPT / Gemini / Claude）執行
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1E3A5F] hover:bg-[#162C49] text-white text-xs font-medium cursor-pointer shrink-0"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>已複製提示詞</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>一鍵複製提示詞</span>
              </>
            )}
          </button>
        </div>
        <textarea
          readOnly
          rows={4}
          value={promptText}
          onFocus={(e) => e.currentTarget.select()}
          className="w-full p-2.5 text-[11px] font-mono bg-white border border-[#E5E4DF] rounded-lg text-[#52525B] focus:outline-none"
        />
      </div>

      {/* Step 2: Paste Result */}
      <form onSubmit={handlePasteSubmit} className="space-y-2">
        <label className="block text-xs font-semibold text-[#18181B]">
          步驟 2：將 AI 回傳的結果貼回下方
        </label>
        <textarea
          rows={4}
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
          placeholder={pastePlaceholder}
          className="w-full p-3 text-xs bg-white border border-[#E5E4DF] rounded-lg focus:outline-none focus:border-[#1E3A5F]"
        />
        {displayError && (
          <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{displayError}</span>
          </div>
        )}
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy || !pasted.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            <span>{busy ? '處理中...' : submitLabel}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
