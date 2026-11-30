// "Ver métricas": os números saem das páginas que o professor da disciplina já vê. A trava é o relatório de notas desta
// disciplina: se ele não abre, nada é lido nem devolvido. As marcações abaixo copiam as do Moodle 4.1 do lab (curso 22,
// alunos fictícios), só com o que o leitor usa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MoodleClient } from '../../src/server/moodle/client.ts';
import { MoodleError } from '../../src/server/moodle/http.ts';
import { createMoodleApi } from '../../src/server/moodle/api.ts';
import {
  lastAccessSeconds,
  moodleNumber,
  parseCsv,
  rangeMaximum,
  readCompletion,
  readMetrics,
} from '../../src/server/moodle/metrics.ts';
import { BASE, page } from './core-site.ts';

const html = (body: string, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html' } });
const csv = (body: string) => new Response(body, { status: 200, headers: { 'content-type': 'text/csv' } });
const redirect = (to: string) => new Response(null, { status: 303, headers: { location: `${BASE}${to}` } });

const STUDENTS: [number, string, string, string[]][] = [
  // id, nome, e-mail, notas (Tarefa 1, Tarefa 2, Quiz 1, total)
  [48, 'Diego Amostra', 'lab.aluno4@example.invalid', ['-', '-', '-', '-']],
  [45, 'Ana Exemplo', 'lab.aluno1@example.invalid', ['9.00', '-', '10.00', '19.00']],
  [47, 'Carla Fictícia', 'lab.aluno3@example.invalid', ['5.00', '-', '0.00', '5.00']],
  [49, 'Elisa Modelo', 'lab.aluno5@example.invalid', ['-', '-', '10.00', '10.00']],
  [50, 'Fábio Simulado', 'lab.aluno6@example.invalid', ['-', '-', '-', '-']],
  [46, 'Bruno Teste', 'lab.aluno2@example.invalid', ['7.50', '-', '5.00', '12.50']],
];
const initials = (name: string) => name.split(' ').map(part => part[0]).join('');
const ITEMS = [['52', `${BASE}/mod/assign/view.php?id=70`, 'Tarefa 1 - Mapa conceitual (vencida)'], ['53', `${BASE}/mod/assign/view.php?id=71`, 'Tarefa 2 - Relatório (prazo em 7 dias)'], ['54', `${BASE}/mod/quiz/grade.php?id=72&amp;itemnumber=0`, 'Quiz 1 - Conceitos básicos']];

const grader = `<body id="page-grade-report-grader-index"><div class="page-header-headings"><h1>Laboratório de Métricas 2026.1 (fictício): View: Grader report</h1></div>
<table id="user-grades" class="gradereport-grader-table"><tbody>
<tr class="heading"><th class="header c0">First name / Last name</th><th class="cell c1"></th><th class="userfield useremail cell c2">Email address</th>
${ITEMS.map(([id, href, name], index) => `<th data-itemid="${id}" class="item catlevel1 highlightable i${id} cell c${index + 3}"><a href="${href}" title="Link to activity">${name}</a></th>`).join('')}
<th data-itemid="51" class="courseitem catlevel1 highlightable i51 cell c6 lastcol">Course total</th></tr>
${STUDENTS.map(([id, name, email, grades]) => `<tr class="userrow" data-uid="${id}"><th class="header user cell c0"><a class="username" href="${BASE}/user/view.php?id=${id}&amp;course=22"><span class="userinitials size-35">${initials(name)}</span>${name}</a></th><td class="userreport cell c1"></td><td class="userfield useremail cell c2">${email}</td>${grades.map((grade, index) => `<td data-itemid="${['52', '53', '54', '51'][index]}" class="grade cell">${grade}</td>`).join('')}</tr>`).join('\n')}
<tr class="avg r0 lastrow"><th>Overall average</th><td>7.17</td><td>-</td><td>6.25</td><td>11.63</td></tr>
</tbody></table></body>`;

const userReport = `<table class="user-grade generaltable"><thead><tr><th class="column-itemname">Grade item</th><th class="column-range">Range</th></tr></thead><tbody>
<tr><th class="column-itemname"><a href="${BASE}/mod/assign/view.php?id=70">Tarefa 1</a></th><td class="column-grade">9.00</td><td class="column-range">0–10</td></tr>
<tr><th class="column-itemname"><a href="${BASE}/mod/assign/view.php?id=71">Tarefa 2</a></th><td class="column-grade">-</td><td class="column-range">0–10</td></tr>
<tr><th class="column-itemname"><a href="${BASE}/mod/quiz/grade.php?id=72&amp;itemnumber=0&amp;userid=45">Quiz 1</a></th><td class="column-grade">10.00</td><td class="column-range">0–10</td></tr>
<tr><th class="column-itemname">Course total</th><td class="column-range">0–20</td></tr></tbody></table>`;

const ACCESS: Record<number, [string, string]> = {
  48: ['["2"]', '9 days 4 hours'], 45: ['["1"]', '4 hours 10 mins'], 47: ['["1"]', '4 days 4 hours'],
  49: ['["2"]', '15 days 4 hours'], 50: ['["2"]', 'Never'], 46: ['["1"]', '1 day 4 hours'],
};
const participants = `<div data-region="participant-count">7 participants found</div><table id="participants"><thead><tr>
<th class="header c0"><input type="checkbox"></th><th class="header c1"><a data-sortby="firstname">First name</a></th><th class="header c2"><a data-sortby="email">Email</a></th>
<th class="header c3">Roles</th><th class="header c4">Groups</th><th class="header c5"><a data-sortby="lastaccess">Last access to course</a></th><th class="header c6">Status</th></tr></thead><tbody>
${[...STUDENTS.map(([id, name]) => [id, name] as const), [3, 'Marta Cavalcante Ramos'] as const].map(([id, name]) => {
  const [groups, access] = ACCESS[id] ?? ['[]', '1 sec'];
  const group = groups === '["1"]' ? 'Polo Fortaleza (fictício)' : groups === '["2"]' ? 'Polo Sobral (fictício)' : 'No groups';
  return `<tr><td class="cell c0"><input type="checkbox"></td><th class="cell c1"><a href="${BASE}/user/view.php?id=${id}&amp;course=22"><span class="userinitials">${initials(name)}</span>${name}</a></th><td class="cell c2">x@example.invalid</td><td class="cell c3">Student</td><td class="cell c4"><span class="inplaceeditable" data-itemtype="user_groups" data-value='${groups}'><a href="#">${group}</a></span></td><td class="cell c5">${access}</td><td class="cell c6">Active</td></tr>`;
}).join('\n')}
<tr class="emptyrow"><td></td></tr><tr class="emptyrow"><td></td></tr></tbody></table>`;

const completion = `,"Email address","Tarefa 1 - Mapa conceitual (vencida)","","Tarefa 2 - Relatório (prazo em 7 dias)","","Quiz 1 - Conceitos básicos",""
"Diego Amostra","lab.aluno4@example.invalid","Completed","2026-11-30 18:53:56","Not completed","","Not completed",""
"Ana Exemplo","lab.aluno1@example.invalid","Completed","2026-11-30 18:53:56","Not completed","","Completed","2026-11-30 18:53:57"
"Carla Fictícia","lab.aluno3@example.invalid","Completed","2026-11-30 18:53:56","Not completed","","Completed","2026-11-30 18:53:57"
"Elisa Modelo","lab.aluno5@example.invalid","Not completed","","Not completed","","Completed","2026-11-30 18:53:57"
"Fábio Simulado","lab.aluno6@example.invalid","Not completed","","Not completed","","Not completed",""
"Bruno Teste","lab.aluno2@example.invalid","Completed","2026-11-30 18:53:56","Not completed","","Completed","2026-11-30 18:53:57"
`;

const assignIndex = `<div id="region-main"><table class="generaltable"><thead><tr><th class="c0">Topic</th><th class="c1">Assignments</th><th class="c2">Due date</th><th class="c3">Submission</th><th class="c4">Grade</th></tr></thead><tbody>
<tr><td class="cell c0">Topic 1</td><td class="cell c1"><a href="${BASE}/mod/assign/view.php?id=70">Tarefa 1 - Mapa conceitual (vencida)</a></td><td class="cell c2">Friday, 27 November 2026, 6:53 PM</td><td class="cell c3">4</td><td class="cell c4">Needs grading: 1</td></tr>
<tr><td class="cell c0">Topic 2</td><td class="cell c1"><a href="${BASE}/mod/assign/view.php?id=71">Tarefa 2 - Relatório (prazo em 7 dias)</a></td><td class="cell c2">Monday, 7 December 2026, 6:53 PM</td><td class="cell c3">0</td><td class="cell c4">Needs grading: 0</td></tr>
</tbody></table></div>`;

const STATUS70: Record<number, string> = {
  45: '<div class="submissionstatussubmitted">Submitted for grading</div><div class="submissiongraded">Graded</div>',
  46: '<div class="submissionstatussubmitted">Submitted for grading</div>',
  47: '<div class="submissionstatussubmitted">Submitted for grading</div>',
  48: '<div class="submissionstatussubmitted">Submitted for grading</div><div class="latesubmission">2 days late</div>',
  49: '<div class="submissionstatus">No submission</div><div class="overduesubmission">Assignment is overdue by: 3 days 4 hours</div>',
  50: '<div class="submissionstatus">No submission</div><div class="overduesubmission">Assignment is overdue by: 3 days 4 hours</div>',
};
const grading = (statuses: Record<number, string>) => `<table class="flexible table generaltable"><tbody>
${Object.entries(statuses).map(([id, status]) => `<tr class="user${id}"><td class="cell c2">x</td><td class="cell c4">${status}</td></tr>`).join('\n')}
<tr class="emptyrow"><td></td></tr></tbody></table>`;
const grading71 = grading(Object.fromEntries(STUDENTS.map(([id]) => [id, '<div class="submissionstatus">No submission</div>'])));

type Pages = Record<string, () => Response>;
const TEACHER: Pages = {
  '/grade/report/grader/index.php?id=22': () => html(grader),
  '/grade/report/user/index.php?id=22&userid=48': () => html(userReport),
  '/user/index.php?id=22&perpage=106': () => html(participants),
  '/report/progress/index.php?course=22&format=csv': () => csv(completion),
  '/mod/assign/index.php?id=22': () => html(assignIndex),
  '/mod/assign/view.php?id=70&action=grading': () => html(grading(STATUS70)),
  '/mod/assign/view.php?id=71&action=grading': () => html(grading71),
};

function fakeMoodle(pages: Pages) {
  const asked: string[] = [];
  let signedIn = false;
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input)), path = `${url.pathname}${url.search}`;
    if (url.pathname === '/login/index.php') {
      if (init?.method !== 'POST') return html(page('login.html'));
      signedIn = true;
      return redirect('/my/');
    }
    if (url.pathname === '/my/') return html(page('dashboard.html'));
    if (signedIn) asked.push(path);
    return pages[path]?.() ?? html('<p>not found</p>', 404);
  };
  return { asked, fetch };
}
async function teacher(pages: Pages) {
  const site = fakeMoodle(pages);
  const client = new MoodleClient(BASE, { fetch: site.fetch });
  await client.login('prof.marta', 'fictitious');
  return { client, asked: site.asked };
}
const code = (expected: string) => (error: unknown) => error instanceof MoodleError && error.code === expected;

