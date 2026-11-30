// Sonda de métricas de coordenação pela API REST oficial do Moodle (Web Services).
// SOMENTE LABORATÓRIO: recusa qualquer URL que não seja localhost/127.0.0.1.
// Não importa nada do app; não usa IA.
//
// Pré-requisito: scripts/lab-metrics-setup.php executado no lab e token copiado para
// tmp/lab-ws-token.txt (ver docs/WEB_SERVICES_METRICAS.md).
//
//   node scripts/metrics-probe.ts            (Node 24, type stripping)
//   node scripts/metrics-probe.ts --no-write (pula duplicar/importar/criar eventos)
//
// Variáveis: MOODLE_LAB_URL (padrão http://localhost:3211), MOODLE_LAB_TOKEN.

import { readFileSync } from 'node:fs';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Params = Record<string, unknown>;
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const base = (process.env.MOODLE_LAB_URL ?? 'http://localhost:3211').replace(/\/+$/, '');
const host = new URL(base).hostname;
if (host !== 'localhost' && host !== '127.0.0.1') {
  console.error(`Recusado: ${base} não é o laboratório local.`);
  process.exit(2);
}
const token = (process.env.MOODLE_LAB_TOKEN ?? readFileSync('tmp/lab-ws-token.txt', 'utf8')).trim();
const write = !process.argv.includes('--no-write');
const SOURCE = 'LAB-METRICAS-2026-1';
const TARGET = 'LAB-METRICAS-2026-2';
const now = Math.floor(Date.now() / 1000);

// Achata objetos/arrays no formato que o REST do Moodle espera: a[0][b]=c.
function flatten(value: unknown, prefix: string, out: URLSearchParams): void {
  if (value === undefined || value === null) return;
  if (Array.isArray(value)) value.forEach((v, i) => flatten(v, `${prefix}[${i}]`, out));
  else if (typeof value === 'object') for (const [k, v] of Object.entries(value)) flatten(v, prefix ? `${prefix}[${k}]` : k, out);
  else out.append(prefix, typeof value === 'boolean' ? (value ? '1' : '0') : String(value));
}

async function ws<T = Row>(fn: string, params: Params = {}): Promise<T> {
  const body = new URLSearchParams({ wstoken: token, wsfunction: fn, moodlewsrestformat: 'json' });
  flatten(params, '', body);
  const res = await fetch(`${base}/webservice/rest/server.php`, { method: 'POST', body });
  const data = (await res.json()) as Json;
  if (data && typeof data === 'object' && !Array.isArray(data) && 'exception' in data) {
    throw new Error(`${fn}: ${String(data.errorcode)} - ${String(data.message)}`);
  }
  return data as T;
}

const results: { fn: string; ok: boolean; note: string }[] = [];
async function step(fn: string, title: string, run: () => Promise<string>): Promise<void> {
  console.log(`\n## ${title}\n   ${fn}`);
  try {
    const note = await run();
    results.push({ fn, ok: true, note });
    console.log(`   OK: ${note}`);
  } catch (error) {
    const note = error instanceof Error ? error.message : String(error);
    results.push({ fn, ok: false, note });
    console.log(`   FALHOU: ${note}`);
  }
}

const ago = (t: number): string => {
  if (!t) return 'nunca';
  const h = (now - t) / 3600;
  return h < 24 ? `há ${h.toFixed(1)} h` : `há ${(h / 24).toFixed(1)} dias`;
};
const when = (t: number): string =>
  t < now ? `venceu ${ago(t)}` : `vence em ${((t - now) / 86400).toFixed(1)} dias`;
const avg = (xs: number[]): string => (xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(2) : '-');

console.log(`Sonda de métricas - ${base} - ${new Date(now * 1000).toISOString()}`);

const site = await ws('core_webservice_get_site_info');
console.log(`Moodle ${site.release} | usuário do token: ${site.username} | funções no serviço: ${site.functions.length}`);

const [course] = (await ws<{ courses: Row[] }>('core_course_get_courses_by_field', { field: 'shortname', value: SOURCE })).courses;
const [target] = (await ws<{ courses: Row[] }>('core_course_get_courses_by_field', { field: 'shortname', value: TARGET })).courses;
if (!course || !target) throw new Error('Cursos do laboratório não encontrados; rode scripts/lab-metrics-setup.php.');
console.log(`Curso: ${course.fullname} (id ${course.id})`);

let students: Row[] = [];
const nameOf = (id: number): string => students.find((s) => s.id === id)?.fullname ?? `#${id}`;

