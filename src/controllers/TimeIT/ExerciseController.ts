import { Response } from "express";
import { Types } from "mongoose";
import { Exercise, ExerciseScore, IExercise, Quiz } from "../../models/LanguageLearningModel";
import { AuthenticatedRequest } from "./AuthController";
import {
  besitzer as besitzerVon,
  besitzerId,
  besitzPruefenMitAdmin,
} from "../../helpers/ownership";
import { runProgrammingExercise } from "../../helpers/programmingRunner";
import { validateCorrectOrderSentences } from "../../helpers/correctOrderValidation";
import {
  exerciseScoreResponse,
  ExerciseScoreResponse,
  pruefeScoreEingabe,
} from "../../helpers/exerciseScore";
import { pruefeExerciseScoreIds } from "../../helpers/exerciseScores";

// Eine quiz-Angabe kann eine 24-stellige Mongo-Id sein (neu) oder das Fach
// eines Website-Quizzes (alt, z.B. "deutsch"). Aus dem Fach wird die Id des
// passenden Quiz-Dokuments gesucht, damit auch alte Aufrufe weiter funktionieren.
async function quizIdAus(wert: unknown): Promise<Types.ObjectId> {
  if (typeof wert === "string" && /^[0-9a-fA-F]{24}$/.test(wert)) {
    return new Types.ObjectId(wert);
  }
  const name = String(wert ?? "");
  const quiz =
    (await Quiz.findOne({ website: "web", subject: name })) ??
    (await Quiz.findOne({ subject: name }));
  if (!quiz?._id) throw new Error(`Unknown quiz "${wert}"`);
  return new Types.ObjectId(String(quiz._id));
}

type PrepareResult =
  | { ok: true; daten: Record<string, unknown> }
  | { ok: false; message: string };

function istExerciseId(wert: unknown): wert is string {
  return typeof wert === "string" && /^[0-9a-fA-F]{24}$/.test(wert);
}

function istDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

function ohneScoreZaehler(
  daten: Record<string, unknown>
): Record<string, unknown> {
  const bereinigt = { ...daten };
  delete bereinigt.tried;
  delete bereinigt.correctlySolved;
  return bereinigt;
}

function scoreInkrement(correct: boolean): {
  tried: number;
  correctlySolved?: number;
} {
  return correct ? { tried: 1, correctlySolved: 1 } : { tried: 1 };
}

function correctOrderBeimAnlegen(
  daten: Record<string, unknown>,
): PrepareResult {
  const vorbereitet = { ...daten };
  if (vorbereitet.type !== "correctOrder") {
    delete vorbereitet.correctOrderSentences;
    return { ok: true, daten: vorbereitet };
  }
  const validierung = validateCorrectOrderSentences(
    vorbereitet.correctOrderSentences,
  );
  if (!validierung.ok) return validierung;
  vorbereitet.correctOrderSentences = validierung.value;
  return { ok: true, daten: vorbereitet };
}

function correctOrderBeimAendern(
  daten: Record<string, unknown>,
  vorhanden: IExercise,
): PrepareResult {
  const vorbereitet = { ...daten };
  const effektiverTyp = vorbereitet.type ?? vorhanden.type;
  if (effektiverTyp === "correctOrder") {
    const roh =
      vorbereitet.correctOrderSentences !== undefined
        ? vorbereitet.correctOrderSentences
        : vorhanden.correctOrderSentences;
    const validierung = validateCorrectOrderSentences(roh);
    if (!validierung.ok) return validierung;
    vorbereitet.correctOrderSentences = validierung.value;
    return { ok: true, daten: vorbereitet };
  }
  if (vorhanden.type === "correctOrder" || "correctOrderSentences" in vorbereitet) {
    delete vorbereitet.correctOrderSentences;
    vorbereitet.$unset = {
      ...((vorbereitet.$unset as Record<string, unknown>) ?? {}),
      correctOrderSentences: "",
    };
  }
  return { ok: true, daten: vorbereitet };
}

function translationBeimAnlegen(
  daten: Record<string, unknown>,
): PrepareResult {
  const vorbereitet = { ...daten };
  if (vorbereitet.type !== "translation") {
    delete vorbereitet.translation;
    return { ok: true, daten: vorbereitet };
  }
  const roh = vorbereitet.translation;
  if (typeof roh !== "object" || roh === null || Array.isArray(roh)) {
    return { ok: false, message: "A translation exercise needs a sentence and a translation." };
  }
  const sentence = (roh as { sentence?: unknown }).sentence;
  const translation = (roh as { translation?: unknown }).translation;
  if (
    typeof sentence !== "string" ||
    !sentence.trim() ||
    typeof translation !== "string" ||
    !translation.trim()
  ) {
    return { ok: false, message: "A translation exercise needs a sentence and a translation." };
  }
  vorbereitet.translation = { sentence: sentence.trim(), translation: translation.trim() };
  return { ok: true, daten: vorbereitet };
}