test('números do Moodle em inglês e em português', () => {
  assert.equal(moodleNumber('9.00'), 9);
  assert.equal(moodleNumber('9,50'), 9.5);
  assert.equal(moodleNumber('1.234,50'), 1234.5);
  assert.equal(moodleNumber('1,234.50'), 1234.5);
  assert.equal(moodleNumber('-'), null);
  assert.equal(moodleNumber('A+'), null);
  assert.equal(rangeMaximum('0–10'), 10);
  assert.equal(rangeMaximum('0,00 - 100,00'), 100);
  assert.equal(lastAccessSeconds('9 days 4 hours'), 9 * 86_400 + 4 * 3600);
  assert.equal(lastAccessSeconds('4 hours 10 mins'), 4 * 3600 + 600);
  assert.equal(lastAccessSeconds('1 sec'), 1);
  assert.equal(lastAccessSeconds('2 dias 3 horas'), 2 * 86_400 + 3 * 3600);
  assert.equal(lastAccessSeconds('1 ano 2 dias'), 367 * 86_400);
  assert.equal(lastAccessSeconds('Never'), null);
  assert.equal(lastAccessSeconds('Nunca'), null);
});

test('CSV com aspas, vírgulas e quebras de linha; conclusão contada pela data, em qualquer idioma', () => {
  assert.deepEqual(parseCsv('a,"b, c","d ""e"""\r\n"f\ng",h\n'), [['a', 'b, c', 'd "e"'], ['f\ng', 'h']]);
  const read = readCompletion(completion);
  assert.equal(read?.activities, 3);
  assert.equal(read?.done.get('e:lab.aluno1@example.invalid'), 2);
  assert.equal(read?.done.get('e:lab.aluno6@example.invalid'), 0);
  // Conclusão desligada: o Moodle devolve uma página de erro, não um CSV.
  assert.equal(readCompletion('<!DOCTYPE html><html><body>Completion is not enabled</body></html>'), null);
});

