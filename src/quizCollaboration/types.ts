export interface QuizSessionParticipant {
  id: string; // clientId
  socketId: string | null;
  name: string;
  color: string;
  isHost: boolean;
  online: boolean;
}

export interface QuizSessionAction {
  actionId: string;
  actorId: string;
  fieldId?: string;
  type: string;
  payload: unknown;
  ts: number;
}

export interface QuizTextOp {
  type: "insert" | "delete";
  pos: number;
  text?: string;
  count?: number;
}

export interface QuizTextState {
  value: string;
  rev: number;
}

export interface QuizSessionSnapshot {
  sessionId: string;
  route: string;
  hostClientId: string;
  participants: QuizSessionParticipantPublic[];
  fields: Record<string, unknown>;
  text: Record<string, QuizTextState>;
}

export interface QuizSessionParticipantPublic {
  id: string;
  name: string;
  color: string;
  isHost: boolean;
  online: boolean;
}
