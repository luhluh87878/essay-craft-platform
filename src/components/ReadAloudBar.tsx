import React from 'react';
import { Pause, Play, Square, Volume2 } from 'lucide-react';
import type { Language } from '../types';
import { useSpeechReader } from '../services/ttsService';

interface ReadAloudBarProps {
  text: string;
  language: Language;
  label?: string;
}

const RATES = [0.8, 0.9, 1.0, 1.15, 1.3];

export const ReadAloudBar: React.FC<ReadAloudBarProps> = ({
  text,
  language,
  label = '朗讀文章',
}) => {
  const {
    supported,
    voices,
    selectedVoiceURI,
    setSelectedVoiceURI,
    rate,
    setRate,
    status,
    currentIndex,
    totalChunks,
    currentChunkText,
    speak,
    pause,
    resume,
    stop,
  } = useSpeechReader(language);

  if (!supported) return null;
  const hasText = text.trim().length > 0;

  return (
    <div className="p-3 rounded-xl bg-[#FAFAF8] border border-[#E5E4DF] space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {status === 'idle' ? (
            <button
              type="button"
              disabled={!hasText}
              onClick={() => speak(text)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1E3A5F] hover:bg-[#162C49] text-white text-xs font-medium disabled:opacity-40 cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5">
              {status === 'playing' ? (
                <button
                  type="button"
                  onClick={pause}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1E3A5F] text-white text-xs font-medium cursor-pointer"
                >
                  <Pause className="w-3.5 h-3.5" />
                  <span>暫停</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={resume}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1E3A5F] text-white text-xs font-medium cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>繼續</span>
                </button>
              )}
              <button
                type="button"
                onClick={stop}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5E4DF] bg-white text-xs text-[#52525B] hover:text-[#18181B] cursor-pointer"
              >
                <Square className="w-3 h-3" />
                <span>停止</span>
              </button>
            </div>
          )}

          {totalChunks > 0 && (
            <span className="text-[11px] font-medium text-[#52525B]">
              第 {currentIndex} / {totalChunks} 句
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex items-center gap-1">
            <span className="text-[11px] text-[#71717A]">語速</span>
            <select
              value={rate}
              onChange={(e) => setRate(Number(e.target.value))}
              className="px-2 py-1 text-[11px] bg-white border border-[#E5E4DF] rounded-md"
            >
              {RATES.map((r) => (
                <option key={r} value={r}>
                  {r}x
                </option>
              ))}
            </select>
          </div>

          {voices.length > 0 && (
            <select
              value={selectedVoiceURI}
              onChange={(e) => setSelectedVoiceURI(e.target.value)}
              className="max-w-[190px] px-2 py-1 text-[11px] bg-white border border-[#E5E4DF] rounded-md truncate"
              title="選擇發音聲音"
            >
              {voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.isNatural ? '★ ' : ''}
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {status !== 'idle' && currentChunkText && (
        <div className="text-xs text-[#3F3F46] bg-white px-3 py-2 rounded-lg border border-[#E5E4DF] line-clamp-2">
          正在朗讀：{currentChunkText}
        </div>
      )}
    </div>
  );
};

export const SpeakInlineButton: React.FC<{
  text: string;
  language: Language;
  label?: string;
}> = ({ text, language, label = '朗讀' }) => {
  const { supported, status, speak, stop } = useSpeechReader(language);
  if (!supported || !text.trim()) return null;

  return (
    <button
      type="button"
      onClick={() => (status === 'idle' ? speak(text) : stop())}
      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1E3A5F] hover:underline cursor-pointer"
      title={status === 'idle' ? '朗讀此段' : '停止朗讀'}
    >
      {status === 'idle' ? (
        <>
          <Volume2 className="w-3.5 h-3.5" />
          <span>{label}</span>
        </>
      ) : (
        <>
          <Square className="w-3 h-3" />
          <span>停止</span>
        </>
      )}
    </button>
  );
};