await step('core_enrol_get_enrolled_users', 'Último acesso (site e disciplina)', async () => {
  const users = await ws<Row[]>('core_enrol_get_enrolled_users', {
    courseid: course.id,
    options: [{ name: 'userfields', value: 'id,fullname,lastaccess,lastcourseaccess,roles,groups' }],
  });
  students = users.filter((u) => (u.roles as Row[]).some((r) => r.shortname === 'student'));
  for (const s of students) {
    const polo = (s.groups as Row[]).map((g) => g.name).join(', ');
    console.log(`   - ${s.fullname.padEnd(16)} site: ${ago(s.lastaccess).padEnd(14)} disciplina: ${ago(s.lastcourseaccess).padEnd(14)} ${polo}`);
  }
  const keys = [...new Set(students.flatMap((s) => Object.keys(s)))].sort();
  console.log(`   campos devolvidos: ${keys.join(', ')}`);
  const timeKeys = keys.filter((k) => /time|dedic|spent|duration/i.test(k));
  const inactive = students.filter((s) => !s.lastcourseaccess || now - s.lastcourseaccess > 7 * 86400).length;
  return `${students.length} alunos; ${inactive} sem entrar na disciplina há 7+ dias; campo de tempo acumulado: ${timeKeys.length ? timeKeys.join(',') : 'nenhum'}`;
});

await step('mod_assign_get_assignments + mod_assign_get_submissions', 'Alunos com tarefa atrasada', async () => {
  // Sem includenotenrolledcourses=1 o Moodle só olha cursos em que o token está inscrito.
  const { courses, warnings } = await ws<{ courses: Row[]; warnings: Row[] }>('mod_assign_get_assignments', {
    courseids: [course.id], includenotenrolledcourses: 1,
  });
  const assigns = (courses[0]?.assignments ?? []) as Row[];
  if (!assigns.length) throw new Error(`nenhuma tarefa visível: ${JSON.stringify(warnings)}`);
  const { assignments } = await ws<{ assignments: Row[] }>('mod_assign_get_submissions', { assignmentids: assigns.map((a) => a.id) });
  let missingTotal = 0;
  for (const a of assigns) {
    const subs = (assignments.find((x) => x.assignmentid === a.id)?.submissions ?? []) as Row[];
    const sent = new Map(subs.filter((s) => s.status === 'submitted').map((s) => [s.userid as number, s.timemodified as number]));
    const overdue = a.duedate && a.duedate < now;
    const missing = overdue ? students.filter((s) => !sent.has(s.id)) : [];
    const lateSent = a.duedate ? [...sent].filter(([, t]) => t > a.duedate).map(([u]) => nameOf(u)) : [];
    missingTotal += missing.length;
    console.log(`   - ${a.name} | prazo ${a.duedate ? when(a.duedate) : 'sem prazo'} | enviaram ${sent.size}/${students.length}`);
    if (overdue) console.log(`       sem envio (atrasados): ${missing.map((s) => s.fullname).join(', ') || 'ninguém'}`);
    if (lateSent.length) console.log(`       enviaram depois do prazo: ${lateSent.join(', ')}`);
  }
  return `${assigns.length} tarefas lidas; ${missingTotal} entregas faltando em tarefas vencidas`;
});

await step('gradereport_user_get_grade_items', 'Nota média da turma', async () => {
  const { usergrades } = await ws<{ usergrades: Row[] }>('gradereport_user_get_grade_items', { courseid: course.id });
  const ids = new Set(students.map((s) => s.id));
  // Média em porcentagem: o total do curso muda de máximo conforme o que cada um enxerga.
  const byItem = new Map<string, { max: number; values: number[]; pct: number[] }>();
  for (const ug of usergrades.filter((u) => ids.has(u.userid))) {
    for (const gi of ug.gradeitems as Row[]) {
      const label = gi.itemtype === 'course' ? 'Total do curso' : gi.itemname;
      const entry: { max: number; values: number[]; pct: number[] } = byItem.get(label) ?? { max: gi.grademax, values: [], pct: [] };
      if (gi.graderaw !== null && gi.graderaw !== undefined) {
        entry.values.push(gi.graderaw);
        entry.pct.push((100 * gi.graderaw) / gi.grademax);
      }
      byItem.set(label, entry);
    }
  }
  for (const [label, { max, values, pct }] of byItem) {
    const abs = label === 'Total do curso' ? '' : `${avg(values)} / ${max} = `;
    console.log(`   - ${label.padEnd(40)} média ${abs}${avg(pct)}%  (${values.length}/${students.length} com nota)`);
  }
  const total = byItem.get('Total do curso');
  return `média do total do curso: ${total ? avg(total.pct) : '-'}% (${total?.values.length ?? 0} alunos com nota)`;
});

