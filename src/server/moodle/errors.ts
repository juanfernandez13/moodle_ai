export class MoodleError extends Error {
  code: string;
  uncertain: boolean;
  /** HTTP status of the Moodle answer, when the error came from one. */
  status: number | undefined;
  constructor(
    code: string,
    message: string,
    uncertain = false,
    status?: number,
  ) {
    super(message);
    this.name = "MoodleError";
    this.code = code;
    this.uncertain = uncertain;
    this.status = status;
  }
}
