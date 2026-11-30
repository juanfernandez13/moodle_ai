// GET /api/moodle/courses?q=: a validação do q, o custo de cada busca e o que acontece quando as buscas se atropelam.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMoodleApi } from '../../src/server/moodle/api.ts';
import { BASE, coreSite } from './core-site.ts';

type Site = ReturnType<typeof coreSite>;
function api(site: Site, fetcher: typeof fetch = site.fetch) {
  return createMoodleApi({ url: BASE, profile: 'moodle-4.1.17-lab-ops-v1', fetch: fetcher });
}
const post = (path: string, body: unknown, cookie?: string) =>
  new Request(`http://app.local/api/moodle/${path}`, {
    method: 'POST',
    headers: { origin: 'http://app.local', 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });
const lookup = (query: string, cookie?: string, signal?: AbortSignal) =>
  new Request(`http://app.local/api/moodle/courses${query}`, { headers: cookie ? { cookie } : {}, ...(signal ? { signal } : {}) });
async function signedIn(handler: ReturnType<typeof api>) {
  const login = await handler(post('login', { username: 'lab-admin', password: 'fictitious' }), 'login');
  assert.equal(login.status, 200);
  return login.headers.get('set-cookie')!.split(';')[0]!;
}
const paths = (site: Site, since: number) => site.requests.slice(since).map((request) => request.path);

test('sem q, ou com um q que não vale uma busca, a resposta é uma lista vazia e o Moodle não é chamado', async () => {
  const site = coreSite(), handler = api(site), cookie = await signedIn(handler), before = site.requests.length;
  for (const query of ['', '?q=', '?q=%20%20', '?q=ab', '?q=1', '?q=0', '?q=99999999999999']) {
    const response = await handler(lookup(query, cookie), 'courses');
    assert.equal(response.status, 200, query);
    assert.equal(response.headers.get('content-type'), 'application/json; charset=utf-8');
    assert.deepEqual(await response.json(), { ok: true, courses: [] }, query);
  }
  assert.equal(site.requests.length, before);
});

test('q inválido é recusado antes de qualquer pedido ao Moodle', async () => {
  const site = coreSite(), handler = api(site), cookie = await signedIn(handler), before = site.requests.length;
  for (const query of ['?q=abc%00def', '?q=abc%0d%0aSet-Cookie%3Ax', `?q=${'a'.repeat(101)}`, '?q=abc&q=def', '?q=abc&perpage=999', '?courseId=4']) {
    const response = await handler(lookup(query, cookie), 'courses');
    assert.equal(response.status, 422, query);
    const body = await response.json();
    assert.equal(body.ok, false);
    assert.equal(body.issues[0].code, 'invalid_input');
  }
  assert.equal(site.requests.length, before);
});

test('sem entrar no Moodle a busca responde 401, sem pedido nenhum', async () => {
  const site = coreSite(), handler = api(site);
  const response = await handler(lookup('?q=Redes'), 'courses');
  assert.equal(response.status, 401);
  assert.equal((await response.json()).issues[0].code, 'authentication_required');
  assert.equal(site.requests.length, 0);
});

test('o método da rota é GET', async () => {
  const site = coreSite(), handler = api(site), cookie = await signedIn(handler);
  assert.equal((await handler(post('courses', {}, cookie), 'courses')).status, 405);
});

test('um número é um pedido à edição da disciplina; um texto é um pedido à busca; nenhum varre o catálogo', async () => {
  const site = coreSite(), handler = api(site), cookie = await signedIn(handler);
  let mark = site.requests.length;
  const byNumber = await (await handler(lookup('?q=4', cookie), 'courses')).json();
  assert.deepEqual(byNumber, { ok: true, courses: [{ id: 4, title: 'Laboratório de Química', shortName: 'LAB' }] });
  assert.deepEqual(paths(site, mark), ['/course/edit.php?id=4']);
  mark = site.requests.length;
  const byText = await (await handler(lookup('?q=Qu%C3%ADmica', cookie), 'courses')).json();
  assert.equal(byText.ok, true);
  assert.deepEqual(paths(site, mark), [`/course/search.php?search=${encodeURIComponent('Química')}&perpage=20`]);
  assert.ok(site.requests.every((request) => !request.path.startsWith('/course/index.php')));
});

test('uma busca nova toma o lugar da anterior: a antiga é cancelada e ninguém recebe "ocupado"', async () => {
  const site = coreSite();
  const held: { aborted: boolean }[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname === '/course/search.php' && url.searchParams.get('search') === 'primeira') {
      const state = { aborted: false };
      held.push(state);
      return await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => { state.aborted = true; reject(new DOMException('aborted', 'AbortError')); });
      });
    }
    return site.fetch(input, init);
  };
  const handler = api(site, fetcher), cookie = await signedIn(handler);
  const first = handler(lookup('?q=primeira', cookie), 'courses');
  // Dá tempo de a primeira chegar ao Moodle.
  while (held.length === 0) await new Promise((resolve) => setImmediate(resolve));
  const responses = await Promise.all([handler(lookup('?q=segunda', cookie), 'courses'), handler(lookup('?q=terceira', cookie), 'courses')]);
  const replaced = await first;
  assert.equal(held[0]!.aborted, true);
  assert.equal(replaced.status, 409);
  assert.equal((await replaced.json()).issues[0].code, 'search_replaced');
  // Entre a segunda e a terceira, só uma termina com resposta; a outra foi substituída. Nenhuma é "ocupado".
  const codes = await Promise.all(responses.map(async (response) => response.status === 200 ? 'ok' : (await response.json()).issues[0].code));
  assert.deepEqual(codes.sort(), ['ok', 'search_replaced']);
  assert.ok(!codes.includes('operation_busy'));
  // Depois disso a sessão continua livre para outra busca e para outras operações.
  assert.equal((await handler(lookup('?q=quarta', cookie), 'courses')).status, 200);
});

