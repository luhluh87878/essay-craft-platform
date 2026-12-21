import { callGemini, FAST_MODEL } from './aiClient.js';

function normalizeKey(language, reviewCategory, title) {
  const norm = String(title || '')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '')
    .slice(0, 60);
  return `${language}:${reviewCategory}:${norm}`;
}

const VALID_VAULT = new Set([
  'personal_experience',
  'reading_material',
  'perspective_material',
  'language_material',
]);

const VALID_REVIEW_CAT = new Set([
  'zh_technique',
  'en_expression',
  'common_error',
  'great_expression',
  'personal_reading',
  'writing_concept',
]);

const VALID_PROPOSAL_TYPE = new Set([
  'common_error',
  'grammar',
  'technique',
  'great_sentence',
  'great_paragraph',
  'personal_material',
  'writing_knowledge',
]);

export async function runPostReviewExtraction({
  db,
  ownerId,
  essay,
  review,
  existingItems,
}) {
  const existingSummary = existingItems.slice(0, 80).map((item) => ({
    id: item.id,
    title: item.title,
    reviewCategory: item.reviewCategory,
    dedupKey: item.dedupKey,
    snippet: String(item.content || '').slice(0, 80),
  }));

  const systemInstruction = `你是個人化作文學習平台的「知識萃取與去重編輯」。
你的任務是從一次作文批改結果中，嚴格篩選出真正值得長期反覆複習的核心學習項目（2 到 5 項為佳，寧缺勿濫）。
【關鍵規則】
1. 絕對不可把所有批改意見通通轉成卡片！只挑選具備遷移價值、反覆犯錯風險或高分表達價值的項目。
2. 必須比對使用者既有的知識清單（existingItems）：若新發現的錯誤、文法或技巧與既有項目主題相同，必須設 operation = "merge_existing" 並填寫對應的 existingItemId，不可重複建立相同卡片！
3. 所有說明使用繁體中文（台灣慣用語）。`;

  const prompt = `請分析以下作文與批改報告，精選 2 到 5 個最值得保存與長期複習的學習項目，回傳 JSON 物件。

【語科】${review.language === 'zh' ? '國文' : '英文'}
【題目】${essay.promptTitle}
【學生原文】
${essay.fullText.slice(0, 4000)}

【批改總評】${review.overallDiagnosis}
【逐句修改摘要】
${JSON.stringify((review.sentenceRevisions || []).slice(0, 10))}
【值得保留亮點】
${JSON.stringify((review.highlights || []).slice(0, 6))}
【具體建議】
${JSON.stringify(review.actionableSuggestions || [])}

【使用者既有知識項目清單（去重比對用）】
${JSON.stringify(existingSummary)}

請輸出以下 JSON 結構：
{
  "proposals": [
    {
      "proposalType": "common_error | grammar | technique | great_sentence | great_paragraph | personal_material | writing_knowledge",
      "operation": "create_new 或 merge_existing",
      "existingItemId": "若為 merge_existing 請填入對應既有 id，否則填 null",
      "reason": "簡短說明為何這項值得長期保存或合併更新（50字內）",
      "proposedItem": {
        "vaultCategory": "personal_experience | reading_material | perspective_material | language_material",
        "reviewCategory": "zh_technique | en_expression | common_error | great_expression | personal_reading | writing_concept",
        "title": "清楚簡潔的知識標題（25字內）",
        "content": "完整知識解釋、規則重點或佳句賞析",
        "tags": ["標籤1", "標籤2"],
        "applicableTopics": ["適用作文主題1", "主題2"],
        "extensibleArguments": ["可延伸觀點1"],
        "zhApplication": "國文應用方式（可空字串）",
        "enApplication": "英文應用方式（可空字串）",
        "exampleError": "若為錯誤類，填原錯誤例句；否則空字串",
        "exampleCorrection": "若為錯誤類，填正確修正句；否則空字串"
      }
    }
  ]
}`;

  const raw = await callGemini({
    systemInstruction,
    prompt,
    model: FAST_MODEL,
    jsonMode: true,
    temperature: 0.2,
    maxOutputTokens: 4096,
  });

  return normalizeAndSaveProposals({
    db,
    ownerId,
    essay,
    review,
    existingItems,
    rawProposals: raw.proposals,
  });
}

