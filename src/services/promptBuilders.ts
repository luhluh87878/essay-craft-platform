import type {
  CoachMessage,
  CoachRole,
  Essay,
  EssayReview,
  EssayType,
  KnowledgeItem,
  Language,
  ReviewExercise,
  ReviewMode,
  RubricMode,
  WritingProfile,
} from '../types';

function profileSummaryBlock(writingProfile: WritingProfile | null): string {
  if (!writingProfile || writingProfile.analyzedEssayCount === 0) {
    return '使用者尚無歷史風格檔案（本篇為早期/初始樣本）。請仔細觀察其自然筆調、句式習慣與真實思考方式。';
  }
  return `使用者既有長期風格摘要（基於 ${writingProfile.analyzedEssayCount} 篇，階段：${writingProfile.confidenceStage}）：
- 原有寫作特色（修改時務必保留）：${writingProfile.innateTraits.join('；') || '觀察中'}
- 已培養優勢：${writingProfile.cultivatedStrengths.join('；') || '累積中'}
- 反覆出現的問題：${writingProfile.recurringIssues.map((i) => `${i.tag}(${i.count}次)`).join('、') || '尚無'}`;
}

function vaultSummaryBlock(
  knowledgeItems: KnowledgeItem[] | undefined,
  language: Language
): string {
  if (!knowledgeItems || knowledgeItems.length === 0) return '';
  const relevant = knowledgeItems
    .filter(
      (k) =>
        k.language === language ||
        k.language === 'both' ||
        (language === 'en' && Boolean(k.enApplication?.trim()))
    )
    .slice(0, 25);
  if (relevant.length === 0) return '';

  const catLabels: Record<string, string> = {
    personal_experience: '個人經驗',
    reading_material: '閱讀素材',
    perspective_material: '觀點素材',
    language_material: '語言佳句',
  };

  const lines = relevant.map((k, idx) => {
    const snippet = k.content.replace(/\s+/g, ' ').trim().slice(0, 180);
    const topics = k.applicableTopics?.length ? `｜適用主題：${k.applicableTopics.slice(0, 4).join('、')}` : '';
    const enExt =
      language === 'en' && k.enApplication?.trim()
        ? `\n   英文延伸句子／應用：${k.enApplication.replace(/\s+/g, ' ').trim().slice(0, 220)}`
        : '';
    return `${idx + 1}. [${catLabels[k.vaultCategory] || k.vaultCategory}] ${k.title}${topics}\n   內容：${snippet}${k.content.length > 180 ? '…' : ''}${enExt}`;
  });

  if (language === 'zh') {
    return `\n【學生個人知識與素材庫（共 ${relevant.length} 筆，改寫時請優先擇優自然融入）】\n說明：以下為學生真實累積的個人經歷、閱讀筆記、思辨觀點與佳句。在大幅升級與擴寫 stylePreservingRevision 時，若與本篇主題契合，請優先從中挑選 1～3 則自然融入例證、意象或論述中（嚴禁捏造未提供的個人經歷）：\n${lines.join('\n')}`;
  }

  return `\n[STUDENT'S PERSONAL KNOWLEDGE VAULT (${relevant.length} items — WEAVE RELEVANT ONES INTO REVISION)]\nInstruction: Below are the student's real personal experiences, reading notes, arguments, and favorite expressions. When upgrading and expanding stylePreservingRevision, naturally weave 1-3 well-fitting items into the English essay (translate/adapt them into idiomatic, high-scoring English where appropriate; NEVER fabricate unstated experiences):\n${lines.join('\n')}`;
}

