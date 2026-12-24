import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  Essay,
  EssayParagraph,
  EssayPrompt,
  EssayType,
  EssayVersion,
  ExtractionProposal,
  KnowledgeItem,
  Language,
  OutlineParagraph,
  ReviewCategory,
  ReviewMode,
  ReviewRecord,
  ReviewSchedule,
  RubricMode,
  SrsRating,
  UserProfile,
  VaultCategory,
} from '../types';
import { computeNextSchedule, createInitialScheduleFields } from './srsEngine';
import { buildDedupKey, countEssayMetrics, joinParagraphs } from './textMetrics';
import { PARAGRAPH_ROLES_EN, PARAGRAPH_ROLES_ZH } from '../data/pastPrompts';

export async function ensureUserProfile(
  uid: string,
  displayName: string,
  email?: string | null
): Promise<UserProfile> {
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return { id: snap.id, ...(snap.data() as Omit<UserProfile, 'id'>) };
    }
    const now = new Date().toISOString();
    const profile: Omit<UserProfile, 'id'> = {
      uid,
      displayName: displayName || '學習者',
      ...(email ? { email } : {}),
      targetExam: 'gsat',
      preferredRubricMode: 'gsat',
      onboardingStatus: {
        zhCompleted: false,
        enCompleted: false,
      },
      createdAt: now,
      updatedAt: now,
    };
    await setDoc(ref, profile);
    return { id: uid, ...profile };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }
}

export async function updateUserPreferences(
  uid: string,
  updates: Partial<Pick<UserProfile, 'displayName' | 'targetExam' | 'preferredRubricMode'>>
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...updates,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function createCustomPrompt(
  ownerId: string,
  data: {
    language: Language;
    source: 'custom' | 'ai_generated';
    essayType: EssayType;
    title: string;
    promptText: string;
    readingMaterial?: string;
    imageUrl?: string;
    imageDescription?: string;
    wordCountTarget?: string;
    rubricType: RubricMode;
  }
): Promise<EssayPrompt> {
  const now = new Date().toISOString();
  const payload: Record<string, unknown> = {
    ownerId,
    language: data.language,
    source: data.source,
    essayType: data.essayType,
    title: data.title.trim().slice(0, 200),
    promptText: data.promptText.trim().slice(0, 8000),
    rubricType: data.rubricType,
    createdAt: now,
  };
  if (data.readingMaterial?.trim()) {
    payload.readingMaterial = data.readingMaterial.trim().slice(0, 12000);
  }
  if (data.imageUrl?.trim()) {
    payload.imageUrl = data.imageUrl.trim().slice(0, 1000);
  }
  if (data.imageDescription?.trim()) {
    payload.imageDescription = data.imageDescription.trim().slice(0, 4000);
  }
  if (data.wordCountTarget?.trim()) {
    payload.wordCountTarget = data.wordCountTarget.trim().slice(0, 80);
  }

  try {
    const docRef = await addDoc(collection(db, 'essay_prompts'), payload);
    return { id: docRef.id, ...(payload as Omit<EssayPrompt, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'essay_prompts');
  }
}

export async function deleteCustomPrompt(promptId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'essay_prompts', promptId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `essay_prompts/${promptId}`);
  }
}

