import { umgebung } from "./env";

const url =
  umgebung("MONGODB_URL") ||
  "mongodb+srv://flori2:ABC@cluster0.p9bpe.mongodb.net/";

export const dbConfig = {
  HOST: "localhost",
  PORT: "", // Not needed for MongoDB Atlas
  USER: "",
  PASSWORD: "",
  DB: "nekaGit",
  //URL: "mongodb+srv://flori:ABC@cluster0.p9bpe.mongodb.net/",
  //URL: process.env.MONGODB_URL ?? "mongodb://127.0.0.1:27017/test",
  URL: url || "mongodb+srv://flori2:ABC@cluster0.p9bpe.mongodb.net/",
  //URL: "mongodb+srv://njoco:OZCYn16yxbOtjQ2x@cluster0.dkvowsi.mongodb.net/", // Include the DB name in the URL
  JWT_SECRET: umgebung("JWT_SECRET", "applepen"),
  CORS: "*", // Allow all origins
};

export default dbConfig;
