import assert from "assert";
import { validateCorrectOrderSentences } from "./correctOrderValidation";

function gueltig(wert: unknown): string[] {
  const ergebnis = validateCorrectOrderSentences(wert);
  if (!ergebnis.ok) throw new Error(ergebnis.message);
  return ergebnis.value;
}

function ungueltig(wert: unknown): void {
  const ergebnis = validateCorrectOrderSentences(wert);
  assert.strictEqual(ergebnis.ok, false);
}

assert.deepStrictEqual(gueltig(["  Eins.  ", "Zwei!"]), ["Eins.", "Zwei!"]);
assert.deepStrictEqual(gueltig(["Gleich", "Gleich"]), ["Gleich", "Gleich"]);
assert.deepStrictEqual(gueltig(["¡Hola!", "Ça va ?"]), ["¡Hola!", "Ça va ?"]);

ungueltig(undefined);
ungueltig(null);
ungueltig("Eins");
ungueltig({ 0: "Eins", 1: "Zwei" });
ungueltig([]);
ungueltig(["Eins"]);
ungueltig(["Eins", 2]);
ungueltig(["Eins", "   "]);

process.exit(0);
