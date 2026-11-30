"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useCourseSearch } from "../moodle/hooks/use-course-search.ts";
import type { MoodleCourse } from "../moodle/types.ts";
import {
  friendlyMessage,
  nextMonday,
  summarizeTargets,
  todayIso,
} from "./helpers.ts";
import type { DatePane } from "./types.ts";
import { useDatePlanner } from "./use-date-planner.ts";

export interface DateStepItem {
  id: DatePane;
  label: string;
  state: "done" | "current" | "todo";
  enabled: boolean;
}

const UNKNOWN_RESULT =
  "Não sabemos se as datas mudaram. Confira no Moodle antes de tentar de novo.";

/**
 * Screen flow on top of the planner: which step shows, what the step list allows and the automatic moves
 * between steps (connected -> course search, chosen course -> its dates). Moodle-changing rules stay in the planner.
 */
export function useDateWizard() {
  const planner = useDatePlanner();
  const {
    moodle,
    pane,
    demo,
    courseId,
    targetsText,
    busy,
    input,
    preview,
    moodlePreview,
    results,
    unknownResult,
  } = planner;
  const authenticated = moodle.status?.authenticated === true;
  const sessionKey = authenticated
    ? `${moodle.status?.connectedUrl ?? ""}|${moodle.status?.name ?? ""}`
    : "";
  // The course search starts empty and only asks Moodle once something worth searching is typed: nothing loads on login.
  const courseSearch = useCourseSearch(moodle.searchCourses);
  const [picked, setPicked] = useState<MoodleCourse | null>(null);
  const wasConnected = useRef(false);
  const leaving = useRef(false);
  const [dropped, setDropped] = useState(false);
  const summary = useMemo(() => summarizeTargets(targetsText), [targetsText]);
  // The test mode only has the dates steps; a stray session event must not leave it on a Moodle step.
  const shown: DatePane = demo ? (pane === "preview" ? "preview" : "plan") : pane;

  // A default start date that has already passed would be applied by accident: move it to the next Monday.
  useEffect(() => {
    const now = new Date();
    if (input.startDate < todayIso(now)) planner.change("startDate", nextMonday(now));
  }, []);

  // Connecting (or opening the page already connected) moves from the login to the course list.
  // Losing the connection without the person asking for it is remembered, so the login can say so.
  useEffect(() => {
    if (authenticated && !wasConnected.current && pane === "login" && !demo)
      planner.setPane("course");
    if (!authenticated && wasConnected.current && !leaving.current) setDropped(true);
    if (authenticated) {
      leaving.current = false;
      setDropped(false);
    }
    wasConnected.current = authenticated;
  }, [authenticated, pane, demo]);

  // When a Moodle action fails while connected, check whether the session is the reason (it lasts 30 minutes).
  useEffect(() => {
    if (planner.error && authenticated && !demo) void moodle.refresh();
  }, [planner.error]);

  // A search and a pick belong to one connection: another account or another Moodle starts clean.
  useEffect(() => {
    courseSearch.reset();
    setPicked(null);
  }, [sessionKey]);

  // The course being changed is named again on the review page: that is the last look before Moodle changes.
  const courseTitle =
    !demo && picked && picked.id === courseId ? picked.title : "";

  function pickCourse(course: MoodleCourse) {
    if (busy || moodle.busy) return;
    if (course.id !== courseId) planner.selectCourse(course.id);
    else if (summary) return;
    setPicked(course);
    void planner.readTargets(course.id);
  }

  /** After a result: back to the course list with nothing chosen, so the next course starts clean. */
  function chooseAnother() {
    planner.selectCourse(0);
    planner.setPane("course");
  }

  function signOut() {
    leaving.current = true;
    void moodle.logout();
  }

  const labels: [DatePane, string][] = demo
    ? [
        ["plan", "Novas datas"],
        ["preview", "Conferir"],
      ]
    : [
        ["login", "Entrar no Moodle"],
        ["course", "Escolher a disciplina"],
        ["plan", "Novas datas"],
        ["preview", "Conferir"],
      ];
  const currentIndex = labels.findIndex(
    ([id]) => id === (shown === "result" ? "preview" : shown),
  );
  function reachable(id: DatePane): boolean {
    if (id === "login") return true;
    if (id === "plan" && demo) return true;
    if (id === "preview" && demo) return preview !== null;
    if (!authenticated) return false;
    if (id === "course") return true;
    if (id === "plan") return courseId > 0 && summary !== null;
    return moodlePreview !== null || results.length > 0 || unknownResult;
  }
  // Moodle is applying the dates: the steps wait, so the result page cannot be left by accident.
  const applying = busy && pane === "result";
  const steps: DateStepItem[] = labels.map(([id, label], index) => ({
    id,
    label,
    state:
      index < currentIndex ? "done" : index === currentIndex ? "current" : "todo",
    enabled: reachable(id) && !applying,
  }));
  function goTo(id: DatePane) {
    if (!reachable(id)) return;
    planner.setPane(id === "preview" && !demo && !moodlePreview ? "result" : id);
  }

  /** "Ver como fica": the test mode plans on this device, the Moodle flow asks Moodle for the before and after. */
  function previewPlan() {
    return demo ? planner.simulate() : planner.previewMoodleDates();
  }

  // The results page already explains a lock; every other page gets the sentence in the banner.
  const raw =
    planner.error ||
    moodle.error ||
    (unknownResult && shown !== "result" ? UNKNOWN_RESULT : "");
  return {
    ...planner,
    shown,
    steps,
    summary,
    authenticated,
    courseTitle,
    courseSearch,
    applying,
    dropped,
    signOut,
    chooseAnother,
    message: friendlyMessage(raw),
    pickCourse,
    goTo,
    previewPlan,
  };
}
