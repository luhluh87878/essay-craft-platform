import { callGemini, FAST_MODEL } from './aiClient.js';

const COACH_PERSONAS = {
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

export async function generatePersonalizedPrompt({
  language,
  essayType,
  topicHint,
  rubricMode,
  writingProfile,
  targetWeaknesses,
}) {
  const weaknessContext =
    targetWeaknesses && writingProfile?.recurringIssues?.length
      ? `請特別針對使用者近期常出現的問題設計寫作情境：${writingProfile.recurringIssues
          .slice(0, 3)
          .map((i) => i.tag)
          .join('、')}。`
      : '';

  const prompt = `請設計一道高品質的${
    language === 'zh' ? '繁體中文國文' : '高中至大學程度英文'
  }作文練習題，嚴格回傳 JSON 物件。

【題型】${essayType}
【評分情境】${rubricMode === 'gsat' ? '貼合台灣學測命題風格' : '通用進階寫作訓練'}
【使用者希望的主題方向】${topicHint || '不限，請選貼近高中生思考深度的生活或社會議題'}
${weaknessContext}

JSON 格式：
{
  "title": "清楚吸睛的題目標題",
  "promptText": "完整題目說明與段落/內容要求${language === 'en' ? '（以英文撰寫題幹）' : ''}",
  "readingMaterial": "若為知性題/材料作文/閱讀寫作請附 100-200 字精煉引文，否則空字串",
  "imageDescription": "若為英文圖片寫作，請設計清楚的三格或四格情境圖描述（繁體中文或英文），否則空字串",
  "wordCountTarget": "${language === 'zh' ? '建議 600–850 字' : '120–220 words (2 paragraphs)'}"
}`;

  const raw = await callGemini({
    systemInstruction:
      '你是台灣頂尖國文與英文寫作命題教師，擅長命製有思考張力、不老套且切合生活經驗的作文題。',
    prompt,
    model: FAST_MODEL,
    jsonMode: true,
    temperature: 0.7,
    maxOutputTokens: 2048,
  });

  return {
    title: String(raw.title || '專屬寫作練習題').slice(0, 200),
    promptText: String(raw.promptText || '').slice(0, 8000),
    readingMaterial: String(raw.readingMaterial || '').slice(0, 12000),
    imageDescription: String(raw.imageDescription || '').slice(0, 4000),
    wordCountTarget: String(
      raw.wordCountTarget || (language === 'zh' ? '建議 600–850 字' : '120–220 words')
    ).slice(0, 80),
  };
}

export async function transformExperienceMaterial({
  title,
  rawExperience,
  languageFocus,
}) {
  const systemInstruction = `你是個人素材教練。你要協助學生將一段「真實生活經驗或閱讀筆記」結構化整理成可用於多種作文題目的個人素材。
【絕對鐵律 — 禁止捏造】
1. 只能根據使用者輸入的真實事件進行整理與視角延伸，絕對不可以捏造使用者沒說過的人物、對話、細節或情節！
2. 如果原始描述細節不夠具體，請在 followUpQuestions 提出 2–3 個具體提問，引導學生自行補充真實記憶。`;

  const prompt = `請協助轉化以下真實素材（語科側重：${languageFocus}），嚴格回傳 JSON 物件：

【素材名稱】${title}
【學生原始輸入】
${rawExperience}

JSON 格式：
{
  "refinedContent": "忠於原事實、整理得更清晰易讀的素材主文（絕不杜撰未提及細節）",
  "tags": ["3-5個檢索標籤"],
  "applicableTopics": ["3-5個適用的學測或常見作文主題"],
  "extensibleArguments": ["2-4個可由此素材延伸出的深刻觀點"],
  "zhApplication": "如何切入國文情意題或知性題的具體應用指引（繁體中文）",
  "enApplication": "How to apply this real experience in English essays + 2-3 useful English expressions/phrases",
  "followUpQuestions": ["2-3個幫助學生回憶更多真實細節的追問"]
}`;

  const raw = await callGemini({
    systemInstruction,
    prompt,
    model: FAST_MODEL,
    jsonMode: true,
    temperature: 0.35,
    maxOutputTokens: 2500,
  });

  return {
    refinedContent: String(raw.refinedContent || rawExperience).slice(0, 8000),
    tags: Array.isArray(raw.tags) ? raw.tags.map(String).slice(0, 8) : [],
    applicableTopics: Array.isArray(raw.applicableTopics)
      ? raw.applicableTopics.map(String).slice(0, 8)
      : [],
    extensibleArguments: Array.isArray(raw.extensibleArguments)
      ? raw.extensibleArguments.map(String).slice(0, 6)
      : [],
    zhApplication: String(raw.zhApplication || '').slice(0, 3000),
    enApplication: String(raw.enApplication || '').slice(0, 3000),
    followUpQuestions: Array.isArray(raw.followUpQuestions)
      ? raw.followUpQuestions.map(String).slice(0, 4)
      : [],
  };
}

export async function runCoachTurn({
  coachRole,
  language,
  writingProfile,
  recentReviews,
  contextSnapshot,
  historyMessages,
  userMessage,
}) {
  const persona = COACH_PERSONAS[coachRole] || COACH_PERSONAS.thinking;
  const profileBrief =
    writingProfile && writingProfile.analyzedEssayCount > 0
      ? `【學生${language === 'zh' ? '國文' : '英文'}長期檔案（${writingProfile.confidenceStage}，${writingProfile.analyzedEssayCount} 篇）】
原有特色：${(writingProfile.innateTraits || []).join('、') || '觀察中'}
已培養優勢：${(writingProfile.cultivatedStrengths || []).join('、') || '累積中'}
常見問題：${(writingProfile.recurringIssues || []).map((i) => `${i.tag}(${i.count}次)`).join('、') || '尚無'}`
      : '【學生檔案】目前尚未累積足夠作文樣本（初步階段），請先傾聽並了解學生想法。';

  const recentBrief =
    recentReviews.length > 0
      ? `最近批改紀錄：${recentReviews
          .slice(0, 3)
          .map((r) => `${r.essayType} ${r.overallScore}分（問題：${(r.errorCategoriesDetected || []).join('、')}）`)
          .join('；')}`
      : '';

  const systemInstruction = `${persona}

【跨模組教學核心原則】
1. 優先引導學生思考、嘗試與自己動手修改，不要每次都直接給整篇完整範文或直接代寫！
2. 回覆結構精煉清楚（通常 150–300 字）：先給 1 個精準觀察或肯定，再給 1–2 個具體思考方向或局部微示範，最後拋出 1 個引導提問讓學生動筆。
3. 不可捏造學生的個人經歷；語氣沉穩、尊重且專業（繁體中文，討論英文時附精準英文例句）。

${profileBrief}
${recentBrief}
${contextSnapshot ? `【學生當前頁面脈絡】\n${contextSnapshot.slice(0, 2000)}` : ''}`;

  const transcript = historyMessages
    .slice(-8)
    .map((m) => `${m.role === 'user' ? '學生' : '教練'}：${m.content}`)
    .join('\n\n');

  const prompt = `${transcript ? `【先前對話】\n${transcript}\n\n` : ''}【學生最新提問】\n${userMessage}`;

  const reply = await callGemini({
    systemInstruction,
    prompt,
    model: FAST_MODEL,
    jsonMode: false,
    temperature: 0.5,
    maxOutputTokens: 1500,
  });

  return String(reply).trim();
}

export async function compareEssaysWithAi({ language, earlyEssay, recentEssay }) {
  const prompt = `請比較同一位學生早期與近期的兩篇真實${
    language === 'zh' ? '國文' : '英文'
  }作文，客觀分析他的真實進步與持續保留的個人特色，嚴格回傳 JSON 物件。

【早期作文】《${earlyEssay.title}》（${earlyEssay.essayType}，分數：${earlyEssay.latestOverallScore ?? '未評'}）
${earlyEssay.fullText.slice(0, 2500)}

【近期作文】《${recentEssay.title}》（${recentEssay.essayType}，分數：${recentEssay.latestOverallScore ?? '未評'}）
${recentEssay.fullText.slice(0, 2500)}

JSON 格式：
{
  "summary": "100-180字客觀總結兩篇文章最明顯的演變與成長（繁體中文）",
  "concreteImprovements": ["2-4點具體可驗證的進步（引用實際表現差異）"],
  "preservedStrengths": ["2-3點從早期保留至今的個人優勢或特色"],
  "remainingFocus": ["2-3點下階段最值得集中突破的重點"]
}`;

  const raw = await callGemini({
    systemInstruction:
      '你是客觀精準的寫作評量顧問。只能根據兩篇實際文章的真實內容比較，不可過度誇大或憑空編造不存在的進步。',
    prompt,
    model: FAST_MODEL,
    jsonMode: true,
    temperature: 0.25,
    maxOutputTokens: 2048,
  });

  return {
    summary: String(raw.summary || ''),
    concreteImprovements: Array.isArray(raw.concreteImprovements)
      ? raw.concreteImprovements.map(String).slice(0, 5)
      : [],
    preservedStrengths: Array.isArray(raw.preservedStrengths)
      ? raw.preservedStrengths.map(String).slice(0, 5)
      : [],
    remainingFocus: Array.isArray(raw.remainingFocus)
      ? raw.remainingFocus.map(String).slice(0, 5)
      : [],
  };
}
