import { Types } from "mongoose";

export const MAX_EXERCISE_SCORE_IDS = 500;

export type ExerciseScoreIdResult =
  | { ok: true; ids: Types.ObjectId[] }
  | { ok: false; message: string };

function sammleIds(wert: unknown, ziel: string[]): void {
  if (typeof wert === "string") {
    for (const teil of wert.split(/[,\s]+/)) {
      if (teil) ziel.push(teil);
    }
    return;
  }
  if (Array.isArray(wert)) {
    for (const eintrag of wert) sammleIds(eintrag, ziel);
  }
}

export function pruefeExerciseScoreIds(wert: unknown): ExerciseScoreIdResult {
  const roheIds: string[] = [];
  sammleIds(wert, roheIds);

  const gesehene = new Set<string>();
  const ids: Types.ObjectId[] = [];
  for (const roheId of roheIds) {
    if (!/^[0-9a-fA-F]{24}$/.test(roheId)) {
      return { ok: false, message: "Every exercise id must be a 24-character Mongo id." };
    }
    const id = roheId.toLowerCase();
    if (gesehene.has(id)) continue;
    gesehene.add(id);
    ids.push(new Types.ObjectId(id));
    if (ids.length > MAX_EXERCISE_SCORE_IDS) {
      return {
        ok: false,
        message: `At most ${MAX_EXERCISE_SCORE_IDS} exercise ids are allowed.`,
      };
    }
  }

  return { ok: true, ids };
}
