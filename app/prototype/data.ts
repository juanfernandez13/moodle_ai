// PROTÓTIPO, descartável. Dados de mentira para as três versões do fluxo em /prototype.
// Nada aqui fala com o Moodle nem com a IA.

export type ToolId = "disciplina" | "alunos" | "datas" | "metricas";
export type StepId =
  | "turma"
  | "metricas"
  | "material"
  | "revisar"
  | "baixar"
  | "planilha"
  | "conferir-alunos"
  | "enviar"
  | "entrar"
  | "escolher"
  | "novas-datas"
  | "conferir-datas";

export type Step = {
  id: StepId;
  name: string;
  title: string;
  hint: string;
  action: string;
  summary: string;
};
export type Tool = { id: ToolId; name: string; goal: string; steps: Step[] };

export const TOOLS: Tool[] = [
  {
    id: "disciplina",
    name: "Disciplina",
    goal: "Criar disciplina",
    steps: [
      {
        id: "material",
        name: "Material",
        title: "Que material vamos usar?",
        hint: "Só a matriz é obrigatória. Tarefas e quizzes entram se você tiver.",
        action: "Enviar para análise",
        summary: "6 arquivos · Gemini",
      },
      {
        id: "revisar",
        name: "Revisar",
        title: "Veja como ficou",
        hint: "Faltam 2 ajustes antes de gerar o arquivo.",
        action: "Gerar arquivo",
        summary: "4 unidades · 2 pendências",
      },
      {
        id: "baixar",
        name: "Baixar",
        title: "Pronto para o Moodle",
        hint: "Baixe o arquivo e restaure no Moodle.",
        action: "Baixar disciplina",
        summary: "disciplina-r1.mbz",
      },
    ],
  },
  {
    id: "alunos",
    name: "Alunos",
    goal: "Cadastrar alunos",
    steps: [
      {
        id: "planilha",
        name: "Planilha",
        title: "Quem são os alunos?",
        hint: "Envie a planilha da turma, em Excel ou CSV.",
        action: "Continuar",
        summary: "turma-confeitaria.xlsx",
      },
      {
        id: "conferir-alunos",
        name: "Conferir",
        title: "Conferir 6 alunos",
        hint: "Corrija o que estiver em vermelho.",
        action: "Preparar envio",
        summary: "6 alunos · 1 pendência",
      },
      {
        id: "enviar",
        name: "Enviar",
        title: "6 alunos prontos",
        hint: "Escolha como enviar.",
        action: "Cadastrar 6 alunos",
        summary: "Aguardando",
      },
    ],
  },
  {
    id: "datas",
    name: "Datas",
    goal: "Ajustar datas",
    steps: [
      {
        id: "entrar",
        name: "Entrar",
        title: "Entrar no Moodle",
        hint: "A senha não é guardada.",
        action: "Entrar",
        summary: "moodle.exemplo.edu.br",
      },
      {
        id: "escolher",
        name: "Disciplina",
        title: "Qual disciplina?",
        hint: "Digite o nome breve ou pesquise pelo nome. Pode marcar mais de uma.",
        action: "Continuar",
        summary: "Confeitaria Básica",
      },
      {
        id: "novas-datas",
        name: "Novas datas",
        title: "Quando começa?",
        hint: "Escolha como as datas avançam de uma unidade para a outra.",
        action: "Ver como fica",
        summary: "Início 02/03 · 7 dias",
      },
      {
        id: "conferir-datas",
        name: "Conferir",
        title: "Confira as datas",
        hint: "Nada mudou ainda no Moodle.",
        action: "Aplicar 6 mudanças",
        summary: "6 itens",
      },
    ],
  },
  {
    // Métricas (pedido de 30/11/2026): o mesmo login de Datas; a aba abre já na escolha da disciplina.
    id: "metricas",
    name: "Métricas",
    goal: "Ver métricas",
    steps: [
      {
        id: "entrar",
        name: "Entrar",
        title: "Entrar no Moodle",
        hint: "A senha não é guardada.",
        action: "Entrar",
        summary: "moodle.exemplo.edu.br",
      },
      {
        id: "turma",
        name: "Disciplina",
        title: "Qual disciplina?",
        hint: "Digite o número, o nome breve ou o nome.",
        action: "Ver métricas",
        summary: "Confeitaria Básica",
      },
      {
        id: "metricas",
        name: "Métricas",
        title: "Como vai a turma?",
        hint: "",
        action: "Baixar planilha",
        summary: "",
      },
    ],
  },
];