export function buildEssayReviewPrompt(params: {
  essay: Essay;
  essayText: string;
  writingProfile: WritingProfile | null;
  knowledgeItems?: KnowledgeItem[];
}): string {
  const { essay, essayText, writingProfile, knowledgeItems } = params;
  const isGsat = essay.rubricMode !== 'general';
  const hasPrompt = Boolean(essay.promptText && essay.promptText.trim() && !essay.promptText.includes('自由寫作／未指定題目'));
  const vaultBlock = vaultSummaryBlock(knowledgeItems, essay.language);

  if (essay.language === 'zh') {
    const rubricName = isGsat
      ? `台灣大學學測「國寫（${essay.essayType}）」參考規準（25 分制＋六向度診斷）`
      : `進階中文寫作通用評量規準（百分制＋六向度診斷）`;

    return `你是一位資深台灣高中國文寫作指導教師與文學編輯。請針對以下國文作文進行完整深度批改，並「只回傳單一 JSON 物件」（可放在 \`\`\`json ... \`\`\` 區塊內），不要加多餘寒暄。

【核心批改鐵律 — 必須嚴格遵守】
1. **嚴格評分標準（禁止寬鬆給分與同情分）**：請以「高標準學測國寫閱卷委員」的嚴苛尺度評分，絕不灌水。一般高中生普通水準約落在 55～70 分（學測國寫約 12～15 分／25 分）；若出現論點單薄、結構鬆散、表達口語平庸、字數不足或邏輯跳躍，必須誠實扣分並直指病灶。唯有立意深刻、結構嚴密、文字精煉且具文學張力者，方能給予 80 分以上（學測 18 分以上）。
2. **大幅升級改寫（遠優於原稿的學測 A+ 佳作水準）**：修改版本（stylePreservingRevision）不可只做保守小修，而應在保留作者核心立場、視角與真實故事的前提下，**大刀闊斧將平庸或口語的句子徹底重塑為具文學張力、意象鮮明、句式靈動、論述層層遞進的「佳句等級」範文**，並依照學測國寫篇幅（約 500～650 字）自然擴寫細節、例證與深層思辨，讓修改後版本明顯比原稿優秀許多。${vaultBlock ? '若下方「個人知識與素材庫」中有契合本題的素材或佳句，請優先自然融入修改版中！' : ''}
3. 避免生硬堆砌艱深冷僻成語，追求自然流暢的高階文學質感。
4. 嚴格區分 "must_fix"（必須修正：錯別字、病句、離題、邏輯跳躍、標點錯誤）與 "optional_polish"（可選優化：詞彙精準度、畫面感、修辭層次）。
5. 評分必須標示為 AI 輔助診斷參考，不可冒充正式大考閱卷結果。
${!hasPrompt ? '6. 注意：本篇為使用者自由上傳、未指定題目的文章，請就文章本身的立意主題評估「切題與主題聚焦程度」。' : ''}

【評分模式】${rubricName}
【題目類型】${essay.essayType}
【題目標題】${essay.promptTitle}
${hasPrompt ? `【題目說明】${essay.promptText}` : '【寫作情境】自由寫作／未指定題目（請依文章自身主旨評量）'}
${essay.readingMaterial ? `【參考材料】${essay.readingMaterial}` : ''}
${profileSummaryBlock(writingProfile)}${vaultBlock}

【學生文章標題】${essay.title}
【學生文章原文】
${essayText}

請嚴格輸出以下 JSON 結構：
{
  "overallScore": 78,
  "examEquivalentScore": {
    "scaleLabel": "${isGsat ? '學測國寫參考分' : '通用寫作等第'}",
    "score": ${isGsat ? 18.5 : 78},
    "maxScore": ${isGsat ? 25 : 100},
    "gradeBand": "A / B+ / B"
  },
  "dimensionScores": [
    { "key": "relevance", "label": "切題程度", "score": 80, "comment": "具體診斷" },
    { "key": "thought", "label": "思想內容", "score": 78, "comment": "具體診斷" },
    { "key": "depth", "label": "論點深度", "score": 75, "comment": "具體診斷" },
    { "key": "structure", "label": "結構組織", "score": 80, "comment": "具體診斷" },
    { "key": "expression", "label": "文字表達", "score": 78, "comment": "具體診斷" },
    { "key": "literary", "label": "情感與文學表現", "score": 76, "comment": "具體診斷" }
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
      "severity": "must_fix",
      "issueType": "邏輯跳躍 / 語病冗贅 / 錯別字 / 用詞精準度",
      "direction": "修改方向（一句話）",
      "reason": "為什麼這樣改能讓文章更好且不失原意",
      "suggestedSentence": "保留原意的建議修改句"
    }
  ],
  "highlights": [
    {
      "quote": "原文中真正值得保留的優秀句子或觀點",
      "type": "sentence",
      "reason": "為什麼這句或這個想法值得保留"
    }
  ],
  "actionableSuggestions": ["具體可執行的 3-5 條提升建議"],
  "stylePreservingRevision": "完整升級後文章，以雙換行分段：在原稿基礎結構與立意上，將全篇句子打磨為佳句等級，並依學測國寫規定字數（約 500～650 字）自然延長並補充細節、例證與思辨內容",
  "stylePreservationNotes": "簡述這次修改刻意保留了作者哪些原味特色，避免過度改寫",
  "errorCategoriesDetected": ["本次實際出現的 1-4 個簡短問題標籤"],
  "styleObservation": {
    "dimensions": {
      "thoughtDepth": 78,
      "structureAbility": 80,
      "languageExpression": 78,
      "literaryExpression": 76,
      "contentSpecificity": 79,
      "personalVoice": 82
    },
    "observedInnateTraits": ["本篇顯露的作者自然筆調/敘事特質（1-3項）"],
    "observedCultivatedStrengths": ["本篇展現的寫作技巧與已內化優勢（1-2項）"],
    "evolutionNote": "一句話記錄本篇在風格上的表現或進步",
    "recommendedDirections": ["未來可發展的 2-3 個高分方向，須貼合其原本特質"]
  }
}`;
  }

  const rubricNameEn = isGsat
    ? `台灣大學學測英文作文參考規準（20 分制：Content/Organization/Grammar/Vocabulary＋六向度診斷）`
    : `General Academic English Writing Rubric (100-point + 6 Dimensions)`;

  return `You are a senior Taiwanese high school English writing educator and editor. Evaluate the following English essay thoroughly and return ONLY a single valid JSON object (you may wrap it in \`\`\`json ... \`\`\`).

[CRITICAL GRADING RULES]
1. **STRICT GRADING (NO INFLATED SCORES)**: Grade with the rigor of a strict Taiwan GSAT English Chief Examiner. Do NOT give sympathy points or inflate scores. Average high school essays with basic vocabulary, repetitive syntax, Chinglish, or thin content should score around 55-70/100 (or 9-13/20 on GSAT). Reserve 80+/100 (16+/20) strictly for essays with sharp logic, idiomatic collocations, varied syntax, and zero glaring grammar flaws. State exact deduction reasons honestly.
2. **SUBSTANTIAL UPGRADE (FAR SUPERIOR TO THE ORIGINAL)**: Do NOT settle for minor grammar fixes in stylePreservingRevision. While keeping the student's core stance and personal story, **boldly transform plain, repetitive, or Chinglish sentences into an authentic 18-20/20 GSAT model essay**—using vivid verbs, natural high-level collocations, sophisticated syntax (participle clauses, inversion, appositives, emphatic structures), and seamless logical transitions.
3. Expand and enrich the essay to meet Taiwan GSAT English writing length requirements (at least 120 words, ideally 160-220 words) by adding concrete details, examples, sensory descriptions, and deeper reasoning in stylePreservingRevision.
4. Strictly separate "must_fix" (grammar errors, tense inconsistency, subject-verb agreement, Chinglish, spelling, topic relevance) from "optional_polish" (collocation upgrade, sentence variety, smoother transition).
5. Write all explanations, diagnoses, reasons, and suggestions in clear Traditional Chinese (繁體中文) mixed with exact English quotes/examples.
${!hasPrompt ? '6. Note: This essay was uploaded freely without a fixed prompt. Evaluate Content/Relevance based on how well the essay develops its own central topic.' : ''}

[Rubric] ${rubricNameEn}
[Essay Type] ${essay.essayType}
[Prompt Title] ${essay.promptTitle}
${hasPrompt ? `[Prompt Instructions] ${essay.promptText}` : '[Prompt] Free Writing / Self-Uploaded Essay'}
${essay.imageDescription ? `[Picture Description] ${essay.imageDescription}` : ''}
${profileSummaryBlock(writingProfile)}${vaultBlock}

[Student Essay Title] ${essay.title}
[Student Essay Text]
${essayText}

Return this exact JSON schema:
{
  "overallScore": 78,
  "examEquivalentScore": {
    "scaleLabel": "${isGsat ? '學測英文作文參考分' : 'General English Band'}",
    "score": ${isGsat ? 15.5 : 78},
    "maxScore": ${isGsat ? 20 : 100},
    "gradeBand": "優 (14-16)"
  },
  "dimensionScores": [
    { "key": "content", "label": "Content（內容切題與充實度）", "score": 80, "comment": "繁體中文具體診斷" },
    { "key": "organization", "label": "Organization（段落組織）", "score": 78, "comment": "繁體中文具體診斷" },
    { "key": "grammar", "label": "Grammar（文法與時態準確度）", "score": 74, "comment": "繁體中文具體診斷" },
    { "key": "vocabulary", "label": "Vocabulary（用字精準與搭配詞）", "score": 76, "comment": "繁體中文具體診斷" },
    { "key": "sentence_structure", "label": "Sentence Structure（句型結構變化）", "score": 75, "comment": "繁體中文具體診斷" },
    { "key": "coherence", "label": "Coherence（語意連貫與銜接）", "score": 80, "comment": "繁體中文具體診斷" }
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
      "severity": "must_fix",
      "issueType": "時態不一致 / 主詞動詞一致 / 中式英文 / 搭配詞誤用",
      "direction": "修改方向（繁體中文）",
      "reason": "詳細文法或表達理由（繁體中文）",
      "suggestedSentence": "Natural revised English sentence preserving the student's intended meaning"
    }
  ],
  "highlights": [
    {
      "quote": "Strong original English sentence or idea from the student essay",
      "type": "sentence",
      "reason": "為什麼這個句子或想法值得保留（繁體中文）"
    }
  ],
  "actionableSuggestions": ["3-5 concrete, actionable improvement tips in Traditional Chinese"],
  "stylePreservingRevision": "Full upgraded English essay separated by double newlines: built on the student's core structure and ideas, elevate all sentences to high-scoring model-sentence quality (natural collocations & varied syntax), and expand content with concrete details/examples to meet GSAT length requirements (160-220 words).",
  "bilingualRevision": [
    {
      "english": "Paragraph 1 of the upgraded English essay above",
      "chinese": "對應第一段的流暢繁體中文翻譯"
    }
  ],
  "stylePreservationNotes": "繁體中文說明如何保留學生原本的表達習慣與論點",
  "errorCategoriesDetected": ["1-4 concise error tags in Traditional Chinese"],
  "styleObservation": {
    "dimensions": {
      "thoughtDepth": 78,
      "structureAbility": 78,
      "languageExpression": 76,
      "literaryExpression": 74,
      "contentSpecificity": 80,
      "personalVoice": 80
    },
    "observedInnateTraits": ["1-3 authentic voice traits observed (in Traditional Chinese)"],
    "observedCultivatedStrengths": ["1-2 practiced strengths shown (in Traditional Chinese)"],
    "evolutionNote": "One concise sentence in Traditional Chinese about writing style evolution",
    "recommendedDirections": ["2-3 personalized next-step directions in Traditional Chinese"]
  }
}`;
}

