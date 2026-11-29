export type ScoreEingabeErgebnis =
  | { ok: true; value: boolean }
  | { ok: false; message: string };

export interface ExerciseScoreResponse {
  tried: number;
  correctlySolved: number;
  userTried: number;
  userCorrectlySolved: number;
}

export function pruefeScoreEingabe(wert: unknown): ScoreEingabeErgebnis {
  if (typeof wert !== "object" || wert === null || Array.isArray(wert)) {
    return { ok: false, message: "The score must be an object with a boolean 'correct'." };
  }
  const correct = (wert as { correct?: unknown }).correct;
  if (
    !Object.prototype.hasOwnProperty.call(wert, "correct") ||
    typeof correct !== "boolean"
  ) {
    return { ok: false, message: "The score must be an object with a boolean 'correct'." };
  }
  return { ok: true, value: correct };
}

function zaehler(wert: unknown): number {
  return typeof wert === "number" && Number.isFinite(wert) ? wert : 0;
}

export function exerciseScoreResponse(
  tried: unknown,
  correctlySolved: unknown,
  userTried: unknown = 0,
  userCorrectlySolved: unknown = 0
): ExerciseScoreResponse {
  return {
    tried: zaehler(tried),
    correctlySolved: zaehler(correctlySolved),
    userTried: zaehler(userTried),
    userCorrectlySolved: zaehler(userCorrectlySolved),
  };
}
