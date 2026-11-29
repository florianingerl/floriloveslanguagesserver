import assert from "assert";
import { exerciseScoreResponse, pruefeScoreEingabe } from "./exerciseScore";

function gueltig(wert: unknown): boolean {
  const ergebnis = pruefeScoreEingabe(wert);
  if (!ergebnis.ok) throw new Error(ergebnis.message);
  return ergebnis.value;
}

function ungueltig(wert: unknown): void {
  const ergebnis = pruefeScoreEingabe(wert);
  assert.strictEqual(ergebnis.ok, false);
}

assert.strictEqual(gueltig({ correct: true }), true);
assert.strictEqual(gueltig({ correct: false }), false);
assert.strictEqual(gueltig({ correct: true, extra: "ignored" }), true);

ungueltig(undefined);
ungueltig(null);
ungueltig(true);
ungueltig("correct");
ungueltig({});
ungueltig({ correct: undefined });
ungueltig({ correct: "true" });
ungueltig({ correct: 1 });
ungueltig([]);
ungueltig([{ correct: true }]);
ungueltig(Object.create({ correct: true }));

assert.deepStrictEqual(exerciseScoreResponse(3, 1), {
  tried: 3,
  correctlySolved: 1,
  userTried: 0,
  userCorrectlySolved: 0,
});
assert.deepStrictEqual(exerciseScoreResponse(undefined, null), {
  tried: 0,
  correctlySolved: 0,
  userTried: 0,
  userCorrectlySolved: 0,
});
assert.deepStrictEqual(exerciseScoreResponse(5, 2, 4, 1), {
  tried: 5,
  correctlySolved: 2,
  userTried: 4,
  userCorrectlySolved: 1,
});

console.log("exercise score tests passed");
process.exit(0);
