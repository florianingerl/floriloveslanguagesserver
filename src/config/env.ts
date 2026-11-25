import dotenv from "dotenv";

const envFile = process.env.NODE_ENV === "production" ? ".env.production" : ".env";
dotenv.config({ path: envFile });
dotenv.config();

export function umgebung(name: string, standard = ""): string {
  return (process.env[name] ?? standard).trim();
}
