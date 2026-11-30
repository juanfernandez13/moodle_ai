"use client";
import { useId, useState } from "react";
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  LoaderCircle,
  LogIn,
  LogOut,
} from "lucide-react";
import { hostOf } from "../helpers.ts";
import type { DatePlanner } from "../use-date-planner.ts";
import { useSavedMoodleUrl } from "../../moodle/helpers/saved-url.ts";

/** Step 1: three fields and one button. Already connected: say so and offer the next step. */
export function DateLoginStep({
  moodle,
  expired,
  onContinue,
  onLogout,
}: {
  moodle: DatePlanner["moodle"];
  expired: boolean;
  onContinue(): void;
  onLogout(): void;
}) {
  const id = useId();
  const [url, setUrl] = useState("");
  const [editedUrl, setEditedUrl] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [reveal, setReveal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const defaultUrl = moodle.status?.defaultUrl;

  // O endereço em que a pessoa entrou da última vez volta escrito; sem ele, vale o que o servidor sugere.
  useSavedMoodleUrl({
    edited: editedUrl,
    suggested: defaultUrl,
    connected: moodle.status?.authenticated
      ? moodle.status.connectedUrl
      : undefined,
    setUrl,
    username,
    setUsername,
  });

  if (!moodle.status && !moodle.error && !moodle.busy)
    return (
      <div className="dw-body">
        <p className="dw-wait" role="status">
          <LoaderCircle className="spinner" size={24} aria-hidden="true" />
          Verificando…
        </p>
      </div>
    );

  if (moodle.status?.authenticated) {
    const who = [moodle.status.name, hostOf(moodle.status.connectedUrl)]
      .filter(Boolean)
      .join(" · ");
    return (
      <>
        <div className="dw-body">
            <div className="dw-connected">
            <span className="dw-seal" aria-hidden="true">
              <Check size={32} strokeWidth={3} />
            </span>
            <div>
              <p className="dw-big">Conectado</p>
              {who && <p className="dw-help">{who}</p>}
            </div>
          </div>
        </div>
        <div className="dw-actions">
          <button
            type="button"
            className="dw-link"
            disabled={moodle.busy}
            onClick={onLogout}
          >
            <LogOut size={20} aria-hidden="true" />
            Trocar de conta
          </button>
          <button type="button" className="primary dw-primary" onClick={onContinue}>
            Continuar
            <ArrowRight size={22} aria-hidden="true" />
          </button>
        </div>
      </>
    );
  }

  const insecure = url.trim().toLowerCase().startsWith("http:");
  const formId = `${id}-login`;
  return (
    <>
      <div className="dw-body">
        {expired && <p className="dw-warning">A conexão terminou. Entre de novo.</p>}
        <form
          id={formId}
          className="dw-login"
          onSubmit={(event) => {
            event.preventDefault();
            setSubmitting(true);
            void moodle.login(username, password, url.trim()).finally(() => {
              setPassword("");
              setSubmitting(false);
            });
          }}
        >
          <div className="dw-field">
            <label htmlFor={`${id}-url`}>Endereço do Moodle</label>
            <input
              id={`${id}-url`}
              name="url"
              className="dw-input"
              type="url"
              inputMode="url"
              autoComplete="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="Ex.: https://moodle.suaescola.edu.br"
              value={url}
              disabled={moodle.busy}
              required
              aria-describedby={insecure ? `${id}-insecure` : undefined}
              onChange={(event) => {
                setEditedUrl(true);
                setUrl(event.target.value);
              }}
            />
            {insecure && (
              <p id={`${id}-insecure`} className="dw-warning">
                Este endereço não protege a senha.
              </p>
            )}
          </div>
          <div className="dw-field">
            <label htmlFor={`${id}-user`}>Usuário</label>
            <input
              id={`${id}-user`}
              name="username"
              className="dw-input"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={username}
              disabled={moodle.busy}
              required
              onChange={(event) => setUsername(event.target.value)}
            />
          </div>
          <div className="dw-field">
            <label htmlFor={`${id}-password`}>Senha</label>
            <div className="dw-password">
              <input
                id={`${id}-password`}
                name="password"
                className="dw-input"
                type={reveal ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                disabled={moodle.busy}
                required
                onChange={(event) => setPassword(event.target.value)}
              />
              <button
                type="button"
                className="dw-reveal"
                aria-label={reveal ? "Ocultar senha" : "Mostrar senha"}
                onClick={() => setReveal(!reveal)}
              >
                {reveal ? (
                  <EyeOff size={20} aria-hidden="true" />
                ) : (
                  <Eye size={20} aria-hidden="true" />
                )}
                <span className="dw-reveal-text">
                  {reveal ? "Ocultar" : "Mostrar"}
                </span>
              </button>
            </div>
          </div>
        </form>
        {moodle.status?.issues?.map((issue, index) => (
          <p className="dw-help" key={index}>
            {issue.message}
          </p>
        ))}
      </div>
      <div className="dw-actions">
        <p className="dw-help">A senha não é guardada.</p>
        <button
          type="submit"
          form={formId}
          className="primary dw-primary"
          disabled={moodle.busy}
        >
          {submitting ? (
            <LoaderCircle className="spinner" size={22} aria-hidden="true" />
          ) : (
            <LogIn size={22} aria-hidden="true" />
          )}
          {submitting ? "Entrando…" : "Entrar"}
        </button>
      </div>
    </>
  );
}
