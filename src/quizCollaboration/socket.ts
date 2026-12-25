import type { Server, Socket } from "socket.io";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import dbConfig from "../config/db.config";
import type { QuizSessionAction, QuizSessionParticipant, QuizSessionSnapshot, QuizTextState } from "./types";
import {
  applyActionToFields,
  applyTextOps,
  ensureTextState,
  freeColor,
  normId,
  normName,
  normalizeTextOps,
  publicParticipants,
} from "./sessionLogic";

interface Session {
  id: string;
  route: string;
  hostClientId: string;
  hostUserId: string | null;
  participants: QuizSessionParticipant[];
  fields: Record<string, unknown>;
  text: Record<string, QuizTextState>;
  seenActions: string[];
  createdAt: number;
  updatedAt: number;
}

type Ack = (res: {
  sessionId?: string;
  snapshot?: QuizSessionSnapshot;
  participants?: ReturnType<typeof publicParticipants>;
  hostClientId?: string;
  rev?: number;
  value?: string;
  error?: string;
}) => void;

const sessions = new Map<string, Session>();
let io: Server | null = null;

function newSessionId(): string {
  let id: string;
  do { id = crypto.randomBytes(5).toString("hex"); } while (sessions.has(id));
  return id;
}

function snapshotOf(session: Session): QuizSessionSnapshot {
  return { sessionId: session.id, route: session.route, hostClientId: session.hostClientId, participants: publicParticipants(session.participants), fields: session.fields, text: session.text };
}

function findSession(id: unknown): Session | undefined { return sessions.get(normId(id, 64)); }
function socketClientIds(socket: Socket): string[] { return (socket.data.quizClientIds as string[] | undefined) ?? []; }
function rememberSocket(socket: Socket, sessionId: string, clientId: string): void {
  const entries = socketClientIds(socket);
  const key = `${sessionId}|${clientId}`;
  if (!entries.includes(key)) entries.push(key);
  socket.data.quizClientIds = entries;
}
function forgetSocket(socket: Socket, sessionId: string, clientId: string): void {
  socket.data.quizClientIds = socketClientIds(socket).filter((e) => e !== `${sessionId}|${clientId}`);
}

function userIdFromToken(token: unknown): string | null {
  if (typeof token !== "string" || !token.trim()) return null;
  try {
    const decoded = jwt.verify(token, dbConfig.JWT_SECRET) as { id?: string };
    return typeof decoded.id === "string" ? decoded.id : null;
  } catch { return null; }
}

function upsertParticipant(session: Session, socket: Socket, clientId: string, name: string, wantsHost: boolean, userId: string | null): QuizSessionParticipant {
  let p = session.participants.find((x) => x.id === clientId);
  if (!p) {
    const canBeHost = wantsHost && !session.participants.some((x) => x.isHost) && !!userId;
    if (canBeHost) { session.hostClientId = clientId; session.hostUserId = userId; }
    p = { id: clientId, socketId: socket.id, name: normName(name, canBeHost ? "Host" : "Guest"), color: freeColor(session.participants), isHost: session.hostClientId === clientId, online: true };
    session.participants.push(p);
  } else {
    p.socketId = socket.id; p.online = true; p.name = normName(name, p.name);
    if (wantsHost && session.hostClientId === clientId && session.hostUserId && userId === session.hostUserId) p.isHost = true;
  }
  return p;
}

function broadcastParticipants(session: Session): void { io?.to(session.id).emit("quizsession:participants", publicParticipants(session.participants)); }

function removeSocketFromSession(socket: Socket, sessionId: string, clientId?: string): void {
  const session = sessions.get(sessionId);
  if (!session) return;
  const entries = clientId ? [`${sessionId}|${clientId}`] : socketClientIds(socket).filter((e) => e.startsWith(`${sessionId}|`));
  let changed = false;
  for (const entry of entries) {
    const [, cid] = entry.split("|");
    const p = session.participants.find((x) => x.id === cid);
    if (p && p.socketId === socket.id) {
      p.socketId = null; p.online = false;
      forgetSocket(socket, sessionId, cid);
      void socket.leave(sessionId);
      changed = true;
    }
  }
  if (changed) { session.updatedAt = Date.now(); broadcastParticipants(session); }
}

function ensureActionNotSeen(session: Session, actionId: string): boolean {
  if (!actionId) return true;
  if (session.seenActions.includes(actionId)) return false;
  session.seenActions.push(actionId);
  if (session.seenActions.length > 500) session.seenActions.splice(0, session.seenActions.length - 500);
  return true;
}

function getParticipant(session: Session, socket: Socket, clientId: string) {
  return session.participants.find((x) => x.id === clientId && x.socketId === socket.id);
}