export async function createEssayFromPrompt(
  ownerId: string,
  prompt: EssayPrompt,
  rubricMode: RubricMode,
  isDiagnostic = false
): Promise<Essay> {
  const now = new Date().toISOString();
  const roles = prompt.language === 'zh' ? PARAGRAPH_ROLES_ZH : PARAGRAPH_ROLES_EN;
  const initialParagraphs: EssayParagraph[] =
    prompt.language === 'zh'
      ? [
          { id: 'p_1', role: roles[0], content: '' },
          { id: 'p_2', role: roles[1], content: '' },
          { id: 'p_3', role: roles[2], content: '' },
          { id: 'p_4', role: roles[3], content: '' },
        ]
      : [
          { id: 'p_1', role: roles[0], content: '' },
          { id: 'p_2', role: roles[1], content: '' },
        ];

  const initialOutline: OutlineParagraph[] = initialParagraphs.map((p) => ({
    id: p.id,
    role: p.role,
    mainPoint: '',
    supportingDetail: '',
  }));

  const payload: Record<string, unknown> = {
    ownerId,
    language: prompt.language,
    promptId: prompt.id,
    promptTitle: prompt.title.slice(0, 200),
    promptText: prompt.promptText.slice(0, 8000),
    essayType: prompt.essayType,
    rubricMode,
    isDiagnostic,
    status: 'planning',
    currentStep: 2,
    title: prompt.title.slice(0, 200),
    understandingNotes: '',
    brainstormAngles: [],
    outlineParagraphs: initialOutline,
    paragraphs: initialParagraphs,
    fullText: '',
    wordCount: 0,
    sentenceCount: 0,
    writingDurationSeconds: 0,
    currentVersionNumber: 0,
    linkedMaterialIds: [],
    createdAt: now,
    updatedAt: now,
  };
  if (prompt.readingMaterial) payload.readingMaterial = prompt.readingMaterial.slice(0, 12000);
  if (prompt.imageUrl) payload.imageUrl = prompt.imageUrl.slice(0, 1000);
  if (prompt.imageDescription) payload.imageDescription = prompt.imageDescription.slice(0, 4000);

  try {
    const docRef = await addDoc(collection(db, 'essays'), payload);
    return { id: docRef.id, ...(payload as Omit<Essay, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'essays');
  }
}

export async function createFreeUploadEssay(
  ownerId: string,
  params: {
    language: Language;
    essayType: EssayType;
    rubricMode: RubricMode;
    title?: string;
    promptTitle?: string;
    promptText?: string;
    promptIntroduction?: string;
    howToUnderstand?: string;
    initialStep?: number;
    rawContent: string;
  }
): Promise<Essay> {
  const now = new Date().toISOString();
  const roles = params.language === 'zh' ? PARAGRAPH_ROLES_ZH : PARAGRAPH_ROLES_EN;
  const cleaned = params.rawContent.replace(/\r\n/g, '\n').trim();
  const rawParas = cleaned
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const finalParas =
    rawParas.length > 0
      ? rawParas
      : cleaned
          .split(/\n+/)
          .map((p) => p.trim())
          .filter(Boolean);

  const paragraphs: EssayParagraph[] = (finalParas.length > 0 ? finalParas : ['']).map(
    (content, idx) => ({
      id: `up_${Date.now()}_${idx}`,
      role: roles[Math.min(idx, roles.length - 1)],
      content,
    })
  );

  const outlineParagraphs: OutlineParagraph[] = paragraphs.map((p) => ({
    id: p.id,
    role: p.role,
    mainPoint: '',
    supportingDetail: '',
  }));

  const fullText = joinParagraphs(paragraphs).slice(0, 30000);
  const metrics = countEssayMetrics(fullText, params.language);
  const dateTag = new Date().toLocaleDateString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
  });
  const fallbackTitle =
    cleaned.split(/\n/)[0]?.trim().slice(0, 24) ||
    `自傳文章 (${dateTag})`;
  const finalTitle = (params.title?.trim() || fallbackTitle).slice(0, 200);
  const finalPromptTitle = (
    params.promptTitle?.trim() ||
    (params.promptText?.trim() ? finalTitle : '自由上傳文章（未指定題目）')
  ).slice(0, 200);

  const payload: Record<string, unknown> = {
    ownerId,
    language: params.language,
    promptId: `free_upload_${Date.now()}`,
    promptTitle: finalPromptTitle,
    promptText: (params.promptText?.trim() || '自由寫作／未指定題目').slice(0, 8000),
    ...(params.promptIntroduction?.trim()
      ? { promptIntroduction: params.promptIntroduction.trim().slice(0, 4000) }
      : {}),
    ...(params.howToUnderstand?.trim()
      ? { howToUnderstand: params.howToUnderstand.trim().slice(0, 6000) }
      : {}),
    essayType: params.essayType,
    rubricMode: params.rubricMode,
    isDiagnostic: false,
    status: 'drafting',
    currentStep: params.initialStep ?? 5,
    title: finalTitle,
    understandingNotes: '',
    brainstormAngles: [],
    outlineParagraphs,
    paragraphs,
    fullText,
    wordCount: metrics.wordCount,
    sentenceCount: metrics.sentenceCount,
    writingDurationSeconds: 0,
    currentVersionNumber: 0,
    linkedMaterialIds: [],
    createdAt: now,
    updatedAt: now,
  };

  try {
    const docRef = await addDoc(collection(db, 'essays'), payload);
    return { id: docRef.id, ...(payload as Omit<Essay, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'essays');
  }
}

