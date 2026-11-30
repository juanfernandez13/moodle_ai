import { load } from 'cheerio';
import type { CheerioAPI } from 'cheerio';
import type { MoodleClient } from './client.ts';
import { isLoginPage } from './forms.ts';
import { MoodleError } from './http.ts';
import type { CourseMetrics, MetricsActivity, MetricsStudent } from '../../shared/metrics.ts';

/**
 * "Ver métricas": everything is read with the teacher's own Moodle login, from the standard pages a teacher of the course
 * already opens. Moodle decides who sees what; the gate below makes the rule stricter than Moodle's defaults, because a
 * student can open Participants (and see classmates' last access) but never the grader report.
 *
 * Gate: the grader report of this exact course must open and show its grade table. Anything else (a refusal, a 404, a
 * redirect to the enrolment page or to another course) ends the read before any other page is asked, and nothing is
 * returned. Only what the screen needs leaves this module: no e-mail, no IP, no log line.
 */

export const METRICS_FORBIDDEN = 'Só quem é professor desta disciplina vê as métricas. Confira o número da disciplina.';
const forbidden = () => new MoodleError('metrics_forbidden', METRICS_FORBIDDEN);
const expired = () => new MoodleError('session_expired', 'A sessão Moodle expirou. Conecte novamente.');

/** Moodle pages a big class: never more than this many pages of one list, nor this many requests in all. */
const MAX_PAGES = 20, MAX_REQUESTS = 80, MAX_STUDENTS = 2000;
const clean = (text: string) => text.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim();

/** "9.00", "9,00", "1.234,50", "1,234.50" → number; "-" and anything that is not a number → null. */
export function moodleNumber(raw: string): number | null {
  const text = raw.replace(/[\s  ]/g, '');
  if (!/^-?\d[\d.,]*$/.test(text)) return null;
  const comma = text.lastIndexOf(','), dot = text.lastIndexOf('.');
  const decimal = comma > dot ? ',' : '.';
  const thousands = decimal === ',' ? '.' : ',';
  const value = Number(text.split(thousands).join('').replace(decimal, '.'));
  return Number.isFinite(value) ? value : null;
}

/** The upper end of a grade range as the user report prints it: "0–10", "0,00 - 100,00". */
export function rangeMaximum(raw: string): number | null {
  const match = /(\d[\d.,]*)\s*$/.exec(clean(raw));
  return match ? moodleNumber(match[1]!) : null;
}

/**
 * "9 days 4 hours", "4 hours 10 mins", "1 sec", "9 dias 4 horas" → seconds; "Never"/"Nunca" (no number) → null. Moodle's
 * format_time prints years, days, hours, minutes and seconds; the unit is told apart by its first letter, in English or
 * Portuguese (a = ano, m = min/minuto).
 */
export function lastAccessSeconds(raw: string): number | null {
  const text = clean(raw).toLowerCase();
  const parts = [...text.matchAll(/(\d+)\s*([a-zà-ú]+)/g)];
  if (!parts.length) return /^(now|agora)$/.test(text) ? 0 : null;
  let total = 0;
  for (const [, amount, unit] of parts) {
    const first = unit!.charAt(0);
    const size = first === 'y' || first === 'a' ? 365 * 86_400 : first === 'd' ? 86_400 : first === 'h' ? 3600 : first === 'm' ? 60 : first === 's' ? 1 : 0;
    total += Number(amount) * size;
  }
  return total;
}

