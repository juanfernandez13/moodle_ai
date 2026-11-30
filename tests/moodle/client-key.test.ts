import { test } from "node:test";
import assert from "node:assert/strict";
import { clientKey } from "../../src/server/moodle/client-key.ts";

const headers = (values: Record<string, string>) => new Headers(values);
const off = { vercel: false, trustProxy: false };

test("sem opções, cabeçalhos escritos pelo cliente são ignorados", () => {
  assert.equal(
    clientKey(headers({ "x-forwarded-for": "1.2.3.4", "x-real-ip": "5.6.7.8", "x-vercel-forwarded-for": "9.9.9.9" }), off),
    "local",
  );
});

test("na Vercel vale só x-vercel-forwarded-for, o primeiro valor, se for um IP", () => {
  const on = { vercel: true, trustProxy: false };
  assert.equal(clientKey(headers({ "x-vercel-forwarded-for": " 203.0.113.7 , 10.0.0.1" }), on), "203.0.113.7");
  assert.equal(clientKey(headers({ "x-vercel-forwarded-for": "2001:db8::1" }), on), "2001:db8:0:0::/64");
  assert.equal(clientKey(headers({ "x-forwarded-for": "1.2.3.4" }), on), "local");
  assert.equal(clientKey(headers({ "x-vercel-forwarded-for": "not-an-ip" }), on), "local");
  assert.equal(clientKey(headers({}), on), "local");
});

test("com MOODLE_TRUST_PROXY, x-real-ip e depois x-forwarded-for", () => {
  const trusted = { vercel: false, trustProxy: true };
  assert.equal(clientKey(headers({ "x-real-ip": "198.51.100.4", "x-forwarded-for": "1.2.3.4" }), trusted), "198.51.100.4");
  assert.equal(clientKey(headers({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" }), trusted), "1.2.3.4");
  assert.equal(clientKey(headers({ "x-vercel-forwarded-for": "1.2.3.4" }), trusted), "local");
});

test("valores malformados viram local", () => {
  const trusted = { vercel: false, trustProxy: true };
  for (const value of ["", " ", "abc", "1.2.3", "1.2.3.4.5", "999.1.1.1", "1.2.3.4:80", "<script>", "a".repeat(500), ",1.2.3.4"])
    assert.equal(clientKey(headers({ "x-forwarded-for": value, "x-real-ip": value }), trusted), "local", value.slice(0, 20));
});

test("IPv6 vale pelo /64 e IPv4 mapeado vale como IPv4", () => {
  const on = { vercel: true, trustProxy: false };
  const key = (value: string) => clientKey(headers({ "x-vercel-forwarded-for": value }), on);
  assert.equal(key("2001:db8:aaaa:bbbb::1"), key("2001:db8:aaaa:bbbb:1:2:3:4"));
  assert.equal(key("2001:db8:aaaa:bbbb:ffff:ffff:ffff:ffff"), key("2001:DB8:AAAA:BBBB:0:0:0:1"));
  assert.notEqual(key("2001:db8:aaaa:bbbb::1"), key("2001:db8:aaaa:bbbc::1"));
  assert.equal(key("::ffff:203.0.113.9"), "203.0.113.9");
  assert.equal(key("::ffff:cb00:7109"), "203.0.113.9");
  assert.equal(key("203.0.113.9"), "203.0.113.9");
});
