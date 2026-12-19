import { diffChars, diffWordsWithSpace, type Change } from 'diff';
import type { EssayParagraph, Language } from '../types';

export function countEssayMetrics(
  text: string,
  language: Language
): { wordCount: number; sentenceCount: number } {
  const trimmed = text.trim();
  if (!trimmed) return { wordCount: 0, sentenceCount: 0 };

  if (language === 'zh') {
    const noWhitespace = trimmed.replace(/\s+/g, '');
    const sentences = trimmed
      .split(/[。！？!?\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    return {
      wordCount: noWhitespace.length,
      sentenceCount: sentences.length,
    };
  }

  const words = trimmed.split(/\s+/).filter(Boolean);
  const sentences = trimmed
    .split(/[.!?\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    wordCount: words.length,
    sentenceCount: sentences.length,
  };
}

export function joinParagraphs(paragraphs: EssayParagraph[]): string {
  return paragraphs
    .map((p) => p.content.trim())
    .filter(Boolean)
    .join('\n\n');
}

export function computeEssayDiff(
  beforeText: string,
  afterText: string,
  language: Language
): Change[] {
  if (language === 'zh') {
    return diffChars(beforeText || '', afterText || '');
  }
  return diffWordsWithSpace(beforeText || '', afterText || '');
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function buildDedupKey(
  language: string,
  reviewCategory: string,
  title: string
): string {
  const normalized = title
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '')
    .slice(0, 60);
  return `${language}:${reviewCategory}:${normalized}`;
}
