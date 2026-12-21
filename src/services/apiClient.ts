import { auth } from '../firebase';
import type {
  CoachRole,
  EssayReview,
  ExtractionProposal,
  Language,
  WritingProfile,
} from '../types';

async function authFetch<T>(path: string, body?: unknown): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('請先登入 Google 帳號後再執行此操作。');
  }
  const token = await user.getIdToken();
  const res = await fetch(path, {
    method: body !== undefined ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg =
      data?.message || data?.error || `伺服器回應錯誤 (${res.status})`;
    const err = new Error(errMsg) as Error & { code?: string };
    err.code = data?.error;
    throw err;
  }
  return data as T;
}

export async function extractTextFromFile(file: File): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('請先登入 Google 帳號後再上傳檔案。');
  }
  const token = await user.getIdToken();
  const form = new FormData();
  form.append('file', file);

  const res = await fetch('/api/extract-text', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: form,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.message || '檔案解析失敗，請確認格式。');
  }
  return String(data.text || '');
}

export async function importPastedEssayReview(params: {
  essayId: string;
  versionId: string;
  rawReview: unknown;
}) {
  return authFetch<{
    review: EssayReview;
    updatedProfile: WritingProfile;
  }>(`/api/essays/${encodeURIComponent(params.essayId)}/import-review`, {
    versionId: params.versionId,
    rawReview: params.rawReview,
  });
}

export async function importPastedExtraction(params: {
  reviewId: string;
  rawExtraction: unknown;
}) {
  return authFetch<{
    proposals: ExtractionProposal[];
  }>(`/api/reviews/${encodeURIComponent(params.reviewId)}/import-extraction`, {
    rawExtraction: params.rawExtraction,
  });
}

export async function importCoachTurn(params: {
  conversationId?: string;
  coachRole: CoachRole;
  language: Language;
  contextType: 'global' | 'essay' | 'knowledge' | 'review' | 'style';
  contextId?: string;
  userMessage: string;
  assistantReply: string;
}) {
  return authFetch<{
    conversationId: string;
  }>('/api/coach/import-turn', params);
}

export async function deleteEssayCompletely(essayId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('請先登入 Google 帳號後再刪除文章。');
  }
  const token = await user.getIdToken();
  const res = await fetch(`/api/essays/${encodeURIComponent(essayId)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.message || '刪除文章失敗，請稍後重試。');
  }
}