test('professora da disciplina: notas de 0 a 10, último acesso, grupos, conclusão e quem não entregou a tarefa vencida', async () => {
  const { client, asked } = await teacher(TEACHER);
  const metrics = await readMetrics(client, 22, () => new Date('2026-11-30T21:00:00Z'));
  // A primeira página pedida é sempre a trava.
  assert.equal(asked[0], '/grade/report/grader/index.php?id=22');
  assert.equal(metrics.courseId, 22);
  assert.equal(metrics.readAt, '2026-11-30T21:00:00.000Z');
  assert.equal(metrics.completionActivities, 3);
  assert.deepEqual(metrics.notes, []);
  const by = (name: string) => metrics.students.find(student => student.name === name)!;
  assert.equal(metrics.students.length, 6);
  assert.deepEqual(by('Ana Exemplo'), { id: 45, name: 'Ana Exemplo', group: 'Polo Fortaleza (fictício)', lastAccess: 4 * 3600 + 600, grade: 9.5, completed: 2, missing: [] });
  assert.deepEqual(by('Fábio Simulado'), { id: 50, name: 'Fábio Simulado', group: 'Polo Sobral (fictício)', lastAccess: null, grade: null, completed: 0, missing: [70] });
  assert.equal(by('Carla Fictícia').grade, 2.5);
  assert.equal(by('Bruno Teste').grade, 6.25);
  assert.deepEqual(by('Elisa Modelo').missing, [70]);
  // Entregou atrasado não é pendência.
  assert.deepEqual(by('Diego Amostra').missing, []);
  assert.deepEqual(metrics.activities, [
    { cmid: 70, kind: 'assign', name: 'Tarefa 1 - Mapa conceitual (vencida)', due: 'Friday, 27 November 2026, 6:53 PM', average: 7.17, done: 4, overdue: 2 },
    { cmid: 71, kind: 'assign', name: 'Tarefa 2 - Relatório (prazo em 7 dias)', due: 'Monday, 7 December 2026, 6:53 PM', average: null, done: 0, overdue: 0 },
    { cmid: 72, kind: 'quiz', name: 'Quiz 1 - Conceitos básicos', due: '', average: 6.25, done: 4, overdue: 0 },
  ]);
  // Nada de e-mail na resposta.
  assert.doesNotMatch(JSON.stringify(metrics), /@/);
});

