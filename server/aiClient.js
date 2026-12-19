// Backend-only Gemini AI client with structured JSON parsing, retry, and per-user rate limiting.

const GRADING_MODEL = process.env.GEMINI_GRADING_MODEL || 'gemini-2.5-pro';
const FAST_MODEL = process.env.GEMINI_FAST_MODEL || 'gemini-2.5-flash';

const rateMap = new Map();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 20;

export function getAiConfigStatus() {
  return {
    aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    gradingModel: GRADING_MODEL,
    fastModel: FAST_MODEL,
  };
}

export function checkRateLimit(uid) {
  const now = Date.now();
  const timestamps = (rateMap.get(uid) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (timestamps.length >= RATE_MAX) {
    rateMap.set(uid, timestamps);
    return false;
  }
  timestamps.push(now);
  rateMap.set(uid, timestamps);
  return true;
}

export function extractJsonFromText(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    throw new Error('AI 回傳內容為空');
  }
  const trimmed = rawText.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) {
      return JSON.parse(fenced[1].trim());
    }
    const objMatch = trimmed.match(/\{[\s\S]*\}/);
    if (objMatch) {
      return JSON.parse(objMatch[0]);
    }
    const arrMatch = trimmed.match(/\[[\s\S]*\]/);
    if (arrMatch) {
      return JSON.parse(arrMatch[0]);
    }
    throw new Error('AI 回傳格式無法解析為 JSON');
  }
}

export async function callGemini({
  systemInstruction,
  prompt,
  model = FAST_MODEL,
  jsonMode = true,
  temperature = 0.3,
  maxOutputTokens = 8192,
  retries = 2,
}) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error(
      '後端尚未設定 GEMINI_API_KEY，無法執行真實 AI 分析。請管理員在伺服器環境變數設定金鑰。'
    );
    err.code = 'AI_NOT_CONFIGURED';
    err.status = 503;
    throw err;
  }

  let lastErr = null;
  const modelsToTry =
    model === GRADING_MODEL && GRADING_MODEL !== FAST_MODEL
      ? [GRADING_MODEL, FAST_MODEL]
      : [model];

  for (const activeModel of modelsToTry) {
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const body = {
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature,
            maxOutputTokens,
            ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
          },
        };
        if (systemInstruction) {
          body.systemInstruction = {
            parts: [{ text: systemInstruction }],
          };
        }

        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            activeModel
          )}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }
        );

        if (res.status === 429 || res.status >= 500) {
          lastErr = new Error(`AI 上游暫時繁忙 (${res.status})`);
          if (attempt < retries) {
            await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
            continue;
          }
          break;
        }

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          console.error(`Gemini API error (${activeModel}, ${res.status}):`, errText.slice(0, 400));
          lastErr = new Error(`AI 服務請求失敗 (${res.status})`);
          break;
        }

        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || '')
          .join('')
          .trim();

        if (!text) {
          lastErr = new Error('AI 沒有回傳有效內容');
          continue;
        }

        return jsonMode ? extractJsonFromText(text) : text;
      } catch (err) {
        lastErr = err;
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
        }
      }
    }
  }

  const finalErr = lastErr || new Error('AI 服務暫時無法回應');
  finalErr.status = finalErr.status || 502;
  throw finalErr;
}

export { GRADING_MODEL, FAST_MODEL };
