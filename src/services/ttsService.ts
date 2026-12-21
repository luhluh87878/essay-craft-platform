import { useCallback, useEffect, useRef, useState } from 'react';
import type { Essay, EssayReview, Language } from '../types';

export interface VoiceOption {
  voiceURI: string;
  name: string;
  lang: string;
  isNatural: boolean;
}

function normalizeLangTag(lang: string): string {
  return (lang || '').replace(/_/g, '-');
}

function scoreVoice(v: SpeechSynthesisVoice, language: Language): number {
  const lang = normalizeLangTag(v.lang).toLowerCase();
  const name = (v.name || '').toLowerCase();

  let score = 0;
  if (language === 'zh') {
    if (lang === 'zh-tw' || lang === 'cmn-hant-tw') score += 100;
    else if (lang.startsWith('zh-hant') || lang.startsWith('cmn-hant')) score += 90;
    else if (lang.startsWith('zh') || lang.startsWith('cmn')) score += 40;
    else return -1;
  } else {
    if (lang === 'en-us') score += 100;
    else if (lang === 'en-gb') score += 90;
    else if (lang.startsWith('en')) score += 70;
    else return -1;
  }

  // Prefer natural/neural/online/enhanced voices
  if (name.includes('natural')) score += 60;
  if (name.includes('online')) score += 50;
  if (name.includes('neural')) score += 50;
  if (name.includes('google')) score += 45;
  if (name.includes('premium') || name.includes('enhanced')) score += 40;
  if (
    name.includes('hsiaochen') ||
    name.includes('yunjhe') ||
    name.includes('meijia') ||
    name.includes('samantha') ||
    name.includes('aria') ||
    name.includes('jenny') ||
    name.includes('daniel')
  ) {
    score += 35;
  }
  if (v.localService) score += 15;
  return score;
}

export function getRankedVoices(language: Language): {
  voices: VoiceOption[];
  rawVoices: SpeechSynthesisVoice[];
} {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return { voices: [], rawVoices: [] };
  }
  const all = window.speechSynthesis.getVoices();
  const scored = all
    .map((v) => ({ v, score: scoreVoice(v, language) }))
    .filter((entry) => entry.score >= 0)
    .sort((a, b) => b.score - a.score);

  return {
    rawVoices: scored.map((s) => s.v),
    voices: scored.map(({ v }) => ({
      voiceURI: v.voiceURI,
      name: v.name,
      lang: normalizeLangTag(v.lang),
      isNatural: /natural|online|neural|google|premium|enhanced/i.test(v.name),
    })),
  };
}

export function splitTextForSpeech(text: string, language: Language): string[] {
  const cleaned = text.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];

  const regex =
    language === 'zh'
      ? /[^。！？；\n]+[。！？；]?/g
      : /[^.!?\n]+[.!?]?/g;

  const rawSegments = (cleaned.match(regex) || [cleaned])
    .map((s) => s.trim())
    .filter(Boolean);

  // Merge overly short segments (< 8 chars) with the next one so rhythm sounds fluent
  const merged: string[] = [];
  for (const seg of rawSegments) {
    if (merged.length > 0 && merged[merged.length - 1].length < 10) {
      merged[merged.length - 1] = `${merged[merged.length - 1]} ${seg}`.trim();
    } else {
      merged.push(seg);
    }
  }
  return merged;
}

