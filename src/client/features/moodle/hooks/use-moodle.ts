"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MoodleCourse, MoodleStatus } from "../types.ts";
import {
  moodlePost,
  readMoodleCourses,
  readMoodleStatus,
} from "../helpers/moodle-api.ts";

const message = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

/** Owners discard remote selections/previews synchronously, before a connection request awaits. */
export function useMoodle(options: { onSessionChange?: () => void } = {}) {
  const [status, setStatus] = useState<MoodleStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);
  const transition = useRef(false);
  const acceptedSession = useRef<MoodleStatus | null>(null);
  const onSessionChange = useRef(options.onSessionChange);
  onSessionChange.current = options.onSessionChange;

  function changeSession() {
    generation.current++;
    acceptedSession.current = null;
    setStatus(null);
    setBusy(false);
    onSessionChange.current?.();
    return generation.current;
  }

  function acceptStatus(next: MoodleStatus) {
    const previous = acceptedSession.current;
    if (
      previous?.authenticated &&
      (!next.authenticated ||
        previous.connectedUrl !== next.connectedUrl ||
        previous.name !== next.name)
    )
      changeSession();
    acceptedSession.current = next;
    setStatus(next);
  }

  const refresh = useCallback(async () => {
    const expected = generation.current;
    try {
      const next = await readMoodleStatus();
      if (expected !== generation.current) return;
      acceptStatus(next);
      setError("");
    } catch (failure) {
      if (expected !== generation.current) return;
      setError(message(failure, "Conexão Moodle indisponível."));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function login(username: string, password: string, url?: string) {
    if (transition.current) return;
    transition.current = true;
    const expected = changeSession();
    setBusy(true);
    setError("");
    try {
      await moodlePost("/api/moodle/login", {
        username,
        password,
        ...(url ? { url } : {}),
      });
      const next = await readMoodleStatus();
      if (expected !== generation.current) return;
      acceptStatus(next);
    } catch (failure) {
      if (expected !== generation.current) return;
      // A failed target change can invalidate the earlier session. Refresh it without losing the login error.
      try {
        const next = await readMoodleStatus();
        if (expected !== generation.current) return;
        acceptStatus(next);
      } catch {
        if (expected === generation.current) setStatus(null);
      }
      if (expected !== generation.current) return;
      setError(message(failure, "Não foi possível entrar no Moodle."));
    } finally {
      transition.current = false;
      if (expected === generation.current) setBusy(false);
    }
  }

  async function logout() {
    if (transition.current) return;
    transition.current = true;
    const expected = changeSession();
    setBusy(true);
    setError("");
    try {
      await moodlePost("/api/moodle/logout", {});
      const next = await readMoodleStatus();
      if (expected !== generation.current) return;
      acceptStatus(next);
    } catch (failure) {
      if (expected !== generation.current) return;
      setError(message(failure, "Não foi possível encerrar a sessão."));
    } finally {
      transition.current = false;
      if (expected === generation.current) setBusy(false);
    }
  }

  /**
   * One lookup of courses by number or name. `null` means "nobody wants this answer": the connection changed while it was
   * on its way. A failure checks the connection too, because an expired login is how a lookup first finds out.
   */
  async function searchCourses(
    query: string,
    signal?: AbortSignal,
  ): Promise<MoodleCourse[] | null> {
    const expected = generation.current;
    try {
      const found = await readMoodleCourses(query, signal);
      return expected === generation.current ? found : null;
    } catch (failure) {
      // A cancelled lookup (by us or replaced by another tab) is not a failure and says nothing about the connection.
      if (
        signal?.aborted ||
        (failure instanceof Error && failure.name === "AbortError") ||
        expected !== generation.current
      )
        return null;
      await refresh();
      if (expected !== generation.current) return null;
      throw failure;
    }
  }

  return { status, busy, error, login, logout, searchCourses, refresh };
}
