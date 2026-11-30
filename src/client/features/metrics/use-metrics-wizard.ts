"use client";
import { useEffect, useRef, useState } from "react";
import { useMoodle } from "../moodle/hooks/use-moodle.ts";
import { useCourseSearch } from "../moodle/hooks/use-course-search.ts";
import type { MoodleCourse } from "../moodle/types.ts";
import { demoMetrics } from "./fixture.ts";
import type { MetricsPane } from "./types.ts";
import { useMetrics } from "./use-metrics.ts";

/**
 * O caminho da tela: entrar, escolher a disciplina, ver a turma. Nada é guardado: sair, trocar de conta ou de disciplina
 * joga fora o que foi lido.
 */
export function useMetricsWizard() {
  const moodle = useMoodle();
  const authenticated = moodle.status?.authenticated === true;
  const sessionKey = authenticated
    ? `${moodle.status?.connectedUrl ?? ""}|${moodle.status?.name ?? ""}`
    : "";
  const [pane, setPane] = useState<MetricsPane>("login");
  const [picked, setPicked] = useState<MoodleCourse | null>(null);
  const [demo, setDemo] = useState(false);
  const [dropped, setDropped] = useState(false);
  const wasConnected = useRef(false);
  const leaving = useRef(false);
  const courseSearch = useCourseSearch(moodle.searchCourses);
  const metrics = useMetrics(() => {
    void moodle.refresh();
  });

  // Entrar leva à escolha da disciplina; perder a conexão sem a pessoa pedir volta à entrada, com o aviso.
  useEffect(() => {
    if (demo) return;
    if (authenticated && !wasConnected.current && pane === "login")
      setPane("course");
    if (!authenticated && wasConnected.current) {
      setPane("login");
      if (!leaving.current) setDropped(true);
    }
    if (authenticated) {
      leaving.current = false;
      setDropped(false);
    }
    wasConnected.current = authenticated;
  }, [authenticated, pane, demo]);

  // Uma busca, uma escolha e uma leitura pertencem a uma conexão: outra conta ou outro Moodle começa limpo.
  useEffect(() => {
    courseSearch.reset();
    setPicked(null);
    if (!demo) metrics.reset();
  }, [sessionKey]);

  function pickCourse(course: MoodleCourse) {
    if (moodle.busy) return;
    if (picked?.id !== course.id) metrics.reset();
    setPicked(course);
  }

  function showBoard() {
    if (!picked) return;
    setPane("board");
    void metrics.load(picked.id);
  }

  function goTo(next: MetricsPane) {
    if (next === "board") return;
    setPane(next);
  }

  function refresh() {
    if (demo) metrics.show(demoMetrics());
    else if (picked) void metrics.load(picked.id);
  }

  function signOut() {
    leaving.current = true;
    void moodle.logout();
  }

  function startDemo() {
    setDemo(true);
    setPane("board");
    metrics.show(demoMetrics());
  }
  function leaveDemo() {
    setDemo(false);
    metrics.reset();
    setPane(authenticated ? "course" : "login");
  }

  const read = metrics.read;
  const message =
    pane === "board" && read.state === "failed" ? read.message : moodle.error;
  return {
    moodle,
    authenticated,
    pane: demo ? "board" : pane,
    picked,
    demo,
    dropped,
    courseSearch,
    read,
    message,
    pickCourse,
    showBoard,
    goTo,
    refresh,
    signOut,
    startDemo,
    leaveDemo,
    setPane,
  };
}
