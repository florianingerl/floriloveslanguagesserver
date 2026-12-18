export const AI_CREATION_GAP_MS = 5000;

export interface ExerciseTimestamp {
  _id?: unknown;
  createdAt?: Date | string | number;
}

export type HandcraftedExercise<T extends ExerciseTimestamp> = T & {
  handcrafted: boolean;
};

interface SortierterEintrag<T extends ExerciseTimestamp> {
  exercise: T;
  index: number;
  zeit: number | null;
}

function zeitstempel(wert: Date | string | number | undefined): number | null {
  if (wert instanceof Date) {
    const ms = wert.getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  if (typeof wert === "number") {
    return Number.isFinite(wert) ? wert : null;
  }
  if (typeof wert === "string") {
    const ms = Date.parse(wert);
    return Number.isNaN(ms) ? null : ms;
  }
  return null;
}

export function markHandcraftedByCreatedAt<T extends ExerciseTimestamp>(
  exercises: T[],
): HandcraftedExercise<T>[] {
  const sortiert: SortierterEintrag<T>[] = exercises.map((exercise, index) => ({
    exercise,
    index,
    zeit: zeitstempel(exercise.createdAt),
  }));
  sortiert.sort((a, b) => {
    if (a.zeit === null && b.zeit === null) return a.index - b.index;
    if (a.zeit === null) return 1;
    if (b.zeit === null) return -1;
    return a.zeit - b.zeit || a.index - b.index;
  });

  const handcrafted = exercises.map(() => true);
  let start = 0;
  while (start < sortiert.length) {
    if (sortiert[start].zeit === null) {
      start += 1;
      continue;
    }
    let ende = start + 1;
    while (
      ende < sortiert.length &&
      sortiert[ende].zeit !== null &&
      sortiert[ende - 1].zeit !== null &&
      sortiert[ende].zeit! - sortiert[ende - 1].zeit! <= AI_CREATION_GAP_MS
    ) {
      ende += 1;
    }
    if (ende - start > 1) {
      for (let i = start; i < ende; i += 1) {
        handcrafted[sortiert[i].index] = false;
      }
    }
    start = ende;
  }

  return exercises.map((exercise, index) => ({
    ...exercise,
    handcrafted: handcrafted[index],
  }));
}