export async function normalizeAndSaveProposals({
  db,
  ownerId,
  essay,
  review,
  existingItems,
  rawProposals,
}) {
  const existingById = new Map(existingItems.map((i) => [i.id, i]));
  const existingByKey = new Map(existingItems.map((i) => [i.dedupKey, i]));
  const seenKeys = new Set();
  const createdProposals = [];
  const nowIso = new Date().toISOString();

  for (const p of (Array.isArray(rawProposals) ? rawProposals : []).slice(0, 6)) {
    const item = p?.proposedItem || {};
    const title = String(item.title || '').trim().slice(0, 200);
    const content = String(item.content || '').trim().slice(0, 8000);
    if (!title || !content) continue;

    const reviewCategory = VALID_REVIEW_CAT.has(item.reviewCategory)
      ? item.reviewCategory
      : review.language === 'zh'
      ? 'zh_technique'
      : 'en_expression';
    const vaultCategory = VALID_VAULT.has(item.vaultCategory)
      ? item.vaultCategory
      : 'language_material';
    const proposalType = VALID_PROPOSAL_TYPE.has(p.proposalType)
      ? p.proposalType
      : 'writing_knowledge';

    const dedupKey = normalizeKey(review.language, reviewCategory, title);
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    let operation = p.operation === 'merge_existing' ? 'merge_existing' : 'create_new';
    let existingItemId =
      typeof p.existingItemId === 'string' && existingById.has(p.existingItemId)
        ? p.existingItemId
        : undefined;

    if (!existingItemId && existingByKey.has(dedupKey)) {
      operation = 'merge_existing';
      existingItemId = existingByKey.get(dedupKey).id;
    }
    if (operation === 'merge_existing' && !existingItemId) {
      operation = 'create_new';
    }

    const docPayload = {
      ownerId,
      essayId: essay.id,
      reviewId: review.id,
      language: review.language,
      proposalType,
      operation,
      ...(existingItemId ? { existingItemId } : {}),
      proposedItem: {
        vaultCategory,
        reviewCategory,
        title,
        content,
        tags: Array.isArray(item.tags)
          ? item.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 8)
          : [],
        applicableTopics: Array.isArray(item.applicableTopics)
          ? item.applicableTopics.map((t) => String(t).trim()).filter(Boolean).slice(0, 8)
          : [],
        extensibleArguments: Array.isArray(item.extensibleArguments)
          ? item.extensibleArguments.map((t) => String(t).trim()).filter(Boolean).slice(0, 6)
          : [],
        zhApplication: String(item.zhApplication || '').slice(0, 2000),
        enApplication: String(item.enApplication || '').slice(0, 2000),
        ...(item.exampleError ? { exampleError: String(item.exampleError).slice(0, 1500) } : {}),
        ...(item.exampleCorrection
          ? { exampleCorrection: String(item.exampleCorrection).slice(0, 1500) }
          : {}),
        dedupKey,
      },
      reason: String(p.reason || '經篩選具備長期複習價值').slice(0, 500),
      status: 'pending',
      createdAt: nowIso,
    };

    const ref = await db.collection('extraction_proposals').add(docPayload);
    createdProposals.push({ id: ref.id, ...docPayload });
  }

  await db.collection('essay_reviews').doc(review.id).update({
    extractionStatus: 'completed',
  });

  return createdProposals;
}