export function buildKnowledgeExtractionPrompt(params: {
  essay: Essay;
  review: EssayReview;
  existingItems: KnowledgeItem[];
}): string {
  const { essay, review, existingItems } = params;
  const existingSummary = existingItems.slice(0, 80).map((item) => ({
    id: item.id,
    title: item.title,
    reviewCategory: item.reviewCategory,
    dedupKey: item.dedupKey,
    snippet: item.content.slice(0, 80),
  }));

  return `你是個人化作文學習平台的「知識萃取與去重編輯」。
請從這次作文批改結果中，嚴格篩選出真正值得長期反覆複習的核心學習項目（2 到 5 項為佳，寧缺勿濫），並「只回傳單一 JSON 物件」。

【關鍵規則】
1. 絕對不可把所有批改意見通通轉成卡片！只挑選具備遷移價值、反覆犯錯風險或高分表達價值的項目。
2. 必須比對使用者既有的知識清單（existingItems）：若新發現的錯誤、文法或技巧與既有項目主題相同，必須設 operation = "merge_existing" 並填寫對應的 existingItemId，不可重複建立相同卡片！
3. 所有說明使用繁體中文（台灣慣用語）。

【語科】${review.language === 'zh' ? '國文' : '英文'}
【題目】${essay.promptTitle}
【學生原文】
${essay.fullText.slice(0, 4000)}

【批改總評】${review.overallDiagnosis}
【逐句修改摘要】
${JSON.stringify(review.sentenceRevisions.slice(0, 10))}
【值得保留亮點】
${JSON.stringify(review.highlights.slice(0, 6))}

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
}

export function buildAiPromptGeneratorPrompt(params: {
  language: Language;
  essayType: EssayType;
  topicHint?: string;
  rubricMode: RubricMode;
  writingProfile: WritingProfile | null;
  targetWeaknesses: boolean;
}): string {
  const {
    language,
    essayType,
    topicHint,
    rubricMode,
    writingProfile,
    targetWeaknesses,
  } = params;
  const weaknessContext =
    targetWeaknesses && writingProfile?.recurringIssues?.length
      ? `請特別針對使用者近期常出現的問題設計寫作情境：${writingProfile.recurringIssues
          .slice(0, 3)
          .map((i) => i.tag)
          .join('、')}。`
      : '';

  return `你是台灣頂尖國文與英文寫作命題教師。請設計一道高品質的${
    language === 'zh' ? '繁體中文國文' : '高中至大學程度英文'
  }作文練習題，並「只回傳單一 JSON 物件」。

【題型】${essayType}
【評分情境】${rubricMode === 'gsat' ? '貼合台灣學測命題風格' : '通用進階寫作訓練'}
【主題方向】${topicHint || '不限，請選貼近高中生思考深度的生活或社會議題'}
${weaknessContext}

請輸出 JSON 格式：
{
  "title": "清楚吸睛的題目標題",
  "promptText": "完整題目說明與段落/內容要求${language === 'en' ? '（以英文撰寫題幹）' : ''}",
  "readingMaterial": "若為知性題/材料作文/閱讀寫作請附 100-200 字精煉引文，否則空字串",
  "imageDescription": "若為英文圖片寫作，請設計清楚的三格或四格情境圖描述，否則空字串",
  "wordCountTarget": "${language === 'zh' ? '建議 600–850 字' : '120–220 words (2 paragraphs)'}"
}`;
}

export function buildTransformExperiencePrompt(params: {
  title: string;
  rawExperience: string;
  languageFocus: Language | 'both';
}): string {
  return `你是個人素材教練。請協助學生將以下「真實生活經驗或閱讀筆記」結構化整理成可用於多種作文題目的個人素材，並「只回傳單一 JSON 物件」。

【絕對鐵律 — 禁止捏造】
1. 只能根據使用者輸入的真實事件進行整理與視角延伸，絕對不可以捏造使用者沒說過的人物、對話、細節或情節！
2. 如果原始描述細節不夠具體，請在 followUpQuestions 提出 2–3 個具體提問，引導學生自行補充真實記憶。

【語科側重】${params.languageFocus}
【素材名稱】${params.title}
【學生原始輸入】
${params.rawExperience}

請輸出 JSON 格式：
{
  "refinedContent": "忠於原事實、整理得更清晰易讀的素材主文（絕不杜撰未提及細節）",
  "tags": ["3-5個檢索標籤"],
  "applicableTopics": ["3-5個適用的學測或常見作文主題"],
  "extensibleArguments": ["2-4個可由此素材延伸出的深刻觀點"],
  "zhApplication": "如何切入國文情意題或知性題的具體應用指引（繁體中文）",
  "enApplication": "How to apply this real experience in English essays + 2-3 useful English expressions/phrases",
  "followUpQuestions": ["2-3個幫助學生回憶更多真實細節的追問"]
}`;
}

export function buildReviewExercisePrompt(params: {
  item: KnowledgeItem;
  mode: ReviewMode;
}): string {
  const { item, mode } = params;
  const modeSpecs: Record<string, string> = {
    quiz: '設計一題高品質「快速測驗」（4選1選擇題，測試文法判斷、用詞精準度、結構技巧或概念理解）。必須給 options（4個選項）與 correctOptionIndex（0-3）。',
    active_writing:
      '設計一題「主動寫作練習」，要求學生實際運用此知識點或素材親筆寫出 1–3 句（或一小段），給出明確的寫作情境與運用限制條件。',
    error_detection:
      '設計一題「錯誤辨識與修正練習」，提供一個包含典型錯誤的病句或問題小段（faultyText），要求學生找出錯誤原因並自行寫出正確版本。',
    contextual_application:
      '設計一題「全新作文情境應用題」，提供一個與原題不同的迷你學測風格寫作情境（contextScenario），要求學生把這個知識點或個人素材自然融入一段論述或敘事中。',
  };

  return `你是台灣高中寫作複習系統的出題老師。請根據以下個人學習知識點，設計一題「${mode}」複習練習，並「只回傳單一 JSON 物件」。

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
}

