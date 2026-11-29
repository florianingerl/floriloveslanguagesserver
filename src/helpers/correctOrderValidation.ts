export type CorrectOrderValidationResult =
  | { ok: true; value: string[] }
  | { ok: false; message: string };

export function validateCorrectOrderSentences(
  value: unknown,
): CorrectOrderValidationResult {
  if (!Array.isArray(value)) {
    return {
      ok: false,
      message: "A correct order exercise needs an array of sentences.",
    };
  }
  if (value.length < 2) {
    return {
      ok: false,
      message: "A correct order exercise needs at least two sentences.",
    };
  }
  const sentences: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") {
      return { ok: false, message: "Every sentence must be a string." };
    }
    const sentence = item.trim();
    if (!sentence) {
      return { ok: false, message: "Sentences must not be empty." };
    }
    sentences.push(sentence);
  }
  return { ok: true, value: sentences };
}
