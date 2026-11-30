"use client";
// PROTÓTIPO, descartável. Versão D, "Mistura" (pedidos do usuário em 28/11/2026): as abas de caderno da A,
// o passo a passo empilhado da C e a largura inteira da B; logo grande, uma cor por ferramenta, a grade de
// arquivos do app de hoje com o mascote, e Alunos e Datas com o que o app original oferece.
// Tudo começa à direita da linha vermelha do caderno ("ninguém escreve na linha vermelha").
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  BookOpen,
  CalendarDays,
  ChartColumn,
  Check,
  Eye,
  Moon,
  Sun,
  FileText,
  Plus,
  Upload,
  Users,
  X,
} from "lucide-react";
// O dropdown de verdade do app, no lugar do <select> do sistema.
import { Dropdown } from "../../src/client/components/dropdown.tsx";
import { CATALOG, FILES, TOOLS, UNITS } from "./data.ts";
import type { FileKind, Flow, ToolId } from "./data.ts";
import { FileBadge } from "./parts.tsx";
import { BodyC } from "./variant-c.tsx";
import {
  CourseSearchD,
  DateModesD,
  DatesReviewD,
  StudentsReviewD,
  StudentsSendD,
} from "./d-steps.tsx";
import { MetricCoursePick, MetricsBoard } from "./metrics.tsx";

type FileEntry = (typeof FILES)[number];

const ICONS: Record<ToolId, typeof BookOpen> = {
  disciplina: BookOpen,
  alunos: Users,
  datas: CalendarDays,
  metricas: ChartColumn,
};

const DROPS: { kind: FileKind; title: string }[] = [
  { kind: "Tarefa", title: "Tarefas" },
  { kind: "Quiz", title: "Quizzes" },
];

/** O que o "Ver" mostra: uma folha com o conteúdo do arquivo (aqui, um texto de mentira para cada tipo). */
function DocPage({ file }: { file: FileEntry }) {
  const title = file.name.replace(/\.[a-z]+$/i, "");
  if (file.kind === "Matriz")
    return (
      <article className="pd-doc">
        <h1>Matriz da disciplina</h1>
        <p>Confeitaria Básica · 40 horas · 4 unidades</p>
        <table>
          <thead>
            <tr>
              <th>Unidade</th>
              <th>Tema</th>
              <th>Atividades</th>
            </tr>
          </thead>
          <tbody>
            {UNITS.map((unit, index) => (
              <tr key={unit.id}>
                <td>{index + 1}</td>
                <td>{unit.title}</td>
                <td>{unit.activities.map((item) => item.name).join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </article>
    );
  if (file.kind === "Quiz")
    return (
      <article className="pd-doc">
        <h1>{title}</h1>
        <p>Marque a alternativa certa em cada questão.</p>
        <ol>
          <li>
            Qual farinha dá a massa mais leve?
            <ul>
              <li>a) Farinha de rosca</li>
              <li>b) Farinha de trigo peneirada</li>
              <li>c) Fubá</li>
            </ul>
            <em>Resposta: b</em>
          </li>
          <li>
            O forno deve ser aberto nos primeiros 15 minutos?
            <ul>
              <li>a) Sim</li>
              <li>b) Não</li>
            </ul>
            <em>Resposta: b</em>
          </li>
        </ol>
      </article>
    );
  return (
    <article className="pd-doc">
      <h1>{title}</h1>
      <p>
        Prepare uma massa básica de pão de ló e registre o passo a passo com
        fotos.
      </p>
      <h2>O que entregar</h2>
      <ul>
        <li>Lista de ingredientes com as medidas</li>
        <li>Três fotos: massa crua, saindo do forno e fatia cortada</li>
      </ul>
      <h2>Critérios</h2>
      <table>
        <thead>
          <tr>
            <th>Critério</th>
            <th>Pontos</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Seguiu a receita</td>
            <td>4</td>
          </tr>
          <tr>
            <td>Registro com fotos</td>
            <td>3</td>
          </tr>
          <tr>
            <td>Textura da massa</td>
            <td>3</td>
          </tr>
        </tbody>
      </table>
    </article>
  );
}

