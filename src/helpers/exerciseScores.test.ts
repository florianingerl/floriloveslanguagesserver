import assert from "assert";
import {
  MAX_EXERCISE_SCORE_IDS,
  pruefeExerciseScoreIds,
} from "./exerciseScores";

const ID_1 = "507f1f77bcf86cd799439011";
const ID_2 = "507f191e810c19729de860ea";

const leer = pruefeExerciseScoreIds(undefined);
assert.deepStrictEqual(leer.ok && leer.ids, []);

const getrennt = pruefeExerciseScoreIds(`${ID_1}, ${ID_2}`);
assert.strictEqual(getrennt.ok, true);
assert.deepStrictEqual(
  getrennt.ok && getrennt.ids.map(String),
  [ID_1, ID_2]
);

const array = pruefeExerciseScoreIds([ID_2, [ID_1, ID_2]]);
assert.strictEqual(array.ok, true);
assert.deepStrictEqual(array.ok && array.ids.map(String), [ID_2, ID_1]);

assert.strictEqual(pruefeExerciseScoreIds("abc").ok, false);
assert.strictEqual(pruefeExerciseScoreIds([ID_1, "abc"]).ok, false);
assert.strictEqual(pruefeExerciseScoreIds(42).ok, true);

const zuViele: string[] = [];
for (let i = 0; i <= MAX_EXERCISE_SCORE_IDS; i++) {
  zuViele.push((i + 1).toString(16).padStart(24, "0"));
}
assert.strictEqual(pruefeExerciseScoreIds(zuViele).ok, false);

console.log("exercise scores tests passed");
process.exit(0);
