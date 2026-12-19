import { auth } from '../firebase';
import type {
  CoachRole,
  EssayReview,
  EssayType,
  ExtractionProposal,
  Language,
  ReviewExercise,
  ReviewMode,
  RubricMode,
  SrsRating,
  WritingProfile,
} from '../types';

async function authFetch<T>(path: string, body?: unknown): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('請先登入 Google 帳號後再使用 AI 服務。');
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

export async function checkApiHealth(): Promise<{
  ok: boolean;
  aiConfigured: boolean;
  gradingModel: string;
  fastModel: string;
}> {
  const res = await fetch('/api/health');
  return res.json();
}

export async function generateAiPrompt(params: {
  language: Language;
  essayType: EssayType;
  topicHint?: string;
  rubricMode: RubricMode;
  targetWeaknesses: boolean;
}) {
  return authFetch<{
    prompt: {
      title: string;
      promptText: string;
      readingMaterial?: string;
      imageDescription?: string;
      wordCountTarget: string;
    };
  }>('/api/prompts/generate', params);
}

export async function submitEssayForAiReview(params: {
  essayId: string;
  versionId: string;
}) {
  return authFetch<{
    review: EssayReview;
    updatedProfile: WritingProfile;
  }>(`/api/essays/${encodeURIComponent(params.essayId)}/review`, {
    versionId: params.versionId,
  });
}

export async function extractKnowledgeFromReview(reviewId: string) {
  return authFetch<{
    proposals: ExtractionProposal[];
  }>(`/api/reviews/${encodeURIComponent(reviewId)}/extract-knowledge`, {});
}

export async function transformLifeExperience(params: {
  title: string;
  rawExperience: string;
  languageFocus: Language | 'both';
}) {
  return authFetch<{
    refinedContent: string;
    tags: string[];
    applicableTopics: string[];
    extensibleArguments: string[];
    zhApplication: string;
    enApplication: string;
    followUpQuestions: string[];
  }>('/api/knowledge/transform-experience', params);
}

export async function generateReviewExercise(params: {
  knowledgeItemId: string;
  mode: ReviewMode;
}) {
  return authFetch<{ exercise: ReviewExercise }>(
    '/api/review/generate-exercise',
    params
  );
}

export async function evaluateReviewResponse(params: {
  knowledgeItemId: string;
  mode: ReviewMode;
  exercise: ReviewExercise;
  userResponse: string;
}) {
  return authFetch<{
    isCorrect: boolean;
    suggestedRating: SrsRating;
    feedback: string;
    improvedExample?: string;
  }>('/api/review/evaluate-response', params);
}

export async function sendCoachChatMessage(params: {
  conversationId?: string;
  coachRole: CoachRole;
  language: Language;
  contextType: 'global' | 'essay' | 'knowledge' | 'review' | 'style';
  contextId?: string;
  contextSnapshot?: string;
  message: string;
}) {
  return authFetch<{
    conversationId: string;
    reply: string;
  }>('/api/coach/chat', params);
}

export async function compareEarlyAndRecentEssays(params: {
  language: Language;
  earlyEssayId: string;
  recentEssayId: string;
}) {
  return authFetch<{
    summary: string;
    concreteImprovements: string[];
    preservedStrengths: string[];
    remainingFocus: string[];
  }>('/api/analytics/compare-essays', params);
}
