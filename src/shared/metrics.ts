/**
 * What GET /api/moodle/metrics?courseId= answers. Read with the teacher's own Moodle login, from the pages the teacher
 * already sees; nothing is kept on the server. No e-mail, IP or log line leaves the server: only what the screen shows.
 */
export type MetricsActivityKind = "assign" | "quiz";

export type MetricsActivity = {
  /** The course module id (mod/assign/view.php?id=…). */
  cmid: number;
  kind: MetricsActivityKind;
  name: string;
  /** The due or close date exactly as Moodle prints it; "" when there is none. */
  due: string;
  /** Class average on a 0–10 scale over the students with a grade; null when nobody has one. */
  average: number | null;
  /** Students who sent it (assignment) or have a grade (quiz). */
  done: number;
  /** Assignment past its due date (Moodle's own mark, extensions included) with no submission. Always 0 for a quiz. */
  overdue: number;
};

export type MetricsStudent = {
  /** Moodle user id: a key for the screen, never shown. */
  id: number;
  name: string;
  /** Groups as Moodle names them (a polo, a class), joined with ", "; "" when none. */
  group: string;
  /** Seconds since the last access to this course; null = never. */
  lastAccess: number | null;
  /** Mean of the graded activities on a 0–10 scale; null when nothing is graded yet. */
  grade: number | null;
  /** Activities completed; null when completion tracking is off in the course. */
  completed: number | null;
  /** cmids of the overdue assignments this student did not send. */
  missing: number[];
};

export type CourseMetrics = {
  courseId: number;
  /** The course name as the grader report heading shows it; "" when not found. */
  courseName: string;
  /** When the server read Moodle (ISO 8601). */
  readAt: string;
  students: MetricsStudent[];
  activities: MetricsActivity[];
  /** Activities with completion tracking; null when completion is off in the course. */
  completionActivities: number | null;
  /** Plain sentences about what could not be read (shown as a small note). */
  notes: string[];
};
