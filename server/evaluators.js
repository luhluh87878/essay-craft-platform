import { callGemini, GRADING_MODEL } from './aiClient.js';

function clampScore(n, min = 0, max = 100) {
  const num = Number(n);
  if (!Number.isFinite(num)) return min;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function buildProfileContext(writingProfile) {
  if (!writingProfile || writingProfile.analyzedEssayCount === 0) {
    return '使用者尚無歷史風格檔案（本篇為早期/初始樣本）。請仔細觀察其自然筆調、句式習慣與真實思考方式。';
  }
  return `使用者既有長期風格摘要（基於 ${writingProfile.analyzedEssayCount} 篇，階段：${writingProfile.confidenceStage}）：
- 原有寫作特色（修改時務必保留）：${(writingProfile.innateTraits || []).join('；') || '觀察中'}
- 已培養優勢：${(writingProfile.cultivatedStrengths || []).join('；') || '累積中'}
- 反覆出現的問題：${(writingProfile.recurringIssues || []).map((i) => `${i.tag}(${i.count}次)`).join('、') || '尚無'}`;
}

export async function evaluateChineseEssay({ essay, version, writingProfile }) {
  const isGsat = essay.rubricMode !== 'general';
  const rubricName = isGsat
    ? `台灣大學學測「國寫（${essay.essayType}）」參考規準（25 分制＋六向度診斷）`
    : `進階中文寫作通用評量規準（百分制＋六向度診斷）`;
  const rubricBasis = isGsat
    ? '參考大考中心國寫情意/知性題評分面向：切題立意、材料運用、結構脈絡、文辭修辭與情感思想深度。'
    : '依據切題度、思想內容、論點深度、結構組織、文字表達與情感文學表現六向度綜合診斷。';
  const rubricDisclaimer =
    '本評分由 AI 依據公開評分指標產生，僅作為個人寫作診斷與學習參考，不可冒充大考中心或正式考試閱卷結果。';

  const systemInstruction = `你是一位資深台灣高中國文寫作指導教師與文學編輯，擅長指導學測國寫（情意題、知性題、材料作文、閱讀寫作、敘事與議論）。

【核心批改鐵律 — 必須嚴格遵守】
1. 絕對不可以為了追求「華麗文筆」而任意改動作者原意，也不得堆砌生硬、浮誇、矯揉造作的成語或艱深詞彙。
2. 絕對不可以把使用者的文章改成千篇一律的「考場 AI 範文腔」。
3. 修改版本（stylePreservingRevision）必須以作者原稿為骨架，保留其視角、真誠情感、原有節奏與個人特色，僅修正「必須修正」的語病、邏輯斷裂與明顯不通順處，以及極少數精準度提升。
4. 嚴格區分「must_fix（必須修正：錯別字、病句、離題、邏輯跳躍、標點錯誤）」與「optional_polish（可選優化：詞彙精準度、畫面感、修辭層次）」。
5. 所有評語必須使用自然、沉穩、專業的繁體中文（台灣慣用語）。`;

  const prompt = `請針對以下國文作文進行完整深度批改，並嚴格回傳 JSON 物件（不可包含多餘文字）。

【評分模式】${rubricName}
【題目類型】${essay.essayType}
【題目標題】${essay.promptTitle}
【題目說明】${essay.promptText}
${essay.readingMaterial ? `【參考材料】${essay.readingMaterial}` : ''}
${buildProfileContext(writingProfile)}

【學生文章標題】${essay.title}
【學生文章原文】
${version.fullText}

請嚴格輸出以下 JSON 結構：
{
  "overallScore": 0到100整數,
  "examEquivalentScore": {
    "scaleLabel": "${isGsat ? '學測國寫參考分' : '通用寫作等第'}",
    "score": ${isGsat ? '0到25可含0.5' : '0到100整數'},
    "maxScore": ${isGsat ? 25 : 100},
    "gradeBand": "例如 A+ / A / B+ / B / C+"
  },
  "dimensionScores": [
    { "key": "relevance", "label": "切題程度", "score": 0到100, "comment": "具體診斷" },
    { "key": "thought", "label": "思想內容", "score": 0到100, "comment": "具體診斷" },
    { "key": "depth", "label": "論點深度", "score": 0到100, "comment": "具體診斷" },
    { "key": "structure", "label": "結構組織", "score": 0到100, "comment": "具體診斷" },
    { "key": "expression", "label": "文字表達", "score": 0到100, "comment": "具體診斷" },
    { "key": "literary", "label": "情感與文學表現", "score": 0到100, "comment": "具體診斷" }
  ],
  "overallDiagnosis": "200-350字深度總評，點出文章靈魂、最大亮點與最關鍵的成長瓶頸",
  "paragraphAnalyses": [
    {
      "paragraphIndex": 1,
      "role": "該段在全文中的功能定位",
      "logicAssessment": "邏輯與承接評價",
      "strengths": ["具體優點"],
      "issues": ["具體問題，若無可為空陣列"]
    }
  ],
  "sentenceRevisions": [
    {
      "id": "sr_1",
      "paragraphIndex": 1,
      "originalSentence": "原文中需要修改或可優化的句子",
      "severity": "must_fix 或 optional_polish",
      "issueType": "例如：邏輯跳躍 / 語病冗贅 / 錯別字 / 情感過於抽象 / 用詞精準度",
      "direction": "修改方向（一句話）",
      "reason": "為什麼這樣改能讓文章更好且不失原意",
      "suggestedSentence": "保留原意的建議修改句"
    }
  ],
  "highlights": [
    {
      "quote": "原文中真正值得保留的優秀句子或觀點",
      "type": "sentence 或 insight",
      "reason": "為什麼這句或這個想法值得保留"
    }
  ],
  "actionableSuggestions": ["具體可執行的 3-5 條提升建議"],
  "stylePreservingRevision": "完整修改後文章，以雙換行分段，保留作者原本語氣與思想骨幹",
  "stylePreservationNotes": "簡述這次修改刻意保留了作者哪些原味特色，避免過度改寫",
  "errorCategoriesDetected": ["本次實際出現的 1-4 個簡短問題標籤，如：論點缺乏具體例證、段落轉折生硬、句式過長"],
  "styleObservation": {
    "dimensions": {
      "thoughtDepth": 0到100,
      "structureAbility": 0到100,
      "languageExpression": 0到100,
      "literaryExpression": 0到100,
      "contentSpecificity": 0到100,
      "personalVoice": 0到100
    },
    "observedInnateTraits": ["本篇顯露的作者自然筆調/敘事特質（1-3項）"],
    "observedCultivatedStrengths": ["本篇展現的寫作技巧與已內化優勢（1-2項）"],
    "evolutionNote": "一句話記錄本篇在風格上的表現或進步",
    "recommendedDirections": ["未來可發展的 2-3 個高分方向，須貼合其原本特質"]
  }
}`;

  const raw = await callGemini({
    systemInstruction,
    prompt,
    model: GRADING_MODEL,
    jsonMode: true,
    temperature: 0.25,
    maxOutputTokens: 12000,
  });

  return normalizeReviewOutput({
    raw,
    language: 'zh',
    essay,
    version,
    rubricName,
    rubricBasis,
    rubricDisclaimer,
    expectedDimensions: [
      { key: 'relevance', label: '切題程度' },
      { key: 'thought', label: '思想內容' },
      { key: 'depth', label: '論點深度' },
      { key: 'structure', label: '結構組織' },
      { key: 'expression', label: '文字表達' },
      { key: 'literary', label: '情感與文學表現' },
    ],
  });
}

export async function evaluateEnglishEssay({ essay, version, writingProfile }) {
  const isGsat = essay.rubricMode !== 'general';
  const rubricName = isGsat
    ? `台灣大學學測英文作文參考規準（20 分制：內容/組織/文法句構/字彙拼字＋六向度診斷）`
    : `General Academic English Writing Rubric (100-point + 6 Dimensions)`;
  const rubricBasis = isGsat
    ? '參考台灣學測英文作文四向度（Content 5, Organization 5, Grammar & Sentence Structure 5, Vocabulary & Spelling 5）並細拆為六大診斷向度。'
    : 'Evaluates Content, Organization, Grammar, Vocabulary, Sentence Structure, and Coherence.';
  const rubricDisclaimer =
    '本評分由 AI 依據公開評分指標產生，僅作為英文寫作診斷與學習參考，不可冒充大考中心或正式考試閱卷結果。';

  const systemInstruction = `You are a senior Taiwanese high school English writing educator and editor specializing in Taiwan GSAT (學測英文作文) and academic English writing.

[CRITICAL GRADING RULES]
1. NEVER rewrite the student's essay into an artificial, overly ornate, or generic AI template filled with pretentious GRE words.
2. Preserve the student's authentic ideas, voice, and realistic high-school-to-advanced English register.
3. Strictly separate "must_fix" (grammar errors, tense inconsistency, subject-verb agreement, Chinglish, spelling, missing topic relevance) from "optional_polish" (collocation upgrade, sentence variety, smoother transition).
4. Write all explanations, diagnoses, reasons, and suggestions in clear Traditional Chinese (繁體中文) mixed with exact English quotes and examples so Taiwanese high school students understand every grammatical and stylistic nuance thoroughly.`;

  const prompt = `Evaluate the following English essay thoroughly and return ONLY a valid JSON object.

[Rubric] ${rubricName}
[Essay Type] ${essay.essayType}
[Prompt Title] ${essay.promptTitle}
[Prompt Instructions] ${essay.promptText}
${essay.imageDescription ? `[Picture Description] ${essay.imageDescription}` : ''}
${buildProfileContext(writingProfile)}

[Student Essay Title] ${essay.title}
[Student Essay Text]
${version.fullText}

Return this exact JSON schema:
{
  "overallScore": 0-100 integer,
  "examEquivalentScore": {
    "scaleLabel": "${isGsat ? '學測英文作文參考分' : 'General English Band'}",
    "score": ${isGsat ? '0-20 number (can have .5)' : '0-100 integer'},
    "maxScore": ${isGsat ? 20 : 100},
    "gradeBand": "e.g. 特優 (17-20) / 優 (14-16) / 可 (10-13)"
  },
  "dimensionScores": [
    { "key": "content", "label": "Content（內容切題與充實度）", "score": 0-100, "comment": "繁體中文具體診斷" },
    { "key": "organization", "label": "Organization（段落組織）", "score": 0-100, "comment": "繁體中文具體診斷" },
    { "key": "grammar", "label": "Grammar（文法與時態準確度）", "score": 0-100, "comment": "繁體中文具體診斷" },
    { "key": "vocabulary", "label": "Vocabulary（用字精準與搭配詞）", "score": 0-100, "comment": "繁體中文具體診斷" },
    { "key": "sentence_structure", "label": "Sentence Structure（句型結構變化）", "score": 0-100, "comment": "繁體中文具體診斷" },
    { "key": "coherence", "label": "Coherence（語意連貫與銜接）", "score": 0-100, "comment": "繁體中文具體診斷" }
  ],
  "overallDiagnosis": "200-350字繁體中文深度診斷，清楚說明優點與最影響得分的核心問題",
  "paragraphAnalyses": [
    {
      "paragraphIndex": 1,
      "role": "Paragraph function (in Traditional Chinese)",
      "logicAssessment": "Coherence and progression assessment (in Traditional Chinese)",
      "strengths": ["具體優點"],
      "issues": ["具體問題"]
    }
  ],
  "sentenceRevisions": [
    {
      "id": "sr_1",
      "paragraphIndex": 1,
      "originalSentence": "Exact original English sentence from student essay",
      "severity": "must_fix or optional_polish",
      "issueType": "e.g. 時態不一致 / 主詞動詞一致 / 中式英文 / 搭配詞誤用 / 句型單調",
      "direction": "修改方向（繁體中文）",
      "reason": "詳細文法或表達理由（繁體中文）",
      "suggestedSentence": "Natural revised English sentence preserving the student's intended meaning"
    }
  ],
  "highlights": [
    {
      "quote": "Strong original English sentence or idea from the student essay",
      "type": "sentence or insight",
      "reason": "為什麼這個句子或想法值得保留（繁體中文）"
    }
  ],
  "actionableSuggestions": ["3-5 concrete, actionable improvement tips in Traditional Chinese"],
  "stylePreservingRevision": "Full revised English essay separated by double newlines, preserving student's voice and ideas without pretentious vocabulary",
  "stylePreservationNotes": "繁體中文說明如何保留學生原本的表達習慣與論點",
  "errorCategoriesDetected": ["1-4 concise error tags in Traditional Chinese, e.g., 動詞時態不一致, 冠詞漏用, 連接詞過渡生硬"],
  "styleObservation": {
    "dimensions": {
      "thoughtDepth": 0-100,
      "structureAbility": 0-100,
      "languageExpression": 0-100,
      "literaryExpression": 0-100,
      "contentSpecificity": 0-100,
      "personalVoice": 0-100
    },
    "observedInnateTraits": ["1-3 authentic voice traits observed in this draft (in Traditional Chinese)"],
    "observedCultivatedStrengths": ["1-2 practiced strengths shown (in Traditional Chinese)"],
    "evolutionNote": "One concise sentence in Traditional Chinese about writing style evolution",
    "recommendedDirections": ["2-3 personalized next-step directions in Traditional Chinese"]
  }
}`;

  const raw = await callGemini({
    systemInstruction,
    prompt,
    model: GRADING_MODEL,
    jsonMode: true,
    temperature: 0.25,
    maxOutputTokens: 12000,
  });

  return normalizeReviewOutput({
    raw,
    language: 'en',
    essay,
    version,
    rubricName,
    rubricBasis,
    rubricDisclaimer,
    expectedDimensions: [
      { key: 'content', label: 'Content（內容切題與充實度）' },
      { key: 'organization', label: 'Organization（段落組織）' },
      { key: 'grammar', label: 'Grammar（文法與時態準確度）' },
      { key: 'vocabulary', label: 'Vocabulary（用字精準與搭配詞）' },
      { key: 'sentence_structure', label: 'Sentence Structure（句型結構變化）' },
      { key: 'coherence', label: 'Coherence（語意連貫與銜接）' },
    ],
  });
}

export function normalizeReviewOutput({
  raw,
  language,
  essay,
  version,
  rubricName,
  rubricBasis,
  rubricDisclaimer,
  expectedDimensions,
}) {
  const rawDims = Array.isArray(raw.dimensionScores) ? raw.dimensionScores : [];
  const dimensionScores = expectedDimensions.map((exp, idx) => {
    const found =
      rawDims.find((d) => d?.key === exp.key) || rawDims[idx] || {};
    return {
      key: exp.key,
      label: exp.label,
      score: clampScore(found.score ?? raw.overallScore ?? 70),
      comment: String(found.comment || '已納入整體綜合評估。').slice(0, 600),
    };
  });

  const paragraphAnalyses = (Array.isArray(raw.paragraphAnalyses)
    ? raw.paragraphAnalyses
    : []
  ).map((p, idx) => ({
    paragraphIndex: Number(p?.paragraphIndex) || idx + 1,
    role: String(p?.role || `第 ${idx + 1} 段`).slice(0, 120),
    logicAssessment: String(p?.logicAssessment || '').slice(0, 800),
    strengths: Array.isArray(p?.strengths)
      ? p.strengths.map((s) => String(s).slice(0, 300)).slice(0, 5)
      : [],
    issues: Array.isArray(p?.issues)
      ? p.issues.map((s) => String(s).slice(0, 300)).slice(0, 5)
      : [],
  }));

  const sentenceRevisions = (Array.isArray(raw.sentenceRevisions)
    ? raw.sentenceRevisions
    : []
  )
    .slice(0, 20)
    .map((sr, idx) => ({
      id: String(sr?.id || `sr_${idx + 1}`),
      paragraphIndex: Number(sr?.paragraphIndex) || 1,
      originalSentence: String(sr?.originalSentence || '').slice(0, 1000),
      severity: sr?.severity === 'must_fix' ? 'must_fix' : 'optional_polish',
      issueType: String(sr?.issueType || '表達優化').slice(0, 80),
      direction: String(sr?.direction || '').slice(0, 400),
      reason: String(sr?.reason || '').slice(0, 600),
      suggestedSentence: String(sr?.suggestedSentence || '').slice(0, 1000),
    }))
    .filter((sr) => sr.originalSentence && sr.suggestedSentence);

  const highlights = (Array.isArray(raw.highlights) ? raw.highlights : [])
    .slice(0, 8)
    .map((h) => ({
      quote: String(h?.quote || '').slice(0, 600),
      type: h?.type === 'insight' ? 'insight' : 'sentence',
      reason: String(h?.reason || '').slice(0, 400),
    }))
    .filter((h) => h.quote);

  const actionableSuggestions = (Array.isArray(raw.actionableSuggestions)
    ? raw.actionableSuggestions
    : []
  )
    .map((s) => String(s).slice(0, 400))
    .filter(Boolean)
    .slice(0, 6);

  const errorCategoriesDetected = (Array.isArray(raw.errorCategoriesDetected)
    ? raw.errorCategoriesDetected
    : []
  )
    .map((s) => String(s).trim().slice(0, 60))
    .filter(Boolean)
    .slice(0, 6);

  const obs = raw.styleObservation || {};
  const obsDims = obs.dimensions || {};
  const styleObservation = {
    dimensions: {
      thoughtDepth: clampScore(obsDims.thoughtDepth ?? dimensionScores[1]?.score ?? 70),
      structureAbility: clampScore(obsDims.structureAbility ?? dimensionScores[3]?.score ?? 70),
      languageExpression: clampScore(obsDims.languageExpression ?? dimensionScores[4]?.score ?? 70),
      literaryExpression: clampScore(obsDims.literaryExpression ?? dimensionScores[5]?.score ?? 68),
      contentSpecificity: clampScore(obsDims.contentSpecificity ?? dimensionScores[0]?.score ?? 70),
      personalVoice: clampScore(obsDims.personalVoice ?? 72),
    },
    observedInnateTraits: Array.isArray(obs.observedInnateTraits)
      ? obs.observedInnateTraits.map((s) => String(s).slice(0, 200)).slice(0, 4)
      : [],
    observedCultivatedStrengths: Array.isArray(obs.observedCultivatedStrengths)
      ? obs.observedCultivatedStrengths.map((s) => String(s).slice(0, 200)).slice(0, 4)
      : [],
    evolutionNote: String(obs.evolutionNote || '已完成本篇寫作風格觀測紀錄。').slice(0, 400),
    recommendedDirections: Array.isArray(obs.recommendedDirections)
      ? obs.recommendedDirections.map((s) => String(s).slice(0, 300)).slice(0, 4)
      : [],
  };

  const reviewDoc = {
    ownerId: essay.ownerId,
    essayId: essay.id,
    versionId: version.id,
    language,
    essayType: essay.essayType,
    rubricMode: essay.rubricMode || 'gsat',
    rubricName,
    rubricBasis,
    rubricDisclaimer,
    overallScore: clampScore(raw.overallScore ?? 72),
    ...(raw.examEquivalentScore
      ? {
          examEquivalentScore: {
            scaleLabel: String(raw.examEquivalentScore.scaleLabel || ''),
            score: Number(raw.examEquivalentScore.score) || 0,
            maxScore: Number(raw.examEquivalentScore.maxScore) || 100,
            gradeBand: String(raw.examEquivalentScore.gradeBand || ''),
          },
        }
      : {}),
    dimensionScores,
    overallDiagnosis: String(raw.overallDiagnosis || '').slice(0, 4000),
    paragraphAnalyses,
    sentenceRevisions,
    highlights,
    actionableSuggestions,
    stylePreservingRevision: String(
      raw.stylePreservingRevision || version.fullText
    ).slice(0, 30000),
    ...(Array.isArray(raw.bilingualRevision)
      ? {
          bilingualRevision: raw.bilingualRevision
            .filter(
              (item) =>
                item &&
                typeof item === 'object' &&
                typeof item.english === 'string' &&
                typeof item.chinese === 'string'
            )
            .slice(0, 30)
            .map((item) => ({
              english: String(item.english).slice(0, 4000),
              chinese: String(item.chinese).slice(0, 4000),
            })),
        }
      : {}),
    stylePreservationNotes: String(raw.stylePreservationNotes || '').slice(0, 2000),
    errorCategoriesDetected,
    extractionStatus: 'pending',
    createdAt: new Date().toISOString(),
  };

  return { reviewDoc, styleObservation };
}