function translationBeimAendern(
  daten: Record<string, unknown>,
  vorhanden: IExercise,
): PrepareResult {
  const vorbereitet = { ...daten };
  const effektiverTyp = vorbereitet.type ?? vorhanden.type;
  if (effektiverTyp === "translation") {
    const roh =
      vorbereitet.translation !== undefined ? vorbereitet.translation : vorhanden.translation;
    if (typeof roh !== "object" || roh === null || Array.isArray(roh)) {
      return { ok: false, message: "A translation exercise needs a sentence and a translation." };
    }
    const sentence = (roh as { sentence?: unknown }).sentence;
    const translation = (roh as { translation?: unknown }).translation;
    if (
      typeof sentence !== "string" ||
      !sentence.trim() ||
      typeof translation !== "string" ||
      !translation.trim()
    ) {
      return { ok: false, message: "A translation exercise needs a sentence and a translation." };
    }
    vorbereitet.translation = { sentence: sentence.trim(), translation: translation.trim() };
    return { ok: true, daten: vorbereitet };
  }
  if (vorhanden.type === "translation" || "translation" in vorbereitet) {
    delete vorbereitet.translation;
    vorbereitet.$unset = {
      ...((vorbereitet.$unset as Record<string, unknown>) ?? {}),
      translation: "",
    };
  }
  return { ok: true, daten: vorbereitet };
}

// controllers/userController.js
export const createExercise = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    let vorbereitet = correctOrderBeimAnlegen(
      ohneScoreZaehler({ ...(req.body as Record<string, unknown>) })
    );
    if (!vorbereitet.ok) {
      res.status(400).json({ message: vorbereitet.message });
      return;
    }
    vorbereitet = translationBeimAnlegen(vorbereitet.daten);
    if (!vorbereitet.ok) {
      res.status(400).json({ message: vorbereitet.message });
      return;
    }
    const daten = vorbereitet.daten;
    const quizId = await quizIdAus(daten.quiz);
    const quiz = await Quiz.findById(quizId);
    const exercise = await Exercise.create({
      ...daten,
      handcrafted: true,
      quiz: quizId,
      subject: daten.subject ?? quiz?.subject,
      // Der Besitzer kommt immer aus dem Token, nie aus dem Request-Body.
      user: besitzerId(req),
    });
    // Die Schule wird als Objekt zurueckgeliefert, damit das Frontend
    // gleich den Namen anzeigen kann.
    await exercise.populate("school");
    res.status(201).json(exercise);
  } catch (error) {
    if (error instanceof Error) {
      res.status(400).json({ message: error.message });
    } else {
      res.status(400).json({ message: "An unknown error occurred" });
    }
  }
};

export const getAllExercises = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const filter: Record<string, unknown> = {};
    const quiz = req.query.quiz;
    const subject = req.query.subject;
    if (typeof subject === "string" && subject) {
      // Alle Aufgaben eines Faches (Sprache oder Fach).
      filter.subject = subject;
    } else if (typeof quiz === "string" && quiz) {
      if (/^[0-9a-fA-F]{24}$/.test(quiz)) {
        filter.quiz = new Types.ObjectId(quiz);
      } else {
        const gefunden =
          (await Quiz.findOne({ website: "web", subject: quiz })) ??
          (await Quiz.findOne({ subject: quiz }));
        // Ohne Quiz-Dokument (noch nicht migriert) nach dem Fach suchen.
        if (!gefunden?._id) filter.subject = quiz;
        else filter.quiz = gefunden._id;
      }
    }
    const exercises = await Exercise.find(filter).populate("school");
    res.json(exercises);
  } catch (error) {
    if (error instanceof Error) {
      res.status(400).json({ message: error.message });
    } else {
      res.status(400).json({ message: "An unknown error occurred" });
    }
  }
};

export const getExerciseById = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const exercise = await Exercise.findById(req.params.id).populate("school");
    if (!exercise) {
      res.status(404).json({ message: "Exercise not found" });
      return;
    }
    res.json(exercise);
  } catch (error) {
    if (error instanceof Error) {
      res.status(400).json({ message: error.message });
    } else {
      res.status(400).json({ message: "An unknown error occurred" });
    }
  }
};