export function attachQuizCollaboration(socketServer: Server): void {
  io = socketServer;

  io.on("connection", (socket) => {
    socket.on("quizsession:create", (payload: { route?: string; name?: string; clientId?: string; token?: string; snapshot?: { fields?: Record<string, unknown>; text?: Record<string, QuizTextState> } }, ack?: Ack) => {
      try {
        const route = normId(payload?.route, 500) || "/";
        const clientId = normId(payload?.clientId, 80);
        if (!clientId) return ack?.({ error: "Missing clientId." });
        const userId = userIdFromToken(payload?.token);
        if (!userId) return ack?.({ error: "Login required to create a share link." });
        const session: Session = { id: newSessionId(), route, hostClientId: clientId, hostUserId: userId, participants: [], fields: {}, text: {}, seenActions: [], createdAt: Date.now(), updatedAt: Date.now() };
        if (payload?.snapshot?.fields && typeof payload.snapshot.fields === "object") {
          for (const [k, v] of Object.entries(payload.snapshot.fields).slice(0, 1000)) session.fields[normId(k, 200)] = v;
        }
        if (payload?.snapshot?.text && typeof payload.snapshot.text === "object") {
          for (const [k, v] of Object.entries(payload.snapshot.text).slice(0, 500)) {
            const id = normId(k, 200);
            const value = typeof (v as any)?.value === "string" ? (v as any).value.slice(0, 20000) : "";
            const revRaw = Number((v as any)?.rev ?? 0);
            session.text[id] = { value, rev: Number.isFinite(revRaw) && revRaw >= 0 ? Math.floor(revRaw) : 0 };
          }
        }
        sessions.set(session.id, session);
        upsertParticipant(session, socket, clientId, String(payload?.name ?? "Host"), true, userId);
        void socket.join(session.id);
        rememberSocket(socket, session.id, clientId);
        ack?.({ sessionId: session.id, hostClientId: session.hostClientId, snapshot: snapshotOf(session), participants: publicParticipants(session.participants) });
        broadcastParticipants(session);
      } catch (err) { console.error(err); ack?.({ error: "Could not create session." }); }
    });

    socket.on("quizsession:join", (payload: { sessionId?: string; name?: string; clientId?: string; token?: string }, ack?: Ack) => {
      try {
        const clientId = normId(payload?.clientId, 80);
        if (!clientId) return ack?.({ error: "Missing clientId." });
        const session = findSession(payload?.sessionId);
        if (!session) return ack?.({ error: "This collaboration session does not exist (any more)." });
        const userId = userIdFromToken(payload?.token);
        const wantsHost = !!userId && session.hostUserId === userId && session.hostClientId === clientId;
        upsertParticipant(session, socket, clientId, String(payload?.name ?? "Guest"), wantsHost, userId);
        session.updatedAt = Date.now();
        void socket.join(session.id);
        rememberSocket(socket, session.id, clientId);
        ack?.({ sessionId: session.id, hostClientId: session.hostClientId, snapshot: snapshotOf(session), participants: publicParticipants(session.participants) });
        broadcastParticipants(session);
        socket.to(session.id).emit("quizsession:state-request", { sessionId: session.id });
      } catch (err) { console.error(err); ack?.({ error: "Could not join session." }); }
    });

    socket.on("quizsession:state-push", (payload: { sessionId?: string; clientId?: string; fields?: Record<string, unknown>; text?: Record<string, QuizTextState> }, ack?: Ack) => {
      const session = findSession(payload?.sessionId);
      if (!session) return ack?.({ error: "Session not found." });
      const clientId = normId(payload?.clientId, 80);
      if (!getParticipant(session, socket, clientId)) return ack?.({ error: "Not a participant." });
      if (session.hostClientId !== clientId) return ack?.({ error: "Only the host can publish the session state." });
      console.log(`[quizCollab] state-push session=${session.id} host=${clientId} fields=${Object.keys(payload?.fields ?? {}).length} text=${Object.keys(payload?.text ?? {}).length}`);
      if (payload?.fields && typeof payload.fields === "object") {
        for (const [k, v] of Object.entries(payload.fields).slice(0, 1000)) {
          session.fields[normId(k, 200)] = v;
        }
      }
      if (payload?.text && typeof payload.text === "object") {
        for (const [k, v] of Object.entries(payload.text).slice(0, 500)) {
          const id = normId(k, 200);
          const value = typeof (v as any)?.value === "string" ? (v as any).value.slice(0, 20000) : "";
          const prev = session.text[id] ?? { value: "", rev: 0 };
          const revRaw = Number((v as any)?.rev ?? 0);
          const rev = Number.isFinite(revRaw) && revRaw >= 0 ? Math.floor(revRaw) : prev.rev;
          session.text[id] = { value, rev: value === prev.value ? prev.rev : Math.max(rev, prev.rev + 1) };
        }
      }
      session.updatedAt = Date.now();
      socket.to(session.id).emit("quizsession:state", { sessionId: session.id, fields: session.fields, text: session.text });
      ack?.({});
    });

    socket.on("quizsession:action", (payload: { sessionId?: string; clientId?: string; action?: QuizSessionAction }, ack?: Ack) => {
      const session = findSession(payload?.sessionId);
      if (!session) return ack?.({ error: "Session not found." });
      const clientId = normId(payload?.clientId, 80);
      if (!getParticipant(session, socket, clientId)) return ack?.({ error: "Not a participant." });
      const action = payload?.action;
      const actionId = normId(action?.actionId, 100);
      const type = normId(action?.type, 60);
      if (!type) return ack?.({ error: "Invalid action." });
      if (!ensureActionNotSeen(session, actionId)) return ack?.({});
      applyActionToFields(session.fields, type, action?.payload);
      session.updatedAt = Date.now();
      const out: QuizSessionAction = { actionId, actorId: clientId, fieldId: normId(action?.fieldId, 200) || undefined, type, payload: action?.payload, ts: Date.now() };
      socket.to(session.id).emit("quizsession:action", out);
      ack?.({});
    });

    socket.on("quizsession:text:op", (payload: { sessionId?: string; clientId?: string; fieldId?: string; rev?: number; ops?: unknown[]; actionId?: string }, ack?: Ack) => {
      const session = findSession(payload?.sessionId);
      if (!session) return ack?.({ error: "Session not found." });
      const clientId = normId(payload?.clientId, 80);
      if (!getParticipant(session, socket, clientId)) return ack?.({ error: "Not a participant." });
      const fieldId = normId(payload?.fieldId, 200);
      if (!fieldId) return ack?.({ error: "Missing fieldId." });
      const actionId = normId(payload?.actionId, 100);
      const state = ensureTextState(session.text, fieldId);
      if (!ensureActionNotSeen(session, actionId)) return ack?.({ rev: state.rev, value: state.value });
      const ops = normalizeTextOps(payload?.ops);
      const next = applyTextOps(state, ops);
      session.text[fieldId] = next;
      session.updatedAt = Date.now();
      socket.to(session.id).emit("quizsession:text:op", { fieldId, rev: next.rev, ops, actorId: clientId, actionId });
      ack?.({ rev: next.rev, value: next.value });
    });

    socket.on("quizsession:text:set", (payload: { sessionId?: string; clientId?: string; fieldId?: string; value?: string; actionId?: string }, ack?: Ack) => {
      const session = findSession(payload?.sessionId);
      if (!session) return ack?.({ error: "Session not found." });
      const clientId = normId(payload?.clientId, 80);
      if (!getParticipant(session, socket, clientId)) return ack?.({ error: "Not a participant." });
      const fieldId = normId(payload?.fieldId, 200);
      if (!fieldId) return ack?.({ error: "Missing fieldId." });
      const actionId = normId(payload?.actionId, 100);
      const state = ensureTextState(session.text, fieldId);
      if (!ensureActionNotSeen(session, actionId)) return ack?.({ rev: state.rev, value: state.value });
      state.value = String(payload?.value ?? "").slice(0, 20000);
      state.rev += 1;
      session.updatedAt = Date.now();
      socket.to(session.id).emit("quizsession:text:set", { fieldId, rev: state.rev, value: state.value, actorId: clientId, actionId });
      ack?.({ rev: state.rev, value: state.value });
    });

    socket.on("quizsession:leave", (payload: { sessionId?: string; clientId?: string }) => {
      const sessionId = normId(payload?.sessionId, 64);
      const clientId = normId(payload?.clientId, 80);
      if (sessionId) removeSocketFromSession(socket, sessionId, clientId || undefined);
    });

    socket.on("disconnect", () => {
      for (const entry of socketClientIds(socket)) {
        const [sessionId, clientId] = entry.split("|");
        removeSocketFromSession(socket, sessionId, clientId);
      }
    });
  });

  const cleaner = setInterval(() => {
    const now = Date.now();
    for (const [id, session] of sessions) {
      const busy = session.participants.some((p) => p.socketId !== null);
      if (!busy && now - session.updatedAt > 24 * 60 * 60 * 1000) sessions.delete(id);
    }
  }, 60 * 60 * 1000);
  cleaner.unref();
}