// ---------- Métricas: turma de mentira (nomes fictícios) ----------
export type MetricActivity = {
  id: string;
  kind: "Tarefa" | "Quiz" | "Fórum";
  name: string;
  unit: number;
  /** Prazo em dias a partir de hoje (negativo = já venceu). Fórum sem prazo. */
  due: number | null;
  /** Média de quem tem nota, de 0 a 10. */
  average: number | null;
  /** Para o que ainda está aberto (ou fórum): quantos já enviaram ou participaram. */
  sent?: number;
};
export const METRIC_ACTIVITIES: MetricActivity[] = [
  {
    id: "t1",
    kind: "Tarefa",
    name: "Tarefa 1 · Pão de ló",
    unit: 1,
    due: -21,
    average: 7.8,
  },
  {
    id: "q1",
    kind: "Quiz",
    name: "Quiz 1 · Massas",
    unit: 1,
    due: -20,
    average: 7.1,
  },
  {
    id: "t2",
    kind: "Tarefa",
    name: "Tarefa 2 · Creme",
    unit: 2,
    due: -7,
    average: 6.9,
  },
  {
    id: "q2",
    kind: "Quiz",
    name: "Quiz 2 · Recheios",
    unit: 2,
    due: -6,
    average: 6.4,
  },
  {
    id: "f2",
    kind: "Fórum",
    name: "Dúvidas da unidade 2",
    unit: 2,
    due: null,
    average: null,
    sent: 15,
  },
  {
    id: "q3",
    kind: "Quiz",
    name: "Quiz 3 · Coberturas",
    unit: 3,
    due: 4,
    average: null,
    sent: 9,
  },
];

export type MetricStudent = {
  name: string;
  /** Dias desde o último acesso à disciplina; null = nunca entrou. */
  last: number | null;
  /** Tempo estimado na disciplina, em minutos (pelos registros de cliques). */
  minutes: number;
  /** Nota do curso, de 0 a 10; null = ainda sem nota. */
  grade: number | null;
  /** Atividades concluídas (de METRIC_ACTIVITIES.length). */
  done: number;
  /** Atividades vencidas sem entrega. */
  missing: string[];
  group: "Polo Centro" | "Polo Serra";
};
export const METRIC_STUDENTS: MetricStudent[] = [
  {
    name: "Ana Lima",
    last: 0,
    minutes: 412,
    grade: 9.4,
    done: 6,
    missing: [],
    group: "Polo Centro",
  },
  {
    name: "Bruno Costa",
    last: 1,
    minutes: 356,
    grade: 8.7,
    done: 5,
    missing: [],
    group: "Polo Centro",
  },
  {
    name: "Carla Dias",
    last: 0,
    minutes: 298,
    grade: 8.1,
    done: 5,
    missing: [],
    group: "Polo Serra",
  },
  {
    name: "Diego Rocha",
    last: 9,
    minutes: 74,
    grade: 4.6,
    done: 2,
    missing: ["t2", "q2"],
    group: "Polo Serra",
  },
  {
    name: "Elisa Nunes",
    last: 2,
    minutes: 265,
    grade: 7.9,
    done: 5,
    missing: [],
    group: "Polo Centro",
  },
  {
    name: "Fábio Melo",
    last: null,
    minutes: 0,
    grade: null,
    done: 0,
    missing: ["t1", "q1", "t2", "q2"],
    group: "Polo Serra",
  },
  {
    name: "Gabriela Pires",
    last: 3,
    minutes: 241,
    grade: 7.2,
    done: 4,
    missing: [],
    group: "Polo Centro",
  },
  {
    name: "Heitor Alves",
    last: 15,
    minutes: 58,
    grade: 3.8,
    done: 2,
    missing: ["t2", "q2"],
    group: "Polo Serra",
  },
  {
    name: "Iara Souza",
    last: 1,
    minutes: 330,
    grade: 8.9,
    done: 5,
    missing: [],
    group: "Polo Centro",
  },
  {
    name: "João Ramos",
    last: 4,
    minutes: 187,
    grade: 6.3,
    done: 4,
    missing: ["t2"],
    group: "Polo Serra",
  },
  {
    name: "Karina Lopes",
    last: 0,
    minutes: 376,
    grade: 9.1,
    done: 6,
    missing: [],
    group: "Polo Centro",
  },
  {
    name: "Lucas Freitas",
    last: 8,
    minutes: 96,
    grade: 5.2,
    done: 3,
    missing: ["q2"],
    group: "Polo Serra",
  },
  {
    name: "Marina Teles",
    last: 2,
    minutes: 222,
    grade: 7.6,
    done: 5,
    missing: [],
    group: "Polo Centro",
  },
  {
    name: "Nícolas Barros",
    last: 1,
    minutes: 205,
    grade: 6.8,
    done: 4,
    missing: ["t2"],
    group: "Polo Serra",
  },
  {
    name: "Olívia Moura",
    last: 0,
    minutes: 318,
    grade: 8.4,
    done: 5,
    missing: [],
    group: "Polo Centro",
  },
  {
    name: "Pedro Cunha",
    last: 22,
    minutes: 31,
    grade: 2.1,
    done: 1,
    missing: ["q1", "t2", "q2"],
    group: "Polo Serra",
  },
  {
    name: "Rafaela Vidal",
    last: 3,
    minutes: 254,
    grade: 7.4,
    done: 4,
    missing: [],
    group: "Polo Centro",
  },
  {
    name: "Sérgio Prado",
    last: 5,
    minutes: 163,
    grade: 6.1,
    done: 3,
    missing: ["q2"],
    group: "Polo Serra",
  },
  {
    name: "Tainá Rocha",
    last: 1,
    minutes: 287,
    grade: 8.0,
    done: 5,
    missing: [],
    group: "Polo Centro",
  },
  {
    name: "Ulisses Neves",
    last: 11,
    minutes: 64,
    grade: 4.9,
    done: 2,
    missing: ["t2"],
    group: "Polo Serra",
  },
  {
    name: "Vitória Sales",
    last: 0,
    minutes: 349,
    grade: 9.6,
    done: 6,
    missing: [],
    group: "Polo Centro",
  },
  {
    name: "Wesley Cruz",
    last: 2,
    minutes: 176,
    grade: 5.8,
    done: 3,
    missing: [],
    group: "Polo Serra",
  },
];