/** RFC 4180 CSV (quotes, doubled quotes, commas and line breaks inside quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = '', quoted = false;
  const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let index = 0; index < body.length; index++) {
    const char = body[index]!;
    if (quoted) {
      if (char === '"' && body[index + 1] === '"') { field += '"'; index++; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(field); field = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && body[index + 1] === '\n') index++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += char;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter(cells => cells.some(cell => cell.trim()));
}

type GraderItem = { itemid: string; cmid: number; kind: string; name: string };
type GraderStudent = { id: number; name: string; email: string; grades: Map<string, number | null> };
export type GraderPage = { items: GraderItem[]; students: GraderStudent[]; pages: number };

/** The id of a course module from a link to its page, only when the link stays in this Moodle. */
function moduleOf(client: MoodleClient | undefined, href: string | undefined): { cmid: number; kind: string } | null {
  if (!href) return null;
  let url: URL;
  try { url = client ? client.http.url(href) : new URL(href, 'http://moodle.invalid/'); } catch { return null; }
  const match = /\/mod\/([a-z][a-z0-9_]*)\/(?:view|grade)\.php$/.exec(url.pathname);
  const cmid = Number(url.searchParams.get('id'));
  return match && Number.isSafeInteger(cmid) && cmid > 0 ? { cmid, kind: match[1]! } : null;
}
const personText = ($: CheerioAPI, element: Parameters<CheerioAPI>[0]) => {
  const copy = $(element).clone();
  copy.find('.userinitials, .sr-only, .visually-hidden, img').remove();
  return clean(copy.text()).slice(0, 200);
};
/** The highest page number a paging bar links to (0 = one page). Callers cap it at MAX_PAGES and say so. */
function lastPage($: CheerioAPI, client: MoodleClient | undefined, path: string): number {
  let last = 0;
  $('a[href*="page="]').each((_, element) => {
    let url: URL;
    try { url = client ? client.http.url($(element).attr('href') ?? '') : new URL($(element).attr('href') ?? '', 'http://moodle.invalid/'); } catch { return; }
    if (!url.pathname.endsWith(path)) return;
    const page = Number(url.searchParams.get('page'));
    if (Number.isSafeInteger(page) && page > last) last = page;
  });
  return last;
}

/** The grader report: the gate (its table) and, per student, the grade of each activity column. */
export function readGrader(html: string, client?: MoodleClient): GraderPage {
  const $ = load(html), table = $('table#user-grades');
  if (!table.length) throw forbidden();
  const items: GraderItem[] = [];
  table.find('tr.heading th[data-itemid], tr.heading td[data-itemid]').each((_, cell) => {
    const itemid = $(cell).attr('data-itemid') ?? '';
    if (!/^\d+$/.test(itemid) || $(cell).hasClass('courseitem') || $(cell).hasClass('categoryitem')) return;
    let module: { cmid: number; kind: string } | null = null;
    $(cell).find('a[href]').each((__, link) => { module ??= moduleOf(client, $(link).attr('href')); });
    if (!module) return;
    const found: { cmid: number; kind: string } = module;
    const name = clean($(cell).find('a[href*="/mod/"]').last().text() || $(cell).text()).slice(0, 200);
    items.push({ itemid, cmid: found.cmid, kind: found.kind, name });
  });
  const students: GraderStudent[] = [];
  table.find('tr.userrow[data-uid]').each((_, row) => {
    const id = Number($(row).attr('data-uid'));
    if (!Number.isSafeInteger(id) || id <= 0) return;
    const nameCell = $(row).find('th .username, th a[href*="/user/view.php"]').first();
    const grades = new Map<string, number | null>();
    for (const item of items) {
      const cell = $(row).find(`td[data-itemid="${item.itemid}"]`).first();
      grades.set(item.itemid, cell.length ? moodleNumber(clean(cell.text())) : null);
    }
    students.push({
      id,
      name: nameCell.length ? personText($, nameCell[0]!) : '',
      email: clean($(row).find('td.useremail').first().text()).toLowerCase(),
      grades,
    });
  });
  return { items, students, pages: lastPage($, client, '/grade/report/grader/index.php') };
}

/** The user report of one student: the maximum grade of each activity (the same for the whole class). */
export function readRanges(html: string, client?: MoodleClient): Map<number, number> {
  const $ = load(html), ranges = new Map<number, number>();
  $('table.user-grade tr, table.generaltable tr').each((_, row) => {
    const module = moduleOf(client, $(row).find('.column-itemname a[href*="/mod/"]').attr('href'));
    const maximum = rangeMaximum($(row).find('.column-range').text());
    if (module && maximum !== null && maximum > 0 && !ranges.has(module.cmid)) ranges.set(module.cmid, maximum);
  });
  return ranges;
}

