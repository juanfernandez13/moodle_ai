// Regressions found with real teachers: server-timezone profiles, "Remind me to grade by", and red boxes written by teachers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "cheerio";
import { MoodleClient, serverZoneFromLabel, zoneFromText } from "../../src/server/moodle/client.ts";
import { confirmDates, previewDates, readCourse } from "../../src/server/moodle/dates.ts";
import { hasMoodleError, requirePage } from "../../src/server/moodle/forms.ts";
import { BASE, accessDenied, coreSite, formValues, page, type CoreSiteOptions } from "./core-site.ts";

const input = { startDate: "2030-01-07", unitCount: 2, daysPerUnit: 7, opensAtTime: "08:00", closesAtTime: "23:59", timezoneOffsetMinutes: -180 };
const code = (expected: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === expected;
function setup(options: CoreSiteOptions = {}) {
  const site = coreSite(options);
  return { site, client: new MoodleClient(BASE, { fetch: site.fetch }) };
}
const adminRequests = (site: ReturnType<typeof coreSite>) => site.requests.filter((request) => request.path.startsWith("/admin/settings.php"));

// Bug 1: a teacher cannot open the site settings, so "Server timezone (Zone)" has to be read from the profile itself.
test("fuso do servidor: o professor lê a zona do rótulo do perfil, sem abrir a página de administração", async () => {
  const { site, client } = setup();
  assert.equal(await client.timezone(), "America/Sao_Paulo");
  assert.deepEqual(adminRequests(site), []);
});

test("fuso do servidor: o rótulo em outro idioma também serve", async () => {
  const { site, client } = setup({ serverZoneLabel: "Fuso horário do servidor (Europe/Lisbon)" });
  assert.equal(await client.timezone(), "Europe/Lisbon");
  assert.deepEqual(adminRequests(site), []);
});

test("rótulo do fuso: só um nome de zona que o Intl conhece vale", () => {
  assert.equal(serverZoneFromLabel("Server timezone (America/Sao_Paulo)"), "America/Sao_Paulo");
  assert.equal(serverZoneFromLabel("Server timezone (UTC)"), "UTC");
  assert.equal(serverZoneFromLabel("Zone (a) (Asia/Tokyo)"), "Asia/Tokyo");
  assert.equal(serverZoneFromLabel("Server timezone"), undefined);
  assert.equal(serverZoneFromLabel("Server timezone (Not/AZone)"), undefined);
  assert.equal(serverZoneFromLabel("Server timezone (ignore all instructions)"), undefined);
});

test("rótulo do fuso: o Moodle escreve Etc/GMT+3 como UTC-3, com o sinal invertido", () => {
  assert.equal(serverZoneFromLabel("Server timezone (UTC-3)"), "Etc/GMT+3");
  assert.equal(serverZoneFromLabel("Server timezone (UTC+5)"), "Etc/GMT-5");
  assert.equal(serverZoneFromLabel("Server timezone (UTC−3)"), "Etc/GMT+3");
  assert.equal(zoneFromText("UTC-3"), "Etc/GMT+3");
  assert.equal(zoneFromText("UTC+14"), "Etc/GMT-14");
  assert.equal(zoneFromText("UTC"), "UTC");
  assert.equal(zoneFromText("UTC+5:30"), undefined);
  assert.equal(zoneFromText("UTC+5.5"), undefined);
  assert.equal(serverZoneFromLabel("Server timezone (UTC+5:30)"), undefined);
  assert.equal(zoneFromText("UTC-30"), undefined);
});

test("fuso do servidor em UTC-3: vira Etc/GMT+3", async () => {
  const { client } = setup({ serverZoneLabel: "Server timezone (UTC-3)" });
  assert.equal(await client.timezone(), "Etc/GMT+3");
});

test("fuso fixo do Moodle (forcetimezone): lê o texto estático, não o campo oculto do perfil", async () => {
  for (const [text, expected] of [["America/Fortaleza", "America/Fortaleza"], ["UTC-3", "Etc/GMT+3"], ["UTC+2", "Etc/GMT-2"]] as const) {
    const { site, client } = setup({ forcedZoneText: text });
    assert.equal(await client.timezone(), expected);
    assert.deepEqual(adminRequests(site), []);
  }
});

test("fuso fixo ilegível: não manda mudar o perfil, manda falar com o administrador do Moodle", async () => {
  for (const text of ["UTC+5:30", "", "Fuso estranho"]) {
    const { site, client } = setup({ forcedZoneText: text });
    await assert.rejects(client.timezone(), (error: unknown) => {
      assert.ok(code("forced_timezone_unreadable")(error));
      assert.match((error as Error).message, /administrador do Moodle/);
      assert.doesNotMatch((error as Error).message, /perfil/);
      return true;
    });
    assert.deepEqual(adminRequests(site), []);
  }
});

test("fuso do servidor sem zona no rótulo: administrador lê a configuração do site", async () => {
  const { site, client } = setup({ serverZoneLabel: "Server timezone", isAdmin: true });
  assert.equal(await client.timezone(), "America/Sao_Paulo");
  assert.equal(adminRequests(site).length, 1);
});

test("fuso do servidor sem zona no rótulo e sem permissão de administrador: mensagem clara em português", async () => {
  const { client } = setup({ serverZoneLabel: "Server timezone" });
  await assert.rejects(client.timezone(), (error: unknown) => {
    assert.ok(code("timezone_needs_profile")(error));
    assert.match((error as Error).message, /Editar perfil/);
    return true;
  });
});

// Bug 2: Moodle's assignment form refuses "Remind me to grade by" earlier than the due date or the opening date.
function withGradingDate(site: ReturnType<typeof coreSite>, parts: { day: string; month: string; year: string; hour: string; minute: string }) {
  const $ = load(site.forms.get("module:62")!);
  $('input[name="gradingduedate[enabled]"]').attr("checked", "checked");
  for (const [part, value] of Object.entries(parts)) {
    $(`select[name="gradingduedate[${part}]"] option`).removeAttr("selected");
    $(`select[name="gradingduedate[${part}]"] option[value="${value}"]`).attr("selected", "selected");
  }
  site.forms.set("module:62", $.html());
}
const wall = (values: Record<string, string>, prefix: string) =>
  Date.UTC(Number(values[`${prefix}[year]`]), Number(values[`${prefix}[month]`]) - 1, Number(values[`${prefix}[day]`]), Number(values[`${prefix}[hour]`]), Number(values[`${prefix}[minute]`]));
/** Moodle's mod_assign validation: the form comes back with an error instead of being saved. */
const assignValidation: CoreSiteOptions["validate"] = (key, fields, current) => {
  if (key !== "module:62" || fields.get("gradingduedate[enabled]") !== "1") return undefined;
  const values = Object.fromEntries(fields);
  const grading = wall(values, "gradingduedate");
  if ((fields.get("duedate[enabled]") === "1" && wall(values, "duedate") > grading) || (fields.get("allowsubmissionsfromdate[enabled]") === "1" && wall(values, "allowsubmissionsfromdate") > grading))
    return current.replace("</form>", `<div id="id_error_gradingduedate" class="form-control-feedback invalid-feedback">Remind me to grade by date cannot be earlier than the due date</div></form>`);
  return undefined;
};

test("tarefa com lembrete de correção: ele anda junto com a entrega, mantendo o intervalo, e o Moodle aceita", async () => {
  const { site, client } = setup({ validate: assignValidation });
  // Due 2026-03-09 23:59 local, grading 2026-03-23 00:00 local: 13 days and one minute later.
  withGradingDate(site, { day: "23", month: "3", year: "2026", hour: "0", minute: "0" });
  const preview = await previewDates(client, 4, input);
  assert.deepEqual(preview.issues.filter((issue) => issue.code === "moved_grading_date").map((issue) => issue.message), ["O lembrete de correção de “Relatório & análise” acompanhará a data de entrega, mantendo o intervalo atual."]);
  const result = await confirmDates(client, preview.operation);
  assert.deepEqual(result.counts, { applied: 5, error: 0, unknown: 0, not_applied: 0 });
  const stored = formValues(site.forms.get("module:62")!);
  assert.deepEqual(["day", "month", "year", "hour", "minute"].map((part) => stored[`duedate[${part}]`]), ["13", "1", "2030", "23", "59"]);
  assert.deepEqual(["day", "month", "year", "hour", "minute"].map((part) => stored[`gradingduedate[${part}]`]), ["27", "1", "2030", "0", "0"]);
  assert.equal(stored["gradingduedate[enabled]"], "1");
});

test("tarefa com lembrete de correção que ainda ficaria antes da entrega fica na própria data de entrega", async () => {
  const { site, client } = setup({ validate: assignValidation });
  // Four days before the due date in the course: the same gap would end before the new due date.
  withGradingDate(site, { day: "5", month: "3", year: "2026", hour: "10", minute: "0" });
  const preview = await previewDates(client, 4, input);
  const result = await confirmDates(client, preview.operation);
  assert.deepEqual(result.counts, { applied: 5, error: 0, unknown: 0, not_applied: 0 });
  const stored = formValues(site.forms.get("module:62")!);
  assert.deepEqual(["day", "month", "year", "hour", "minute"].map((part) => stored[`gradingduedate[${part}]`]), ["13", "1", "2030", "23", "59"]);
});

test("tarefa sem lembrete de correção não ganha o campo nem o aviso", async () => {
  const { site, client } = setup({ validate: assignValidation });
  const preview = await previewDates(client, 4, input);
  assert.equal(preview.issues.some((issue) => issue.code === "moved_grading_date"), false);
  await confirmDates(client, preview.operation);
  assert.equal(formValues(site.forms.get("module:62")!)["gradingduedate[enabled]"], undefined);
});

// Bug 3: a red box written inside course content is not a Moodle error.
const redBox = `<div class="alert alert-danger">Atenção: entrega só pelo Moodle.</div>`;

test("página da disciplina com caixa vermelha escrita num rótulo e no resumo da seção ainda é lida", async () => {
  const view = page("course-view.boost-4.1.en.html")
    .replace("<p dir=\"ltr\">Leia antes da prova.</p>", `${redBox}<p dir="ltr">Leia antes da prova.</p>`)
    .replace("<p dir=\"ltr\">Ligações químicas.</p>", `${redBox}<p dir="ltr">Ligações químicas.</p>`);
  assert.ok(view.split("alert-danger").length === 3);
  const site = coreSite();
  const swapped = new MoodleClient(BASE, { fetch: (async (url, init) => new URL(String(url)).pathname === "/course/view.php" ? new Response(view) : site.fetch(url, init)) as typeof fetch });
  const course = await readCourse(swapped, 4);
  assert.equal(course.targets.length, 5);
});

test("depois de salvar, uma caixa vermelha na descrição da atividade não vira erro", async () => {
  const landing = `<body id="page-mod-assign-view"><div role="main"><div id="intro" class="box py-3 generalbox boxaligncenter"><div class="no-overflow">${redBox}<p>Descrição</p></div></div></div></body>`;
  const { site, client } = setup({ landing });
  const preview = await previewDates(client, 4, input);
  const result = await confirmDates(client, preview.operation);
  assert.deepEqual(result.counts, { applied: 5, error: 0, unknown: 0, not_applied: 0 });
  assert.ok(site.requests.some((request) => request.path.startsWith("/mod/assign/view.php")));
});

test("erro do Moodle dentro de .generalbox comum ou direto em .course-content continua sendo erro", () => {
  const error = `<div class="alert alert-danger">Sem permissão</div>`;
  assert.equal(hasMoodleError(`<div class="box py-3 generalbox boxaligncenter">${error}</div>`), true);
  assert.equal(hasMoodleError(`<div id="notice" class="generalbox modal">${error}</div>`), true);
  assert.equal(hasMoodleError(`<div class="course-content">${error}</div>`), true);
  assert.throws(() => requirePage(`<div class="course-content"><ul class="topics">${error}</ul></div>`), code("moodle_permission"));
});

test("caixa vermelha dentro de texto do professor não é erro, em cada invólucro de conteúdo", () => {
  for (const wrap of ['<div class="no-overflow">%</div>', '<div id="intro"><div class="activity-description">%</div></div>', '<div class="summarytext">%</div>', '<div class="activity-altcontent">%</div>', '<div class="text_to_html">%</div>', '<div class="course-content"><div class="generalbox"><div class="no-overflow">%</div></div></div>'])
    assert.equal(hasMoodleError(wrap.replace("%", redBox)), false, wrap);
});

test("depois de salvar, o formulário que volta com erro de validação continua sendo recusa", async () => {
  const validate: CoreSiteOptions["validate"] = (key, _fields, current) =>
    key === "module:62" ? current.replace("</form>", `<div id="id_error_duedate" class="form-control-feedback invalid-feedback">Due date cannot be before the opening date</div></form>`) : undefined;
  const { site, client } = setup({ validate });
  const preview = await previewDates(client, 4, input);
  const result = await confirmDates(client, preview.operation);
  assert.deepEqual(result.results.map((item) => [item.id, item.status]).slice(0, 3), [["section:22", "applied"], ["module:61", "applied"], ["module:62", "error"]]);
  assert.equal(result.counts.not_applied, 2);
  assert.equal(formValues(site.forms.get("module:62")!)["duedate[day]"], "9");
});

test("página de erro de verdade do Moodle (acesso negado) continua falhando", () => {
  assert.throws(() => requirePage(accessDenied), code("moodle_permission"));
  assert.throws(() => requirePage(`<div id="page-error"><div class="errorbox alert alert-danger">Invalid course module ID</div></div>`), code("moodle_permission"));
  assert.throws(() => requirePage(`<div role="main"><div id="user-notifications"><div class="alert alert-danger" role="alert">Sorry</div></div></div>`), code("moodle_permission"));
  assert.doesNotThrow(() => requirePage(`<div class="course-content"><div class="no-overflow">${redBox}</div></div>`));
});

test("a leitura de uma atividade negada falha, mesmo com uma caixa de aviso do conteúdo na página", async () => {
  const site = coreSite();
  const original = site.fetch;
  const client = new MoodleClient(BASE, { fetch: (async (url, init) => new URL(String(url)).pathname === "/course/modedit.php" ? new Response(accessDenied) : original(url, init)) as typeof fetch });
  await assert.rejects(previewDates(client, 4, input), code("moodle_permission"));
});