test('buscas em fila, uma depois da outra, nunca dão "ocupado", e a rota não trava a sessão', async () => {
  const site = coreSite(), handler = api(site), cookie = await signedIn(handler);
  for (const query of ['?q=4', '?q=Qu%C3%ADmica', '?q=5', '?q=Redes']) assert.equal((await handler(lookup(query, cookie), 'courses')).status, 200, query);
  // A sessão não ficou marcada como ocupada: o encerramento passa.
  assert.equal((await handler(post('logout', {}, cookie), 'logout')).status, 200);
});

test('o navegador que desiste da busca cancela o pedido ao Moodle', async () => {
  const site = coreSite();
  let aborted = false, reached = false;
  const fetcher: typeof fetch = async (input, init) => {
    if (new URL(String(input)).pathname === '/course/search.php') {
      reached = true;
      return await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => { aborted = true; reject(new DOMException('aborted', 'AbortError')); });
      });
    }
    return site.fetch(input, init);
  };
  const handler = api(site, fetcher), cookie = await signedIn(handler);
  const controller = new AbortController();
  const pending = handler(lookup('?q=Redes', cookie, controller.signal), 'courses');
  while (!reached) await new Promise((resolve) => setImmediate(resolve));
  controller.abort();
  await pending;
  assert.equal(aborted, true);
});

test('sair do Moodle cancela a busca em andamento', async () => {
  const site = coreSite();
  let aborted = false, reached = false;
  const fetcher: typeof fetch = async (input, init) => {
    if (new URL(String(input)).pathname === '/course/search.php') {
      reached = true;
      return await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => { aborted = true; reject(new DOMException('aborted', 'AbortError')); });
      });
    }
    return site.fetch(input, init);
  };
  const handler = api(site, fetcher), cookie = await signedIn(handler);
  const pending = handler(lookup('?q=Redes', cookie), 'courses');
  while (!reached) await new Promise((resolve) => setImmediate(resolve));
  assert.equal((await handler(post('logout', {}, cookie), 'logout')).status, 200);
  assert.equal(aborted, true);
  assert.equal((await pending).status, 409);
});