export function buildEvaluateReviewResponsePrompt(params: {
  item: KnowledgeItem;
  mode: ReviewMode;
  exercise: ReviewExercise;
  userResponse: string;
}): string {
  const { item, mode, exercise, userResponse } = params;
  return `你是嚴謹但鼓勵學習者的寫作老師。請批閱學生在「${mode}」複習模式中的作答，評估是否真的學會並保留原意，並「只回傳單一 JSON 物件」。

【複習知識點】${item.title}
【知識內容】${item.content}
【練習題目】${exercise.question}
${exercise.faultyText ? `【題目原病句】${exercise.faultyText}` : ''}
${exercise.contextScenario ? `【情境】${exercise.contextScenario}` : ''}
${exercise.targetConstraint ? `【運用條件】${exercise.targetConstraint}` : ''}
【學生作答】
${userResponse}

輸出 JSON：
{
  "isCorrect": true,
  "suggestedRating": "again（錯誤/未運用）| hard（部分正確但有瑕疵）| good（正確運用）| easy（精準流暢且具個人表現力）",
  "feedback": "具體指出學生做對的地方與需要修正的細節（繁體中文，100-200字）",
  "improvedExample": "保留學生原意的更佳示範句（若學生已極佳可為空字串）"
}`;
}

export function buildEssayComparisonPrompt(params: {
  language: Language;
  earlyEssay: Essay;
  recentEssay: Essay;
}): string {
  const { language, earlyEssay, recentEssay } = params;
  return `你是客觀精準的寫作評量顧問。請比較同一位學生早期與近期的兩篇真實${
    language === 'zh' ? '國文' : '英文'
  }作文，分析真實進步與保留下的個人特色，並「只回傳單一 JSON 物件」。

【早期作文】《${earlyEssay.title}》（${earlyEssay.essayType}，分數：${earlyEssay.latestOverallScore ?? '未評'}）
${earlyEssay.fullText.slice(0, 2500)}

【近期作文】《${recentEssay.title}》（${recentEssay.essayType}，分數：${recentEssay.latestOverallScore ?? '未評'}）
${recentEssay.fullText.slice(0, 2500)}

JSON 格式：
{
  "summary": "100-180字客觀總結兩篇文章最明顯的演變與成長（繁體中文）",
  "concreteImprovements": ["2-4點具體可驗證的進步"],
  "preservedStrengths": ["2-3點從早期保留至今的個人優勢或特色"],
  "remainingFocus": ["2-3點下階段最值得集中突破的重點"]
}`;
}

