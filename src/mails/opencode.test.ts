import assert from "assert";
import { frageGoModel, openCodeConfig } from "./opencode";

const OPENVARS = [
  "OPENCODE_API_KEY",
  "OPENCODE_BASE_URL",
  "OPENCODE_MODEL",
  "OPENCODE_SESSION",
  "OPENCODE_TIMEOUT_MS",
];

async function runTests(): Promise<void> {
  const original = Object.fromEntries(
    OPENVARS.map((name) => [name, process.env[name]]),
  );

  try {
    for (const name of OPENVARS) delete process.env[name];
    assert.strictEqual(openCodeConfig(), null);

    process.env.OPENCODE_API_KEY = "test-key";
    const konfiguration = openCodeConfig();
    assert.ok(konfiguration);
    assert.strictEqual(
      konfiguration.baseUrl,
      "https://opencode.ai/inference/go",
    );
    assert.strictEqual(konfiguration.model, "gpt-6-luna");

    let aufgerufen = false;
    const antwort = await frageGoModel(
      "Say hi",
      konfiguration,
      async (url, body, headers, timeout) => {
        aufgerufen = true;
        assert.strictEqual(
          url,
          "https://opencode.ai/inference/go/openai/v1/chat/completions",
        );
        assert.strictEqual(timeout, 30000);
        assert.strictEqual(headers.Authorization, "Bearer test-key");
        assert.ok(headers["x-opencode-session"]);
        assert.deepStrictEqual(body, {
          model: "gpt-6-luna",
          messages: [{ role: "user", content: "Say hi" }],
        });
        return {
          data: { choices: [{ message: { content: "Hallo" } }] },
        };
      },
    );

    assert.strictEqual(aufgerufen, true);
    assert.strictEqual(antwort, "Hallo");

    console.log("Alle Tests fuer den OpenCode-Client bestanden.");
  } finally {
    for (const name of OPENVARS) {
      const value = original[name];
      if (value !== undefined) process.env[name] = value;
      else delete process.env[name];
    }
  }
}

runTests().catch((fehler) => {
  console.error(fehler);
  process.exit(1);
});
