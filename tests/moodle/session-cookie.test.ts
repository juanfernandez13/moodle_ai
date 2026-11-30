import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAXIMUM_SEALED_LENGTH,
  openSession,
  sealSession,
} from "../../src/server/moodle/session-cookie.ts";
import type { SessionState } from "../../src/server/moodle/session-cookie.ts";

const SECRET = "a-secret-with-more-than-thirty-two-characters!";
const NOW = 1_000_000;
const state = (extra: Partial<SessionState> = {}): SessionState => ({
  v: 1,
  url: "http://localhost:3211/",
  cookies: [{ name: "MoodleSession", value: "abc123", path: "/", secure: false }],
  name: "Professora Ana",
  exp: NOW + 60_000,
  ...extra,
});

test("ida e volta nos dois modos", () => {
  for (const secret of [SECRET, undefined]) {
    const sealed = sealSession(state(), secret);
    assert.ok(sealed);
    assert.ok(sealed.startsWith(secret ? "e1." : "p1."));
    assert.deepEqual(openSession(sealed, secret, NOW), state());
  }
});

test("um byte trocado em e1 falha a autenticação", () => {
  const sealed = sealSession(state(), SECRET)!;
  const body = Buffer.from(sealed.slice(3), "base64url");
  for (const index of [0, 14, body.length - 1]) {
    const copy = Buffer.from(body);
    copy[index] = copy[index]! ^ 1;
    assert.equal(openSession(`e1.${copy.toString("base64url")}`, SECRET, NOW), null);
  }
});

test("outro segredo não abre", () => {
  const sealed = sealSession(state(), SECRET)!;
  assert.equal(openSession(sealed, `${SECRET}x`, NOW), null);
});

test("sem rebaixamento: p1 recusado com segredo e e1 recusado sem segredo", () => {
  assert.equal(openSession(sealSession(state(), undefined)!, SECRET, NOW), null);
  assert.equal(openSession(sealSession(state(), SECRET)!, undefined, NOW), null);
});

test("estado vencido é recusado", () => {
  for (const secret of [SECRET, undefined]) {
    const sealed = sealSession(state({ exp: NOW }), secret)!;
    assert.equal(openSession(sealed, secret, NOW), null);
    assert.ok(openSession(sealed, secret, NOW - 1));
  }
});

test("estado grande demais não vira cookie", () => {
  const big = state({
    cookies: Array.from({ length: 5 }, (_, index) => ({
      name: `c${index}`,
      value: "x".repeat(900),
      path: "/",
      secure: false,
    })),
  });
  assert.equal(sealSession(big, SECRET), null);
  assert.equal(sealSession(big, undefined), null);
  const ok = sealSession(state(), SECRET)!;
  assert.ok(ok.length <= MAXIMUM_SEALED_LENGTH);
});

test("entradas malformadas devolvem null sem lançar", () => {
  const plain = (value: unknown) =>
    `p1.${Buffer.from(JSON.stringify(value)).toString("base64url")}`;
  const inputs = [
    "",
    ".",
    "x",
    "e1.",
    "p1.",
    "p2.abc",
    "p1.!!!",
    "p1.bm90LWpzb24",
    "e1.AAAA",
    "e1.".padEnd(200, "A"),
    plain(null),
    plain([]),
    plain({}),
    plain({ ...state(), v: 2 }),
    plain({ ...state(), extra: true }),
    plain({ ...state(), exp: "x" }),
    plain({ ...state(), cookies: [{ name: "a b", value: "v", path: "/", secure: false }] }),
    plain({ ...state(), cookies: [{ name: "a", value: "v;x", path: "/", secure: false }] }),
    plain({ ...state(), cookies: [{ name: "a", value: "v", path: "x", secure: false }] }),
    plain({ ...state(), cookies: [{ name: "a", value: "v", path: "/", secure: false, other: 1 }] }),
    "p1.".padEnd(MAXIMUM_SEALED_LENGTH + 10, "A"),
  ];
  for (const input of inputs) {
    assert.equal(openSession(input, undefined, NOW), null, input.slice(0, 40));
    assert.equal(openSession(input, SECRET, NOW), null, input.slice(0, 40));
  }
});

test("dois selos do mesmo estado diferem e o texto claro não aparece em e1", () => {
  const first = sealSession(state(), SECRET)!;
  const second = sealSession(state(), SECRET)!;
  assert.notEqual(first, second);
  const raw = Buffer.from(first.slice(3), "base64url").toString("latin1");
  for (const secret of ["abc123", "MoodleSession", "Professora", "localhost"]) {
    assert.ok(!first.includes(secret));
    assert.ok(!raw.includes(secret));
  }
});