export const getExerciseScore = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const id = req.params.id;
    if (!istExerciseId(id)) {
      res.status(400).json({ message: "Invalid exercise id" });
      return;
    }
    const objectId = new Types.ObjectId(id);
    const exercise = await Exercise.findById(objectId)
      .select("tried correctlySolved")
      .lean();
    if (!exercise) {
      res.status(404).json({ message: "Exercise not found" });
      return;
    }

    let userTried = 0;
    let userCorrectlySolved = 0;
    const userId = req.user?.id;
    if (userId && istExerciseId(userId)) {
      const score = await ExerciseScore.findOne({
        user: new Types.ObjectId(userId),
        exercise: objectId,
      })
        .select("tried correctlySolved")
        .lean();
      if (score) {
        userTried = score.tried ?? 0;
        userCorrectlySolved = score.correctlySolved ?? 0;
      }
    }

    res.json(
      exerciseScoreResponse(
        exercise.tried,
        exercise.correctlySolved,
        userTried,
        userCorrectlySolved
      )
    );
  } catch (error) {
    if (error instanceof Error) {
      res.status(400).json({ message: error.message });
    } else {
      res.status(400).json({ message: "An unknown error occurred" });
    }
  }
};

interface GlobalScoreRow {
  _id?: Types.ObjectId | string;
  tried?: number;
  correctlySolved?: number;
}

interface UserScoreRow {
  exercise?: Types.ObjectId | string;
  tried?: number;
  correctlySolved?: number;
}

export const getExerciseScores = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const ergebnis = pruefeExerciseScoreIds(req.query.ids);
    if (!ergebnis.ok) {
      res.status(400).json({ message: ergebnis.message });
      return;
    }
    if (ergebnis.ids.length === 0) {
      res.json({});
      return;
    }

    const exercises = await Exercise.find({ _id: { $in: ergebnis.ids } })
      .select("tried correctlySolved")
      .lean() as GlobalScoreRow[];
    const userId = req.user?.id;
    const userObjectId =
      userId && Types.ObjectId.isValid(userId)
        ? new Types.ObjectId(userId)
        : null;
    const userScores = userObjectId
      ? await ExerciseScore.find({
          user: userObjectId,
          exercise: { $in: ergebnis.ids },
        })
          .select("exercise tried correctlySolved")
          .lean() as UserScoreRow[]
      : [];

    const globalNachId = new Map<string, GlobalScoreRow>();
    for (const exercise of exercises) {
      if (exercise._id) globalNachId.set(String(exercise._id), exercise);
    }
    const benutzerNachId = new Map<string, UserScoreRow>();
    for (const score of userScores) {
      if (score.exercise) benutzerNachId.set(String(score.exercise), score);
    }

    const antwort: Record<string, ExerciseScoreResponse> = {};
    for (const id of ergebnis.ids) {
      const schluessel = String(id);
      const exercise = globalNachId.get(schluessel);
      if (!exercise) continue;
      const score = benutzerNachId.get(schluessel);
      antwort[schluessel] = exerciseScoreResponse(
        exercise.tried,
        exercise.correctlySolved,
        score?.tried,
        score?.correctlySolved
      );
    }
    res.json(antwort);
  } catch (error) {
    if (error instanceof Error) {
      res.status(400).json({ message: error.message });
    } else {
      res.status(400).json({ message: "An unknown error occurred" });
    }
  }
};

export const recordExerciseScore = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const id = req.params.id;
    if (!istExerciseId(id)) {
      res.status(400).json({ message: "Invalid exercise id" });
      return;
    }
    const eingabe = pruefeScoreEingabe(req.body);
    if (!eingabe.ok) {
      res.status(400).json({ message: eingabe.message });
      return;
    }

    const objectId = new Types.ObjectId(id);
    const inkrement = scoreInkrement(eingabe.value);
    const exercise = await Exercise.findOneAndUpdate(
      { _id: objectId },
      { $inc: inkrement },
      { new: true }
    )
      .select("tried correctlySolved")
      .lean();
    if (!exercise) {
      res.status(404).json({ message: "Exercise not found" });
      return;
    }

    let userTried = 0;
    let userCorrectlySolved = 0;
    const userId = req.user?.id;
    if (userId && istExerciseId(userId)) {
      const userObjectId = new Types.ObjectId(userId);
      const filter = { user: userObjectId, exercise: objectId };
      let score: { tried?: number; correctlySolved?: number } | null = null;
      try {
        score = await ExerciseScore.findOneAndUpdate(
          filter,
          { $setOnInsert: filter, $inc: inkrement },
          { new: true, upsert: true }
        )
          .select("tried correctlySolved")
          .lean();
      } catch (error) {
        if (!istDuplicateKeyError(error)) throw error;
        score = await ExerciseScore.findOneAndUpdate(
          filter,
          { $inc: inkrement },
          { new: true }
        )
          .select("tried correctlySolved")
          .lean();
      }
      if (score) {
        userTried = score.tried ?? 0;
        userCorrectlySolved = score.correctlySolved ?? 0;
      }
    }

    res.json(
      exerciseScoreResponse(
        exercise.tried,
        exercise.correctlySolved,
        userTried,
        userCorrectlySolved
      )
    );
  } catch (error) {
    if (error instanceof Error) {
      res.status(400).json({ message: error.message });
    } else {
      res.status(400).json({ message: "An unknown error occurred" });
    }
  }
};