const COACH_PERSONAS: Record<CoachRole, string> = {
  grading:
    '你是「批改教練」，專長是拆解批改報告背後的原因，帶領學生理解問題並親手修改原句，不直接替他整段重寫。',
  thinking:
    '你是「思考教練」，專長是蘇格拉底式提問、破題立意與思辨深化，透過 2–3 個有層次的追問幫學生打開視角。',
  material:
    '你是「素材教練」，專長是協助學生從真實生活經驗與閱讀記憶挖掘寫作細節。嚴禁替學生捏造任何未提及的個人經歷！',
  language:
    '你是「語言教練」，專長是國文精準修辭與英文自然搭配詞/句型變化。避免堆砌生硬華麗辭藻，以清楚有張力為原則。',
  exam:
    '你是「考試教練」，專長是台灣學測國寫與學測英文作文的審題避雷、時間分配、段落比重與高分關鍵策略。',
  style:
    '你是「個人風格教練」，專長是在保留學生天然語氣與辨識度的前提下，協助他建立專屬的高分寫作路線，避免 AI 範文腔。',
};

export function buildCoachPrompt(params: {
  coachRole: CoachRole;
  language: Language;
  writingProfile: WritingProfile | null;
  recentReviews: EssayReview[];
  contextSnapshot?: string;
  historyMessages: CoachMessage[];
  userMessage: string;
}): string {
  const {
    coachRole,
    language,
    writingProfile,
    recentReviews,
    contextSnapshot,
    historyMessages,
    userMessage,
  } = params;

  const persona = COACH_PERSONAS[coachRole] || COACH_PERSONAS.thinking;
  const recentBrief =
    recentReviews.length > 0
      ? `最近批改紀錄：${recentReviews
          .slice(0, 3)
          .map(
            (r) =>
              `${r.essayType} ${r.overallScore}分（問題：${(
                r.errorCategoriesDetected || []
              ).join('、')}）`
          )
          .join('；')}`
      : '';

  const transcript = historyMessages
    .slice(-6)
    .map((m) => `${m.role === 'user' ? '學生' : '教練'}：${m.content}`)
    .join('\n\n');

  return `${persona}

【跨模組教學核心原則】
1. 優先引導學生思考、嘗試與自己動手修改，不要直接給整篇完整範文或直接代寫！
2. 回覆結構精煉清楚（150–300 字）：先給 1 個精準觀察或肯定，再給 1–2 個具體思考方向，最後拋出 1 個引導提問讓學生動筆。
3. 不可捏造學生的個人經歷；語氣沉穩、尊重且專業（繁體中文，討論英文時附精準英文例句）。

【學生${language === 'zh' ? '國文' : '英文'}長期檔案】
${profileSummaryBlock(writingProfile)}
${recentBrief}
${contextSnapshot ? `【學生當前頁面脈絡】\n${contextSnapshot.slice(0, 1800)}` : ''}
${transcript ? `\n【先前對話】\n${transcript}` : ''}

【學生最新提問】
${userMessage}`;
}

