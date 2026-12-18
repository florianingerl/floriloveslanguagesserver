import { MongoClient, ObjectId } from "mongodb";
import dbConfig from "../src/config/db.config";
import { markHandcraftedByCreatedAt } from "../src/helpers/exerciseHandcrafted";

interface ExerciseRow {
  _id: ObjectId;
  createdAt?: Date | string | number;
}

async function main(): Promise<void> {
  const anwenden = process.argv.includes("--apply");
  const client = new MongoClient(dbConfig.URL);
  await client.connect();
  try {
    const exercises = client.db().collection("exercises");
    const daten = (await exercises
      .find({}, { projection: { _id: 1, createdAt: 1 } })
      .toArray()) as ExerciseRow[];
    const entscheidungen = markHandcraftedByCreatedAt(daten);
    const aiAnzahl = entscheidungen.filter(({ handcrafted }) => !handcrafted).length;
    console.log(
      `${entscheidungen.length} Aufgaben geprueft: ${aiAnzahl} AI-generiert, ${entscheidungen.length - aiAnzahl} handgemacht.`,
    );

    if (!anwenden) {
      console.log("Dry run. Mit --apply werden die Werte gespeichert.");
      return;
    }
    if (entscheidungen.length === 0) return;

    const ergebnis = await exercises.bulkWrite(
      entscheidungen.map(({ _id, handcrafted }) => ({
        updateOne: {
          filter: { _id },
          update: { $set: { handcrafted } },
        },
      })),
    );
    console.log(`${ergebnis.modifiedCount} Aufgaben aktualisiert.`);
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error("Migration fehlgeschlagen:", error?.message ?? error);
  process.exit(1);
});
