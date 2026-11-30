// Limites por cliente: um cliente não tranca os outros, e a tabela cheia expulsa em vez de recusar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMoodleApi } from "../../src/server/moodle/api.ts";
import { sealSession } from "../../src/server/moodle/session-cookie.ts";
import { BASE, coreSite } from "./core-site.ts";

const SESSION = "moodle_ai_session",
  STATE = "moodle_ai_session_s";
const make = () =>
  createMoodleApi({ url: BASE, profile: "moodle-4.1.17-lab-ops-v1", fetch: coreSite().fetch, vercel: true });
type Api = ReturnType<typeof make>;
/** A Moodle that refuses every password: its login form answers a POST with the login page again. */
const refusing = () => {
  const site = coreSite();
  const fetcher = (async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname === "/login/index.php" && (init?.method ?? "GET") === "POST") return site.fetch(input, { ...init, method: "GET", body: null });
    return site.fetch(input, init);
  }) as typeof fetch;
  return createMoodleApi({ url: BASE, profile: "moodle-4.1.17-lab-ops-v1", fetch: fetcher, vercel: true });
};

async function login(on: Api, ip: string, username: string): Promise<{ status: number; jar: Map<string, string> }> {
  const response = await on(
    new Request("http://app.local/api/moodle/login", {
      method: "POST",
      headers: { origin: "http://app.local", "content-type": "application/json", "x-vercel-forwarded-for": ip },
      body: JSON.stringify({ username, password: "fictitious" }),
    }),
    "login",
  );
  const jar = new Map<string, string>();
  for (const raw of response.headers.getSetCookie()) {
    const pair = raw.split(";")[0]!;
    jar.set(pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1));
  }
  return { status: response.status, jar };
}
async function authenticated(on: Api, ip: string, jar: Map<string, string>, keepState: boolean): Promise<boolean> {
  const cookie = [...jar].filter(([name]) => keepState || name !== STATE).map(([k, v]) => `${k}=${v}`).join("; ");
  const response = await on(
    new Request("http://app.local/api/moodle/status", { headers: { cookie, "x-vercel-forwarded-for": ip } }),
    "status",
  );
  return (await response.json()).authenticated;
}

test("a tabela global cheia expulsa a sessão menos usada e a expulsa se reconstrói pelo cookie", async () => {
  const on = make();
  const first = await login(on, "10.1.0.1", "user0");
  assert.equal(first.status, 200);
  for (let index = 1; index <= 104; index++) assert.equal((await login(on, `10.1.${Math.floor(index / 200)}.${index + 1}`, `user${index}`)).status, 200);
  const late = await login(on, "10.2.0.1", "late");
  assert.equal(late.status, 200);
  assert.ok(late.jar.has(SESSION));
  // Evicted from memory: without its state cookie it is gone; with it, it comes back.
  assert.equal(await authenticated(on, "10.1.0.1", first.jar, false), false);
  assert.equal(await authenticated(on, "10.1.0.1", first.jar, true), true);
  assert.equal(await authenticated(on, "10.2.0.1", late.jar, false), true);
});

test("um cliente que inunda de logins não impede o login de outro", async () => {
  const on = make();
  let limited = 0;
  for (let index = 0; index < 200; index++) {
    const { status } = await login(on, "10.3.0.1", `flood${index}`);
    if (status === 429) limited++;
    else assert.equal(status, 200);
  }
  assert.ok(limited >= 170);
  const other = await login(on, "10.3.0.2", "teacher");
  assert.equal(other.status, 200);
  assert.ok(other.jar.has(SESSION));
});

test("no máximo 5 sessões em memória por cliente: a sexta expulsa a mais antiga", async () => {
  const on = make();
  const logins = [];
  for (let index = 0; index < 6; index++) {
    const done = await login(on, "10.4.0.1", `user${index}`);
    assert.equal(done.status, 200);
    logins.push(done);
  }
  assert.equal(await authenticated(on, "10.4.0.1", logins[0]!.jar, false), false);
  for (const done of logins.slice(1)) assert.equal(await authenticated(on, "10.4.0.1", done.jar, false), true);
  // Another client is untouched.
  const other = await login(on, "10.4.0.2", "other");
  assert.equal(await authenticated(on, "10.4.0.2", other.jar, false), true);
});

test("sem sinalizadores todos dividem o balde local: sem teto por cliente, só a tabela global", async () => {
  const on = createMoodleApi({ url: BASE, profile: "moodle-4.1.17-lab-ops-v1", fetch: coreSite().fetch });
  const logins = [];
  for (let index = 0; index < 25; index++) {
    const done = await login(on, "6.6.6.6", `user${index}`);
    assert.equal(done.status, 200);
    logins.push(done);
  }
  // Nobody was evicted by a per-client cap: they are still known without the state cookie.
  for (const done of logins) assert.equal(await authenticated(on, "6.6.6.6", done.jar, false), true);
});

test("a conta tem um limite próprio, seja qual for o cliente que tenta", async () => {
  const on = refusing();
  const statuses = [];
  for (let index = 0; index < 14; index++) statuses.push((await login(on, `10.5.0.${index + 1}`, "same-teacher")).status);
  assert.ok(statuses.slice(0, 10).every((status) => status !== 429));
  assert.ok(statuses.slice(10).every((status) => status === 429));
});