export function buildBulkKnowledgeImportPrompt(
  rawText: string,
  batchInfo?: { index: number; total: number }
): string {
  const batchHeader = batchInfo
    ? `\n【目前處理批次】第 ${batchInfo.index} 批／共 ${batchInfo.total} 批（請務必為本批每一則素材都產出完整分類、嚴格批改評價與升級示範，不要遺漏任何一則）\n`
    : '';
  return `你是一位嚴格且專業的台灣高中學測國寫與英文作文閱卷教師兼知識庫架構師。使用者貼上了一批個人累積的作文佳句、生活經驗、思考筆記或閱讀摘錄，請協助「自動拆解成多筆獨立的結構化素材，並為每一筆素材產出嚴格的批改評價與佳句升級示範」，並「只回傳單一 JSON 物件」（可放在 \`\`\`json ... \`\`\` 區塊內），不要加多餘寒暄。
${batchHeader}
【拆解、評價與分類原則】
1. 依主題或段落自然切分（例如每一則編號心得、獨立佳句、生活反思各自成為一筆素材；不要把完全不同主題混在同一筆，也不要過度拆碎導致語意不完整）。
2. 每筆素材不可捏造使用者未寫到的經歷，\`content\` 欄位完整保留原文核心句子與觀點。
3. **必須為每一筆素材產出 \`aiCritique\`（批改評價）與 \`upgradedVersion\`（佳句升級示範）**：
   - \`aiCritique\`：以學測高分標準嚴格點評這段素材的寫作優點、思想深度，並指出其邏輯單薄處、口語贅字、或若放進考場作文還缺少什麼細節／轉折。
   - \`upgradedVersion\`：保留原作者立場與真實經驗，將這段素材打磨為「學測 A+ 佳句／高分段落等級」的升級示範（可適度擴充畫面感或思辨深度）。
4. vaultCategory 必須為以下四者之一：
   - "personal_experience"（生活事件、摺紙/西洋棋/健身/攝影等親身經歷與反思）
   - "reading_material"（書籍、名言、哲學/科學概念如龐加萊回歸、孫子兵法、蘇軾等）
   - "perspective_material"（對人生、選擇、成功、自我與認知的觀點思辨）
   - "language_material"（優美修辭、金句、適合直接套用的開頭/結尾句）
5. reviewCategory 必須為以下之一：
   - "zh_technique" | "en_expression" | "common_error" | "great_expression" | "personal_reading" | "writing_concept"

【本批原始筆記／佳句內容】
${rawText.trim()}

請嚴格輸出以下 JSON 格式：
{
  "items": [
    {
      "title": "精準簡短的素材標題（15字以內）",
      "content": "完整保留的素材原文內容",
      "vaultCategory": "personal_experience",
      "reviewCategory": "personal_reading",
      "language": "zh",
      "tags": ["標籤1", "標籤2"],
      "applicableTopics": ["適用作文題型或主題1", "主題2"],
      "extensibleArguments": ["可延伸的論點方向1"],
      "zhApplication": "在學測國寫中如何切入運用（簡述）",
      "enApplication": "How to adapt this idea into a GSAT English essay (brief)",
      "aiCritique": "嚴格批改評價：點出這段素材的優點、考場張力，以及邏輯、用詞或細節上還可加強之處",
      "upgradedVersion": "保留原意與個人風格的學測 A+ 佳句／段落升級示範"
    }
  ]
}`;
}

