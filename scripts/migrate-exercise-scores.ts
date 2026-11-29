import { MongoClient } from "mongodb";
import dbConfig from "../src/config/db.config";

async function main(): Promise<void> {
  const client = new MongoClient(dbConfig.URL);
  await client.connect();
  try {
    const exercises = client.db().collection("exercises");
    const tried = await exercises.updateMany(
      { tried: { $exists: false } },
      { $set: { tried: 0 } }
    );
    const correctlySolved = await exercises.updateMany(
      { correctlySolved: { $exists: false } },
      { $set: { correctlySolved: 0 } }
    );
    console.log(
      `${tried.modifiedCount} Aufgaben mit tried=0, ${correctlySolved.modifiedCount} Aufgaben mit correctlySolved=0 aktualisiert.`
    );
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error("Migration fehlgeschlagen:", error?.message ?? error);
  process.exit(1);
});