/** Janela do "Ver": o arquivo numa folha, sem sair da tela. Fecha com Esc, com o X ou clicando fora. */
function PreviewD({ file, onClose }: { file: FileEntry; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
  }, [file]);
  // Fecha na hora, sem depender do evento "close" do navegador (que pode chegar atrasado e deixar a janela
  // fechada porém montada: o "Ver" seguinte não abria). O close() devolve o foco ao botão "Ver".
  const finish = () => {
    if (dialog.current?.open) dialog.current.close();
    onClose();
  };
  return (
    <dialog
      ref={dialog}
      className="pd-dialog"
      aria-label={file.name}
      onCancel={(event) => {
        event.preventDefault();
        finish();
      }}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialog.current) finish();
      }}
    >
      <header className="pd-dialog-head">
        <FileBadge ext={file.ext} />
        <h2>{file.name}</h2>
        <span className="pd-file-size">{file.size}</span>
        <button
          type="button"
          className="pt-ghost"
          aria-label="Fechar"
          onClick={finish}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </header>
      <div className="pd-dialog-body">
        <DocPage file={file} />
      </div>
      <footer className="pd-dialog-foot">
        <span className="pd-note">
          O arquivo é aberto aqui mesmo, sem ser enviado.
        </span>
        <button type="button" className="pt-ghost">
          Trocar arquivo
        </button>
        <button type="button" className="pc-primary" onClick={finish}>
          Fechar
        </button>
      </footer>
    </dialog>
  );
}

/** A grade de arquivos do app de hoje (pedido do usuário): Matriz numa linha, Tarefas e Quizzes como as áreas grandes,
 *  e a IA numa coluna estreita com o mascote e o botão de enviar. */
