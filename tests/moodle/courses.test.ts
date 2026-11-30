// A busca de disciplina é sob demanda: um número vai à página de edição da disciplina, um texto vai à busca do próprio Moodle.
// Nada percorre o catálogo, e o que a pessoa digita nunca vira outra coisa que não o valor de uma busca.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MoodleClient, personName } from '../../src/server/moodle/client.ts';
import { MoodleError } from '../../src/server/moodle/http.ts';
import { findCourses, parseCourseQuery } from '../../src/server/moodle/course-search.ts';
import { BASE, coreSite, page } from './core-site.ts';

const html = (body: string, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html' } });

/** A client already signed in, and the paths asked of Moodle from then on. */
async function connected(fetcher: (path: string) => Response | Promise<Response>) {
  const paths: string[] = [];
  let signedIn = false;
  const client = new MoodleClient(BASE, {
    fetch: async (input, init) => {
      const url = new URL(String(input)), path = `${url.pathname}${url.search}`;
      if (url.pathname === '/login/index.php') {
        if (init?.method !== 'POST') return html(page('login.html'));
        signedIn = true;
        return new Response(null, { status: 303, headers: { location: `${BASE}/my/` } });
      }
      if (url.pathname === '/my/') return html(page('dashboard.html'));
      if (signedIn) paths.push(path);
      return fetcher(path);
    },
  });
  await client.login('lab-admin', 'fictitious');
  return { client, paths };
}
const code = (expected: string) => (error: unknown) => error instanceof MoodleError && error.code === expected;

test('o que foi digitado vira número, texto ou nada, e o que é perigoso é recusado', () => {
  assert.deepEqual(parseCourseQuery(null), { kind: 'none' });
  assert.deepEqual(parseCourseQuery(''), { kind: 'none' });
  assert.deepEqual(parseCourseQuery('   '), { kind: 'none' });
  assert.deepEqual(parseCourseQuery(' 42 '), { kind: 'id', id: 42 });
  // A disciplina 1 é o próprio site; zero e números que o Moodle não guarda não valem uma consulta.
  for (const value of ['0', '1', '00', '2147483648', '99999999999999999999']) assert.deepEqual(parseCourseQuery(value), { kind: 'none' }, value);
  assert.deepEqual(parseCourseQuery('2147483647'), { kind: 'id', id: 2147483647 });
  assert.deepEqual(parseCourseQuery('  Redes   de  Computadores '), { kind: 'text', text: 'Redes de Computadores' });
  assert.deepEqual(parseCourseQuery('LAB'), { kind: 'text', text: 'LAB' });
  assert.deepEqual(parseCourseQuery('re'), { kind: 'none' });
  assert.deepEqual(parseCourseQuery('--'), { kind: 'none' });
  assert.deepEqual(parseCourseQuery('Álgebra'), { kind: 'text', text: 'Álgebra' });
  for (const hostile of ['a\u0000bc', 'abc\r\nSet-Cookie: x', 'abc\u0007', 'abc\u2028def', 'a'.repeat(101), `${'a'.repeat(100)}\n`])
    assert.throws(() => parseCourseQuery(hostile), code('invalid_input'), JSON.stringify(hostile).slice(0, 30));
  assert.deepEqual(parseCourseQuery('a'.repeat(100)), { kind: 'text', text: 'a'.repeat(100) });
});

test('um número custa um único pedido, à página de edição, e traz o nome e o nome breve', async () => {
  const site = coreSite();
  const client = new MoodleClient(BASE, { fetch: site.fetch });
  await client.login('lab-admin', 'fictitious');
  const before = site.requests.length;
  assert.deepEqual(await findCourses(client, { kind: 'id', id: 4 }), [{ id: 4, title: 'Laboratório de Química', shortName: 'LAB' }]);
  assert.deepEqual(site.requests.slice(before).map((request) => request.path), ['/course/edit.php?id=4']);
});

test('um texto custa um único pedido, à busca do Moodle, sem varrer catálogo nem abrir cada resultado', async () => {
  const { client, paths } = await connected(() => html(page('course-search.boost-4.1.lab.html')));
  const found = await findCourses(client, { kind: 'text', text: 'Redes' });
  assert.deepEqual(found, [
    { id: 2, title: 'Redes de Computadores I' },
    { id: 7, title: 'Redes de Computadores II' },
  ]);
  assert.deepEqual(paths, ['/course/search.php?search=Redes&perpage=20']);
  assert.ok(paths.every((path) => !path.includes('/course/index.php') && !path.includes('categoryid') && !path.includes('edit.php')));
});

test('sem resultado a lista vem vazia, e o mesmo curso repetido na página aparece uma vez', async () => {
  const empty = await connected(() => html(page('course-search-empty.boost-4.1.lab.html')));
  assert.deepEqual(await findCourses(empty.client, { kind: 'text', text: 'zzzzqq' }), []);
  const box = (id: number) => `<div class="coursebox"><h3 class="coursename"><a href="${BASE}/course/view.php?id=${id}">Disciplina ${id}</a></h3></div>`;
  const repeated = await connected(() => html(`<div role="main">${box(5)}${box(5)}${box(1)}<div class="coursebox"><a href="https://outside.invalid/course/view.php?id=9">fora</a></div></div>`));
  assert.deepEqual(await findCourses(repeated.client, { kind: 'text', text: 'Disciplina' }), [{ id: 5, title: 'Disciplina 5' }]);
});

test('a página de busca nunca devolve mais de vinte', async () => {
  const box = (id: number) => `<div class="coursebox"><h3 class="coursename"><a href="${BASE}/course/view.php?id=${id}">Disciplina ${id}</a></h3></div>`;
  const { client } = await connected(() => html(Array.from({ length: 30 }, (_, index) => box(index + 2)).join('')));
  assert.equal((await findCourses(client, { kind: 'text', text: 'Disciplina' })).length, 20);
});

test('sem consulta que valha a pena não há nenhum pedido ao Moodle', async () => {
  const { client, paths } = await connected(() => html('nunca'));
  assert.deepEqual(await findCourses(client, parseCourseQuery('')), []);
  assert.deepEqual(await findCourses(client, parseCourseQuery('ab')), []);
  assert.deepEqual(await findCourses(client, parseCourseQuery('1')), []);
  assert.deepEqual(paths, []);
});

test('número sem disciplina ou sem permissão de editar volta vazio, e sessão vencida continua sendo erro', async () => {
  // Como no Moodle 4.1.17 do laboratório: disciplina inexistente responde 404; sem permissão de editar a página é a da matrícula.
  const missing = await connected(() => html('<div id="page-error">Invalid course</div>', 404));
  assert.deepEqual(await findCourses(missing.client, { kind: 'id', id: 9999 }), []);
  const forbidden = await connected(() => html('Forbidden', 403));
  assert.deepEqual(await findCourses(forbidden.client, { kind: 'id', id: 3 }), []);
  const enrolment = await connected(() => html('<h2>Enrolment options</h2><div class="coursebox"><h3 class="coursename"><a href="/course/view.php?id=2">Redes</a></h3></div>'));
  assert.deepEqual(await findCourses(enrolment.client, { kind: 'id', id: 2 }), []);
  const refused = await connected(() => html('<div class="alert alert-danger">Sem permissão</div>'));
  assert.deepEqual(await findCourses(refused.client, { kind: 'id', id: 2 }), []);
  const expired = await connected(() => html(page('login.html')));
  await assert.rejects(findCourses(expired.client, { kind: 'id', id: 2 }), code('session_expired'));
  await assert.rejects(findCourses(expired.client, { kind: 'text', text: 'Redes' }), code('session_expired'));
  // Um erro do servidor não é "não achei": a pessoa precisa saber que deve tentar de novo.
  const broken = await connected(() => html('Bad gateway', 502));
  await assert.rejects(findCourses(broken.client, { kind: 'id', id: 2 }), code('moodle_http_error'));
});

test('o texto vai codificado: &, # e espaços não criam outro parâmetro nem outro caminho', async () => {
  const { client, paths } = await connected(() => html(page('course-search-empty.boost-4.1.lab.html')));
  await findCourses(client, parseCourseQuery('a&perpage=999#x ../y?z=1'));
  assert.deepEqual(paths, ['/course/search.php?search=a%26perpage%3D999%23x%20..%2Fy%3Fz%3D1&perpage=20']);
  const url = new URL(`${BASE}${paths[0]}`);
  assert.equal(url.searchParams.get('perpage'), '20');
  assert.equal(url.searchParams.get('search'), 'a&perpage=999#x ../y?z=1');
});

test('uma busca cancelada para de esperar o Moodle', async () => {
  const controller = new AbortController();
  const { client } = await connected(() => new Promise<Response>(() => {}));
  const pending = findCourses(client, { kind: 'text', text: 'Redes' }, controller.signal);
  controller.abort();
  await assert.rejects(pending, code('moodle_timeout'));
});

test('o nome de quem entrou vem da linha do rodapé (Boost 4.1) ou do menu (temas antigos); sem nome, vazio', () => {
  assert.equal(personName(page('footer-logininfo.boost-4.1.lab.html')), 'Admin User');
  assert.equal(personName(page('dashboard.html')), 'Lab Admin');
  assert.equal(personName('<div class="logininfo">You are not logged in. (<a href="/login/index.php">Log in</a>)</div>'), '');
  assert.equal(personName('<div class="logininfo"><a href="/user/profile.php?id=2">  Ana \n\u0007 Maria </a></div>'), 'Ana Maria');
  assert.equal(personName('<html></html>'), '');
});

test('professor sem permissão de mudar o nome: o Moodle 4.1 mostra os campos travados (readonly disabled) e o nome e o nome breve ainda saem', async () => {
  // Marcação real do laboratório (prof.marta, papel sem moodle/course:changefullname e :changeshortname).
  const frozen = await connected(() => html(page('course-edit.teacher-frozen.boost-4.1.lab.html')));
  assert.deepEqual(await findCourses(frozen.client, { kind: 'id', id: 2 }), [{ id: 2, title: 'Redes de Computadores I', shortName: 'REDES-101' }]);
  assert.deepEqual(frozen.paths, ['/course/edit.php?id=2']);
});

test('a marcação antiga, com o valor travado só como texto, também é lida (variante sintética: não reproduzida no laboratório)', async () => {
  const item = (name: string, value: string) => `<div id="fitem_id_${name}" class="form-group row fitem"><div class="col-md-9 felement fstatic">\n  ${value}\n</div></div>`;
  const old = await connected(() => html(`<form>${item('fullname', 'Redes de  Computadores')}${item('shortname', 'REDES-101')}</form>`));
  assert.deepEqual(await findCourses(old.client, { kind: 'id', id: 2 }), [{ id: 2, title: 'Redes de Computadores', shortName: 'REDES-101' }]);
});

test('um aviso do tema na página (alert-danger) não faz a busca por texto falhar', async () => {
  const body = page('course-search.boost-4.1.lab.html').replace('<div role="main">', '<div role="main"><div class="alert alert-danger">Aviso do tema</div>');
  const { client } = await connected(() => html(body));
  assert.equal((await findCourses(client, { kind: 'text', text: 'Redes' })).length, 2);
});
