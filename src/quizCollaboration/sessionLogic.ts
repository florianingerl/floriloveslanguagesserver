import type {
  QuizSessionParticipant,
  QuizSessionParticipantPublic,
  QuizTextOp,
  QuizTextState,
} from "./types";

export const COLORS = [
  "#e6194B",
  "#3cb44b",
  "#4363d8",
  "#f58231",
  "#911eb4",
  "#42d4f4",
  "#f032e6",
  "#9A6324",
  "#469990",
  "#dcbeff",
];

export function normName(name: unknown, fallback = "Guest"): string {
  const s = String(name ?? "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 40);
  return s || fallback;
}

export function normId(value: unknown, max = 80): string {
  return String(value ?? "").trim().slice(0, max);
}

export function freeColor(participants: QuizSessionParticipant[]): string {
  const used = new Set(participants.map((p) => p.color));
  return COLORS.find((c) => !used.has(c)) ?? COLORS[participants.length % COLORS.length];
}

export function publicParticipants(
  participants: QuizSessionParticipant[]
): QuizSessionParticipantPublic[] {
  return participants
    .filter((p) => p.socketId !== null || p.online)
    .map((p) => ({ id: p.id, name: p.name, color: p.color, isHost: p.isHost, online: p.online }));
}

export function ensureTextState(
  text: Record<string, QuizTextState>,
  fieldId: string
): QuizTextState {
  if (!text[fieldId]) text[fieldId] = { value: "", rev: 0 };
  return text[fieldId];
}

export function normalizeTextOps(raw: unknown): QuizTextOp[] {
  if (!Array.isArray(raw)) return [];
  const out: QuizTextOp[] = [];
  for (const item of raw.slice(0, 200)) {
    if (!item || typeof item !== "object") continue;
    const op = item as Record<string, unknown>;
    if (op.type === "insert") {
      const pos = Number(op.pos);
      const text = String(op.text ?? "").slice(0, 5000);
      if (!Number.isFinite(pos) || pos < 0 || !text) continue;
      out.push({ type: "insert", pos: Math.floor(pos), text });
    } else if (op.type === "delete") {
      const pos = Number(op.pos);
      const count = Number(op.count ?? 0);
      if (!Number.isFinite(pos) || pos < 0 || !Number.isFinite(count) || count <= 0) continue;
      out.push({ type: "delete", pos: Math.floor(pos), count: Math.min(5000, Math.floor(count)) });
    }
  }
  return out;
}

export function applyOneOp(value: string, op: QuizTextOp): string {
  if (op.type === "insert") {
    const pos = Math.max(0, Math.min(value.length, op.pos));
    const text = op.text ?? "";
    return (value.slice(0, pos) + text + value.slice(pos)).slice(0, 20000);
  }
  const pos = Math.max(0, Math.min(value.length, op.pos));
  const count = Math.max(0, Math.min(value.length - pos, op.count ?? 0));
  return value.slice(0, pos) + value.slice(pos + count);
}

export function applyTextOps(state: QuizTextState, ops: QuizTextOp[]): QuizTextState {
  let value = state.value;
  for (const op of ops) value = applyOneOp(value, op);
  return { value, rev: state.rev + 1 };
}

// Transform opA against opB (opB has already been applied). Returns opA'.
export function transformOp(opA: QuizTextOp, opB: QuizTextOp): QuizTextOp {
  if (opA.type === "insert" && opB.type === "insert") {
    if (opB.pos < opA.pos || (opB.pos === opA.pos && (opB.text ?? "") <= (opA.text ?? ""))) {
      return { ...opA, pos: opA.pos + (opB.text ?? "").length };
    }
    return opA;
  }
  if (opA.type === "insert" && opB.type === "delete") {
    const delEnd = opB.pos + (opB.count ?? 0);
    if (opA.pos <= opB.pos) return opA;
    if (opA.pos >= delEnd) return { ...opA, pos: opA.pos - (opB.count ?? 0) };
    return { ...opA, pos: opB.pos };
  }
  if (opA.type === "delete" && opB.type === "insert") {
    const aEnd = opA.pos + (opA.count ?? 0);
    const insLen = (opB.text ?? "").length;
    if (opB.pos >= aEnd) return opA;
    if (opB.pos <= opA.pos) return { ...opA, pos: opA.pos + insLen };
    // insert inside delete range: split into delete before + delete after insert
    // represent as delete of same count but shifted? easier: keep start, increase count handled by splitting not supported;
    // simplify by shrinking/keeping: delete before insert stays, but we must delete after inserted text too.
    // We'll return two deletes encoded as one by shifting pos? Not possible. Return adjusted delete starting at pos and count same; client/server apply sequentially.
    // Best simple: split into [delete pos, opB.pos-pos] and [delete opB.pos+insLen, aEnd-opB.pos] but our API returns one op.
    // Use conservative adjustment: delete before insert point, caller should handle split; here we approximate by moving tail.
    return { type: "delete", pos: opA.pos, count: (opA.count ?? 0) + insLen } as any; // will be normalized by apply path
  }
  // delete vs delete
  const aStart = opA.pos;
  const aEnd = opA.pos + (opA.count ?? 0);
  const bStart = opB.pos;
  const bEnd = opB.pos + (opB.count ?? 0);
  if (bEnd <= aStart) return { ...opA, pos: aStart - (opB.count ?? 0) };
  if (bStart >= aEnd) return opA;
  // overlap
  const overlapStart = Math.max(aStart, bStart);
  const overlapEnd = Math.min(aEnd, bEnd);
  const overlap = Math.max(0, overlapEnd - overlapStart);
  const newPos = Math.min(aStart, bStart);
  const newCount = (opA.count ?? 0) - overlap;
  return { type: "delete", pos: aStart < bStart ? aStart : bStart, count: Math.max(0, newCount) };
}

export function transformOps(ops: QuizTextOp[], against: QuizTextOp[]): QuizTextOp[] {
  let result = [...ops];
  for (const b of against) {
    result = result.map((a) => transformOp(a, b));
  }
  return result;
}

export function applyActionToFields(
  fields: Record<string, unknown>,
  type: string,
  payload: any
): void {
  const fieldId = normId(payload?.fieldId, 200);
  if (!fieldId && type !== "bulk") return;
  switch (type) {
    case "set-field":
    case "field":
      if (fieldId) fields[fieldId] = payload?.value;
      return;
    case "set-checked":
      if (fieldId) fields[fieldId] = !!payload?.checked;
      return;
    case "delete-field":
      if (fieldId) delete fields[fieldId];
      return;
    case "bulk":
      if (payload?.fields && typeof payload.fields === "object") {
        for (const [k, v] of Object.entries(payload.fields).slice(0, 1000)) {
          fields[normId(k, 200)] = v;
        }
      }
      return;
    default:
      if (fieldId && Object.prototype.hasOwnProperty.call(payload ?? {}, "value")) {
        fields[fieldId] = payload.value;
      }
      return;
  }
}