export async function buildReviewExercise({ item, mode }) {
  const modeSpecs = {
    quiz: '設計一題高品質「快速測驗」（4選1選擇題，測試文法判斷、用詞精準度、結構技巧或概念理解）。必須給 options（4個選項）與 correctOptionIndex（0-3）。',
    active_writing:
      '設計一題「主動寫作練習」，要求學生實際運用此知識點或素材親筆寫出 1–3 句（或一小段），給出明確的寫作情境與運用限制條件。',
    error_detection:
      '設計一題「錯誤辨識與修正練習」，提供一個包含典型錯誤的病句或問題小段（faultyText），要求學生找出錯誤原因並自行寫出正確版本。',
    contextual_application:
      '設計一題「全新作文情境應用題」，提供一個與原題不同的迷你學測風格寫作情境（contextScenario），要求學生把這個知識點或個人素材自然融入一段論述或敘事中。',
  };

  const prompt = `請根據以下個人學習知識點，設計一題「${mode}」複習練習，嚴格回傳 JSON 物件。
【題型任務】${modeSpecs[mode] || modeSpecs.quiz}

【知識標題】${item.title}
【分類】${item.reviewCategory} / 語科：${item.language}
【內容】${item.content}
${item.exampleError ? `【過往錯誤】${item.exampleError}` : ''}
${item.exampleCorrection ? `【正確修正】${item.exampleCorrection}` : ''}
${item.zhApplication ? `【國文應用】${item.zhApplication}` : ''}
${item.enApplication ? `【英文應用】${item.enApplication}` : ''}

JSON 格式：
{
  "mode": "${mode}",
  "instruction": "簡短作答指令（繁體中文）",
  "question": "主要題目敘述",
  "options": ["若為 quiz 提供4個選項，否則空陣列"],
  "correctOptionIndex": 0,
  "correctAnswer": "標準參考答案或核心得分要點",
  "hint": "選填提示",
  "faultyText": "若為 error_detection 必填有問題的句子/段落，否則空字串",
  "contextScenario": "若為 contextual_application 必填全新作文微情境，否則空字串",
  "targetConstraint": "若為 active_writing 或 contextual_application 必填運用要求，否則空字串"
}`;

  const raw = await callGemini({
    systemInstruction:
      '你是台灣高中寫作複習系統的出題老師，擅長設計能真正檢驗遷移能力、避免死背的主動式寫作測驗。所有說明使用繁體中文。',
    prompt,
    model: FAST_MODEL,
    jsonMode: true,
    temperature: 0.4,
    maxOutputTokens: 2048,
  });

  return {
    mode,
    instruction: String(raw.instruction || '請根據題目要求完成本次複習練習'),
    question: String(raw.question || item.title),
    ...(Array.isArray(raw.options) && raw.options.length >= 2
      ? {
          options: raw.options.slice(0, 4).map(String),
          correctOptionIndex: Math.max(
            0,
            Math.min(3, Number(raw.correctOptionIndex) || 0)
          ),
        }
      : {}),
    correctAnswer: String(raw.correctAnswer || ''),
    hint: String(raw.hint || ''),
    faultyText: String(raw.faultyText || ''),
    contextScenario: String(raw.contextScenario || ''),
    targetConstraint: String(raw.targetConstraint || ''),
  };
}

export async function gradeReviewResponse({ item, mode, exercise, userResponse }) {
  const prompt = `請批閱學生在「${mode}」複習模式中的作答，嚴格回傳 JSON 物件。

【複習知識點】${item.title}
【知識內容】${item.content}
【練習題目】${exercise.question}
${exercise.faultyText ? `【題目原病句】${exercise.faultyText}` : ''}
${exercise.contextScenario ? `【情境】${exercise.contextScenario}` : ''}
${exercise.targetConstraint ? `【運用條件】${exercise.targetConstraint}` : ''}
【學生作答】
${userResponse}

請嚴格判斷學生是否真的學會並正確運用該知識點，輸出 JSON：
{
  "isCorrect": true 或 false,
  "suggestedRating": "again（錯誤/未運用）| hard（部分正確但有瑕疵）| good（正確運用）| easy（精準流暢且具個人表現力）",
  "feedback": "具體指出學生做對的地方與需要修正的細節（繁體中文，100-200字）",
  "improvedExample": "保留學生原意的更佳示範句（若學生已極佳可為空字串）"
}`;

  const raw = await callGemini({
    systemInstruction:
      '你是嚴謹但鼓勵學習者的寫作老師。評估學生複習作答時，不可盲目稱讚，需誠實指出是否真正掌握知識點並保留學生原本的意思。',
    prompt,
    model: FAST_MODEL,
    jsonMode: true,
    temperature: 0.25,
    maxOutputTokens: 1500,
  });

  const validRatings = new Set(['again', 'hard', 'good', 'easy']);
  return {
    isCorrect: Boolean(raw.isCorrect),
    suggestedRating: validRatings.has(raw.suggestedRating)
      ? raw.suggestedRating
      : raw.isCorrect
      ? 'good'
      : 'again',
    feedback: String(raw.feedback || '已完成本次複習檢核。'),
    improvedExample: raw.improvedExample ? String(raw.improvedExample) : undefined,
  };
}