test('sem o relatório de notas desta disciplina, nada é lido: 404 do aluno, convite de inscrição, página de erro, outra disciplina', async () => {
  const refusals: Record<string, () => Response> = {
    aluno: () => html('<body id="page-grade-report-grader-index"><p class="errormessage">Sorry, but you do not currently have permissions to do that (View grader report).</p></body>', 404),
    inscrição: () => redirect('/enrol/index.php?id=22'),
    'erro com 200': () => html('<body id="page-grade-report-grader-index"><div class="errorbox alert alert-danger"><p class="errormessage">nopermission</p></div></body>'),
    'outra disciplina': () => redirect('/grade/report/grader/index.php?id=23'),
    'proibido 403': () => html('forbidden', 403),
  };
  for (const [name, refusal] of Object.entries(refusals)) {
    const { client, asked } = await teacher({
      ...TEACHER,
      '/grade/report/grader/index.php?id=22': refusal,
      '/grade/report/grader/index.php?id=23': () => html(grader),
      '/enrol/index.php?id=22': () => html('<body id="page-enrol-index">Enrolment options</body>'),
    });
    await assert.rejects(readMetrics(client, 22), code('metrics_forbidden'), name);
    // Nenhuma outra página (Participantes, conclusão, envios) foi pedida.
    assert.deepEqual(asked.filter(path => !/grade\/report\/grader|enrol\/index/.test(path)), [], name);
  }
});

