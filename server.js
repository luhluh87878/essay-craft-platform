import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { initializeApp as initializeAdminApp, getApps } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { checkRateLimit, getAiConfigStatus } from './server/aiClient.js';
import { evaluateChineseEssay, evaluateEnglishEssay } from './server/evaluators.js';
import { updateWritingProfileAndProgress } from './server/styleAndProgress.js';
import {
  buildReviewExercise,
  gradeReviewResponse,
  runPostReviewExtraction,
} from './server/extractionAndReview.js';
import {
  compareEssaysWithAi,
  generatePersonalizedPrompt,
  runCoachTurn,
  transformExperienceMaterial,
} from './server/coachAndTools.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const configPath = path.join(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));

const adminApp =
  getApps().length === 0
    ? initializeAdminApp({ projectId: firebaseConfig.projectId })
    : getApps()[0];

const adminAuth = getAdminAuth(adminApp);
const adminDb = getAdminFirestore(adminApp, firebaseConfig.firestoreDatabaseId);

const app = express();
app.use(express.json({ limit: '2mb' }));

async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'AUTH_REQUIRED',
      message: '請先登入 Google 帳號後再使用此功能。',
    });
  }
  try {
    const decoded = await adminAuth.verifyIdToken(authHeader.slice(7));
    req.user = decoded;
    if (!checkRateLimit(decoded.uid)) {
      return res.status(429).json({
        error: 'RATE_LIMITED',
        message: 'AI 請求過於頻繁，請稍候片刻再試。',
      });
    }
    next();
  } catch (err) {
    console.error('Auth verification failed:', err.message);
    return res.status(401).json({
      error: 'AUTH_INVALID',
      message: '登入憑證無效或已過期，請重新登入。',
    });
  }
}

function handleApiError(res, err, fallbackMessage) {
  console.error('API Error:', err?.message || err);
  const status = err?.status || 500;
  return res.status(status).json({
    error: err?.code || 'INTERNAL_ERROR',
    message: err?.message || fallbackMessage,
  });
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    ...getAiConfigStatus(),
  });
});

// 1. AI Prompt Generator
app.post('/api/prompts/generate', requireAuth, async (req, res) => {
  try {
    const uid = req.user.uid;
    const { language, essayType, topicHint, rubricMode, targetWeaknesses } =
      req.body || {};
    if (language !== 'zh' && language !== 'en') {
      return res.status(400).json({ message: '語科參數無效' });
    }
    const profileSnap = await adminDb
      .collection('writing_profiles')
      .doc(`${uid}_${language}`)
      .get();
    const writingProfile = profileSnap.exists ? profileSnap.data() : null;

    const prompt = await generatePersonalizedPrompt({
      language,
      essayType: String(essayType || (language === 'zh' ? '情意題' : '主題寫作')),
      topicHint: topicHint ? String(topicHint).slice(0, 200) : '',
      rubricMode: rubricMode === 'general' ? 'general' : 'gsat',
      writingProfile,
      targetWeaknesses: Boolean(targetWeaknesses),
    });

    return res.json({ prompt });
  } catch (err) {
    return handleApiError(res, err, 'AI 生成題目失敗');
  }
});

// 2. Deep Essay AI Review (Chinese & English completely separated) + Style Engine update
app.post('/api/essays/:essayId/review', requireAuth, async (req, res) => {
  try {
    const uid = req.user.uid;
    const { essayId } = req.params;
    const { versionId } = req.body || {};

    const essayRef = adminDb.collection('essays').doc(essayId);
    const essaySnap = await essayRef.get();
    if (!essaySnap.exists || essaySnap.data()?.ownerId !== uid) {
      return res.status(404).json({ message: '找不到該篇文章或沒有存取權限。' });
    }
    const essay = { id: essaySnap.id, ...essaySnap.data() };

    let version;
    if (versionId) {
      const vSnap = await adminDb.collection('essay_versions').doc(versionId).get();
      if (!vSnap.exists || vSnap.data()?.ownerId !== uid || vSnap.data()?.essayId !== essayId) {
        return res.status(404).json({ message: '找不到對應的文章版本。' });
      }
      version = { id: vSnap.id, ...vSnap.data() };
    } else {
      version = { id: 'latest', fullText: essay.fullText || '' };
    }

    if (!version.fullText || version.fullText.trim().length < 30) {
      return res.status(400).json({ message: '文章字數過短，無法執行深度批改。' });
    }

    const profileSnap = await adminDb
      .collection('writing_profiles')
      .doc(`${uid}_${essay.language}`)
      .get();
    const writingProfile = profileSnap.exists ? profileSnap.data() : null;

    const { reviewDoc, styleObservation } =
      essay.language === 'zh'
        ? await evaluateChineseEssay({ essay, version, writingProfile })
        : await evaluateEnglishEssay({ essay, version, writingProfile });

    const reviewRef = await adminDb.collection('essay_reviews').add(reviewDoc);
    const savedReview = { id: reviewRef.id, ...reviewDoc };

    // Link review to essay and version
    await essayRef.update({
      status: 'reviewed',
      currentStep: 7,
      latestReviewId: reviewRef.id,
      latestOverallScore: reviewDoc.overallScore,
      updatedAt: new Date().toISOString(),
    });
    if (versionId && version.id !== 'latest') {
      await adminDb
        .collection('essay_versions')
        .doc(versionId)
        .update({ reviewId: reviewRef.id })
        .catch(() => {});
    }

    // Update long-term personal style profile & real learning progress
    const updatedProfile = await updateWritingProfileAndProgress({
      db: adminDb,
      ownerId: uid,
      language: essay.language,
      essay,
      reviewDoc,
      styleObservation,
    });

    return res.json({
      review: savedReview,
      updatedProfile,
    });
  } catch (err) {
    return handleApiError(res, err, 'AI 深度批改過程發生錯誤');
  }
});

