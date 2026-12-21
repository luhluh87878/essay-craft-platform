import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import multer from 'multer';
import mammoth from 'mammoth';
import { initializeApp as initializeAdminApp, getApps } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { checkRateLimit, getAiConfigStatus } from './server/aiClient.js';
import {
  evaluateChineseEssay,
  evaluateEnglishEssay,
  normalizeReviewOutput,
} from './server/evaluators.js';
import { updateWritingProfileAndProgress } from './server/styleAndProgress.js';
import {
  buildReviewExercise,
  gradeReviewResponse,
  normalizeAndSaveProposals,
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

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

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
        message: '請求過於頻繁，請稍候片刻再試。',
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

// Cloud TTS audio fallback (supports zh-TW, en-US, en-GB MP3 up to 200 chars per chunk)
app.get('/api/tts', async (req, res) => {
  try {
    const rawQ = String(req.query.q || '').trim();
    const rawLang = String(req.query.lang || 'zh-TW');
    const lang = ['zh-TW', 'en-US', 'en-GB'].includes(rawLang)
      ? rawLang
      : 'zh-TW';
    if (!rawQ || rawQ.length > 200) {
      return res.status(400).json({ message: '朗讀片段長度無效（需 1–200 字元）' });
    }

    const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&tl=${encodeURIComponent(
      lang
    )}&client=tw-ob&q=${encodeURIComponent(rawQ)}`;

    const upstream = await fetch(ttsUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
        Referer: 'https://translate.google.com/',
      },
    });

    if (!upstream.ok) {
      return res.status(502).json({ message: '雲端語音暫時無法回應' });
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.send(buf);
  } catch (err) {
    return handleApiError(res, err, '雲端語音服務錯誤');
  }
});

// 0. Extract text from uploaded .txt / .docx / .pdf essay files
app.post('/api/extract-text', requireAuth, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: '未收到上傳檔案' });
    }
    const originalName = req.file.originalname.toLowerCase();
    let text = '';

    if (originalName.endsWith('.txt') || req.file.mimetype === 'text/plain') {
      text = req.file.buffer.toString('utf8');
    } else if (originalName.endsWith('.docx')) {
      const result = await mammoth.extractRawText({ buffer: req.file.buffer });
      text = result.value || '';
    } else if (originalName.endsWith('.pdf')) {
      const pdfParseModule = await import('pdf-parse/lib/pdf-parse.js');
      const pdfParse = pdfParseModule.default || pdfParseModule;
      const pdfData = await pdfParse(req.file.buffer);
      text = pdfData.text || '';
    } else {
      return res.status(400).json({ message: '僅支援 .txt、.docx 與 .pdf 格式' });
    }

    const normalized = text.replace(/\r\n/g, '\n').trim();
    if (!normalized) {
      return res.status(400).json({ message: '無法從檔案中擷取到文字內容' });
    }
    return res.json({ text: normalized });
  } catch (err) {
    return handleApiError(res, err, '檔案文字擷取失敗，請確認檔案格式是否正確');
  }
});

// 0b. Delete an essay and its associated versions, reviews, and pending proposals
app.delete('/api/essays/:essayId', requireAuth, async (req, res) => {
  try {
    const uid = req.user.uid;
    const { essayId } = req.params;
    const essayRef = adminDb.collection('essays').doc(essayId);
    const essaySnap = await essayRef.get();

    if (!essaySnap.exists || essaySnap.data()?.ownerId !== uid) {
      return res.status(404).json({ message: '找不到該篇文章或沒有刪除權限。' });
    }

    const [versionsSnap, reviewsSnap, proposalsSnap] = await Promise.all([
      adminDb
        .collection('essay_versions')
        .where('ownerId', '==', uid)
        .where('essayId', '==', essayId)
        .get(),
      adminDb
        .collection('essay_reviews')
        .where('ownerId', '==', uid)
        .where('essayId', '==', essayId)
        .get(),
      adminDb
        .collection('extraction_proposals')
        .where('ownerId', '==', uid)
        .where('essayId', '==', essayId)
        .get(),
    ]);

    const batch = adminDb.batch();
    batch.delete(essayRef);
    versionsSnap.docs.forEach((d) => batch.delete(d.ref));
    reviewsSnap.docs.forEach((d) => batch.delete(d.ref));
    proposalsSnap.docs.forEach((d) => {
      if (d.data()?.status === 'pending') {
        batch.delete(d.ref);
      }
    });
    await batch.commit();

    return res.json({ ok: true, deletedEssayId: essayId });
  } catch (err) {
    return handleApiError(res, err, '刪除文章失敗，請稍後重試');
  }
});

// 1. Import pasted AI Deep Essay Review JSON (zero-API-key workflow)
app.post('/api/essays/:essayId/import-review', requireAuth, async (req, res) => {
  try {
    const uid = req.user.uid;
    const { essayId } = req.params;
    const { versionId, rawReview } = req.body || {};

    if (!rawReview || typeof rawReview !== 'object') {
      return res.status(400).json({ message: '請提供有效的批改結果 JSON 物件。' });
    }

    const essayRef = adminDb.collection('essays').doc(essayId);
    const essaySnap = await essayRef.get();
    if (!essaySnap.exists || essaySnap.data()?.ownerId !== uid) {
      return res.status(404).json({ message: '找不到該篇文章或沒有存取權限。' });
    }
    const essay = { id: essaySnap.id, ...essaySnap.data() };

    let version = { id: 'latest', fullText: essay.fullText || '' };
    if (versionId) {
      const vSnap = await adminDb.collection('essay_versions').doc(versionId).get();
      if (vSnap.exists && vSnap.data()?.ownerId === uid && vSnap.data()?.essayId === essayId) {
        version = { id: vSnap.id, ...vSnap.data() };
      }
    }

    const isGsat = essay.rubricMode !== 'general';
    const rubricName =
      essay.language === 'zh'
        ? isGsat
          ? `台灣大學學測「國寫（${essay.essayType}）」參考規準（25 分制＋六向度診斷）`
          : `進階中文寫作通用評量規準（百分制＋六向度診斷）`
        : isGsat
        ? `台灣大學學測英文作文參考規準（20 分制＋六向度診斷）`
        : `General Academic English Writing Rubric (100-point + 6 Dimensions)`;

    const rubricBasis =
      essay.language === 'zh'
        ? '依據切題程度、思想內容、論點深度、結構組織、文字表達與情感文學表現六向度綜合診斷。'
        : 'Evaluates Content, Organization, Grammar, Vocabulary, Sentence Structure, and Coherence.';

    const rubricDisclaimer =
      '本評分由 AI 依據公開評分指標產生（提示詞複製貼上模式），僅作為寫作診斷與學習參考，不可冒充正式考試閱卷結果。';

    const expectedDimensions =
      essay.language === 'zh'
        ? [
            { key: 'relevance', label: '切題程度' },
            { key: 'thought', label: '思想內容' },
            { key: 'depth', label: '論點深度' },
            { key: 'structure', label: '結構組織' },
            { key: 'expression', label: '文字表達' },
            { key: 'literary', label: '情感與文學表現' },
          ]
        : [
            { key: 'content', label: 'Content（內容切題與充實度）' },
            { key: 'organization', label: 'Organization（段落組織）' },
            { key: 'grammar', label: 'Grammar（文法與時態準確度）' },
            { key: 'vocabulary', label: 'Vocabulary（用字精準與搭配詞）' },
            { key: 'sentence_structure', label: 'Sentence Structure（句型結構變化）' },
            { key: 'coherence', label: 'Coherence（語意連貫與銜接）' },
          ];

    const { reviewDoc, styleObservation } = normalizeReviewOutput({
      raw: rawReview,
      language: essay.language,
      essay,
      version,
      rubricName,
      rubricBasis,
      rubricDisclaimer,
      expectedDimensions,
    });

    const reviewRef = await adminDb.collection('essay_reviews').add(reviewDoc);
    const savedReview = { id: reviewRef.id, ...reviewDoc };

    await essayRef.update({
      status: 'reviewed',
      currentStep: 7,
      latestReviewId: reviewRef.id,
      latestOverallScore: reviewDoc.overallScore,
      updatedAt: new Date().toISOString(),
    });
    if (version.id !== 'latest') {
      await adminDb
        .collection('essay_versions')
        .doc(version.id)
        .update({ reviewId: reviewRef.id })
        .catch(() => {});
    }

    const updatedProfile = await updateWritingProfileAndProgress({
      db: adminDb,
      ownerId: uid,
      language: essay.language,
      essay,
      reviewDoc,
      styleObservation,
    });

    return res.json({ review: savedReview, updatedProfile });
  } catch (err) {
    return handleApiError(res, err, '匯入批改報告失敗，請確認貼上的 JSON 格式是否正確');
  }
});

// 2. Import pasted AI Knowledge Extraction JSON (zero-API-key workflow)
app.post('/api/reviews/:reviewId/import-extraction', requireAuth, async (req, res) => {
  try {
    const uid = req.user.uid;
    const { reviewId } = req.params;
    const { rawExtraction } = req.body || {};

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

    const rawProposals = Array.isArray(rawExtraction)
      ? rawExtraction
      : rawExtraction?.proposals;

    const proposals = await normalizeAndSaveProposals({
      db: adminDb,
      ownerId: uid,
      essay,
      review,
      existingItems,
      rawProposals,
    });

    return res.json({ proposals });
  } catch (err) {
    return handleApiError(res, err, '匯入知識萃取項目失敗');
  }
});

// 3. Save pasted AI Coach reply turn (zero-API-key workflow)
app.post('/api/coach/import-turn', requireAuth, async (req, res) => {
  try {
    const uid = req.user.uid;
    const {
      conversationId,
      coachRole,
      language,
      contextType,
      contextId,
      userMessage,
      assistantReply,
    } = req.body || {};

    if (!userMessage || !assistantReply) {
      return res.status(400).json({ message: '請提供提問內容與 AI 教練回覆。' });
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

    let convRef = null;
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

    const nowIso = new Date().toISOString();
    const updatedMessages = [
      ...historyMessages,
      {
        id: `u_${Date.now()}`,
        role: 'user',
        content: String(userMessage).trim().slice(0, 3000),
        createdAt: nowIso,
      },
      {
        id: `a_${Date.now() + 1}`,
        role: 'assistant',
        content: String(assistantReply).trim().slice(0, 6000),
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

    return res.json({ conversationId: finalConvId });
  } catch (err) {
    return handleApiError(res, err, '儲存教練對話紀錄失敗');
  }
});

// Keep legacy direct AI routes when GEMINI_API_KEY is configured (optional)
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
    let version = { id: 'latest', fullText: essay.fullText || '' };
    if (versionId) {
      const vSnap = await adminDb.collection('essay_versions').doc(versionId).get();
      if (vSnap.exists && vSnap.data()?.ownerId === uid && vSnap.data()?.essayId === essayId) {
        version = { id: vSnap.id, ...vSnap.data() };
      }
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
    await essayRef.update({
      status: 'reviewed',
      currentStep: 7,
      latestReviewId: reviewRef.id,
      latestOverallScore: reviewDoc.overallScore,
      updatedAt: new Date().toISOString(),
    });
    const updatedProfile = await updateWritingProfileAndProgress({
      db: adminDb,
      ownerId: uid,
      language: essay.language,
      essay,
      reviewDoc,
      styleObservation,
    });
    return res.json({ review: savedReview, updatedProfile });
  } catch (err) {
    return handleApiError(res, err, 'AI 深度批改過程發生錯誤');
  }
});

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
    const essay = { id: essaySnap.id, ...essaySnap.data() };
    const existingSnap = await adminDb.collection('knowledge_items').where('ownerId', '==', uid).get();
    const existingItems = existingSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const proposals = await runPostReviewExtraction({ db: adminDb, ownerId: uid, essay, review, existingItems });
    return res.json({ proposals });
  } catch (err) {
    return handleApiError(res, err, 'AI 萃取學習內容失敗');
  }
});

app.post('/api/knowledge/transform-experience', requireAuth, async (req, res) => {
  try {
    const { title, rawExperience, languageFocus } = req.body || {};
    const result = await transformExperienceMaterial({
      title: String(title || '個人經驗').slice(0, 200),
      rawExperience: String(rawExperience || '').slice(0, 6000),
      languageFocus: ['zh', 'en', 'both'].includes(languageFocus) ? languageFocus : 'both',
    });
    return res.json(result);
  } catch (err) {
    return handleApiError(res, err, 'AI 素材轉化失敗');
  }
});

app.post('/api/review/generate-exercise', requireAuth, async (req, res) => {
  try {
    const uid = req.user.uid;
    const { knowledgeItemId, mode } = req.body || {};
    const itemSnap = await adminDb.collection('knowledge_items').doc(String(knowledgeItemId)).get();
    if (!itemSnap.exists || itemSnap.data()?.ownerId !== uid) {
      return res.status(404).json({ message: '找不到該知識項目。' });
    }
    const exercise = await buildReviewExercise({ item: { id: itemSnap.id, ...itemSnap.data() }, mode });
    return res.json({ exercise });
  } catch (err) {
    return handleApiError(res, err, '產生複習測驗失敗');
  }
});

app.post('/api/review/evaluate-response', requireAuth, async (req, res) => {
  try {
    const uid = req.user.uid;
    const { knowledgeItemId, mode, exercise, userResponse } = req.body || {};
    const itemSnap = await adminDb.collection('knowledge_items').doc(String(knowledgeItemId)).get();
    if (!itemSnap.exists || itemSnap.data()?.ownerId !== uid) {
      return res.status(404).json({ message: '找不到該知識項目。' });
    }
    const result = await gradeReviewResponse({
      item: { id: itemSnap.id, ...itemSnap.data() },
      mode: String(mode),
      exercise,
      userResponse: String(userResponse || '').slice(0, 4000),
    });
    return res.json(result);
  } catch (err) {
    return handleApiError(res, err, 'AI 批閱複習作答失敗');
  }
});

app.post('/api/coach/chat', requireAuth, async (req, res) => {
  try {
    const uid = req.user.uid;
    const { conversationId, coachRole, language, contextType, contextId, contextSnapshot, message } = req.body || {};
    const lang = language === 'en' ? 'en' : 'zh';
    const [profileSnap, reviewsSnap] = await Promise.all([
      adminDb.collection('writing_profiles').doc(`${uid}_${lang}`).get(),
      adminDb.collection('essay_reviews').where('ownerId', '==', uid).get(),
    ]);
    const reply = await runCoachTurn({
      coachRole: coachRole || 'thinking',
      language: lang,
      writingProfile: profileSnap.exists ? profileSnap.data() : null,
      recentReviews: reviewsSnap.docs.map((d) => d.data()).filter((r) => r.language === lang).slice(0, 3),
      contextSnapshot: contextSnapshot ? String(contextSnapshot) : '',
      historyMessages: [],
      userMessage: String(message || ''),
    });
    return res.json({ conversationId, reply });
  } catch (err) {
    return handleApiError(res, err, 'AI 教練暫時無法回應');
  }
});

app.post('/api/analytics/compare-essays', requireAuth, async (req, res) => {
  try {
    const uid = req.user.uid;
    const { language, earlyEssayId, recentEssayId } = req.body || {};
    const [earlySnap, recentSnap] = await Promise.all([
      adminDb.collection('essays').doc(String(earlyEssayId)).get(),
      adminDb.collection('essays').doc(String(recentEssayId)).get(),
    ]);
    if (!earlySnap.exists || !recentSnap.exists || earlySnap.data()?.ownerId !== uid || recentSnap.data()?.ownerId !== uid) {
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