export function useSpeechReader(language: Language) {
  const supported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState<string>('');
  const [rate, setRate] = useState<number>(1.0);
  const [status, setStatus] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [totalChunks, setTotalChunks] = useState<number>(0);
  const [currentChunkText, setCurrentChunkText] = useState<string>('');

  const chunksRef = useRef<string[]>([]);
  const indexRef = useRef<number>(0);
  const cancelledRef = useRef<boolean>(false);
  const rateRef = useRef<number>(rate);
  const voiceURIRef = useRef<string>(selectedVoiceURI);
  const langRef = useRef<Language>(language);

  rateRef.current = rate;
  voiceURIRef.current = selectedVoiceURI;
  langRef.current = language;

  const refreshVoices = useCallback(() => {
    const ranked = getRankedVoices(langRef.current);
    setVoices(ranked.voices);
    if (
      ranked.voices.length > 0 &&
      !ranked.voices.some((v) => v.voiceURI === voiceURIRef.current)
    ) {
      setSelectedVoiceURI(ranked.voices[0].voiceURI);
    }
  }, []);

  useEffect(() => {
    if (!supported) return;
    refreshVoices();
    const handleVoicesChanged = () => refreshVoices();
    window.speechSynthesis.addEventListener('voiceschanged', handleVoicesChanged);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', handleVoicesChanged);
    };
  }, [supported, language, refreshVoices]);

  const stop = useCallback(() => {
    if (!supported) return;
    cancelledRef.current = true;
    window.speechSynthesis.cancel();
    chunksRef.current = [];
    indexRef.current = 0;
    setStatus('idle');
    setCurrentIndex(0);
    setTotalChunks(0);
    setCurrentChunkText('');
  }, [supported]);

  useEffect(() => {
    return () => {
      if (supported) {
        cancelledRef.current = true;
        window.speechSynthesis.cancel();
      }
    };
  }, [supported]);

  const speakChunkAt = useCallback(
    (idx: number) => {
      if (!supported || cancelledRef.current) return;
      const chunks = chunksRef.current;
      if (idx >= chunks.length) {
        setStatus('idle');
        setCurrentIndex(0);
        setTotalChunks(0);
        setCurrentChunkText('');
        return;
      }

      indexRef.current = idx;
      setCurrentIndex(idx + 1);
      setCurrentChunkText(chunks[idx]);

      const utterance = new SpeechSynthesisUtterance(chunks[idx]);
      const { rawVoices } = getRankedVoices(langRef.current);
      const chosen =
        rawVoices.find((v) => v.voiceURI === voiceURIRef.current) || rawVoices[0];

      if (chosen) {
        utterance.voice = chosen;
        utterance.lang = chosen.lang;
      } else {
        utterance.lang = langRef.current === 'zh' ? 'zh-TW' : 'en-US';
      }
      utterance.rate = rateRef.current;
      utterance.pitch = 1.0;

      utterance.onend = () => {
        if (!cancelledRef.current) {
          speakChunkAt(idx + 1);
        }
      };
      utterance.onerror = () => {
        if (!cancelledRef.current) {
          setStatus('idle');
        }
      };

      window.speechSynthesis.speak(utterance);
    },
    [supported]
  );

  const speak = useCallback(
    (text: string) => {
      if (!supported) return;
      const chunks = splitTextForSpeech(text, langRef.current);
      if (chunks.length === 0) return;

      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
      cancelledRef.current = false;
      chunksRef.current = chunks;
      setTotalChunks(chunks.length);
      setStatus('playing');
      speakChunkAt(0);
    },
    [supported, speakChunkAt]
  );

  const pause = useCallback(() => {
    if (!supported || status !== 'playing') return;
    window.speechSynthesis.pause();
    setStatus('paused');
  }, [supported, status]);

  const resume = useCallback(() => {
    if (!supported || status !== 'paused') return;
    window.speechSynthesis.resume();
    setStatus('playing');
  }, [supported, status]);

  return {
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
  };
}

export interface PlaylistTrack {
  id: string;
  title: string;
  subtitle: string;
  text: string;
}

