import axios from "axios";
import { umgebung } from "../config/env";

export interface OpenCodeConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  sessionId: string;
  timeoutMs: number;
}

interface ChatCompletionResponse {
  choices?: Array<{ message?: { content?: string } }>;
}

export type OpenCodePoster = (
  url: string,
  body: unknown,
  headers: Record<string, string>,
  timeout: number,
) => Promise<{ data: ChatCompletionResponse }>;

const standardPoster: OpenCodePoster = async (url, body, headers, timeout) => {
  const antwort = await axios.post<ChatCompletionResponse>(url, body, {
    headers,
    timeout,
  });
  return { data: antwort.data };
};

export function openCodeKonfiguriert(): boolean {
  return Boolean(umgebung("OPENCODE_API_KEY"));
}

export function openCodeConfig(): OpenCodeConfig | null {
  const apiKey = umgebung("OPENCODE_API_KEY");
  if (!apiKey) return null;

  return {
    apiKey,
    baseUrl: umgebung(
      "OPENCODE_BASE_URL",
      "https://opencode.ai/inference/go",
    ).replace(/\/+$/, ""),
    model: umgebung("OPENCODE_MODEL", "gpt-6-luna"),
    sessionId: umgebung(
      "OPENCODE_SESSION",
      "ses_floriloveslanguages-mail-responder",
    ),
    timeoutMs: Number(umgebung("OPENCODE_TIMEOUT_MS", "30000")) || 30000,
  };
}

export async function frageGoModel(
  frage: string,
  konfiguration: OpenCodeConfig | null = openCodeConfig(),
  post: OpenCodePoster = standardPoster,
): Promise<string> {
  if (!konfiguration) {
    throw new Error("OPENCODE_API_KEY is not configured.");
  }

  const { data } = await post(
    `${konfiguration.baseUrl}/openai/v1/chat/completions`,
    {
      model: konfiguration.model,
      messages: [{ role: "user", content: frage }],
    },
    {
      Authorization: `Bearer ${konfiguration.apiKey}`,
      "Content-Type": "application/json",
      "User-Agent": "floriloveslanguages-mail-responder/1.0",
      "x-opencode-session": konfiguration.sessionId,
    },
    konfiguration.timeoutMs,
  );

  const text = data.choices?.[0]?.message?.content;
  if (typeof text !== "string" || !text.trim()) {
    throw new Error("OpenCode returned no assistant text.");
  }

  return text.trim();
}
