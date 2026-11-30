// A sessão carregada pelo navegador: duas instâncias do servidor (dois createMoodleApi) sobre o mesmo Moodle falso.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMoodleApi, PREVIEW_LOST } from "../../src/server/moodle/api.ts";
import { sealSession } from "../../src/server/moodle/session-cookie.ts";
import type { SessionState } from "../../src/server/moodle/session-cookie.ts";
import { buildStudentPreview } from "../../src/domain/students/index.ts";
import type { StudentRow } from "../../src/domain/students/index.ts";
import { DATES_PREVIEW_LOST } from "../../src/client/features/dates/helpers.ts";
import { STUDENTS_PREVIEW_LOST } from "../../src/client/features/students/helpers.ts";
import { BASE, coreSite } from "./core-site.ts";

const SECRET = "a-secret-with-more-than-thirty-two-characters!";
const SESSION = "moodle_ai_session",
  STATE = "moodle_ai_session_s";
type Site = ReturnType<typeof coreSite>;
type Instance = ReturnType<typeof createMoodleApi>;

/** A Moodle that counts what reaches it, can rotate its cookie and remembers the cookie each request carried. */
function moodle(rotate: { value?: string } = {}) {
  const site = coreSite();
  const seen: { path: string; cookie: string | null }[] = [];
  const fetcher = (async (input, init) => {
    const url = new URL(String(input));
    seen.push({ path: url.pathname, cookie: new Headers(init?.headers).get("cookie") });
    const response = await site.fetch(input, init);
    if (!rotate.value || url.pathname === "/login/index.php") return response;
    const headers = new Headers(response.headers);
    headers.append("set-cookie", `MoodleSession=${rotate.value}; path=/; HttpOnly`);
    return new Response(await response.text(), { status: response.status, headers });
  }) as typeof fetch;
  return { site, seen, fetcher };
}
const instance = (fetcher: typeof fetch, extra: { sessionSecret?: string; resolve?: never } = {}): Instance =>
  createMoodleApi({ url: BASE, profile: "moodle-4.1.17-lab-ops-v1", fetch: fetcher, ...extra });