await step('core_completion_get_activities_completion_status', 'Conclusão de atividades por aluno', async () => {
  let done = 0, tracked = 0;
  for (const s of students) {
    const { statuses } = await ws<{ statuses: Row[] }>('core_completion_get_activities_completion_status', { courseid: course.id, userid: s.id });
    const ok = statuses.filter((x) => x.state === 1 || x.state === 2).length;
    done += ok; tracked += statuses.length;
    console.log(`   - ${s.fullname.padEnd(16)} ${ok}/${statuses.length} atividades concluídas`);
  }
  return `${done}/${tracked} conclusões (${tracked ? Math.round((100 * done) / tracked) : 0}% da turma)`;
});

let groups: Row[] = [];
await step('core_group_get_course_groups', 'Polos (grupos da disciplina)', async () => {
  groups = await ws<Row[]>('core_group_get_course_groups', { courseid: course.id });
  for (const g of groups) {
    const members = students.filter((s) => (s.groups as Row[]).some((x) => x.id === g.id)).length;
    console.log(`   - ${g.name} (id ${g.id}, ${members} alunos)`);
  }
  return `${groups.length} grupos`;
});

if (write) {
  await step('core_calendar_create_calendar_events', 'Encontro presencial por polo (evento de grupo)', async () => {
    const start = now + 7 * 86400 - (now % 3600);
    const { events, warnings } = await ws<{ events: Row[]; warnings: Row[] }>('core_calendar_create_calendar_events', {
      events: groups.map((g, i) => ({
        name: `Encontro presencial - ${g.name}`,
        description: 'Evento fictício criado pela sonda de métricas (laboratório).',
        format: 1, eventtype: 'group', courseid: course.id, groupid: g.id,
        timestart: start + i * 3600, timeduration: 7200, visible: 1,
      })),
    });
    for (const e of events) console.log(`   - evento ${e.id}: ${e.name} | grupo ${e.groupid} | tipo ${e.eventtype}`);
    if (warnings.length) console.log(`   avisos: ${JSON.stringify(warnings)}`);
    return `${events.length} eventos de grupo criados`;
  });

  await step('core_course_duplicate_course', 'Reaproveitar disciplina: duplicar em curso novo', async () => {
    const t0 = Date.now();
    const dup = await ws('core_course_duplicate_course', {
      courseid: course.id, fullname: `${course.fullname} - cópia ${now}`, shortname: `${SOURCE}-COPIA-${now}`,
      // Sem moodle/backup:userinfo a opção "users" fica travada em 0; enviá-la dá
      // setting_locked_by_permission, então não é enviada (alunos nunca são copiados).
      categoryid: course.categoryid, visible: 0,
    });
    const contents = await ws<Row[]>('core_course_get_contents', { courseid: dup.id });
    const mods = contents.flatMap((s) => s.modules as Row[]).map((m) => m.modname);
    const enrolled = (await ws<Row[]>('core_enrol_get_enrolled_users', { courseid: dup.id })).length;
    const copiedGroups = (await ws<Row[]>('core_group_get_course_groups', { courseid: dup.id })).map((g) => g.name);
    return `curso ${dup.id} (${dup.shortname}) criado em ${((Date.now() - t0) / 1000).toFixed(1)} s com ${mods.length} atividades (${mods.join(', ')}), ${enrolled} inscritos, grupos copiados: ${copiedGroups.join(', ') || 'nenhum'}`;
  });

  await step('core_course_import_course', 'Reaproveitar disciplina: importar conteúdo num curso existente', async () => {
    const count = async (): Promise<number> =>
      (await ws<Row[]>('core_course_get_contents', { courseid: target.id })).flatMap((s) => s.modules as Row[]).length;
    const before = await count();
    await ws('core_course_import_course', { importfrom: course.id, importto: target.id, deletecontent: 0 });
    return `${target.shortname}: ${before} -> ${await count()} atividades`;
  });
} else {
  console.log('\n(--no-write: eventos, duplicação e importação não executados)');
}

console.log('\n## Resumo');
for (const r of results) console.log(`   ${r.ok ? 'OK    ' : 'FALHOU'} ${r.fn}`);
process.exitCode = results.every((r) => r.ok) ? 0 : 1;
