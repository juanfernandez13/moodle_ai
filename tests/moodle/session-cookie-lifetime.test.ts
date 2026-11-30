// Os cookies da sessão morrem com o navegador (sem Max-Age/Expires); o fim da sessão continua no servidor.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMoodleApi } from "../../src/server/moodle/api.ts";
import { canonicalMoodleUrl, LAB_URL } from "../../src/server/moodle/url-policy.ts";
import { MoodleError } from "../../src/server/moodle/http.ts";
import { BASE, coreSite } from "./core-site.ts";

const SESSION = "moodle_ai_session",
  STATE = "moodle_ai_session_s";

function setup(rotate?: { value: string }) {
  const site = coreSite();
  const fetcher = (async (input, init) => {
    const url = new URL(String(input));
    const response = await site.fetch(input, init);
    if (!rotate || url.pathname === "/login/index.php") return response;
    const headers = new Headers(response.headers);
    headers.append("set-cookie", `MoodleSession=${rotate.value}; path=/; HttpOnly`);
    return new Response(await response.text(), { status: response.status, headers });
  }) as typeof fetch;
  return () => createMoodleApi({ url: BASE, profile: "moodle-4.1.17-lab-ops-v1", fetch: fetcher });
}
const req = (path: string, cookie = "", method = "GET", body?: unknown) =>
  new Request(`https://app.local/api/moodle/${path}`, {
    method,
    headers: {
      ...(method === "POST" ? { origin: "https://app.local", "content-type": "application/json" } : {}),
      ...(cookie ? { cookie } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
function attributes(response: Response, name: string): string[] | undefined {
  const raw = response.headers.getSetCookie().find((value) => value.startsWith(`${name}=`));
  return raw?.split(";").map((part) => part.trim()).slice(1);
}
function assertSessionCookie(response: Response, name: string) {
  const attrs = attributes(response, name);
  assert.ok(attrs, `${name} was set`);
  assert.deepEqual(attrs, ["Path=/api/moodle", "HttpOnly", "SameSite=Strict", "Secure"], name);
  assert.ok(!attrs.some((value) => /^(max-age|expires)/i.test(value)), `${name} has no lifetime`);
}
const pairs = (response: Response) =>
  response.headers.getSetCookie().map((value) => value.split(";")[0]!).join("; ");

test("login sets both cookies as browser-session cookies", async () => {
  const on = setup()();
  const login = await on(req("login", "", "POST", { username: "lab-admin", password: "fictitious" }), "login");
  assert.equal(login.status, 200);
  assertSessionCookie(login, SESSION);
  assertSessionCookie(login, STATE);
});

test("a rehydrated request refreshes cookies without Max-Age or Expires", async () => {
  const make = setup({ value: "rotated-cookie" });
  const a = make(),
    b = make();
  const login = await a(req("login", "", "POST", { username: "lab-admin", password: "fictitious" }), "login");
  const rebuilt = await b(req("course?courseId=4", pairs(login)), "course");
  assert.equal(rebuilt.status, 200);
  const set = rebuilt.headers.getSetCookie();
  assert.ok(set.length > 0, "the rebuilt session sets cookies");
  for (const value of set) assert.ok(!/;\s*(max-age|expires)=/i.test(value) || /Max-Age=0/.test(value), value);
  assertSessionCookie(rebuilt, SESSION);
  if (attributes(rebuilt, STATE)) assertSessionCookie(rebuilt, STATE);
});

test("logout still clears both cookies", async () => {
  const on = setup()();
  const login = await on(req("login", "", "POST", { username: "lab-admin", password: "fictitious" }), "login");
  const out = await on(req("logout", pairs(login), "POST"), "logout");
  for (const name of [SESSION, STATE]) {
    const attrs = attributes(out, name);
    assert.ok(attrs, `${name} cleared`);
    assert.ok(attrs.includes("Max-Age=0"), `${name} cleared`);
    assert.ok(attrs.includes("HttpOnly") && attrs.includes("Path=/api/moodle"));
  }
});

test("the lab address is exempt from the URL policy only outside production", () => {
  const before = process.env.NODE_ENV;
  const env = process.env as Record<string, string | undefined>;
  try {
    for (const mode of [undefined, "development", "test"]) {
      if (mode === undefined) delete env.NODE_ENV;
      else env.NODE_ENV = mode;
      assert.equal(canonicalMoodleUrl(LAB_URL).href, LAB_URL, String(mode));
    }
    env.NODE_ENV = "production";
    assert.throws(
      () => canonicalMoodleUrl(LAB_URL),
      (error) => error instanceof MoodleError && error.code === "unsafe_moodle_url",
    );
  } finally {
    if (before === undefined) delete env.NODE_ENV;
    else env.NODE_ENV = before;
  }
});