test('sessão vencida no meio da leitura vira session_expired, não "sem permissão"', async () => {
  const { client } = await teacher({ ...TEACHER, '/user/index.php?id=22&perpage=106': () => html(page('login.html')) });
  await assert.rejects(readMetrics(client, 22), code('session_expired'));
});

test('uma página que falha depois da trava vira um aviso, e o resto aparece', async () => {
  const { client } = await teacher({ ...TEACHER, '/user/index.php?id=22&perpage=106': () => html('oops', 500), '/report/progress/index.php?course=22&format=csv': () => html('<html><body>Completion not enabled</body></html>') });
  const metrics = await readMetrics(client, 22);
  assert.equal(metrics.students.length, 6);
  assert.equal(metrics.completionActivities, null);
  assert.equal(metrics.students[0]!.completed, null);
  assert.equal(metrics.students[0]!.lastAccess, null);
  assert.deepEqual(metrics.notes, ['O último acesso e os grupos não puderam ser lidos.']);
});

test('a rota: só GET, só um courseId válido, 401 sem login, 403 sem permissão e sem dado nenhum', async () => {
  const site = fakeMoodle({ ...TEACHER, '/grade/report/grader/index.php?id=22': () => html('no', 404) });
  const handler = createMoodleApi({ url: BASE, profile: 'moodle-4.1.17-lab-ops-v1', fetch: site.fetch });
  const get = (query: string, cookie?: string) => new Request(`http://app.local/api/moodle/metrics${query}`, { headers: cookie ? { cookie } : {} });
  const anonymous = await handler(get('?courseId=22'), 'metrics');
  assert.equal(anonymous.status, 401);
  const login = await handler(new Request('http://app.local/api/moodle/login', {
    method: 'POST',
    headers: { origin: 'http://app.local', 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'lab.aluno1', password: 'fictitious' }),
  }), 'login');
  const cookie = login.headers.get('set-cookie')!.split(';')[0]!;
  const before = site.asked.length;
  for (const query of ['', '?courseId=abc', '?courseId=1', '?courseId=22&courseId=23', '?courseId=22&x=1', '?courseId=022']) {
    const response = await handler(get(query, cookie), 'metrics');
    assert.equal(response.status, 422, query);
  }
  assert.equal(site.asked.length, before);
  const refused = await handler(get('?courseId=22', cookie), 'metrics');
  assert.equal(refused.status, 403);
  assert.equal(refused.headers.get('cache-control'), 'no-store, max-age=0');
  const body = await refused.json();
  assert.equal(body.ok, false);
  assert.equal(body.issues[0].code, 'metrics_forbidden');
  assert.equal(body.metrics, undefined);
  const post = await handler(new Request('http://app.local/api/moodle/metrics?courseId=22', { method: 'POST', headers: { cookie } }), 'metrics');
  assert.equal(post.status, 405);
});

