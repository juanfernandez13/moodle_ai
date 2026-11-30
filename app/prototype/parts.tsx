// PROTÓTIPO, descartável. Peças de conteúdo iguais nas três versões (o que muda entre elas é a organização da tela).
import { Download, FileSpreadsheet, FileText, TriangleAlert } from "lucide-react";
import { COURSES, DATE_ROWS, STUDENTS } from "./data.ts";
import type { FileExt } from "./data.ts";

/** Selo do formato do arquivo: ícone e cor próprios (azul no DOCX, vermelho no PDF). */
export function FileBadge({ ext }: { ext: FileExt }) {
  return (
    <span className="pt-ext" data-ext={ext}>
      <FileText size={13} aria-hidden="true" />
      {ext.toUpperCase()}
    </span>
  );
}

export function LoginFields() {
  return (
    <div className="pt-fields">
      <label className="pt-field pt-grow">
        <span>Endereço do Moodle</span>
        <input defaultValue="https://moodle.exemplo.edu.br" />
      </label>
      <label className="pt-field">
        <span>Usuário</span>
        <input defaultValue="professora" />
      </label>
      <label className="pt-field">
        <span>Senha</span>
        <input type="password" defaultValue="segredo" />
      </label>
    </div>
  );
}

export function SheetDrop() {
  return (
    <div className="pt-drop">
      <FileSpreadsheet size={20} aria-hidden="true" />
      <div>
        <strong>turma-confeitaria.xlsx</strong>
        <span>6 alunos encontrados</span>
      </div>
      <button type="button" className="pt-ghost">
        Trocar planilha
      </button>
    </div>
  );
}

export function StudentsTable() {
  return (
    <table className="pt-table">
      <thead>
        <tr>
          <th>CPF (usuário)</th>
          <th>Nome</th>
          <th>E-mail</th>
        </tr>
      </thead>
      <tbody>
        {STUDENTS.map((student) => (
          <tr key={student.cpf} className={student.issue ? "pt-row-issue" : undefined}>
            <td>
              {student.cpf}
              {student.issue ? (
                <span className="pt-issue">
                  <TriangleAlert size={13} aria-hidden="true" /> {student.issue}
                </span>
              ) : null}
            </td>
            <td>{student.name}</td>
            <td>{student.email}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function CourseList() {
  return (
    <div className="pt-options" role="radiogroup" aria-label="Disciplina">
      {COURSES.map((course, index) => (
        <label key={course} className="pt-option">
          <input type="radio" name="proto-course" defaultChecked={index === 0} />
          <span>{course}</span>
        </label>
      ))}
    </div>
  );
}

export function DateInputs() {
  return (
    <div className="pt-fields">
      <label className="pt-field">
        <span>Começa em</span>
        <input type="date" defaultValue="2027-03-02" />
      </label>
      <label className="pt-field">
        <span>Dias por unidade</span>
        <input type="number" defaultValue={7} min={1} />
      </label>
      <label className="pt-field">
        <span>Abre às</span>
        <input type="time" defaultValue="08:00" />
      </label>
      <label className="pt-field">
        <span>Fecha às</span>
        <input type="time" defaultValue="23:59" />
      </label>
    </div>
  );
}

export function DatesTable() {
  return (
    <table className="pt-table">
      <thead>
        <tr>
          <th>Item</th>
          <th>Hoje</th>
          <th>Vai ficar</th>
        </tr>
      </thead>
      <tbody>
        {DATE_ROWS.map((row) => (
          <tr key={row.name}>
            <td>
              {row.name} <span className="pt-kind">{row.kind}</span>
            </td>
            <td className="pt-old">{row.before}</td>
            <td>{row.after}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function DownloadCard() {
  return (
    <div className="pt-drop">
      <Download size={20} aria-hidden="true" />
      <div>
        <strong>disciplina-r1.mbz</strong>
        <span>4 unidades · 9 atividades · 1,2 MB</span>
      </div>
    </div>
  );
}
