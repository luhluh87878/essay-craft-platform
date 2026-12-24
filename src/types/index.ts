export type Language = 'zh' | 'en';
export type RubricMode = 'gsat' | 'general';

export type ChineseEssayType =
  | '情意題'
  | '知性題'
  | '材料作文'
  | '閱讀寫作'
  | '敘事與議論';

export type EnglishEssayType =
  | '主題寫作'
  | '圖片寫作'
  | '個人經驗'
  | '議論文'
  | '書信與其他文體';

export type EssayType = ChineseEssayType | EnglishEssayType;

export type PromptSource = 'past_exam' | 'ai_generated' | 'custom';

export type VaultCategory =
  | 'personal_experience'
  | 'reading_material'
  | 'perspective_material'
  | 'language_material';

export type ReviewCategory =
  | 'zh_technique'
  | 'en_expression'
  | 'common_error'
  | 'great_expression'
  | 'personal_reading'
  | 'writing_concept';

export type ReviewMode =
  | 'flashcard'
  | 'quiz'
  | 'active_writing'
  | 'error_detection'
  | 'contextual_application';

export type SrsRating = 'again' | 'hard' | 'good' | 'easy';

export type CoachRole =
  | 'grading'
  | 'thinking'
  | 'material'
  | 'language'
  | 'exam'
  | 'style';

export type ConfidenceStage =
  | 'insufficient'
  | 'preliminary'
  | 'emerging'
  | 'established';

export interface OnboardingStatus {
  zhCompleted: boolean;
  enCompleted: boolean;
  zhDiagnosticEssayId?: string;
  enDiagnosticEssayId?: string;
}

export interface UserProfile {
  id: string;
  uid: string;
  displayName: string;
  email?: string;
  targetExam: 'gsat' | 'general';
  preferredRubricMode: RubricMode;
  onboardingStatus: OnboardingStatus;
  createdAt: string;
  updatedAt: string;
}

export interface EssayPrompt {
  id: string;
  ownerId?: string;
  language: Language;
  source: PromptSource;
  essayType: EssayType;
  examYear?: string;
  title: string;
  promptText: string;
  readingMaterial?: string;
  imageUrl?: string;
  imageDescription?: string;
  wordCountTarget?: string;
  rubricType: RubricMode;
  isDiagnostic?: boolean;
  createdAt: string;
}

export interface EssayParagraph {
  id: string;
  role: string;
  content: string;
}

export interface OutlineParagraph {
  id: string;
  role: string;
  mainPoint: string;
  supportingDetail: string;
}