function MaterialD({ onSend }: { onSend: () => void }) {
  const matriz = FILES.find((file) => file.kind === "Matriz");
  const [preview, setPreview] = useState<FileEntry | null>(null);
  const [ai, setAi] = useState<"gemini" | "sem">("gemini");
  const seeButton = (file: FileEntry) => (
    <button type="button" className="pt-ghost" onClick={() => setPreview(file)}>
      <Eye size={14} aria-hidden="true" /> Ver
    </button>
  );
  return (
    <div className="pd-material">
      <div className="pd-files">
        <div className="pd-matriz">
          <FileText size={18} aria-hidden="true" />
          <strong>Matriz</strong>
          {matriz ? <FileBadge ext={matriz.ext} /> : null}
          <span className="pd-file-name">{matriz?.name}</span>
          {matriz ? seeButton(matriz) : null}
          <button type="button" className="pt-ghost">
            Trocar
          </button>
        </div>
        <div className="pd-drops">
          {DROPS.map(({ kind, title }) => {
            const files = FILES.filter((file) => file.kind === kind);
            return (
              <section key={kind} className="pd-drop">
                <header>
                  <h3>{title}</h3>
                  <span>(opcional)</span>
                  <span>{files.length} arquivos</span>
                </header>
                <ul>
                  {files.map((file) => (
                    <li key={file.name}>
                      <FileBadge ext={file.ext} />
                      <span className="pd-file-name">{file.name}</span>
                      <span className="pd-file-size">{file.size}</span>
                      {seeButton(file)}
                    </li>
                  ))}
                </ul>
                <div className="pd-drop-more">
                  <Upload size={16} aria-hidden="true" />
                  Arraste aqui
                  <button type="button" className="pt-ghost">
                    Escolher arquivos
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      </div>
      <aside className="pd-ia">
        <div className="pd-mascot">
          <img src="/brand-owl.svg" alt="" width={64} height={69} />
          <p className="pd-bubble">Qual IA vamos usar?</p>
        </div>
        <div className="pd-ia-card">
          <Dropdown
            label="Qual IA vamos usar?"
            value={ai}
            onChange={setAi}
            options={[
              { value: "gemini", label: "Gemini", hint: "chave salva" },
              { value: "sem", label: "Sem IA" },
            ]}
            actions={[
              {
                id: "add-key",
                label: "Adicionar chave",
                icon: <Plus size={16} />,
                onSelect: () => {},
              },
            ]}
          />
          <button type="button" className="pc-primary" onClick={onSend}>
            Enviar para análise
          </button>
        </div>
      </aside>
      {preview ? (
        <PreviewD
          key={preview.name}
          file={preview}
          onClose={() => setPreview(null)}
        />
      ) : null}
    </div>
  );
}

/** As abas, com a marca colorida que desliza de uma para a outra. */
function TabsD({
  current,
  onPick,
}: {
  current: ToolId;
  onPick: (id: ToolId) => void;
}) {
  const nav = useRef<HTMLElement>(null);
  const [ink, setInk] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const node = nav.current;
    if (!node) return;
    const measure = () => {
      const tab = node.querySelector<HTMLElement>("[aria-current]");
      if (!tab) return;
      setInk({ left: tab.offsetLeft, width: tab.offsetWidth });
      // No celular as abas rolam para o lado: a aberta fica sempre à vista.
      const right = tab.offsetLeft + tab.offsetWidth;
      if (right > node.scrollLeft + node.clientWidth)
        node.scrollLeft = right - node.clientWidth;
      else if (tab.offsetLeft < node.scrollLeft)
        node.scrollLeft = tab.offsetLeft;
    };
    measure();
    // A largura das abas muda quando a fonte termina de carregar ou a janela muda de tamanho.
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [current]);
  return (
    <nav className="pa-tabs" aria-label="Ferramentas" ref={nav}>
      {TOOLS.map((item) => {
        const Icon = ICONS[item.id];
        return (
          <button
            key={item.id}
            type="button"
            data-tool={item.id}
            aria-current={item.id === current ? "page" : undefined}
            onClick={() => onPick(item.id)}
          >
            <Icon size={16} aria-hidden="true" />
            {/* No celular a aba mostra o nome curto ("Métricas"); o leitor de tela ouve o nome inteiro. */}
            <span className="pd-tab-long">{item.goal}</span>
            <span className="pd-tab-short" aria-hidden="true">
              {item.name}
            </span>
          </button>
        );
      })}
      {ink ? (
        <span
          className="pd-tab-ink"
          aria-hidden="true"
          style={{
            width: `${ink.width}px`,
            transform: `translateX(${ink.left}px)`,
          }}
        />
      ) : null}
    </nav>
  );
}

/** Claro ou escuro, como o botão do cabeçalho do app (só nesta página, sem guardar). */
function ThemeD() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    setDark(document.documentElement.classList.contains("theme-dark"));
  }, []);
  return (
    <button
      type="button"
      className="pd-theme"
      aria-label={dark ? "Usar tema claro" : "Usar tema escuro"}
      onClick={() => {
        const next = !dark;
        document.documentElement.classList.toggle("theme-dark", next);
        document.documentElement.classList.toggle("theme-light", !next);
        setDark(next);
      }}
    >
      {dark ? (
        <Sun size={18} aria-hidden="true" />
      ) : (
        <Moon size={18} aria-hidden="true" />
      )}
    </button>
  );
}

