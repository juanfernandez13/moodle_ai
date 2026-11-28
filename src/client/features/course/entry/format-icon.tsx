import { FileText } from "lucide-react";

/** O formato do arquivo num selo pequeno (DOCX, PDF ou TXT), com ícone e uma cor para cada um. É enfeite: o nome já traz a extensão. */
export function FormatIcon({ name }: { name: string }) {
  const dot = name.lastIndexOf(".");
  const extension = dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
  return (
    <span className="entry-format" data-format={extension} aria-hidden="true">
      <FileText size={13} aria-hidden="true" />
      {extension ? extension.toUpperCase() : "DOC"}
    </span>
  );
}