test('sessão vencida no Moodle durante a busca responde 401 e descarta a sessão', async () => {
  const site = coreSite(), handler = api(site), cookie = await signedIn(handler);
  site.expire();
  const response = await handler(lookup('?q=4', cookie), 'courses');
  assert.equal(response.status, 401);
  assert.equal((await response.json()).issues[0].code, 'session_expired');
  assert.equal((await handler(lookup('?q=4', cookie), 'courses')).status, 401);
});

test('o nome de quem entrou chega ao estado da conexão', async () => {
  const site = coreSite(), handler = api(site);
  const login = await handler(post('login', { username: 'lab-admin', password: 'fictitious' }), 'login');
  const cookie = login.headers.get('set-cookie')!.split(';')[0]!;
  assert.equal((await login.json()).name, 'Lab Admin');
  const status = await (await handler(new Request('http://app.local/api/moodle/status', { headers: { cookie } }), 'status')).json();
  assert.equal(status.name, 'Lab Admin');
});

test('uma operação em andamento na sessão não trava a busca, e a busca não trava a operação', async () => {
  const site = coreSite();
  let release: (() => void) | undefined, entered: (() => void) | undefined;
  const started = new Promise<void>((resolve) => { entered = resolve; });
  const fetcher: typeof fetch = async (input, init) => {
    if (new URL(String(input)).pathname === '/course/view.php') {
      entered!();
      await new Promise<void>((resolve) => { release = resolve; });
    }
    return site.fetch(input, init);
  };
  const handler = api(site, fetcher), cookie = await signedIn(handler);
  const reading = handler(new Request('http://app.local/api/moodle/course?courseId=4', { headers: { cookie } }), 'course');
  await started;
  assert.equal((await handler(lookup('?q=4', cookie), 'courses')).status, 200);
  release!();
  assert.equal((await reading).status, 200);
});

test('com uma operação em andamento a busca responde vazio sem tocar no Moodle', async () => {
  const site = coreSite();
  let release: (() => void) | undefined, entered: (() => void) | undefined;
  const started = new Promise<void>((resolve) => { entered = resolve; });
  const fetcher: typeof fetch = async (input, init) => {
    if (new URL(String(input)).pathname === '/course/view.php') {
      entered!();
      await new Promise<void>((resolve) => { release = resolve; });
    }
    return site.fetch(input, init);
  };
  const handler = api(site, fetcher), cookie = await signedIn(handler);
  const reading = handler(new Request('http://app.local/api/moodle/course?courseId=4', { headers: { cookie } }), 'course');
  await started;
  const mark = site.requests.length;
  const response = await handler(lookup('?q=4', cookie), 'courses');
  assert.deepEqual(await response.json(), { ok: true, courses: [] });
  assert.equal(site.requests.length, mark);
  release!();
  assert.equal((await reading).status, 200);
});

test('o status não pergunta nada ao Moodle enquanto há busca no ar, e não derruba a sessão', async () => {
  const site = coreSite();
  let reached = false;
  const fetcher: typeof fetch = async (input, init) => {
    if (new URL(String(input)).pathname === '/course/search.php') {
      reached = true;
      return await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      });
    }
    return site.fetch(input, init);
  };
  const handler = api(site, fetcher), cookie = await signedIn(handler);
  const pending = handler(lookup('?q=Redes', cookie), 'courses');
  while (!reached) await new Promise((resolve) => setImmediate(resolve));
  const mark = site.requests.length;
  const status = await (await handler(new Request('http://app.local/api/moodle/status', { headers: { cookie } }), 'status')).json();
  assert.equal(status.authenticated, true);
  assert.equal(site.requests.length, mark);
  await handler(post('logout', {}, cookie), 'logout');
  await pending;
});
