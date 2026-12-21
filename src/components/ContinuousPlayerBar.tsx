import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Infinity as InfinityIcon,
  ListMusic,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Square,
} from 'lucide-react';
import type { Language } from '../types';
import type { PlaylistTrack, VoiceOption } from '../services/ttsService';

interface ContinuousPlayerBarProps {
  status: 'idle' | 'playing' | 'paused';
  language: Language;
  tracks: PlaylistTrack[];
  trackIndex: number;
  currentTrack: PlaylistTrack | null;
  chunkIndex: number;
  totalChunks: number;
  currentChunkText: string;
  errorMessage?: string | null;
  rate: number;
  onChangeRate: (r: number) => void;
  voices: VoiceOption[];
  selectedVoiceURI: string;
  onChangeVoice: (uri: string) => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onNext: () => void;
  onPrev: () => void;
  onJumpToTrack: (idx: number) => void;
}

const RATES = [0.8, 0.9, 1.0, 1.15, 1.3];

export const ContinuousPlayerBar: React.FC<ContinuousPlayerBarProps> = ({
  status,
  language,
  tracks,
  trackIndex,
  currentTrack,
  chunkIndex,
  totalChunks,
  currentChunkText,
  errorMessage,
  rate,
  onChangeRate,
  voices,
  selectedVoiceURI,
  onChangeVoice,
  onPause,
  onResume,
  onStop,
  onNext,
  onPrev,
  onJumpToTrack,
}) => {
  const [showQueue, setShowQueue] = useState(false);

  if (tracks.length === 0 || !currentTrack) return null;

  const badgeClass =
    language === 'zh'
      ? 'bg-orange-50 text-[#9A3412] border-orange-200'
      : 'bg-teal-50 text-[#0F5156] border-teal-200';

  return (
    <div className="fixed bottom-16 lg:bottom-4 right-4 left-4 lg:left-auto lg:w-[540px] z-40 bg-white border border-[#1E3A5F]/30 rounded-xl shadow-xl p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${badgeClass}`}
            >
              <InfinityIcon className="w-3 h-3" />
              <span>
                {language === 'zh' ? '國文作文無限循環播放' : '英文作文無限循環播放'}
              </span>
            </span>
            <span className="text-[11px] text-[#71717A]">
              第 {trackIndex + 1} / {tracks.length} 篇 · 句 {chunkIndex}/{totalChunks}
            </span>
          </div>
          <div className="text-sm font-bold text-[#18181B] truncate">
            《{currentTrack.title}》
            <span className="ml-1.5 text-xs font-normal text-[#52525B]">
              ({currentTrack.subtitle})
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowQueue((v) => !v)}
          className="inline-flex items-center gap-1 text-xs text-[#1E3A5F] hover:underline cursor-pointer shrink-0"
        >
          <ListMusic className="w-3.5 h-3.5" />
          <span>清單</span>
          {showQueue ? (
            <ChevronDown className="w-3.5 h-3.5" />
          ) : (
            <ChevronUp className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {errorMessage && (
        <div className="text-xs text-amber-900 bg-amber-50 px-3 py-2 rounded-lg border border-amber-200">
          {errorMessage}
        </div>
      )}

      {currentChunkText && (
        <div className="text-xs text-[#3F3F46] bg-[#FAFAF8] px-3 py-2 rounded-lg border border-[#E5E4DF] line-clamp-2">
          {currentChunkText}
        </div>
      )}

      {/* Playback Controls + Speed + Voice */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onPrev}
            className="p-2 rounded-lg border border-[#E5E4DF] hover:bg-[#FAFAF8] text-[#18181B] cursor-pointer"
            title="上一篇"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>

          {status === 'playing' ? (
            <button
              type="button"
              onClick={onPause}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1E3A5F] text-white text-xs font-medium cursor-pointer"
            >
              <Pause className="w-3.5 h-3.5" />
              <span>暫停</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onResume}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1E3A5F] text-white text-xs font-medium cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>繼續</span>
            </button>
          )}

          <button
            type="button"
            onClick={onNext}
            className="p-2 rounded-lg border border-[#E5E4DF] hover:bg-[#FAFAF8] text-[#18181B] cursor-pointer"
            title="下一篇"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onStop}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5E4DF] text-xs text-[#52525B] hover:text-[#18181B] cursor-pointer"
          >
            <Square className="w-3 h-3" />
            <span>停止</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <select
            value={rate}
            onChange={(e) => onChangeRate(Number(e.target.value))}
            className="px-2 py-1 text-[11px] bg-white border border-[#E5E4DF] rounded-md"
            title="朗讀語速"
          >
            {RATES.map((r) => (
              <option key={r} value={r}>
                {r}x
              </option>
            ))}
          </select>

          {voices.length > 0 && (
            <select
              value={selectedVoiceURI}
              onChange={(e) => onChangeVoice(e.target.value)}
              className="max-w-[155px] px-2 py-1 text-[11px] bg-white border border-[#E5E4DF] rounded-md truncate"
              title="發音聲音"
            >
              {voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.isNatural ? '★ ' : ''}
                  {v.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Expandable Playlist */}
      {showQueue && (
        <div className="max-h-48 overflow-y-auto border-t border-[#E5E4DF] pt-2 space-y-1">
          {tracks.map((t, idx) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onJumpToTrack(idx)}
              className={`w-full px-2.5 py-1.5 rounded-md text-left text-xs flex items-center justify-between gap-2 cursor-pointer ${
                idx === trackIndex
                  ? 'bg-[#1E3A5F] text-white font-semibold'
                  : 'hover:bg-[#FAFAF8] text-[#3F3F46]'
              }`}
            >
              <span className="truncate">
                {idx + 1}. 《{t.title}》
              </span>
              <span
                className={`text-[10px] shrink-0 ${
                  idx === trackIndex ? 'text-white/80' : 'text-[#71717A]'
                }`}
              >
                {t.subtitle}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