/** What a browser keeps from Set-Cookie headers; values are read here only to send them back. */
class Browser {
  jar = new Map<string, string>();
  take(response: Response): string[] {
    const names: string[] = [];
    for (const raw of response.headers.getSetCookie()) {
      const [pair = "", ...attributes] = raw.split(";").map((part) => part.trim());
      const split = pair.indexOf("=");
      const name = pair.slice(0, split);
      names.push(name);
      assert.ok(attributes.includes("HttpOnly"), `${name} HttpOnly`);
      assert.ok(attributes.includes("SameSite=Strict"), `${name} SameSite`);
      assert.ok(attributes.includes("Path=/api/moodle"), `${name} Path`);
      if (attributes.includes("Max-Age=0")) this.jar.delete(name);
      else this.jar.set(name, pair.slice(split + 1));
    }
    return names;
  }
  get header(): string {
    return [...this.jar].map(([name, value]) => `${name}=${value}`).join("; ");
  }
}
const post = (path: string, body: unknown, cookie: string) =>
  new Request(`http://app.local/api/moodle/${path}`, {
    method: "POST",
    headers: { origin: "http://app.local", "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });
const get = (path: string, cookie: string) =>
  new Request(`http://app.local/api/moodle/${path}`, { headers: cookie ? { cookie } : {} });
async function login(on: Instance, browser: Browser) {
  const response = await on(post("login", { username: "lab-admin", password: "fictitious" }, ""), "login");
  assert.equal(response.status, 200);
  assert.deepEqual(browser.take(response).sort(), [SESSION, STATE]);
}
const row = (name: string): StudentRow => ({
  id: `row-${name}`,
  rowNumber: 2,
  original: {},
  username: `lab-${name}`,
  firstName: name,
  lastName: "Fictícia",
  email: `${name}@example.invalid`,
  cpf: "",
  course: "",
});
async function preview(on: Instance, browser: Browser) {
  const rows = [row("ana")];
  const reviewed = await buildStudentPreview(rows, { mode: "create", enrol: false });
  assert.ok(reviewed.ok);
  const response = await on(
    post("students/preview", { rows, options: { mode: "create", enrol: false }, expectedHash: reviewed.preview.hash }, browser.header),
    "studentsPreview",
  );
  assert.equal(response.status, 200);
  browser.take(response);
  return response.json() as Promise<{ previewId: string; hash: string }>;
}
const confirm = (on: Instance, browser: Browser, shown: { previewId: string; hash: string }, tool: "students" | "dates" = "students") =>
  on(
    post(`${tool}/confirm`, { previewId: shown.previewId, expectedHash: shown.hash, confirmation: true }, browser.header),
    tool === "students" ? "studentsConfirm" : "datesConfirm",
  );
const uploads = (site: Site) => site.posts().filter((request) => request.path.startsWith("/admin/tool/uploaduser"));

for (const sessionSecret of [undefined, SECRET]) {
  const mode = sessionSecret ? "cifrado" : "simples";
  const options = sessionSecret ? { sessionSecret } : {};

  test(`outra instância continua a sessão pelos cookies do navegador (${mode})`, async () => {
    const { seen, fetcher } = moodle();
    const a = instance(fetcher, options),
      b = instance(fetcher, options),
      browser = new Browser();
    await login(a, browser);
    assert.ok(browser.jar.get(STATE)!.startsWith(sessionSecret ? "e1." : "p1."));
    // The baseline: what the same lookup costs on the instance that knows the session.
    let mark = seen.length;
    const known = await a(get("courses?q=2%20", browser.header), "courses");
    assert.equal(known.status, 200);
    const baseline = seen.slice(mark).map((entry) => entry.path);
    mark = seen.length;
    const status = await b(get("status", browser.header), "status");
    assert.equal((await status.json()).authenticated, true);
    assert.deepEqual(seen.slice(mark).map((entry) => entry.path), ["/my/"]);
    mark = seen.length;
    const lookup = await b(get("courses?q=2%20", browser.header), "courses");
    assert.equal(lookup.status, 200);
    assert.deepEqual(seen.slice(mark).map((entry) => entry.path), baseline);
    assert.ok(seen.slice(mark).every((entry) => entry.cookie?.includes("MoodleSession=lab-cookie")));
  });
}

test("a instância que reconstrói a sessão não faz sondagem: só o pedido da ação", async () => {
  const { seen, fetcher } = moodle();
  const a = instance(fetcher),
    b = instance(fetcher),
    browser = new Browser();
  await login(a, browser);
  const mark = seen.length;
  const response = await b(get("course?courseId=4", browser.header), "course");
  assert.equal(response.status, 200);
  assert.ok(!seen.slice(mark).some((entry) => entry.path === "/login/index.php"));
  assert.ok(seen.slice(mark).every((entry) => entry.cookie?.includes("lab-cookie")));
});

test("sair numa instância apaga os dois cookies e o uso posterior falha limpo", async () => {
  const { seen, fetcher } = moodle();
  const a = instance(fetcher),
    b = instance(fetcher),
    browser = new Browser();
  await login(a, browser);
  const before = browser.header;
  const out = await b(post("logout", {}, browser.header), "logout");
  assert.equal(out.status, 200);
  assert.deepEqual(browser.take(out).sort(), [SESSION, STATE]);
  assert.equal(browser.header, "");
  assert.ok(seen.some((entry) => entry.path === "/login/logout.php"));
  const later = await a(get("courses?q=Redes", browser.header), "courses");
  assert.equal(later.status, 401);
  assert.equal((await later.json()).issues[0].code, "authentication_required");
  assert.notEqual(before, "");
});

test("endereço que a política recusa: 401, nenhum pedido de saída e cookies apagados", async () => {
  const { seen, fetcher } = moodle();
  const b = instance(fetcher);
  const forged: SessionState = {
    v: 1,
    url: "http://10.0.0.5/",
    cookies: [{ name: "MoodleSession", value: "x", path: "/", secure: false }],
    name: "Intruso",
    exp: Date.now() + 60_000,
  };
  for (const url of ["http://10.0.0.5/", "http://127.0.0.1:8080/", "http://intranet/", "ftp://example.com/"]) {
    const browser = new Browser();
    browser.jar.set(SESSION, crypto.randomUUID());
    browser.jar.set(STATE, sealSession({ ...forged, url }, undefined)!);
    const response = await b(get("courses?q=Redes", browser.header), "courses");
    assert.equal(response.status, 401, url);
    assert.deepEqual(browser.take(response).sort(), [SESSION, STATE]);
    assert.equal(browser.header, "");
  }
  assert.equal(seen.length, 0);
});

test("estado adulterado vale como desconectado, também no status", async () => {
  const { seen, fetcher } = moodle();
  const a = instance(fetcher, { sessionSecret: SECRET }),
    b = instance(fetcher, { sessionSecret: SECRET }),
    browser = new Browser();
  await login(a, browser);
  const sealed = browser.jar.get(STATE)!;
  browser.jar.set(STATE, `${sealed.slice(0, -2)}${sealed.endsWith("A") ? "B" : "A"}A`);
  const mark = seen.length;
  const status = await b(get("status", browser.header), "status");
  assert.equal((await status.json()).authenticated, false);
  assert.deepEqual(browser.take(status).sort(), [SESSION, STATE]);
  assert.equal(seen.length, mark);
});

test("cookie de estado em texto simples não vale quando há segredo", async () => {
  const { seen, fetcher } = moodle();
  const plain = instance(fetcher),
    secured = instance(fetcher, { sessionSecret: SECRET }),
    browser = new Browser();
  await login(plain, browser);
  const mark = seen.length;
  const response = await secured(get("courses?q=Redes", browser.header), "courses");
  assert.equal(response.status, 401);
  assert.equal(seen.length, mark);
});

test("o Moodle renova o cookie durante o pedido: o estado é regravado e a outra instância usa o novo", async () => {
  const rotate: { value?: string } = {};
  const { seen, fetcher } = moodle(rotate);
  const a = instance(fetcher),
    b = instance(fetcher),
    browser = new Browser();
  await login(a, browser);
  const first = browser.jar.get(STATE);
  rotate.value = "rotated-cookie";
  const used = await b(get("course?courseId=4", browser.header), "course");
  assert.equal(used.status, 200);
  assert.deepEqual(browser.take(used).sort(), [SESSION, STATE]);
  assert.notEqual(browser.jar.get(STATE), first);
  delete rotate.value;
  // A third instance rebuilds from the new value; the Moodle cookie it sends is the rotated one.
  const c = instance(fetcher);
  const mark = seen.length;
  const third = await c(get("course?courseId=4", browser.header), "course");
  assert.equal(third.status, 200);
  browser.take(third);
  assert.ok(seen.slice(mark).every((entry) => entry.cookie?.includes("MoodleSession=rotated-cookie")));
  // A request that changes nothing does not set the state again.
  const quiet = await c(get("courses?q=", browser.header), "courses");
  assert.deepEqual(browser.take(quiet), []);
});

test("sessão expirada no Moodle apaga os dois cookies", async () => {
  const { site, fetcher } = moodle();
  const a = instance(fetcher),
    b = instance(fetcher),
    browser = new Browser();
  await login(a, browser);
  site.expire();
  const response = await b(get("course?courseId=4", browser.header), "course");
  assert.equal(response.status, 401);
  assert.deepEqual(browser.take(response).sort(), [SESSION, STATE]);
});

test("prévia numa instância e confirmação em outra: uma mensagem clara e nada vai ao Moodle", async () => {
  const { site, fetcher } = moodle();
  const a = instance(fetcher),
    b = instance(fetcher),
    browser = new Browser();
  await login(a, browser);
  const shown = await preview(a, browser);
  const writes = uploads(site).length;
  for (const tool of ["students", "dates"] as const) {
    const lost = await confirm(b, browser, shown, tool);
    assert.equal(lost.status, 409);
    const issue = (await lost.json()).issues[0];
    assert.equal(issue.code, "stale_preview");
    assert.equal(issue.message, PREVIEW_LOST[tool]);
  }
  assert.equal(uploads(site).length, writes);
  assert.equal(PREVIEW_LOST.students, STUDENTS_PREVIEW_LOST);
  assert.equal(PREVIEW_LOST.dates, DATES_PREVIEW_LOST);
});

test("prévia e confirmação na mesma instância reconstruída funcionam", async () => {
  const { site, fetcher } = moodle();
  const a = instance(fetcher),
    b = instance(fetcher),
    browser = new Browser();
  await login(a, browser);
  const shown = await preview(b, browser);
  const done = await confirm(b, browser, shown);
  assert.equal(done.status, 200);
  assert.ok(uploads(site).length > 0);
});

test("segredo curto demais é um problema de configuração no status e não vira cookie em texto simples", async () => {
  const { fetcher } = moodle();
  const short = "short-secret-value";
  const a = instance(fetcher, { sessionSecret: short }),
    browser = new Browser();
  const response = await a(post("login", { username: "lab-admin", password: "fictitious" }, ""), "login");
  assert.equal(response.status, 200);
  assert.deepEqual(browser.take(response), [SESSION]);
  const status = await a(get("status", browser.header), "status");
  const text = await status.text();
  assert.ok(text.includes("MOODLE_SESSION_SECRET"));
  assert.ok(!text.includes(short));
});

test("login em instância nova deixa o cookie de estado sem senha nem usuário", async () => {
  const { fetcher } = moodle();
  const a = instance(fetcher),
    browser = new Browser();
  await login(a, browser);
  const state = Buffer.from(browser.jar.get(STATE)!.slice(3), "base64url").toString();
  assert.ok(!state.includes("fictitious"));
  assert.ok(!state.includes("lab-admin"));
  assert.deepEqual(Object.keys(JSON.parse(state)).sort(), ["cookies", "exp", "name", "url", "v"]);
});