// 3. Stage-2 Post-Review Knowledge Extraction with Deduplication
app.post('/api/reviews/:reviewId/extract-knowledge', requireAuth, async (req, res) => {
  try {
    const uid = req.user.uid;
    const { reviewId } = req.params;

    const reviewSnap = await adminDb.collection('essay_reviews').doc(reviewId).get();
    if (!reviewSnap.exists || reviewSnap.data()?.ownerId !== uid) {
      return res.status(404).json({ message: '找不到該批改紀錄或無權限。' });
    }
    const review = { id: reviewSnap.id, ...reviewSnap.data() };

    const essaySnap = await adminDb.collection('essays').doc(review.essayId).get();
    if (!essaySnap.exists || essaySnap.data()?.ownerId !== uid) {
      return res.status(404).json({ message: '找不到對應文章。' });
    }
    const essay = { id: essaySnap.id, ...essaySnap.data() };

    const existingSnap = await adminDb
      .collection('knowledge_items')
      .where('ownerId', '==', uid)
      .get();
    const existingItems = existingSnap.docs.map((d) => ({
      id: d.id,
      ...d.data(),
    }));

    const proposals = await runPostReviewExtraction({
      db: adminDb,
      ownerId: uid,
      essay,
      review,
      existingItems,
    });

    return res.json({ proposals });
  } catch (err) {
    return handleApiError(res, err, 'AI 萃取學習內容失敗');
  }
});

// 4. AI Life Experience Transformer (anti-fabrication)
app.post('/api/knowledge/transform-experience', requireAuth, async (req, res) => {
  try {
    const { title, rawExperience, languageFocus } = req.body || {};
    if (!rawExperience || String(rawExperience).trim().length < 10) {
      return res.status(400).json({ message: '請先提供足夠的真實經驗內容。' });
    }
    const result = await transformExperienceMaterial({
      title: String(title || '個人經驗').slice(0, 200),
      rawExperience: String(rawExperience).slice(0, 6000),
      languageFocus: ['zh', 'en', 'both'].includes(languageFocus)
        ? languageFocus
        : 'both',
    });
    return res.json(result);
  } catch (err) {
    return handleApiError(res, err, 'AI 素材轉化失敗');
  }
});

// 5. SRS Review Exercise Generator
app.post('/api/review/generate-exercise', requireAuth, async (req, res) => {
  try {
    const uid = req.user.uid;
    const { knowledgeItemId, mode } = req.body || {};
    const validModes = new Set([
      'quiz',
      'active_writing',
      'error_detection',
      'contextual_application',
    ]);
    if (!knowledgeItemId || !validModes.has(mode)) {
      return res.status(400).json({ message: '複習項目或模式參數無效。' });
    }

    const itemSnap = await adminDb
      .collection('knowledge_items')
      .doc(String(knowledgeItemId))
      .get();
    if (!itemSnap.exists || itemSnap.data()?.ownerId !== uid) {
      return res.status(404).json({ message: '找不到該知識項目。' });
    }
    const item = { id: itemSnap.id, ...itemSnap.data() };
    const exercise = await buildReviewExercise({ item, mode });
    return res.json({ exercise });
  } catch (err) {
    return handleApiError(res, err, '產生複習測驗失敗');
  }
});

// 6. SRS Review AI Evaluator (Modes C, D, E)
app.post('/api/review/evaluate-response', requireAuth, async (req, res) => {
  try {
    const uid = req.user.uid;
    const { knowledgeItemId, mode, exercise, userResponse } = req.body || {};
    if (!knowledgeItemId || !exercise || !userResponse) {
      return res.status(400).json({ message: '缺少必要作答資訊。' });
    }

    const itemSnap = await adminDb
      .collection('knowledge_items')
      .doc(String(knowledgeItemId))
      .get();
    if (!itemSnap.exists || itemSnap.data()?.ownerId !== uid) {
      return res.status(404).json({ message: '找不到該知識項目。' });
    }
    const item = { id: itemSnap.id, ...itemSnap.data() };
    const result = await gradeReviewResponse({
      item,
      mode: String(mode),
      exercise,
      userResponse: String(userResponse).slice(0, 4000),
    });
    return res.json(result);
  } catch (err) {
    return handleApiError(res, err, 'AI 批閱複習作答失敗');
  }
});

