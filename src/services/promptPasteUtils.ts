// Robust JSON extraction and prompt-copy helpers for zero-API-key AI workflows.

export function extractJsonFromPaste(rawText: string): unknown {
  if (!rawText || typeof rawText !== 'string') {
    throw new Error('請先貼上 AI 回傳的內容。');
  }
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('貼上內容不可為空。');
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    // Try fenced code block ```json ... ``` or ``` ... ```
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) {
      try {
        return JSON.parse(fenced[1].trim());
      } catch {
        // continue
      }
    }
    // Try first {...} object
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
      } catch {
        // continue
      }
    }
    // Try first [...] array
    const firstBracket = trimmed.indexOf('[');
    const lastBracket = trimmed.lastIndexOf(']');
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      try {
        return JSON.parse(trimmed.slice(firstBracket, lastBracket + 1));
      } catch {
        // continue
      }
    }
    throw new Error(
      '無法從貼上內容解析出有效的 JSON 格式，請確認已完整複製 AI 回傳的 JSON 區塊。'
    );
  }
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