export type Participant = { id: number; group: string; lastAccess: number | null };
/** Participants: groups and last access to the course, by user id. The columns are found by their markers, not by position. */
export function readParticipants(html: string): { participants: Map<number, Participant>; total: number | null } {
  const $ = load(html), table = $('table#participants'), participants = new Map<number, Participant>();
  let accessColumn = -1;
  table.find('thead th').each((index, header) => { if ($(header).find('[data-sortby="lastaccess"]').length) accessColumn = index; });
  table.find('tbody tr').not('.emptyrow').each((_, row) => {
    const link = $(row).find('a[href*="/user/view.php"]').first().attr('href') ?? '';
    const id = Number(/[?&]id=(\d+)/.exec(link)?.[1]);
    if (!Number.isSafeInteger(id) || id <= 0) return;
    const groups = $(row).find('[data-itemtype="user_groups"]').first();
    let group = '';
    if (groups.length) {
      let ids: unknown = [];
      try { ids = JSON.parse(groups.attr('data-value') ?? '[]'); } catch { ids = []; }
      group = Array.isArray(ids) && ids.length ? clean(groups.text()).slice(0, 200) : '';
    }
    const cells = $(row).children('td, th');
    const access = accessColumn >= 0 ? clean(cells.eq(accessColumn).text()) : '';
    participants.set(id, { id, group, lastAccess: accessColumn >= 0 ? lastAccessSeconds(access) : null });
  });
  const count = /(\d+)/.exec(clean($('[data-region="participant-count"]').first().text()))?.[1];
  return { participants, total: count ? Number(count) : null };
}

export type AssignmentRow = { cmid: number; name: string; due: string; submitted: number | null };
/** The course's assignment list: name, due date (as printed) and how many sent it. Columns are taken next to the name. */
export function readAssignments(html: string, client?: MoodleClient): AssignmentRow[] {
  const $ = load(html), rows: AssignmentRow[] = [], seen = new Set<number>();
  $('#region-main table tbody tr, table.generaltable tbody tr').each((_, row) => {
    const link = $(row).find('a[href*="/mod/assign/view.php"]').first();
    const module = moduleOf(client, link.attr('href'));
    if (!module || module.kind !== 'assign' || seen.has(module.cmid)) return;
    seen.add(module.cmid);
    const cell = link.closest('td, th'), due = cell.next(), sent = due.next();
    const submitted = /^\d+$/.test(clean(sent.text())) ? Number(clean(sent.text())) : null;
    rows.push({ cmid: module.cmid, name: clean(link.text()).slice(0, 200), due: clean(due.text()).slice(0, 120), submitted });
  });
  return rows;
}

/** One page of an assignment's submissions: who sent it, and who is overdue without sending (Moodle's own mark). */
export function readSubmissions(html: string, client?: MoodleClient): { sent: Set<number>; overdue: Set<number>; pages: number } {
  const $ = load(html), sent = new Set<number>(), overdue = new Set<number>();
  $('table.generaltable tbody tr').not('.emptyrow').each((_, row) => {
    const id = Number(/(?:^|\s)user(\d+)(?:\s|$)/.exec($(row).attr('class') ?? '')?.[1]);
    if (!Number.isSafeInteger(id) || id <= 0) return;
    if ($(row).find('.submissionstatussubmitted').length) sent.add(id);
    else if ($(row).find('.overduesubmission').length) overdue.add(id);
  });
  return { sent, overdue, pages: lastPage($, client, '/mod/assign/view.php') };
}

/** Completion report CSV: completed activities per person (a completed cell is followed by its date), keyed by e-mail and name. */
export function readCompletion(text: string): { activities: number; done: Map<string, number> } | null {
  if (/^\s*</.test(text)) return null;
  const rows = parseCsv(text);
  const header = rows[0];
  if (!header) return null;
  // Each activity is two columns: its name, then a date column (header: the expected completion date or ""; rows: the
  // completion date or ""). Identity fields (e-mail and the like) come before them; walking back from the end finds the pairs.
  // The completion date is written as "2026-11-30 18:53:56" in the CSV; the expected date in the header may be localised.
  const date = (cell: string | undefined) => !(cell ?? '').trim() || /^\d{4}-\d{2}-\d{2}/.test((cell ?? '').trim());
  const starts: number[] = [];
  for (let end = header.length; end - 2 >= 1; end -= 2) {
    const start = end - 2;
    if (!header[start]!.trim() || !rows.slice(1).every(row => (row[start] ?? '').trim() !== '' && date(row[start + 1]))) break;
    starts.unshift(start);
  }
  if (!starts.length) return null;
  // The e-mail column is the identity column where every filled cell is an address.
  const identity = Array.from({ length: starts[0]! - 1 }, (_, index) => index + 1);
  const emailColumn = identity.find(column => rows.slice(1).some(row => (row[column] ?? '').includes('@')) && rows.slice(1).every(row => !(row[column] ?? '').trim() || /^[^\s@]+@[^\s@]+$/.test((row[column] ?? '').trim())));
  const done = new Map<string, number>();
  // A key seen twice (two accounts with one e-mail, two students with one name) means "unknown" (-1), never a guess.
  const put = (key: string, count: number) => done.set(key, done.has(key) ? -1 : count);
  for (const row of rows.slice(1)) {
    const count = starts.filter(index => (row[index + 1] ?? '').trim() !== '').length;
    const name = clean(row[0] ?? '').toLowerCase();
    const email = emailColumn === undefined ? '' : clean(row[emailColumn] ?? '').toLowerCase();
    if (email) put(`e:${email}`, count);
    if (name) put(`n:${name}`, count);
  }
  return { activities: starts.length, done };
}