export async function saveEssayDraft(
  essayId: string,
  language: Language,
  updates: {
    title?: string;
    rubricMode?: RubricMode;
    status?: Essay['status'];
    currentStep?: number;
    understandingNotes?: string;
    brainstormAngles?: string[];
    outlineParagraphs?: OutlineParagraph[];
    paragraphs?: EssayParagraph[];
    writingDurationSeconds?: number;
    linkedMaterialIds?: string[];
  }
): Promise<void> {
  const payload: Record<string, unknown> = {
    ...updates,
    updatedAt: new Date().toISOString(),
  };

  if (updates.paragraphs) {
    const fullText = joinParagraphs(updates.paragraphs);
    const metrics = countEssayMetrics(fullText, language);
    payload.fullText = fullText.slice(0, 30000);
    payload.wordCount = metrics.wordCount;
    payload.sentenceCount = metrics.sentenceCount;
  }

  try {
    await updateDoc(doc(db, 'essays', essayId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `essays/${essayId}`);
  }
}

export async function deleteEssay(essayId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'essays', essayId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `essays/${essayId}`);
  }
}

export async function createEssayVersionSnapshot(
  ownerId: string,
  essay: Essay,
  label: string
): Promise<EssayVersion> {
  const now = new Date().toISOString();
  const nextVersionNumber = (essay.currentVersionNumber || 0) + 1;
  const fullText = joinParagraphs(essay.paragraphs);
  const { wordCount } = countEssayMetrics(fullText, essay.language);

  const payload: Omit<EssayVersion, 'id'> = {
    ownerId,
    essayId: essay.id,
    language: essay.language,
    versionNumber: nextVersionNumber,
    label: label.slice(0, 80),
    paragraphs: essay.paragraphs,
    fullText: fullText.slice(0, 30000),
    wordCount,
    createdAt: now,
  };

  try {
    const versionRef = await addDoc(collection(db, 'essay_versions'), payload);
    await updateDoc(doc(db, 'essays', essay.id), {
      currentVersionNumber: nextVersionNumber,
      fullText: fullText.slice(0, 30000),
      wordCount,
      updatedAt: now,
    });
    return { id: versionRef.id, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'essay_versions');
  }
}