export function VariantD({ flow }: { flow: Flow }) {
  const { tool, index } = flow;
  // O que a pessoa escolhe num passo aparece no seguinte: disciplinas dos alunos e disciplinas das datas.
  const [studentCourses, setStudentCourses] = useState([
    "CONF-BAS-2027.1",
    "PANIF-2027.1",
  ]);
  const [dateCourses, setDateCourses] = useState(["CONF-BAS-2027.1"]);
  const [metricCourse, setMetricCourse] = useState("CONF-BAS-2027.1");
  // De que lado entra a tela ao trocar de aba: da direita ao avançar, da esquerda ao voltar.
  const [side, setSide] = useState<"right" | "left">("right");
  const position = TOOLS.findIndex((item) => item.id === tool.id);

  function body(id: Flow["step"]["id"]) {
    switch (id) {
      case "conferir-alunos":
        return (
          <StudentsReviewD
            courses={{ value: studentCourses, set: setStudentCourses }}
          />
        );
      case "enviar":
        return <StudentsSendD courses={studentCourses} />;
      case "escolher":
        return (
          <CourseSearchD picked={{ value: dateCourses, set: setDateCourses }} />
        );
      case "novas-datas":
        return <DateModesD />;
      case "conferir-datas":
        return <DatesReviewD picked={dateCourses} />;
      case "turma":
        return (
          <MetricCoursePick value={metricCourse} onChange={setMetricCourse} />
        );
      default:
        return <BodyC id={id} />;
    }
  }
  function actionLabel(id: Flow["step"]["id"], fallback: string): string {
    if (id === "conferir-alunos")
      return studentCourses.length === 1
        ? "Preparar arquivo"
        : `Preparar ${studentCourses.length} arquivos`;
    return fallback;
  }

  return (
    <div className="pd" data-tool={tool.id}>
      <header className="pd-top">
        <img
          className="pd-owl"
          src="/brand-owl-mark.svg"
          alt=""
          width={56}
          height={56}
        />
        <span className="pd-name">Moodle IA</span>
        <TabsD
          current={tool.id}
          onPick={(id) => {
            const target = TOOLS.findIndex((item) => item.id === id);
            setSide(target < position ? "left" : "right");
            // Métricas usa o mesmo login de Datas: a aba abre já na escolha da disciplina.
            flow.go(id, id === "metricas" ? 1 : 0);
          }}
        />
        <ThemeD />
      </header>
      <main className="pd-page">
        <ol className="pc-steps pd-enter" key={tool.id} data-side={side}>
          {tool.steps.map((entry, stepPosition) => {
            const state =
              stepPosition < index
                ? "done"
                : stepPosition === index
                  ? "now"
                  : "later";
            return (
              <li key={entry.id} data-state={state}>
                <span className="pc-num">
                  {state === "done" ? (
                    <Check size={14} aria-hidden="true" />
                  ) : (
                    stepPosition + 1
                  )}
                </span>
                {state === "now" ? (
                  <section className="pc-open pd-rise">
                    {entry.id === "metricas" ? (
                      <MetricsBoard course={metricCourse} />
                    ) : (
                      <>
                        <h2>{entry.title}</h2>
                        <p>{entry.hint}</p>
                        {entry.id === "material" ? (
                          // Neste passo o botão de enviar mora na coluna da IA, como no app de hoje.
                          <MaterialD onSend={flow.next} />
                        ) : (
                          <>
                            {body(entry.id)}
                            <div className="pc-actions">
                              {stepPosition > 0 ? (
                                <button
                                  type="button"
                                  className="pt-ghost pd-back"
                                  onClick={flow.back}
                                >
                                  Voltar
                                </button>
                              ) : null}
                              <button
                                type="button"
                                className="pc-primary"
                                onClick={flow.next}
                              >
                                {actionLabel(entry.id, entry.action)}
                              </button>
                            </div>
                          </>
                        )}
                      </>
                    )}
                  </section>
                ) : (
                  <div className="pc-line">
                    <strong>{entry.name}</strong>
                    {state === "done" ? (
                      <>
                        <span>
                          {entry.id === "turma"
                            ? `${metricCourse} · Número ${CATALOG.find((item) => item.short === metricCourse)?.id ?? ""}`
                            : entry.summary}
                        </span>
                        <button
                          type="button"
                          className="pt-ghost"
                          onClick={() => flow.go(tool.id, stepPosition)}
                        >
                          Alterar
                        </button>
                      </>
                    ) : null}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </main>
    </div>
  );
}