/** Acessos à disciplina por dia nos últimos 7 dias (de seg a dom), contados pelos registros. */
export const METRIC_WEEK: { day: string; visits: number }[] = [
  { day: "Seg", visits: 41 },
  { day: "Ter", visits: 36 },
  { day: "Qua", visits: 29 },
  { day: "Qui", visits: 33 },
  { day: "Sex", visits: 18 },
  { day: "Sáb", visits: 7 },
  { day: "Dom", visits: 22 },
];

export type FileKind = "Matriz" | "Tarefa" | "Quiz";
export type FileExt = "docx" | "pdf";
export const FILES: {
  name: string;
  kind: FileKind;
  size: string;
  ext: FileExt;
}[] = [
  {
    name: "Matriz - Confeitaria.docx",
    kind: "Matriz",
    size: "84 KB",
    ext: "docx",
  },
  { name: "Tarefa 1.docx", kind: "Tarefa", size: "22 KB", ext: "docx" },
  { name: "Tarefa 2.pdf", kind: "Tarefa", size: "19 KB", ext: "pdf" },
  { name: "Quiz 1.docx", kind: "Quiz", size: "31 KB", ext: "docx" },
  { name: "Quiz 2.docx", kind: "Quiz", size: "28 KB", ext: "docx" },
  { name: "Quiz 3.pdf", kind: "Quiz", size: "35 KB", ext: "pdf" },
];