export const updateExercise = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const vorhanden = await Exercise.findById(req.params.id);
    if (!vorhanden) {
      res.status(404).json({ message: "Exercise not found" });
      return;
    }
    if (!(await besitzPruefenMitAdmin(req, res, vorhanden.user, "exercise"))) {
      return;
    }

    let vorbereitet = correctOrderBeimAendern(
      ohneScoreZaehler({ ...(req.body as Record<string, unknown>) }),
      vorhanden,
    );
    if (!vorbereitet.ok) {
      res.status(400).json({ message: vorbereitet.message });
      return;
    }
    vorbereitet = translationBeimAendern(vorbereitet.daten, vorhanden);
    if (!vorbereitet.ok) {
      res.status(400).json({ message: vorbereitet.message });
      return;
    }
    const daten = vorbereitet.daten;
    if (daten.quiz !== undefined) daten.quiz = await quizIdAus(daten.quiz);

    const exercise = await Exercise.findByIdAndUpdate(
      req.params.id,
      { ...daten, handcrafted: true, user: besitzerVon(req, vorhanden.user) },
      {
        new: true,
        runValidators: true,
      }
    );
    if (!exercise) {
      res.status(404).json({ message: "Exercise not found" });
      return;
    }
    await exercise.populate("school");
    res.json(exercise);
  } catch (error) {
    if (error instanceof Error) {
      res.status(400).json({ message: error.message });
    } else {
      res.status(400).json({ message: "An unknown error occurred" });
    }
  }
};

// Validates a programming exercise. The student sends the submitted code; the
// test cases and the expected function name come from the stored exercise.
export const validateProgrammingExercise = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const exercise = await Exercise.findById(req.params.id);
    if (!exercise) {
      res.status(404).json({ message: "Exercise not found" });
      return;
    }
    if (exercise.type !== "programming") {
      res.status(400).json({ message: "Exercise is not a programming exercise" });
      return;
    }

    const code = typeof req.body.code === "string" ? req.body.code : "";
    if (!code.trim()) {
      res.status(400).json({ message: "No code was submitted" });
      return;
    }
    if (code.length > 20000) {
      res.status(400).json({ message: "The submitted code is too long" });
      return;
    }
    if (!exercise.programminglanguage) {
      res.status(400).json({ message: "The exercise has no programming language" });
      return;
    }
    if (!exercise.function) {
      res.status(400).json({ message: "The exercise has no function solution" });
      return;
    }
    if (!exercise.testcases || !exercise.testcases.trim()) {
      res.status(400).json({ message: "The exercise has no test cases" });
      return;
    }
    if (exercise.testcases.length > 20000) {
      res.status(400).json({ message: "The test cases are too long" });
      return;
    }

    const result = await runProgrammingExercise({
      language: exercise.programminglanguage,
      code,
      solution: exercise.function,
      expression: exercise.testcases,
    });
    res.json(result);
  } catch (error) {
    if (error instanceof Error) {
      res.status(400).json({ message: error.message });
    } else {
      res.status(400).json({ message: "An unknown error occurred" });
    }
  }
};

export const deleteExercise = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const vorhanden = await Exercise.findById(req.params.id);
    if (!vorhanden) {
      res.status(404).json({ message: "Exercise not found" });
      return;
    }
    if (!(await besitzPruefenMitAdmin(req, res, vorhanden.user, "exercise"))) {
      return;
    }

    await ExerciseScore.deleteMany({
      exercise: new Types.ObjectId(String(vorhanden._id)),
    });
    await Exercise.findByIdAndDelete(req.params.id);
    res.json({ message: "Exercise deleted" });
  } catch (error) {
    if (error instanceof Error) {
      res.status(400).json({ message: error.message });
    } else {
      res.status(400).json({ message: "An unknown error occurred" });
    }
  }
};