test("a sessão expulsa durante o pedido não apaga os cookies da resposta", async () => {
  const site = coreSite();
  let gate: Promise<void> | undefined, release = () => {}, hit = false;
  const fetcher = (async (input, init) => {
    if (gate && new URL(String(input)).pathname === "/my/") {
      const wait = gate;
      gate = undefined;
      hit = true;
      await wait;
    }
    return site.fetch(input, init);
  }) as typeof fetch;
  const on = createMoodleApi({ url: BASE, profile: "moodle-4.1.17-lab-ops-v1", fetch: fetcher, vercel: true });
  const mine = await login(on, "10.6.0.1", "teacher");
  const cookie = [...mine.jar].map(([k, v]) => `${k}=${v}`).join("; ");
  gate = new Promise<void>((resolve) => (release = resolve));
  const pending = on(
    new Request("http://app.local/api/moodle/status", { headers: { cookie, "x-vercel-forwarded-for": "10.6.0.1" } }),
    "status",
  );
  while (!hit) await new Promise((resolve) => setTimeout(resolve, 1));
  for (let index = 0; index < 105; index++) await login(on, `10.7.${Math.floor(index / 200)}.${index + 1}`, `other${index}`);
  release();
  const response = await pending;
  assert.equal((await response.json()).authenticated, true);
  assert.ok(!response.headers.getSetCookie().some((value) => value.includes("Max-Age=0")));
  assert.equal(await authenticated(on, "10.6.0.1", mine.jar, true), true);
});

test("login recusado numa instância que não conhece a sessão não apaga os cookies", async () => {
  const site = coreSite();
  const a = createMoodleApi({ url: BASE, profile: "moodle-4.1.17-lab-ops-v1", fetch: site.fetch, vercel: true });
  const b = refusing();
  const mine = await login(a, "10.8.0.1", "teacher");
  for (let index = 0; index < 10; index++) await login(b, `10.8.1.${index + 1}`, "victim");
  const cookie = [...mine.jar].map(([k, v]) => `${k}=${v}`).join("; ");
  const refused = await b(
    new Request("http://app.local/api/moodle/login", {
      method: "POST",
      headers: { origin: "http://app.local", "content-type": "application/json", cookie, "x-vercel-forwarded-for": "10.8.0.1" },
      body: JSON.stringify({ username: "victim", password: "fictitious" }),
    }),
    "login",
  );
  assert.equal(refused.status, 429);
  assert.deepEqual(refused.headers.getSetCookie(), []);
});

test("a sessão reconstruída ganha sempre um id novo e o cliente que reconstrói demais é contido", async () => {
  const site = coreSite();
  const a = createMoodleApi({ url: BASE, profile: "moodle-4.1.17-lab-ops-v1", fetch: site.fetch, vercel: true });
  const b = createMoodleApi({ url: BASE, profile: "moodle-4.1.17-lab-ops-v1", fetch: site.fetch, vercel: true });
  const mine = await login(a, "10.9.0.1", "teacher");
  const known = mine.jar.get(SESSION)!;
  const request = (ip: string, jar: Map<string, string>) =>
    new Request("http://app.local/api/moodle/courses?q=", {
      headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), "x-vercel-forwarded-for": ip },
    });
  const first = await b(request("10.9.0.1", mine.jar), "courses");
  assert.equal(first.status, 200);
  const issued = first.headers.getSetCookie().find((value) => value.startsWith(`${SESSION}=`))!;
  assert.ok(issued && !issued.startsWith(`${SESSION}=${known};`));
  // Without any id cookie, a rebuild still works and mints an id.
  const bare = new Map([[STATE, mine.jar.get(STATE)!]]);
  const second = await b(request("10.9.0.1", bare), "courses");
  assert.equal(second.status, 200);
  assert.ok(second.headers.getSetCookie().some((value) => value.startsWith(`${SESSION}=`)));
  let refused = 0;
  for (let index = 0; index < 40; index++) {
    const answer = await b(request("10.9.0.1", bare), "courses");
    if (answer.status === 401) {
      refused++;
      assert.deepEqual(answer.headers.getSetCookie(), []);
    }
  }
  assert.ok(refused >= 8);
  // Another client is not affected.
  assert.equal((await b(request("10.9.0.2", bare), "courses")).status, 200);
});

test("estado forjado para outro host: um redirecionamento depois da reconstrução continua preso à instalação", async () => {
  const urls: string[] = [];
  const fetcher = (async (input) => {
    urls.push(String(input));
    return new Response(null, { status: 302, headers: { location: "https://evil.example.net/steal" } });
  }) as typeof fetch;
  const on = createMoodleApi({
    url: BASE,
    fetch: fetcher,
    resolve: async () => [{ address: "93.184.216.34", family: 4 }],
  });
  const forged = sealSession(
    {
      v: 1,
      url: "https://moodle.example.org/",
      cookies: [{ name: "MoodleSession", value: "x", path: "/", secure: false }],
      name: "Forjado",
      exp: Date.now() + 60_000,
    },
    undefined,
  )!;
  const response = await on(
    new Request("http://app.local/api/moodle/course?courseId=4", { headers: { cookie: `${STATE}=${forged}` } }),
    "course",
  );
  assert.equal(response.status, 502);
  assert.equal((await response.json()).issues[0].code, "unsafe_redirect");
  assert.ok(urls.every((url) => url.startsWith("https://moodle.example.org/")));
});
