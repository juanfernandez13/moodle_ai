"use client";

import { useEffect, useRef, useState } from "react";
import type { MoodleCourse } from "../types.ts";
import { searchableQuery } from "../helpers/course-query.ts";

export type CourseSearchState =
  "idle" | "waiting" | "searching" | "done" | "failed";

/**
 * Looks courses up while the person types: nothing is asked until the text is worth a search, the request waits for a
 * pause in the typing, and a newer text cancels the older request. Only a request in flight is "searching".
 * Tests extract this function on its own, so it may use only React state/ref/effect hooks and the imports above.
 */
export function useCourseSearch(
  search: (
    query: string,
    signal: AbortSignal,
  ) => Promise<MoodleCourse[] | null>,
  delay = 350,
) {
  const [text, setText] = useState("");
  const [results, setResults] = useState<MoodleCourse[]>([]);
  const [state, setState] = useState<CourseSearchState>("idle");
  const [error, setError] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const current = useRef<AbortController | null>(null);
  const ticket = useRef(0);
  const latest = useRef(search);
  latest.current = search;

  /** Drops whatever is pending: the wait, the request, and any answer that is still on its way. */
  function cancel() {
    ticket.current++;
    clearTimeout(timer.current);
    timer.current = undefined;
    current.current?.abort();
    current.current = null;
  }
  async function run(query: string, mine: number) {
    const controller = new AbortController();
    current.current = controller;
    setState("searching");
    try {
      const found = await latest.current(query, controller.signal);
      if (mine !== ticket.current) return;
      // null: the connection changed on the way, so the answer belongs to nobody.
      setResults(found ?? []);
      setState(found === null ? "idle" : "done");
    } catch (failure) {
      if (mine !== ticket.current || controller.signal.aborted) return;
      setResults([]);
      setError(
        failure instanceof Error && failure.message
          ? failure.message
          : "Não foi possível procurar. Tente de novo.",
      );
      setState("failed");
    } finally {
      if (current.current === controller) current.current = null;
    }
  }
  function change(value: string) {
    setText(value);
    cancel();
    setError("");
    const query = searchableQuery(value);
    if (!query) {
      setResults([]);
      setState("idle");
      return;
    }
    setState("waiting");
    const mine = ticket.current;
    timer.current = setTimeout(() => {
      timer.current = undefined;
      void run(query, mine);
    }, delay);
  }
  function retry() {
    cancel();
    setError("");
    const query = searchableQuery(text);
    if (!query) {
      setState("idle");
      return;
    }
    void run(query, ticket.current);
  }
  function reset() {
    cancel();
    setText("");
    setResults([]);
    setError("");
    setState("idle");
  }
  useEffect(() => cancel, []);

  return { text, change, results, state, error, retry, reset };
}