export async function createKnowledgeItemWithSchedule(
  ownerId: string,
  data: {
    language: Language | 'both';
    vaultCategory: VaultCategory;
    reviewCategory: ReviewCategory;
    title: string;
    content: string;
    tags: string[];
    applicableTopics: string[];
    extensibleArguments: string[];
    zhApplication: string;
    enApplication: string;
    exampleError?: string;
    exampleCorrection?: string;
    aiCritique?: string;
    upgradedVersion?: string;
    source: 'manual' | 'ai_extracted' | 'highlight';
    sourceEssayIds?: string[];
  }
): Promise<{ item: KnowledgeItem; schedule: ReviewSchedule }> {
  const now = new Date();
  const nowIso = now.toISOString();
  const dedupKey = buildDedupKey(data.language, data.reviewCategory, data.title);

  const itemPayload: Record<string, unknown> = {
    ownerId,
    language: data.language,
    vaultCategory: data.vaultCategory,
    reviewCategory: data.reviewCategory,
    title: data.title.trim().slice(0, 200),
    content: data.content.trim().slice(0, 10000),
    tags: data.tags.slice(0, 12),
    applicableTopics: data.applicableTopics.slice(0, 12),
    extensibleArguments: data.extensibleArguments.slice(0, 12),
    zhApplication: (data.zhApplication || '').trim().slice(0, 4000),
    enApplication: (data.enApplication || '').trim().slice(0, 4000),
    source: data.source,
    sourceEssayIds: (data.sourceEssayIds || []).slice(0, 20),
    dedupKey,
    occurrenceCount: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  if (data.exampleError?.trim()) {
    itemPayload.exampleError = data.exampleError.trim().slice(0, 2000);
  }
  if (data.exampleCorrection?.trim()) {
    itemPayload.exampleCorrection = data.exampleCorrection.trim().slice(0, 2000);
  }
  if (data.aiCritique?.trim()) {
    itemPayload.aiCritique = data.aiCritique.trim().slice(0, 4000);
  }
  if (data.upgradedVersion?.trim()) {
    itemPayload.upgradedVersion = data.upgradedVersion.trim().slice(0, 4000);
  }

  try {
    const itemRef = await addDoc(collection(db, 'knowledge_items'), itemPayload);
    const scheduleFields = createInitialScheduleFields(
      ownerId,
      itemRef.id,
      data.language,
      data.reviewCategory,
      now
    );
    const scheduleRef = await addDoc(
      collection(db, 'review_schedules'),
      scheduleFields
    );
    return {
      item: { id: itemRef.id, ...(itemPayload as Omit<KnowledgeItem, 'id'>) },
      schedule: { id: scheduleRef.id, ...scheduleFields },
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'knowledge_items');
  }
}

export async function updateKnowledgeItem(
  itemId: string,
  updates: Partial<
    Pick<
      KnowledgeItem,
      | 'title'
      | 'content'
      | 'vaultCategory'
      | 'reviewCategory'
      | 'language'
      | 'tags'
      | 'applicableTopics'
      | 'extensibleArguments'
      | 'zhApplication'
      | 'enApplication'
      | 'exampleError'
      | 'exampleCorrection'
    >
  >
): Promise<void> {
  try {
    await updateDoc(doc(db, 'knowledge_items', itemId), {
      ...updates,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `knowledge_items/${itemId}`);
  }
}

export async function deleteKnowledgeItemAndSchedule(
  itemId: string,
  scheduleId?: string
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'knowledge_items', itemId));
    if (scheduleId) {
      await deleteDoc(doc(db, 'review_schedules', scheduleId));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `knowledge_items/${itemId}`);
  }
}

export async function acceptOrMergeProposal(
  ownerId: string,
  proposal: ExtractionProposal,
  editedItem: ExtractionProposal['proposedItem'],
  existingItem?: KnowledgeItem,
  existingSchedule?: ReviewSchedule
): Promise<void> {
  const nowIso = new Date().toISOString();
  try {
    if (proposal.operation === 'merge_existing' && existingItem) {
      const mergedTags = Array.from(
        new Set([...(existingItem.tags || []), ...(editedItem.tags || [])])
      ).slice(0, 12);
      const mergedTopics = Array.from(
        new Set([
          ...(existingItem.applicableTopics || []),
          ...(editedItem.applicableTopics || []),
        ])
      ).slice(0, 12);
      const mergedArgs = Array.from(
        new Set([
          ...(existingItem.extensibleArguments || []),
          ...(editedItem.extensibleArguments || []),
        ])
      ).slice(0, 12);
      const mergedEssays = Array.from(
        new Set([...(existingItem.sourceEssayIds || []), proposal.essayId])
      ).slice(0, 20);

      const mergedContent = existingItem.content.includes(editedItem.content.slice(0, 30))
        ? existingItem.content
        : `${existingItem.content}\n\n【補充例證】${editedItem.content}`.slice(0, 10000);

      await updateDoc(doc(db, 'knowledge_items', existingItem.id), {
        content: mergedContent,
        tags: mergedTags,
        applicableTopics: mergedTopics,
        extensibleArguments: mergedArgs,
        sourceEssayIds: mergedEssays,
        occurrenceCount: (existingItem.occurrenceCount || 1) + 1,
        ...(editedItem.exampleError ? { exampleError: editedItem.exampleError.slice(0, 2000) } : {}),
        ...(editedItem.exampleCorrection
          ? { exampleCorrection: editedItem.exampleCorrection.slice(0, 2000) }
          : {}),
        updatedAt: nowIso,
      });

      // If it's a recurring common error, tighten review interval so user sees it soon
      if (existingSchedule && editedItem.reviewCategory === 'common_error') {
        const soon = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
        await updateDoc(doc(db, 'review_schedules', existingSchedule.id), {
          status: 'needs_attention',
          intervalDays: 1,
          masteryScore: Math.max(10, existingSchedule.masteryScore - 15),
          nextReviewAt: soon,
          updatedAt: nowIso,
        });
      }

      await updateDoc(doc(db, 'extraction_proposals', proposal.id), {
        status: 'merged',
      });
    } else {
      await createKnowledgeItemWithSchedule(ownerId, {
        language: proposal.language,
        vaultCategory: editedItem.vaultCategory,
        reviewCategory: editedItem.reviewCategory,
        title: editedItem.title,
        content: editedItem.content,
        tags: editedItem.tags,
        applicableTopics: editedItem.applicableTopics,
        extensibleArguments: editedItem.extensibleArguments,
        zhApplication: editedItem.zhApplication,
        enApplication: editedItem.enApplication,
        exampleError: editedItem.exampleError,
        exampleCorrection: editedItem.exampleCorrection,
        source: 'ai_extracted',
        sourceEssayIds: [proposal.essayId],
      });

      await updateDoc(doc(db, 'extraction_proposals', proposal.id), {
        status: 'accepted',
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `extraction_proposals/${proposal.id}`);
  }
}

export async function dismissProposal(proposalId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'extraction_proposals', proposalId), {
      status: 'dismissed',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `extraction_proposals/${proposalId}`);
  }
}