// 7. Cross-Module 6-Role Socratic AI Coach
app.post('/api/coach/chat', requireAuth, async (req, res) => {
  try {
    const uid = req.user.uid;
    const {
      conversationId,
      coachRole,
      language,
      contextType,
      contextId,
      contextSnapshot,
      message,
    } = req.body || {};

    if (!message || !String(message).trim()) {
      return res.status(400).json({ message: '請輸入你想討論的問題。' });
    }
    const lang = language === 'en' ? 'en' : 'zh';
    const validRoles = new Set([
      'grading',
      'thinking',
      'material',
      'language',
      'exam',
      'style',
    ]);
    const safeRole = validRoles.has(coachRole) ? coachRole : 'thinking';

    let convRef;
    let historyMessages = [];
    if (conversationId) {
      convRef = adminDb.collection('coach_conversations').doc(String(conversationId));
      const snap = await convRef.get();
      if (snap.exists && snap.data()?.ownerId === uid) {
        historyMessages = Array.isArray(snap.data()?.messages)
          ? snap.data().messages
          : [];
      } else {
        convRef = null;
      }
    }

    const [profileSnap, reviewsSnap] = await Promise.all([
      adminDb.collection('writing_profiles').doc(`${uid}_${lang}`).get(),
      adminDb
        .collection('essay_reviews')
        .where('ownerId', '==', uid)
        .get(),
    ]);

    const writingProfile = profileSnap.exists ? profileSnap.data() : null;
    const recentReviews = reviewsSnap.docs
      .map((d) => d.data())
      .filter((r) => r.language === lang)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .slice(0, 3);

    const reply = await runCoachTurn({
      coachRole: safeRole,
      language: lang,
      writingProfile,
      recentReviews,
      contextSnapshot: contextSnapshot ? String(contextSnapshot) : '',
      historyMessages,
      userMessage: String(message).trim().slice(0, 3000),
    });

    const nowIso = new Date().toISOString();
    const updatedMessages = [
      ...historyMessages,
      {
        id: `u_${Date.now()}`,
        role: 'user',
        content: String(message).trim().slice(0, 3000),
        createdAt: nowIso,
      },
      {
        id: `a_${Date.now() + 1}`,
        role: 'assistant',
        content: reply.slice(0, 6000),
        createdAt: nowIso,
      },
    ].slice(-30);

    let finalConvId = conversationId;
    if (convRef) {
      await convRef.update({
        messages: updatedMessages,
        updatedAt: nowIso,
      });
    } else {
      const created = await adminDb.collection('coach_conversations').add({
        ownerId: uid,
        coachRole: safeRole,
        language: lang,
        contextType: ['global', 'essay', 'knowledge', 'review', 'style'].includes(
          contextType
        )
          ? contextType
          : 'global',
        ...(contextId ? { contextId: String(contextId).slice(0, 128) } : {}),
        messages: updatedMessages,
        updatedAt: nowIso,
      });
      finalConvId = created.id;
    }

    return res.json({ conversationId: finalConvId, reply });
  } catch (err) {
    return handleApiError(res, err, 'AI 教練暫時無法回應');
  }
});

// 8. Early vs Recent Real Essay Comparison
app.post('/api/analytics/compare-essays', requireAuth, async (req, res) => {
  try {
    const uid = req.user.uid;
    const { language, earlyEssayId, recentEssayId } = req.body || {};
    if (!earlyEssayId || !recentEssayId) {
      return res.status(400).json({ message: '請提供兩篇要比較的文章。' });
    }
    const [earlySnap, recentSnap] = await Promise.all([
      adminDb.collection('essays').doc(String(earlyEssayId)).get(),
      adminDb.collection('essays').doc(String(recentEssayId)).get(),
    ]);
    if (
      !earlySnap.exists ||
      !recentSnap.exists ||
      earlySnap.data()?.ownerId !== uid ||
      recentSnap.data()?.ownerId !== uid
    ) {
      return res.status(404).json({ message: '找不到對應文章或無權限。' });
    }

    const result = await compareEssaysWithAi({
      language: language === 'en' ? 'en' : 'zh',
      earlyEssay: earlySnap.data(),
      recentEssay: recentSnap.data(),
    });
    return res.json(result);
  } catch (err) {
    return handleApiError(res, err, '比較分析失敗');
  }
});

// Serve built SPA static assets
const distDir = path.join(__dirname, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: 'Not Found' });
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const port = Number(process.env.PORT) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
app.listen(port, host, () => {
  console.log(`EssayCraft server listening on http://localhost:${port}`);
});