const round = (value: number) => Math.round(value * 100) / 100;
const mean = (values: number[]) => values.length ? round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;

/** Reads the metrics of one course; throws metrics_forbidden unless the grader report of this course opens. */
export async function readMetrics(client: MoodleClient, courseId: number, now: () => Date = () => new Date(), signal?: AbortSignal): Promise<CourseMetrics> {
  let requests = 0, truncated = false;
  const notes: string[] = [];
  const pages = (last: number) => { if (last > MAX_PAGES - 1) truncated = true; return Math.min(last, MAX_PAGES - 1); };
  const get = async (path: string): Promise<{ html: string; url: URL }> => {
    if (++requests > MAX_REQUESTS) throw new MoodleError('metrics_too_large', 'A disciplina é grande demais para ler de uma vez.');
    // An aborted read (the person left, or the deadline passed) asks Moodle for nothing more.
    if (signal?.aborted) throw new MoodleError('moodle_timeout', 'O prazo da solicitação ao Moodle foi esgotado.');
    const result = await client.http.request(path, signal ? { signal } : {});
    if (isLoginPage(result.html)) throw expired();
    return { html: result.html, url: new URL(result.url) };
  };

  // 1. The gate. A refusal (403/404) or a redirect anywhere else is "not a teacher of this course".
  const grader = async (page: number) => {
    let result: { html: string; url: URL };
    try { result = await get(`/grade/report/grader/index.php?id=${courseId}${page ? `&page=${page}` : ''}`); }
    catch (error) {
      if (error instanceof MoodleError && error.code === 'moodle_http_error') throw forbidden();
      throw error;
    }
    if (!result.url.pathname.endsWith('/grade/report/grader/index.php') || result.url.searchParams.get('id') !== String(courseId)) throw forbidden();
    return readGrader(result.html, client);
  };
  const first = await grader(0);
  const items = first.items, students = [...first.students];
  const graderPages = pages(first.pages);
  if (graderPages < first.pages || students.length >= MAX_STUDENTS) truncated = true;
  for (let page = 1; page <= graderPages && students.length < MAX_STUDENTS; page++) students.push(...(await grader(page)).students);
  const roster = new Map(students.map(student => [student.id, student]));
  const courseName = '';

  // 2. Maximum grade per activity, from one student's user report (the ranges are the same for everybody).
  let ranges = new Map<number, number>();
  if (students.length) {
    try { ranges = readRanges((await get(`/grade/report/user/index.php?id=${courseId}&userid=${students[0]!.id}`)).html, client); }
    catch (error) { if (!(error instanceof MoodleError) || error.code === 'session_expired' || signal?.aborted) throw error; notes.push('As notas máximas não puderam ser lidas; as notas ficaram de fora.'); }
  }

  // 3. Groups and last access. Moodle pads the table to the page size, so the page asks for just enough rows.
  let participants = new Map<number, Participant>();
  try {
    let size = Math.min(5000, students.length + 100);
    let read = readParticipants((await get(`/user/index.php?id=${courseId}&perpage=${size}`)).html);
    if (read.total !== null && read.total > size && size < 5000) {
      size = Math.min(5000, read.total + 10);
      read = readParticipants((await get(`/user/index.php?id=${courseId}&perpage=${size}`)).html);
    }
    participants = read.participants;
  } catch (error) {
    if (!(error instanceof MoodleError) || error.code === 'session_expired' || signal?.aborted) throw error;
    notes.push('O último acesso e os grupos não puderam ser lidos.');
  }

  // 4. Completion (only when the course tracks it).
  let completion: ReturnType<typeof readCompletion> = null;
  try { completion = readCompletion((await get(`/report/progress/index.php?course=${courseId}&format=csv`)).html); }
  catch (error) { if (!(error instanceof MoodleError) || error.code === 'session_expired' || signal?.aborted) throw error; }

  // 5. Assignments: the list says how many sent each one; only those with somebody missing are opened, page by page.
  let assignments: AssignmentRow[] = [];
  try { assignments = readAssignments((await get(`/mod/assign/index.php?id=${courseId}`)).html, client); }
  catch (error) { if (!(error instanceof MoodleError) || error.code === 'session_expired' || signal?.aborted) throw error; notes.push('A lista de tarefas não pôde ser lida.'); }
  const missing = new Map<number, number[]>(), sentBy = new Map<number, number>();
  let skipped = false;
  for (const assignment of assignments) {
    if (assignment.submitted !== null && assignment.submitted >= students.length) continue;
    if (requests >= MAX_REQUESTS - 1) { skipped = true; continue; }
    const sent = new Set<number>(), overdue = new Set<number>();
    try {
      let last = 0;
      for (let page = 0; page <= last; page++) {
        if (requests >= MAX_REQUESTS) { skipped = true; break; }
        const read = readSubmissions((await get(`/mod/assign/view.php?id=${assignment.cmid}&action=grading${page ? `&page=${page}` : ''}`)).html, client);
        read.sent.forEach(id => sent.add(id));
        read.overdue.forEach(id => overdue.add(id));
        if (page === 0) last = pages(read.pages);
      }
    } catch (error) {
      if (!(error instanceof MoodleError) || error.code === 'session_expired' || signal?.aborted) throw error;
      skipped = true;
      continue;
    }
    const late = [...overdue].filter(id => roster.has(id) && !sent.has(id));
    missing.set(assignment.cmid, late);
    sentBy.set(assignment.cmid, [...sent].filter(id => roster.has(id)).length);
  }
  if (skipped) notes.push('Algumas tarefas não puderam ser abertas; as entregas atrasadas podem estar incompletas.');
  if (truncated) notes.push('A turma é grande: só uma parte das páginas do Moodle foi lida.');

  // 6. Put it together on a 0–10 scale.
  const scaled = (student: GraderStudent, item: GraderItem) => {
    const grade = student.grades.get(item.itemid), maximum = ranges.get(item.cmid);
    return grade === null || grade === undefined || !maximum ? null : Math.max(0, Math.min(10, (grade / maximum) * 10));
  };
  const activities: MetricsActivity[] = [];
  const listed = new Set<number>();
  for (const assignment of assignments) {
    listed.add(assignment.cmid);
    const item = items.find(entry => entry.cmid === assignment.cmid);
    const grades = item ? students.map(student => scaled(student, item)).filter((value): value is number => value !== null) : [];
    activities.push({
      cmid: assignment.cmid,
      kind: 'assign',
      name: assignment.name,
      due: assignment.due,
      average: mean(grades),
      done: sentBy.get(assignment.cmid) ?? assignment.submitted ?? 0,
      overdue: missing.get(assignment.cmid)?.length ?? 0,
    });
  }
  for (const item of items) {
    if (listed.has(item.cmid) || (item.kind !== 'quiz' && item.kind !== 'assign')) continue;
    listed.add(item.cmid);
    const grades = students.map(student => scaled(student, item)).filter((value): value is number => value !== null);
    activities.push({ cmid: item.cmid, kind: item.kind, name: item.name, due: '', average: mean(grades), done: students.filter(student => student.grades.get(item.itemid) !== null && student.grades.get(item.itemid) !== undefined).length, overdue: 0 });
  }

  const result: MetricsStudent[] = students.map(student => {
    const seen = participants.get(student.id);
    const grades = items.map(item => scaled(student, item)).filter((value): value is number => value !== null);
    let completed: number | null = null;
    if (completion) {
      const byEmail = student.email ? completion.done.get(`e:${student.email}`) : undefined;
      const byName = completion.done.get(`n:${student.name.toLowerCase()}`);
      // Not found, or found twice: unknown, never somebody else's number.
      const found = byEmail !== undefined ? byEmail : byName;
      completed = found !== undefined && found >= 0 ? found : null;
    }
    return {
      id: student.id,
      name: student.name,
      group: seen?.group ?? '',
      lastAccess: seen ? seen.lastAccess : null,
      grade: mean(grades),
      completed,
      missing: [...missing].filter(([, ids]) => ids.includes(student.id)).map(([cmid]) => cmid),
    };
  });

  return {
    courseId,
    courseName,
    readAt: now().toISOString(),
    students: result,
    activities,
    completionActivities: completion ? completion.activities : null,
    notes,
  };
}