export interface Essay {
  id: string;
  ownerId: string;
  language: Language;
  promptId: string;
  promptTitle: string;
  promptText: string;
  promptIntroduction?: string;
  howToUnderstand?: string;
  readingMaterial?: string;
  imageUrl?: string;
  imageDescription?: string;
  essayType: EssayType;
  rubricMode: RubricMode;
  isDiagnostic: boolean;
  status: 'planning' | 'drafting' | 'reviewed' | 'revised';
  currentStep: number; // 1..8
  title: string;
  understandingNotes: string;
  brainstormAngles: string[];
  outlineParagraphs: OutlineParagraph[];
  paragraphs: EssayParagraph[];
  fullText: string;
  wordCount: number;
  sentenceCount: number;
  writingDurationSeconds: number;
  currentVersionNumber: number;
  latestReviewId?: string;
  latestOverallScore?: number;
  linkedMaterialIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface EssayVersion {
  id: string;
  ownerId: string;
  essayId: string;
  language: Language;
  versionNumber: number;
  label: string;
  paragraphs: EssayParagraph[];
  fullText: string;
  wordCount: number;
  reviewId?: string;
  createdAt: string;
}

export interface DimensionScore {
  key: string;
  label: string;
  score: number; // 0..100
  comment: string;
}

export interface ExamEquivalentScore {
  scaleLabel: string; // e.g., "學測國寫 25 分制" or "學測英文 20 分制"
  score: number;
  maxScore: number;
  gradeBand: string; // e.g., "A (情意知性佳)"
  breakdown?: { label: string; score: number; maxScore: number }[];
}

export interface ParagraphAnalysis {
  paragraphIndex: number;
  role: string;
  logicAssessment: string;
  issues: string[];
  strengths: string[];
}

export interface SentenceRevision {
  id: string;
  paragraphIndex: number;
  originalSentence: string;
  severity: 'must_fix' | 'optional_polish';
  issueType: string;
  direction: string;
  reason: string;
  suggestedSentence: string;
}

export interface EssayHighlight {
  quote: string;
  type: 'sentence' | 'insight';
  reason: string;
}

export interface EssayReview {
  id: string;
  ownerId: string;
  essayId: string;
  versionId: string;
  language: Language;
  essayType: EssayType;
  rubricMode: RubricMode;
  rubricName: string;
  rubricBasis: string;
  rubricDisclaimer: string;
  overallScore: number; // 0..100
  examEquivalentScore?: ExamEquivalentScore;
  dimensionScores: DimensionScore[];
  overallDiagnosis: string;
  paragraphAnalyses: ParagraphAnalysis[];
  sentenceRevisions: SentenceRevision[];
  highlights: EssayHighlight[];
  actionableSuggestions: string[];
  stylePreservingRevision: string;
  bilingualRevision?: { english: string; chinese: string }[];
  stylePreservationNotes: string;
  errorCategoriesDetected: string[];
  extractionStatus: 'pending' | 'completed' | 'failed';
  createdAt: string;
}

export interface StyleDimensions {
  thoughtDepth: number;
  structureAbility: number;
  languageExpression: number;
  literaryExpression: number;
  contentSpecificity: number;
  personalVoice: number;
}

export interface RecurringIssue {
  tag: string;
  description: string;
  count: number;
  lastSeenAt: string;
}

export interface StyleEvolutionEntry {
  date: string;
  essayId: string;
  essayTitle: string;
  summary: string;
  dimensions: StyleDimensions;
}

export interface WritingProfile {
  id: string;
  ownerId: string;
  language: Language;
  confidenceStage: ConfidenceStage;
  analyzedEssayCount: number;
  dimensions: StyleDimensions;
  innateTraits: string[];
  cultivatedStrengths: string[];
  recurringIssues: RecurringIssue[];
  strongEssayTypes: { essayType: string; averageScore: number; count: number }[];
  evolutionHistory: StyleEvolutionEntry[];
  recommendedDirections: string[];
  styleSummary: string;
  updatedAt: string;
}

export interface KnowledgeItem {
  id: string;
  ownerId: string;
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
  sourceEssayIds: string[];
  dedupKey: string;
  occurrenceCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExtractionProposal {
  id: string;
  ownerId: string;
  essayId: string;
  reviewId: string;
  language: Language;
  proposalType:
    | 'common_error'
    | 'grammar'
    | 'technique'
    | 'great_sentence'
    | 'great_paragraph'
    | 'personal_material'
    | 'writing_knowledge';
  operation: 'create_new' | 'merge_existing';
  existingItemId?: string;
  proposedItem: {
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
    dedupKey: string;
  };
  reason: string;
  status: 'pending' | 'accepted' | 'merged' | 'dismissed';
  createdAt: string;
}

export interface ReviewSchedule {
  id: string;
  ownerId: string;
  knowledgeItemId: string;
  language: Language | 'both';
  reviewCategory: ReviewCategory;
  masteryScore: number; // 0..100
  status: 'new' | 'learning' | 'reviewing' | 'mastered' | 'needs_attention';
  repetitionCount: number;
  intervalDays: number;
  easeFactor: number;
  lapseCount: number;
  recommendedMode: ReviewMode;
  lastReviewedAt?: string;
  nextReviewAt: string;
  updatedAt: string;
}

export interface ReviewRecord {
  id: string;
  ownerId: string;
  knowledgeItemId: string;
  scheduleId: string;
  language: Language | 'both';
  reviewCategory: ReviewCategory;
  mode: ReviewMode;
  promptShown?: string;
  userResponse?: string;
  aiFeedback?: string;
  rating: SrsRating;
  isCorrect: boolean;
  previousIntervalDays: number;
  newIntervalDays: number;
  durationSeconds?: number;
  reviewedAt: string;
}

export interface ScoreHistoryPoint {
  essayId: string;
  title: string;
  essayType: string;
  date: string;
  overallScore: number;
  examScore?: number;
  examMax?: number;
  dimensions: Record<string, number>;
}

export interface LearningProgress {
  id: string;
  ownerId: string;
  language: Language;
  totalEssays: number;
  totalWordsWritten: number;
  scoreHistory: ScoreHistoryPoint[];
  errorTrendByTag: Record<string, { essayId: string; date: string; count: number }[]>;
  reviewStats: {
    totalReviews: number;
    correctCount: number;
    masteredCount: number;
  };
  weeklyActivity: { weekLabel: string; essayCount: number; words: number }[];
  updatedAt: string;
}

export interface CoachMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface CoachConversation {
  id: string;
  ownerId: string;
  coachRole: CoachRole;
  language: Language;
  contextType: 'global' | 'essay' | 'knowledge' | 'review' | 'style';
  contextId?: string;
  messages: CoachMessage[];
  updatedAt: string;
}

export interface ReviewExercise {
  mode: ReviewMode;
  question: string;
  instruction: string;
  options?: string[];
  correctOptionIndex?: number;
  correctAnswer?: string;
  hint?: string;
  faultyText?: string;
  contextScenario?: string;
  targetConstraint?: string;
}
