import type { EssayPrompt } from '../types';

export const BUILTIN_PROMPTS: EssayPrompt[] = [
  // === 國文初始測驗題 ===
  {
    id: 'diag_zh_01',
    language: 'zh',
    source: 'past_exam',
    essayType: '情意題',
    examYear: '初始寫作診斷題',
    title: '一件讓我重新看待自己的小事',
    promptText:
      '成長過程中，真正改變我們的往往不是驚天動地的大事，而是一個不起眼的片刻或微小的選擇。請以「一件讓我重新看待自己的小事」為題，寫一篇完整的文章，具體敘述事件經過、當時的心境轉折，以及這件事帶給你的反思與體悟。',
    wordCountTarget: '建議 500–800 字（學測情意題規模）',
    rubricType: 'gsat',
    isDiagnostic: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  // === 國文歷屆與多元題型 ===
  {
    id: 'gsat_zh_113_affective',
    language: 'zh',
    source: 'past_exam',
    essayType: '情意題',
    examYear: '113 學測國寫（情意題）',
    title: '縫隙的聯想',
    promptText:
      '樹縫之間透出微光，老牆裂縫中長出蕨草，緊湊行程裡也偶有喘息的空檔。生活中無處不見「縫隙」，它既可能是缺口與阻隔，也可能是轉機、留白與滋養。請以「縫隙的聯想」為題，結合自身經驗或觀察，書寫你的感受、思考與體悟。',
    readingMaterial:
      '甲文摘意：植物在石縫間雖受限於狹窄空間，卻因少了強風侵擾而能扎根。乙文摘意：都市人在密不透風的日程裡，若沒有片刻的留白與縫隙，心靈便難以聽見真實的聲音。',
    wordCountTarget: '建議 600–900 字',
    rubricType: 'gsat',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'gsat_zh_112_affective',
    language: 'zh',
    source: 'past_exam',
    essayType: '情意題',
    examYear: '112 學測國寫（情意題）',
    title: '花草樹木的氣味記憶',
    promptText:
      '氣味常能瞬間喚醒深藏在時間裡的記憶。可能是雨後青草的微澀、巷口玉蘭的清香，或校園鳳凰木下的夏風。請以「花草樹木的氣味記憶」為題，書寫一段與植物氣味相連的生命記憶，以及其中承載的情感與意義。',
    wordCountTarget: '建議 600–900 字',
    rubricType: 'gsat',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'gsat_zh_113_intellectual',
    language: 'zh',
    source: 'past_exam',
    essayType: '知性題',
    examYear: '113 學測國寫（知性題）',
    title: '標籤現象的利與弊',
    promptText:
      '現代社會習慣以各種「標籤」（如星座、MBTI、世代名稱、成績等第）快速辨識他人與定位自己。請先說明人們依賴標籤的心理與社會原因，再就「標籤有助於自我探索」或「標籤容易限制人的可能」提出你的明確立場與深入論證。',
    readingMaterial:
      '心理學研究指出，分類與貼標籤能降低大腦處理複雜資訊的認知負荷，也能幫助青少年在群體中快速找到歸屬感；但若過度將標籤等同於個人本質，便可能產生刻板印象與自我設限。',
    wordCountTarget: '建議 500–800 字',
    rubricType: 'gsat',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'gsat_zh_111_intellectual',
    language: 'zh',
    source: 'past_exam',
    essayType: '材料作文',
    examYear: '111 學測國寫參考（材料題）',
    title: '當效率成為唯一標準',
    promptText:
      '閱讀以下材料後，請以「慢下來的價值」或自訂切題標題撰文，論述在追求高效率的數位時代裡，人們為何仍需要保留「慢」的空間，並結合具體觀察或閱讀經驗加以闡發。',
    readingMaterial:
      '許多人習慣以兩倍速觀看影片、用摘要取代完整閱讀，連旅行也以打卡景點數量衡量收穫。然而，真正的理解、同理與創造力，往往無法透過加速與壓縮而獲得。',
    wordCountTarget: '建議 600–850 字',
    rubricType: 'gsat',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'general_zh_reading_01',
    language: 'zh',
    source: 'past_exam',
    essayType: '閱讀寫作',
    examYear: '閱讀延伸寫作',
    title: '在演算法時代保持獨立思考',
    promptText:
      '社群平台與推薦演算法讓我們看見越來越多符合既有偏好的訊息，卻也在無形中縮小了視野。請結合閱讀與日常上網經驗，談談高中生應如何察覺資訊同溫層，並培養獨立思辨的能力。',
    wordCountTarget: '建議 600–850 字',
    rubricType: 'general',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'general_zh_narrative_01',
    language: 'zh',
    source: 'past_exam',
    essayType: '敘事與議論',
    examYear: '敘議結合專題',
    title: '輸掉比賽之後',
    promptText:
      '世人常歌頌勝利，但挫折與失敗往往才是塑造人格深度的起點。請從一次真實的失落或失敗經驗寫起，進而議論「如何面對不完美的結果」，使敘事與說理自然融合。',
    wordCountTarget: '建議 600–850 字',
    rubricType: 'gsat',
    createdAt: '2026-01-01T00:00:00.000Z',
  },

  // === 英文初始測驗題 ===
  {
    id: 'diag_en_01',
    language: 'en',
    source: 'past_exam',
    essayType: '主題寫作',
    examYear: 'Initial Diagnostic Prompt',
    title: 'A Habit That Changed My Daily Life',
    promptText:
      'Write a two-paragraph essay (at least 120 words). In the first paragraph, describe one daily habit you developed or changed in the past year and explain why you decided to make this change. In the second paragraph, explain how this habit has affected your study, mood, or relationships, with specific examples.',
    wordCountTarget: '120–220 words (2 paragraphs)',
    rubricType: 'gsat',
    isDiagnostic: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  // === 英文歷屆與多元題型 ===
  {
    id: 'gsat_en_113_picture',
    language: 'en',
    source: 'past_exam',
    essayType: '圖片寫作',
    examYear: '113 學測英文作文（情境圖表）',
    title: 'Facing Stress and Finding Balance as a Teenager',
    promptText:
      'Prompt: High school students often face multiple sources of stress, including academic exams, peer pressure, and expectations from family. Look at the three-panel scenario described below and write a two-paragraph essay (at least 120 words). In the first paragraph, describe the problem shown in the scenario and explain which stress factor affects teenagers most. In the second paragraph, share how you personally handle such pressure and what advice you would give to peers.',
    imageDescription:
      '[圖一] 一位高中生坐在書桌前，面前堆滿考卷與參考書，時鐘顯示深夜十一點半，神情疲憊。\n[圖二] 同一位學生滑著手機，看見同學在社群媒體分享競賽得獎與亮眼成績，眉頭緊鎖。\n[圖三] 隔天傍晚，學生與朋友在操場慢跑並聊天大笑，神情明顯放鬆許多。',
    wordCountTarget: '120–220 words (2 paragraphs)',
    rubricType: 'gsat',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'gsat_en_112_topic',
    language: 'en',
    source: 'past_exam',
    essayType: '個人經驗',
    examYear: '112 學測英文參考（個人經驗）',
    title: 'The Power of an Unexpected Act of Kindness',
    promptText:
      'Write an essay of at least 120 words in two paragraphs. In the first paragraph, narrate a real experience in which you received or offered an unexpected act of kindness. In the second paragraph, explain how that experience shaped the way you treat others today.',
    wordCountTarget: '120–220 words',
    rubricType: 'gsat',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'gsat_en_111_argument',
    language: 'en',
    source: 'past_exam',
    essayType: '議論文',
    examYear: '111 學測英文延伸（議論文）',
    title: 'Should AI Tools Be Allowed in High School Writing Classes?',
    promptText:
      'With generative AI becoming widely accessible, educators debate whether high school students should be allowed to use AI tools when learning to write. Write an argumentative essay (150–250 words). Clearly state your position in the first paragraph with two supporting reasons, and in the second paragraph address a possible counterargument and propose practical guidelines for responsible use.',
    wordCountTarget: '150–250 words',
    rubricType: 'gsat',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'gsat_en_letter_01',
    language: 'en',
    source: 'past_exam',
    essayType: '書信與其他文體',
    examYear: '應用書信練習',
    title: 'A Letter to an Exchange Student Visiting Taiwan',
    promptText:
      'Your school will welcome an exchange student named Alex next semester, and you have been chosen as their student buddy. Write a friendly yet informative letter (140–220 words) introducing your school life in Taiwan, recommending one local cultural experience or food, and offering practical tips to help Alex adjust smoothly.',
    wordCountTarget: '140–220 words',
    rubricType: 'general',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

export const CHINESE_ESSAY_TYPES = [
  '情意題',
  '知性題',
  '材料作文',
  '閱讀寫作',
  '敘事與議論',
] as const;

export const ENGLISH_ESSAY_TYPES = [
  '主題寫作',
  '圖片寫作',
  '個人經驗',
  '議論文',
  '書信與其他文體',
] as const;

export const PARAGRAPH_ROLES_ZH = [
  '破題 / 引言',
  '核心敘事 / 案例',
  '深入論述 / 轉折',
  '反思昇華 / 結尾',
  '補充段落',
];

export const PARAGRAPH_ROLES_EN = [
  'Introduction / Hook & Thesis',
  'Body Paragraph 1',
  'Body Paragraph 2',
  'Counterargument / Reflection',
  'Conclusion',
];