test('conclusão: data prevista no cabeçalho, e-mail repetido ou nome repetido viram "não sei", nunca o número de outro', () => {
  const read = readCompletion(`,"Email address","Tarefa 1","30 Nov 2026","Quiz 1",""
"Ana Exemplo","dup@example.invalid","Completed","2026-11-30 18:53:56","Completed","2026-11-30 18:53:57"
"Ana Gêmea","dup@example.invalid","Not completed","","Not completed",""
"Bruno Teste","","Completed","2026-11-30 18:53:56","Not completed",""
"Bruno Teste","","Not completed","","Not completed",""
"Carla Fictícia","lab.aluno3@example.invalid","Completed","2026-11-30 18:53:56","Not completed",""
`);
  assert.equal(read?.activities, 2);
  assert.equal(read?.done.get('e:dup@example.invalid'), -1);
  assert.equal(read?.done.get('n:bruno teste'), -1);
  assert.equal(read?.done.get('e:lab.aluno3@example.invalid'), 1);
});

test('ler é caro: um pedido de outro site é recusado, a mesma conta não lê duas vezes ao mesmo tempo nem mais de 6 vezes por minuto', async () => {
  let release: () => void = () => {};
  let hold = false;
  const site = fakeMoodle({
    ...TEACHER,
    '/grade/report/grader/index.php?id=22': () => html(grader),
  });
  const slow = async (input: string | URL | Request, init?: RequestInit) => {
    if (hold && String(input).includes('/grade/report/grader/')) await new Promise<void>((resolve) => { release = resolve; });
    return site.fetch(input, init);
  };
  let clock = 1_000_000;
  const handler = createMoodleApi({ url: BASE, profile: 'moodle-4.1.17-lab-ops-v1', fetch: slow, sessionSecret: 'x'.repeat(48), now: () => clock });
  const login = await handler(new Request('http://app.local/api/moodle/login', {
    method: 'POST',
    headers: { origin: 'http://app.local', 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'prof.marta', password: 'fictitious' }),
  }), 'login');
  const cookies = login.headers.getSetCookie().map((line) => line.split(';')[0]!);
  const both = cookies.join('; ');
  const stateOnly = cookies.find((line) => line.startsWith('moodle_ai_session_s='))!;
  const get = (cookie: string, headers: Record<string, string> = {}) => new Request('http://app.local/api/moodle/metrics?courseId=22', { headers: { cookie, ...headers } });

  const before = site.asked.length;
  const cross = await handler(get(both, { 'sec-fetch-site': 'cross-site' }), 'metrics');
  assert.equal(cross.status, 403);
  assert.equal((await handler(get(both, { 'sec-fetch-site': 'same-site' }), 'metrics')).status, 403);
  assert.equal(site.asked.length, before);

  // Uma leitura presa no Moodle; outra pela mesma conta, mesmo com uma sessão reconstruída do cookie, espera a vez.
  hold = true;
  const first = handler(get(both, { 'sec-fetch-site': 'same-origin' }), 'metrics');
  await new Promise((resolve) => setTimeout(resolve, 20));
  const second = await handler(get(stateOnly), 'metrics');
  assert.equal(second.status, 409);
  hold = false;
  release();
  assert.equal((await first).status, 200);

  for (let read = 2; read <= 6; read++) assert.equal((await handler(get(both), 'metrics')).status, 200, `leitura ${read}`);
  const seventh = await handler(get(both), 'metrics');
  assert.equal(seventh.status, 429);
  clock += 61_000;
  assert.equal((await handler(get(both), 'metrics')).status, 200);
});

test('quem sai da página interrompe a leitura: nenhum pedido ao Moodle depois disso', async () => {
  const controller = new AbortController();
  const { client, asked } = await teacher({
    ...TEACHER,
    '/grade/report/user/index.php?id=22&userid=48': () => { controller.abort(); return html(userReport); },
  });
  await assert.rejects(readMetrics(client, 22, undefined, controller.signal), code('moodle_timeout'));
  assert.equal(asked.at(-1), '/grade/report/user/index.php?id=22&userid=48');
});