export type Activity = {
  id: string;
  kind: "Fórum" | "Tarefa" | "Quiz";
  name: string;
  detail: string;
  issue?: string;
};
export type Unit = { id: string; title: string; activities: Activity[] };
export const UNITS: Unit[] = [
  {
    id: "u1",
    title: "Massas básicas",
    activities: [
      { id: "a1", kind: "Fórum", name: "Apresentação", detail: "Sem nota" },
      { id: "a2", kind: "Tarefa", name: "Tarefa 1", detail: "Vale 10" },
      { id: "a3", kind: "Quiz", name: "Quiz 1", detail: "8 questões" },
    ],
  },
  {
    id: "u2",
    title: "Cremes e recheios",
    activities: [
      {
        id: "a4",
        kind: "Fórum",
        name: "Dúvidas da unidade",
        detail: "Sem nota",
      },
      {
        id: "a5",
        kind: "Tarefa",
        name: "Tarefa 2",
        detail: "Vale 10",
        issue: "Falta a data de entrega",
      },
      { id: "a6", kind: "Quiz", name: "Quiz 2", detail: "10 questões" },
    ],
  },
  {
    id: "u3",
    title: "Coberturas",
    activities: [
      {
        id: "a7",
        kind: "Fórum",
        name: "Dúvidas da unidade",
        detail: "Sem nota",
      },
      {
        id: "a8",
        kind: "Quiz",
        name: "Quiz 3",
        detail: "6 questões",
        issue: "Questão 4 sem resposta certa",
      },
    ],
  },
  {
    id: "u4",
    title: "Montagem final",
    activities: [
      { id: "a9", kind: "Fórum", name: "Mostre seu bolo", detail: "Sem nota" },
    ],
  },
];
export const ISSUES = UNITS.flatMap((unit) =>
  unit.activities.filter((activity) => activity.issue),
);

export const STUDENTS: {
  cpf: string;
  name: string;
  email: string;
  issue?: string;
}[] = [
  { cpf: "000.000.001-91", name: "Ana Lima", email: "ana@exemplo.com" },
  { cpf: "000.000.002-72", name: "Bruno Costa", email: "bruno@exemplo.com" },
  { cpf: "000.000.003-53", name: "Carla Dias", email: "carla@exemplo.com" },
  {
    cpf: "000.000.04-34",
    name: "Diego Rocha",
    email: "diego@exemplo.com",
    issue: "O CPF tem 10 dígitos; precisa de 11.",
  },
  { cpf: "000.000.005-15", name: "Elisa Nunes", email: "elisa@exemplo.com" },
  { cpf: "000.000.006-04", name: "Fábio Melo", email: "fabio@exemplo.com" },
];

export const COURSES = [
  "Confeitaria Básica · 2027.1",
  "Panificação · 2027.1",
  "Higiene de Alimentos · 2027.1",
];

/** Endereço do Moodle de mentira (o do passo Entrar). */
export const MOODLE_URL = "https://moodle.exemplo.edu.br/";
/** Link da disciplina no Moodle, como o ícone de Datas no app: course/view.php?id=<número>. */
export function courseLink(id: number): string {
  return new URL(`course/view.php?id=${id}`, MOODLE_URL).href;
}

// Catálogo de mentira para a busca de disciplinas (nome e nome breve, como no Moodle).
export const CATALOG: { id: number; name: string; short: string }[] = [
  { id: 5369, name: "Confeitaria Básica", short: "CONF-BAS-2027.1" },
  { id: 5370, name: "Confeitaria Avançada", short: "CONF-AVA-2027.1" },
  { id: 3489, name: "Panificação", short: "PANIF-2027.1" },
  { id: 3488, name: "Higiene de Alimentos", short: "HIG-ALIM-2027.1" },
  { id: 3490, name: "Gestão de Cozinha", short: "GEST-COZ-2027.1" },
  { id: 3491, name: "Chocolataria", short: "CHOC-2027.1" },
];

export const DATE_ROWS: {
  name: string;
  kind: string;
  before: string;
  after: string;
}[] = [
  { name: "Unidade 1", kind: "Seção", before: "03/02", after: "02/03" },
  {
    name: "Tarefa 1",
    kind: "Tarefa",
    before: "03/02 a 09/02",
    after: "02/03 a 08/03",
  },
  {
    name: "Quiz 1",
    kind: "Quiz",
    before: "03/02 a 09/02",
    after: "02/03 a 08/03",
  },
  { name: "Unidade 2", kind: "Seção", before: "10/02", after: "09/03" },
  {
    name: "Tarefa 2",
    kind: "Tarefa",
    before: "10/02 a 16/02",
    after: "09/03 a 15/03",
  },
  {
    name: "Quiz 2",
    kind: "Quiz",
    before: "10/02 a 16/02",
    after: "09/03 a 15/03",
  },
];

export type Flow = {
  tool: Tool;
  step: Step;
  index: number;
  go: (tool: ToolId, index?: number) => void;
  next: () => void;
  back: () => void;
};
