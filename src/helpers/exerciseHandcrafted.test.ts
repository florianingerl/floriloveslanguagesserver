import assert from "assert";
import {
  AI_CREATION_GAP_MS,
  markHandcraftedByCreatedAt,
} from "./exerciseHandcrafted";

const ergebnis = markHandcraftedByCreatedAt([
  { _id: "a", createdAt: new Date("2026-01-01T00:00:00.000Z") },
  { _id: "b", createdAt: new Date("2026-01-01T00:00:03.000Z") },
  { _id: "c", createdAt: new Date("2026-01-01T00:00:06.000Z") },
  { _id: "d", createdAt: new Date("2026-01-01T00:00:30.000Z") },
]);
assert.deepStrictEqual(
  ergebnis.map(({ _id, handcrafted }) => ({ _id, handcrafted })),
  [
    { _id: "a", handcrafted: false },
    { _id: "b", handcrafted: false },
    { _id: "c", handcrafted: false },
    { _id: "d", handcrafted: true },
  ],
);

const grenze = markHandcraftedByCreatedAt([
  { _id: "a", createdAt: "2026-01-01T00:00:00.000Z" },
  { _id: "b", createdAt: "2026-01-01T00:00:05.000Z" },
  { _id: "c", createdAt: "2026-01-01T00:00:10.000Z" },
]);
assert.deepStrictEqual(
  grenze.map(({ handcrafted }) => handcrafted),
  [false, false, false],
);

const einzelne = markHandcraftedByCreatedAt([
  { _id: "a", createdAt: 1000 },
  { _id: "b", createdAt: 20000 },
  { _id: "c" },
  { _id: "d", createdAt: "ungueltig" },
]);
assert.deepStrictEqual(
  einzelne.map(({ handcrafted }) => handcrafted),
  [true, true, true, true],
);

assert.strictEqual(AI_CREATION_GAP_MS, 5000);
console.log("exercise handcrafted tests passed");
process.exit(0);