export function buildEssayPlaylist(
  language: Language,
  essays: Essay[],
  reviews: EssayReview[]
): PlaylistTrack[] {
  const langEssays = essays
    .filter((e) => e.language === language)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const tracks: PlaylistTrack[] = [];

  for (const essay of langEssays) {
    const mainText = (essay.fullText || '').trim();
    if (mainText.length > 0) {
      tracks.push({
        id: `${essay.id}_main`,
        title: essay.title,
        subtitle:
          essay.status === 'revised'
            ? '個人修改版'
            : essay.status === 'reviewed'
            ? '已批改原稿'
            : '最新草稿',
        text: mainText,
      });
    }

    const essayRevs = reviews
      .filter((r) => r.essayId === essay.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const latestRev = essayRevs[0];
    const revText = (latestRev?.stylePreservingRevision || '').trim();
    if (revText.length > 0 && revText !== mainText) {
      tracks.push({
        id: `${essay.id}_ai_rev`,
        title: essay.title,
        subtitle: 'AI 批改後修改版',
        text: revText,
      });
    }
  }

  return tracks;
}

export function usePlaylistSpeechReader() {
  const supported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  const [language, setLanguage] = useState<Language>('zh');
  const [tracks, setTracks] = useState<PlaylistTrack[]>([]);
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState<string>('');
  const [rate, setRate] = useState<number>(1.0);
  const [status, setStatus] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [trackIndex, setTrackIndex] = useState<number>(0);
  const [chunkIndex, setChunkIndex] = useState<number>(0);
  const [totalChunks, setTotalChunks] = useState<number>(0);
  const [currentChunkText, setCurrentChunkText] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const tracksRef = useRef<PlaylistTrack[]>([]);
  const trackIdxRef = useRef<number>(0);
  const chunkIdxRef = useRef<number>(0);
  const chunksRef = useRef<string[]>([]);
  const cancelledRef = useRef<boolean>(false);
  const rateRef = useRef<number>(rate);
  const voiceURIRef = useRef<string>(selectedVoiceURI);
  const langRef = useRef<Language>(language);

  rateRef.current = rate;
  voiceURIRef.current = selectedVoiceURI;
  langRef.current = language;

  const refreshVoices = useCallback((targetLang: Language) => {
    const ranked = getRankedVoices(targetLang);
    setVoices(ranked.voices);
    if (
      ranked.voices.length > 0 &&
      !ranked.voices.some((v) => v.voiceURI === voiceURIRef.current)
    ) {
      setSelectedVoiceURI(ranked.voices[0].voiceURI);
      voiceURIRef.current = ranked.voices[0].voiceURI;
    }
  }, []);

  useEffect(() => {
    if (!supported) return;
    refreshVoices(language);
    const handler = () => refreshVoices(langRef.current);
    window.speechSynthesis.addEventListener('voiceschanged', handler);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', handler);
    };
  }, [supported, language, refreshVoices]);

  const stop = useCallback(() => {
    if (!supported) return;
    cancelledRef.current = true;
    window.speechSynthesis.cancel();
    tracksRef.current = [];
    chunksRef.current = [];
    setTracks([]);
    setStatus('idle');
    setTrackIndex(0);
    setChunkIndex(0);
    setTotalChunks(0);
    setCurrentChunkText('');
    setErrorMessage(null);
  }, [supported]);

  useEffect(() => {
    return () => {
      if (supported) {
        cancelledRef.current = true;
        window.speechSynthesis.cancel();
      }
    };
  }, [supported]);

  const playTrackAt = useCallback(
    (tIdx: number, startChunkIdx = 0) => {
      if (!supported || cancelledRef.current) return;
      const list = tracksRef.current;
      if (list.length === 0) return;

      const safeTrackIdx = ((tIdx % list.length) + list.length) % list.length;
      const track = list[safeTrackIdx];
      trackIdxRef.current = safeTrackIdx;
      setTrackIndex(safeTrackIdx);
      setErrorMessage(null);

      const header =
        langRef.current === 'zh'
          ? `${track.title}，${track.subtitle}。`
          : `${track.title}.`;
      const bodyChunks = splitTextForSpeech(track.text, langRef.current);
      const allChunks = [header, ...bodyChunks];
      chunksRef.current = allChunks;
      setTotalChunks(allChunks.length);

      const speakChunk = (cIdx: number, fallbackStep = 0) => {
        if (cancelledRef.current) return;
        if (cIdx >= allChunks.length) {
          // Infinite loop: advance to next track modulo length
          window.setTimeout(() => {
            if (!cancelledRef.current) {
              playTrackAt(safeTrackIdx + 1, 0);
            }
          }, 300);
          return;
        }

        chunkIdxRef.current = cIdx;
        setChunkIndex(cIdx + 1);
        setCurrentChunkText(allChunks[cIdx]);

        const utterance = new SpeechSynthesisUtterance(allChunks[cIdx]);
        const { rawVoices } = getRankedVoices(langRef.current);

        // Build ordered voice/lang candidates:
        // 0: user-selected voice (or top ranked)
        // 1..N: other ranked voices for this language
        // N+1..: bare lang fallbacks without explicit voice
        const orderedVoices: SpeechSynthesisVoice[] = [];
        const selected = rawVoices.find((v) => v.voiceURI === voiceURIRef.current);
        if (selected) orderedVoices.push(selected);
        for (const v of rawVoices) {
          if (!selected || v.voiceURI !== selected.voiceURI) {
            orderedVoices.push(v);
          }
        }
        const bareLangFallbacks =
          langRef.current === 'zh' ? ['zh-TW', 'zh-CN', 'zh'] : ['en-US', 'en-GB', 'en'];

        if (fallbackStep < orderedVoices.length) {
          const chosen = orderedVoices[fallbackStep];
          utterance.voice = chosen;
          utterance.lang = normalizeLangTag(chosen.lang);
        } else {
          const langIdx = fallbackStep - orderedVoices.length;
          if (langIdx < bareLangFallbacks.length) {
            utterance.lang = bareLangFallbacks[langIdx];
          } else {
            utterance.lang = langRef.current === 'zh' ? 'zh-TW' : 'en-US';
          }
        }

        utterance.rate = rateRef.current;
        utterance.pitch = 1.0;

        utterance.onend = () => {
          if (!cancelledRef.current) {
            speakChunk(cIdx + 1, fallbackStep);
          }
        };
        utterance.onerror = (ev: SpeechSynthesisErrorEvent) => {
          if (cancelledRef.current) return;
          if (ev.error === 'interrupted' || ev.error === 'canceled') {
            return;
          }
          const maxSteps = orderedVoices.length + bareLangFallbacks.length;
          if (fallbackStep + 1 < maxSteps) {
            speakChunk(cIdx, fallbackStep + 1);
            return;
          }
          setStatus('paused');
          setErrorMessage(
            `此裝置無法播放${langRef.current === 'zh' ? '中文' : '英文'}語音（${ev.error || 'unknown'}）。請確認手機系統已下載「中文語音資料」或嘗試點擊「繼續」。`
          );
        };

        window.speechSynthesis.speak(utterance);
      };

      speakChunk(startChunkIdx, 0);
    },
    [supported]
  );

  const startPlaylist = useCallback(
    (targetLang: Language, newTracks: PlaylistTrack[], startIdx = 0) => {
      if (!supported || newTracks.length === 0) return;
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }

      langRef.current = targetLang;
      setLanguage(targetLang);
      refreshVoices(targetLang);

      tracksRef.current = newTracks;
      setTracks(newTracks);
      cancelledRef.current = false;
      setStatus('playing');
      setErrorMessage(null);
      playTrackAt(startIdx, 0);
    },
    [supported, playTrackAt, refreshVoices]
  );

  const jumpToTrack = useCallback(
    (idx: number) => {
      if (!supported || tracksRef.current.length === 0) return;
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
      cancelledRef.current = false;
      setStatus('playing');
      setErrorMessage(null);
      playTrackAt(idx, 0);
    },
    [supported, playTrackAt]
  );

  const nextTrack = useCallback(() => {
    jumpToTrack(trackIdxRef.current + 1);
  }, [jumpToTrack]);

  const prevTrack = useCallback(() => {
    jumpToTrack(trackIdxRef.current - 1);
  }, [jumpToTrack]);

  const pause = useCallback(() => {
    if (!supported || status !== 'playing') return;
    window.speechSynthesis.pause();
    setStatus('paused');
  }, [supported, status]);

  const resume = useCallback(() => {
    if (!supported || status !== 'paused') return;
    setErrorMessage(null);
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
      setStatus('playing');
    } else {
      cancelledRef.current = false;
      setStatus('playing');
      playTrackAt(trackIdxRef.current, chunkIdxRef.current);
    }
  }, [supported, status, playTrackAt]);

  return {
    supported,
    language,
    tracks,
    voices,
    selectedVoiceURI,
    setSelectedVoiceURI,
    rate,
    setRate,
    status,
    trackIndex,
    currentTrack: tracks[trackIndex] || null,
    chunkIndex,
    totalChunks,
    currentChunkText,
    errorMessage,
    startPlaylist,
    jumpToTrack,
    nextTrack,
    prevTrack,
    pause,
    resume,
    stop,
  };
}