export async function recordReviewCompletion(params: {
  ownerId: string;
  schedule: ReviewSchedule;
  mode: ReviewMode;
  rating: SrsRating;
  promptShown?: string;
  userResponse?: string;
  aiFeedback?: string;
  durationSeconds?: number;
}): Promise<{ record: ReviewRecord; nextIntervalDays: number; nextMasteryScore: number }> {
  const now = new Date();
  const nowIso = now.toISOString();
  const computed = computeNextSchedule(params.schedule, params.rating, now);

  const recordPayload: Record<string, unknown> = {
    ownerId: params.ownerId,
    knowledgeItemId: params.schedule.knowledgeItemId,
    scheduleId: params.schedule.id,
    language: params.schedule.language,
    reviewCategory: params.schedule.reviewCategory,
    mode: params.mode,
    rating: params.rating,
    isCorrect: computed.isCorrect,
    previousIntervalDays: params.schedule.intervalDays,
    newIntervalDays: computed.nextIntervalDays,
    reviewedAt: nowIso,
  };
  if (params.promptShown) recordPayload.promptShown = params.promptShown.slice(0, 4000);
  if (params.userResponse) recordPayload.userResponse = params.userResponse.slice(0, 6000);
  if (params.aiFeedback) recordPayload.aiFeedback = params.aiFeedback.slice(0, 4000);
  if (typeof params.durationSeconds === 'number') {
    recordPayload.durationSeconds = Math.max(0, Math.round(params.durationSeconds));
  }

  try {
    const recRef = await addDoc(collection(db, 'review_records'), recordPayload);
    await updateDoc(doc(db, 'review_schedules', params.schedule.id), {
      masteryScore: computed.nextMasteryScore,
      status: computed.nextStatus,
      repetitionCount: computed.nextRepetitionCount,
      intervalDays: computed.nextIntervalDays,
      easeFactor: computed.nextEaseFactor,
      lapseCount: computed.nextLapseCount,
      lastReviewedAt: nowIso,
      nextReviewAt: computed.nextReviewAt,
      updatedAt: nowIso,
    });

    return {
      record: { id: recRef.id, ...(recordPayload as Omit<ReviewRecord, 'id'>) },
      nextIntervalDays: computed.nextIntervalDays,
      nextMasteryScore: computed.nextMasteryScore,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'review_records');
  }
}

export async function deleteCoachConversation(conversationId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'coach_conversations', conversationId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `coach_conversations/${conversationId}`);
  }
}
