import { load } from 'cheerio';
import type { MoodleClient } from './client.ts';
import { isLoginPage } from './forms.ts';
import { MoodleError } from './http.ts';

export type CourseMatch = { id: number; title: string; shortName?: string };
/** What a typed query asks for: a course number, a piece of a name, or nothing that is worth a Moodle request. */
export type CourseQuery = { kind: 'none' } | { kind: 'id'; id: number } | { kind: 'text'; text: string };

export const COURSE_QUERY_MAX = 100;
const MIN_LETTERS = 3, MAX_ID = 2_147_483_647, PER_PAGE = 20;
/** Controls, DEL, the C1 range and the Unicode line/paragraph separators. */
const CONTROLS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

/**
 * Reads the `q` of the lookup. A query that is too long or carries control characters is refused; one that is merely not
 * worth searching (empty, a number outside what Moodle can hold, fewer than three letters) is "none": no Moodle request.
 */
export function parseCourseQuery(raw: string | null): CourseQuery {
  if (raw === null) return { kind: 'none' };
  if (raw.length > COURSE_QUERY_MAX * 4 || CONTROLS.test(raw)) throw new MoodleError('invalid_input', 'Use até 100 letras, sem símbolos de controle.');
  const text = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (text.length > COURSE_QUERY_MAX) throw new MoodleError('invalid_input', 'Use até 100 letras, sem símbolos de controle.');
  if (!text) return { kind: 'none' };
  if (/^\d+$/.test(text)) {
    // Course 1 is the site itself; anything past 32 bits cannot be a course.
    const id = text.length <= 10 ? Number(text) : 0;
    return Number.isSafeInteger(id) && id >= 2 && id <= MAX_ID ? { kind: 'id', id } : { kind: 'none' };
  }
  const letters = [...text].filter(character => /[\p{L}\p{N}]/u.test(character)).length;
  return letters >= MIN_LETTERS ? { kind: 'text', text } : { kind: 'none' };
}

/** One request per lookup, never a scan: the number goes to its own edit page, the text to Moodle's own search. */
export async function findCourses(client: MoodleClient, query: CourseQuery, signal?: AbortSignal): Promise<CourseMatch[]> {
  const options = signal ? { signal } : undefined;
  if (query.kind === 'none') return [];
  if (query.kind === 'id') return byNumber(client, query.id, options);
  const html = await client.http.text(`/course/search.php?search=${encodeURIComponent(query.text)}&perpage=${PER_PAGE}`, options);
  // Only a login page is a failure here: a banner from the theme (an alert on the page) does not make the search fail.
  expiredIfLogin(html);
  const $ = load(html), found = new Map<number, CourseMatch>();
  $('.coursebox, .course-listitem').each((_, element) => {
    if (found.size >= PER_PAGE) return;
    const link = $(element).find('.coursename a, a[href*="course/view.php"]').first(), href = link.attr('href');
    if (!href) return;
    let id = 0;
    // A link that leaves the installation is not a course of this Moodle.
    try { id = Number(client.http.url(href).searchParams.get('id')); } catch { return; }
    const title = link.text().replace(/\s+/g, ' ').trim().slice(0, 200);
    if (Number.isSafeInteger(id) && id > 1 && title && !found.has(id)) found.set(id, { id, title });
  });
  return [...found.values()];
}

/** The edit page names the course and, by opening, proves the teacher may change it. Anything else is "not found". */
async function byNumber(client: MoodleClient, id: number, options: RequestInit | undefined): Promise<CourseMatch[]> {
  let html: string;
  try { html = await client.http.text(`/course/edit.php?id=${id}`, options); }
  catch (error) {
    if (error instanceof MoodleError && error.code === 'moodle_http_error' && (error.status === 403 || error.status === 404)) return [];
    throw error;
  }
  expiredIfLogin(html);
  const $ = load(html), title = fieldValue($, 'fullname', 200);
  // Without the settings form the page is something else (an enrolment offer, a hidden course): no permission to change it.
  if (!title) return [];
  const shortName = fieldValue($, 'shortname', 100);
  return [{ id, title, ...(shortName ? { shortName } : {}) }];
}

function expiredIfLogin(html: string): void {
  if (isLoginPage(html)) throw new MoodleError('session_expired', 'A sessão Moodle expirou. Conecte novamente.');
}

/**
 * A field of the course settings form. Without moodle/course:changefullname (or changeshortname) Moodle 4.1 still prints the
 * <input>, as `readonly disabled` with the value (seen in the lab). A static text in the form item is read as well, as the
 * older "hard frozen" markup shows it; that variant was not reproduced in the lab.
 */
function fieldValue($: ReturnType<typeof load>, name: string, limit: number): string | undefined {
  const input = $(`input[name="${name}"]`).first();
  const value = input.length ? input.attr('value') : $(`#fitem_id_${name} .felement`).first().text();
  return value?.replace(/\s+/g, ' ').trim().slice(0, limit) || undefined;
}