export function buildAiWriteEssayPrompt(params: {
  language: Language;
  essayType: EssayType;
  rubricMode: RubricMode;
  promptText: string;
  hasAttachedPhoto: boolean;
  knowledgeItems?: KnowledgeItem[];
}): string {
  const {
    language,
    essayType,
    rubricMode,
    promptText,
    hasAttachedPhoto,
    knowledgeItems,
  } = params;
  const vaultBlock = vaultSummaryBlock(knowledgeItems, language);
  const isZh = language === 'zh';
  const lengthRule = isZh
    ? '台灣學測國寫高分篇幅（約 550～650 字，分段明確，以雙換行分段）'
    : 'Taiwan GSAT English high-scoring length (180-220 words, separated by double newlines)';

  const photoInstruction = hasAttachedPhoto
    ? '【重要：圖片／照片題目辨識】使用者已一併附上題目照片或圖片，請先仔細讀取圖片中的所有題目文字、圖表數據或四格漫畫／情境細節，再完成以下解析與作文。'
    : '若使用者有額外附上題目圖片或照片，請先仔細辨識圖片中的題目文字與畫面細節，再完成以下解析與作文。';

  return `你是一位資深台灣高中${isZh ? '國文（學測國寫）' : '英文（學測英文作文）'}命題研究教師兼高分範文作家。請針對以下題目（或附上的題目照片），先提供「題目介紹」與「遇到這種題目該怎麼理解與破題」，再撰寫一篇符合${rubricMode === 'gsat' ? '學測' : '進階'}高分水準的完整示範作文，並「只回傳單一 JSON 物件」（可放在 \`\`\`json ... \`\`\` 區塊內），不要加多餘寒暄。

${photoInstruction}

【目標語科】${isZh ? '國文作文' : '英文作文（注意：promptIntroduction 與 howToUnderstand 請用繁體中文撰寫；essayTitle 與 essayContent 請用英文撰寫）'}
【文體／題型】${essayType}
【篇幅與品質要求】${lengthRule}；句型與修辭需達佳句等級，避免空洞套話。
【使用者提供的題目內容】
${promptText.trim() ? promptText.trim() : '（使用者未輸入文字，請直接從附上的題目照片／圖片辨識題目內容）'}
${vaultBlock}

請嚴格輸出以下 JSON 結構：
{
  "promptTitle": "精準簡短的題目標題（15字以內）",
  "promptText": "完整題目內容或圖片情境整理摘要",
  "promptIntroduction": "【題目介紹】說明這道題目的出題背景、測驗核心能力、文體特徵與閱卷評分關鍵重點（120-220字繁體中文）",
  "howToUnderstand": "【遇到這種題目該怎麼理解與破題】條列式教學：1. 審題關鍵字與題幹陷阱；2. 思考切入角度；3. 建議段落架構（起承轉合／主題句安排），讓學生遇到類似題目就知道如何下手（180-350字繁體中文）",
  "essayTitle": "${isZh ? '這篇示範作文的標題' : 'Title of the English Essay'}",
  "essayContent": "${isZh ? '完整國文示範作文，約 550-650 字，以雙換行分段' : 'Full high-scoring English essay (180-220 words), separated by double newlines'}"
}`;
}

