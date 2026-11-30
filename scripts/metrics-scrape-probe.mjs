// SOMENTE LABORATÓRIO (http://localhost:3211). Nunca apontar para o Moodle do IFCE.
// Sonda da aba "Ver métricas" pela tela do professor (sem web service): entra com cada conta de teste e tenta abrir
// as páginas padrão do Moodle de onde sairia cada número. Mostra o que cada conta consegue ler, para provar que só
// quem tem permissão na disciplina vê os números. Não imprime senhas nem páginas inteiras.
//
// Uso (Node 24): node scripts/metrics-scrape-probe.mjs <senhas.json> <curso> <cmid-tarefa> <cmid-quiz>
// senhas.json: {"prof.marta": "...", ...}, gerado no contêiner pelo script de preparo (fica fora do repositório).
import { readFileSync } from "node:fs";

const BASE = "http://localhost:3211";
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) throw new Error("só laboratório");
const [passFile, course, assignCm, quizCm] = process.argv.slice(2);
const passwords = JSON.parse(readFileSync(passFile, "utf8"));

// Alunos fictícios semeados por scripts/lab-metrics-setup.php.
const STUDENTS = ["Ana Exemplo", "Bruno Teste", "Carla Fictícia", "Diego Amostra", "Elisa Modelo", "Fábio Simulado"];

function session() {
  const jar = new Map();
  async function go(path, init = {}) {
    let url = new URL(path, BASE).href;
    for (let hop = 0; hop < 8; hop++) {
      const response = await fetch(url, {
        ...init,
        redirect: "manual",
        headers: { ...(init.headers ?? {}), cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") },
      });
      for (const line of response.headers.getSetCookie()) {
        const [pair] = line.split(";");
        const at = pair.indexOf("=");
        jar.set(pair.slice(0, at), pair.slice(at + 1));
      }
      const location = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && location) {
        url = new URL(location, url).href;
        init = {};
        continue;
      }
      const type = response.headers.get("content-type") ?? "";
      const body = await response.text();
      return { url, status: response.status, type, body };
    }
    throw new Error("redirecionamentos demais");
  }
  return go;
}

async function login(go, username) {
  const page = await go("/login/index.php");
  const token = page.body.match(/name="logintoken" value="([^"]+)"/)?.[1] ?? "";
  const form = new URLSearchParams({ username, password: passwords[username], logintoken: token });
  const done = await go("/login/index.php", {
    method: "POST",
    body: form,
    headers: { "content-type": "application/x-www-form-urlencoded" },
  });
  return !/\/login\/index\.php/.test(done.url);
}

const text = (html) =>
  html
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/\s+/g, " ");

/** Classifica o que a conta viu: bloqueado (e por quê) ou lido (e quantos alunos aparecem). */
function verdict(page, extra) {
  const plain = text(page.body);
  if (/\/login\/index\.php/.test(page.url)) return { access: "bloqueado", why: "mandou para o login" };
  if (/\/enrol\/index\.php/.test(page.url)) return { access: "bloqueado", why: "pede inscrição na disciplina" };
  if (/do not currently have permissions|nopermissions|Sem permissão|não tem permissão/i.test(plain))
    return { access: "bloqueado", why: "sem permissão" };
  if (page.status >= 400) return { access: "bloqueado", why: `HTTP ${page.status}` };
  // Página de erro do Moodle: a mensagem vem em <p class="errormessage">.
  const error = page.body.match(/class="errormessage"[^>]*>([\s\S]*?)<\/p>/);
  if (error) return { access: "bloqueado", why: text(error[1]).trim().slice(0, 100) };
  const seen = STUDENTS.filter((name) => page.body.includes(name));
  return { access: "lido", alunosVisiveis: seen.length, ...(extra ? extra(page, plain) : {}) };
}

const PAGES = [
  ["Participantes (último acesso)", `/user/index.php?id=${course}&perpage=5000`,
    (_p, t) => ({ colunaUltimoAcesso: /Last access to course|Último acesso ao curso/i.test(t) })],
  ["Relatório de notas", `/grade/report/grader/index.php?id=${course}`,
    (_p, t) => ({ temTotal: /Course total|Total do curso/i.test(t) })],
  ["Envios da tarefa vencida", `/mod/assign/view.php?id=${assignCm}&action=grading`,
    (_p, t) => ({
      enviados: (t.match(/Submitted for grading|Enviado para avaliação/gi) ?? []).length,
      semEnvio: (t.match(/No submission|Nenhum envio/gi) ?? []).length,
      atrasado: /late|atrasad/i.test(t),
    })],
  ["Relatório do quiz", `/mod/quiz/report.php?id=${quizCm}&mode=overview`,
    (_p, t) => ({ tentativas: (t.match(/Finished|Finalizada/gi) ?? []).length })],
  ["Conclusão (HTML)", `/report/progress/index.php?course=${course}`],
  ["Conclusão (CSV)", `/report/progress/index.php?course=${course}&format=csv`,
    (p) => ({ csv: /csv|text\/plain|octet/.test(p.type), linhas: p.body.trim().split("\n").length })],
  ["Logs (CSV)", `/report/log/index.php?chooselog=1&showusers=0&showcourses=0&id=${course}&user=0&date=0&modid=&modaction=&origin=&edulevel=-1&logreader=logstore_standard&download=csv`,
    (p) => ({ csv: /csv|text\/plain|octet/.test(p.type), linhas: p.body.trim().split("\n").length })],
  ["Atividade do curso", `/report/outline/index.php?id=${course}`],
  ["Participação", `/report/participation/index.php?id=${course}`],
];

async function gradeExport(go) {
  const form = await go(`/grade/export/txt/index.php?id=${course}`);
  const first = verdict(form);
  if (first.access !== "lido") return first;
  const body = new URLSearchParams();
  for (const input of form.body.matchAll(/<input[^>]*>/g)) {
    const tag = input[0];
    const name = tag.match(/name="([^"]+)"/)?.[1];
    if (!name) continue;
    const type = tag.match(/type="([^"]+)"/)?.[1] ?? "text";
    const value = tag.match(/value="([^"]*)"/)?.[1] ?? "";
    if (type === "checkbox" && !/checked/.test(tag)) {
      if (/^itemids\[/.test(name)) body.set(name, "1");
      continue;
    }
    if (type === "submit" && name !== "submitbutton") continue;
    body.set(name, value);
  }
  body.set("separator", "comma");
  const done = await go(`/grade/export/txt/index.php`, {
    method: "POST",
    body,
    headers: { "content-type": "application/x-www-form-urlencoded" },
  });
  return { ...verdict(done), csv: /csv|text\/plain|octet/.test(done.type), linhas: done.body.trim().split("\n").length };
}

const report = {};
for (const username of Object.keys(passwords)) {
  const go = session();
  if (!(await login(go, username))) {
    report[username] = { login: "falhou" };
    continue;
  }
  const rows = {};
  for (const [name, path, extra] of PAGES) rows[name] = verdict(await go(path), extra);
  rows["Exportar notas (CSV)"] = await gradeExport(go);
  report[username] = rows;
}
console.log(JSON.stringify(report, null, 1));
