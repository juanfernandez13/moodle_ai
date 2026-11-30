import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BLOCKED_SAVE_STATE,
  queuedSaveState,
} from "../../src/client/features/course/save-status.ts";

test("curso bloqueado por outra aba continua como não salvo, sem piscar Salvando", () => {
  const state = queuedSaveState(true);
  assert.equal(state, BLOCKED_SAVE_STATE);
  assert.ok(state.startsWith("Não salvo"));
  assert.match(state, /outra aba/i);
});

test("curso livre mostra Salvando enquanto o salvamento está na fila", () => {
  assert.equal(queuedSaveState(false), "Salvando neste navegador…");
});
