import { z } from "zod";
import { BodyError, readJsonBody } from "../../shared/http.ts";
import { hasSameOrigin } from "../../shared/request-origin.ts";
import { MoodleClient } from "./client.ts";
import { MoodleError } from "./http.ts";
import type { HttpOptions } from "./http.ts";
import { canonicalMoodleUrl, LAB_URL, resolveDestination } from "./url-policy.ts";
import { clientKey } from "./client-key.ts";
import {
  MINIMUM_SECRET_LENGTH,
  openSession,
  sealSession,
} from "./session-cookie.ts";
import type { SessionState } from "./session-cookie.ts";
import { previewStudents, confirmStudents } from "./students.ts";
import type { StudentOperation } from "./students.ts";
import { readCourse, previewDates, confirmDates } from "./dates.ts";
import { findCourses, parseCourseQuery } from "./course-search.ts";
import type { DateOperation } from "./dates.ts";
import { readMetrics } from "./metrics.ts";

export const LAB_PROFILE = "moodle-4.1.17-lab-ops-v1";
const COOKIE = "moodle_ai_session";
/** The login itself, sealed, so that any server instance can rebuild the session (see session-cookie.ts). */
const STATE_COOKIE = `${COOKIE}_s`;
/** One sentence for the two tools; the client compares it to avoid treating a lost preview as an unknown send. */
export const PREVIEW_LOST = {
  dates: "A conferência se perdeu. Clique em “Ver como fica” de novo.",
  students: "A prévia se perdeu. Clique em “Ver prévia” de novo.",
} as const;
const SESSION_TTL = 30 * 60_000,
  OPERATION_TTL = 10 * 60_000;
const LIMIT_SESSIONS = 100,
  LIMIT_SESSIONS_PER_CLIENT = 5,
  LIMIT_ATTEMPTS = 5,
  LIMIT_ATTEMPTS_PER_CLIENT = 20,
  LIMIT_ATTEMPTS_PER_ACCOUNT = 10,
  LIMIT_REHYDRATIONS_PER_CLIENT = 30,
  LIMIT_ATTEMPT_TABLE = 1000,
  LIMIT_OPERATIONS = 4,
  /** One metrics read costs dozens of Moodle pages: a few per minute per Moodle login is plenty for a person. */
  LIMIT_METRICS_PER_MINUTE = 6,
  /** The whole read stops here, under the route's maxDuration (300 s). */
  METRICS_DEADLINE = 240_000;
export type MoodleAction =
  | "status"
  | "login"
  | "logout"
  | "courses"
  | "course"
  | "metrics"
  | "studentsPreview"
  | "studentsConfirm"
  | "datesPreview"
  | "datesConfirm";
type Configuration = HttpOptions & {
  url?: string;
  profile?: string;
  now?: () => number;
  /** Protects the cookie that carries the login between server instances; without it the cookie is only HttpOnly. */
  sessionSecret?: string;
  /** Trust x-real-ip / x-forwarded-for (a proxy we control sits in front). Off by default. */
  trustProxy?: boolean;
  /** Running on Vercel: x-vercel-forwarded-for is set by the platform. */
  vercel?: boolean;
};
type Operation = {
  value: StudentOperation | DateOperation;
  createdAt: number;
  consumed: boolean;
};
type Session = {
  client: MoodleClient;
  name: string;
  expires: number;
  busy: boolean;
  /** Whose session this is (see client-key.ts), for the per-client cap. */
  owner: string;
  /** The lookup in flight, if any. A newer one aborts it; leaving the session aborts it too. */
  search?: AbortController | undefined;
  operations: Map<string, Operation>;
};

const hashSchema = z.string().regex(/^[a-f0-9]{64}$/);
const optionsSchema = z.strictObject({
  mode: z.enum(["create", "update"]),
  enrol: z.boolean(),
});
const rowSchema = z.strictObject({
  id: z.string().min(1).max(128),
  rowNumber: z.number().int().min(1),
  original: z
    .record(z.string().max(200), z.string().max(10_000))
    .refine((value) => Object.keys(value).length <= 64),
  username: z.string().max(100),
  firstName: z.string().max(200),
  lastName: z.string().max(200),
  email: z.string().max(254),
  cpf: z.string().max(20),
  course: z.string().max(200),
});
const studentSchema = z.strictObject({
  rows: z.array(rowSchema).min(1).max(10_000),
  options: optionsSchema,
  expectedHash: hashSchema,
});
const dateInputSchema = z.strictObject({
  startDate: z.iso.date(),
  unitCount: z.number().int().min(1).max(200),
  daysPerUnit: z.number().int().min(1).max(365),
  opensAtTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  closesAtTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  timezoneOffsetMinutes: z.number().int().min(-840).max(840),
});
const dateSchema = z.strictObject({
  courseId: z.number().int().min(2).max(2_147_483_647),
  input: dateInputSchema,
});
const confirmSchema = z.strictObject({
  previewId: z.uuid(),
  expectedHash: hashSchema,
  confirmation: z.literal(true),
});
const loginSchema = z.strictObject({
  url: z.string().trim().min(1).max(2048).optional(),
  username: z.string().trim().min(1).max(100),
  password: z.string().min(1).max(1000),
});

function compatibility(url: string | undefined, config: Configuration) {
  const verified = url === LAB_URL && config.profile === LAB_PROFILE;
  return {
    verified,
    profile: verified ? LAB_PROFILE : null,
    message: verified
      ? "Adaptador conferido no laboratório Moodle 4.1.17."
      : "Login padrão e formulários Moodle são necessários. A compatibilidade desta instalação ainda não foi verificada.",
  };
}
function response(value: unknown, status = 200, cookie?: string): Response {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store, max-age=0",
    pragma: "no-cache",
  });
  if (cookie) headers.set("set-cookie", cookie);
  return new Response(JSON.stringify(value), { status, headers });
}
/** seconds > 0 = browser-session cookie (no Max-Age/Expires, gone when the browser closes; server-side expiry is the sealed state `exp` and the session TTL). seconds <= 0 = clear it. */
function setCookie(
  request: Request,
  name: string,
  value: string,
  seconds: number,
): string {
  return `${name}=${value}; Path=/api/moodle; HttpOnly; SameSite=Strict${seconds > 0 ? "" : "; Max-Age=0"}${new URL(request.url).protocol === "https:" ? "; Secure" : ""}`;
}
function cookie(
  request: Request,
  id: string,
  seconds = SESSION_TTL / 1000,
): string {
  return setCookie(request, COOKIE, id, seconds);
}
function cookieValue(request: Request, name: string): string | undefined {
  return request.headers
    .get("cookie")
    ?.split(";")
    .map((value) => value.trim())
    .find((value) => value.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}
function sessionId(request: Request): string | undefined {
  const raw = cookieValue(request, COOKIE);
  return raw && z.uuid().safeParse(raw).success ? raw : undefined;
}
async function parse<T>(
  request: Request,
  schema: z.ZodType<T>,
  maximum = 1024 * 1024,
): Promise<T> {
  if (
    request.headers.get("content-type")?.split(";")[0]?.trim() !==
    "application/json"
  )
    throw new MoodleError(
      "invalid_content_type",
      "A solicitação deve usar JSON.",
    );
  const value = schema.safeParse(await readJsonBody(request, maximum));
  if (!value.success)
    throw new MoodleError(
      "invalid_input",
      "Confira os campos e limites da solicitação.",
    );
  return value.data;
}

/** GET courses?q=: one Moodle request for a number or a piece of a name, none for an empty query. */
async function lookupCourses(
  session: Session,
  request: Request,
): Promise<Response> {
  const url = new URL(request.url);
  if (
    [...url.searchParams.keys()].some((key) => key !== "q") ||
    url.searchParams.getAll("q").length > 1
  )
    throw new MoodleError("invalid_input", "Digite o número ou o nome breve.");
  const query = parseCourseQuery(url.searchParams.get("q"));
  // Moodle serialises the requests of one PHP session: while a preview or a confirmation runs, a lookup would make it
  // queue (and a confirmation could time out). The lookup waits for nothing and asks nothing.
  if (query.kind === "none" || session.busy)
    return response({ ok: true, courses: [] });
  const own = new AbortController();
  session.search?.abort();
  session.search = own;
  const stop = () => own.abort();
  request.signal.addEventListener("abort", stop, { once: true });
  try {
    return response({
      ok: true,
      courses: await findCourses(session.client, query, own.signal),
    });
  } catch (error) {
    // Replaced by a newer lookup, or the person left: nobody waits for this answer.
    if (own.signal.aborted)
      return response(
        {
          ok: false,
          issues: [
            { code: "search_replaced", message: "Outra busca tomou o lugar desta. Digite de novo." },
          ],
        },
        409,
      );
    throw error;
  } finally {
    request.signal.removeEventListener("abort", stop);
    if (session.search === own) session.search = undefined;
  }
}

/** Process-local opaque sessions: credentials are used once and never retained. */
export function createMoodleApi(
  config: Configuration,
): (request: Request, action: MoodleAction) => Promise<Response> {
  const sessions = new Map<string, Session>(),
    now = config.now ?? Date.now;
  const loginAttempts = new Map<string, { time: number; count: number }>();
  const rehydrations = new Map<string, { time: number; count: number }>();
  // Keyed by the Moodle login itself (address + Moodle session cookie), not by this app's session entry: a session rebuilt
  // from the state cookie is a new entry with its own "busy" flag, but it is the same Moodle login.
  const metricsRunning = new Set<string>();
  const metricsReads = new Map<string, { time: number; count: number }>();
  let defaultUrl: string | undefined;
  let defaultIssue: { code: string; message: string } | undefined;
  if (config.url) {
    try {
      defaultUrl = canonicalMoodleUrl(config.url).href;
    } catch {
      defaultIssue = {
        code: "invalid_configuration",
        message:
          "O endereço padrão desta instalação está indisponível. Informe a URL do seu Moodle.",
      };
    }
  }
  // A secret that is too short is a configuration error: the login then stays in memory only (never plain), and the
  // status says so once. The value is never echoed.
  const rawSecret = config.sessionSecret?.trim() ? config.sessionSecret : undefined;
  const secretIssue =
    rawSecret !== undefined && rawSecret.length < MINIMUM_SECRET_LENGTH
      ? {
          code: "invalid_configuration",
          message: `A chave MOODLE_SESSION_SECRET precisa ter ${MINIMUM_SECRET_LENGTH} caracteres ou mais. Enquanto isso, a conexão pode se perder entre pedidos.`,
        }
      : undefined;
  const secret = secretIssue ? undefined : rawSecret;
  const sweep = () => {
    for (const [id, session] of sessions) {
      if (session.expires <= now()) {
        session.search?.abort();
        session.client.http.clear();
        sessions.delete(id);
      } else
        for (const [key, operation] of session.operations)
          if (now() - operation.createdAt > OPERATION_TTL)
            session.operations.delete(key);
    }
    for (const [origin, attempt] of loginAttempts)
      if (now() - attempt.time > 60_000) loginAttempts.delete(origin);
    for (const [origin, attempt] of rehydrations)
      if (now() - attempt.time > 60_000) rehydrations.delete(origin);
    for (const [key, reads] of metricsReads)
      if (now() - reads.time > 60_000) metricsReads.delete(key);
  };
  /** Drops a session from memory only: the browser still holds its state cookie, so it rebuilds on the next request. */
  const evict = (id: string) => {
    const old = sessions.get(id);
    if (!old) return;
    sessions.delete(id);
    old.search?.abort();
    old.operations.clear();
  };
  /** Registers a session, evicting the least recently used ones instead of ever refusing. */
  const admit = (id: string, session: Session) => {
    // Everybody behind the shared "local" bucket is not one client: only the global table limits them.
    const own =
      session.owner === "local"
        ? []
        : [...sessions].filter(([, value]) => value.owner === session.owner);
    const surplus = own.length - LIMIT_SESSIONS_PER_CLIENT + 1;
    for (const [oldest] of own.slice(0, Math.max(0, surplus))) evict(oldest);
    while (sessions.size >= LIMIT_SESSIONS) {
      const [oldest] = sessions.keys();
      if (oldest === undefined) break;
      evict(oldest);
    }
    sessions.set(id, session);
  };
  type Context = {
    id?: string | undefined;
    /** The state the request carried: undefined = no cookie, null = a cookie that does not open. */
    carried?: SessionState | null | undefined;
    stateRaw?: string | undefined;
    sessionRaw?: string | undefined;
    /** The session this request used; the cookies are built from it even if the table evicted it meanwhile. */
    session?: Session | undefined;
    /** True only when the session truly ended (logout, Moodle said so, refused or tampered state). */
    ended?: boolean;
    /** A fresh session id this request minted when it rebuilt the session. */
    issued?: string | undefined;
    /** Too many rebuilds from this client: nothing was rebuilt, nothing is cleared. */
    throttled?: boolean;
    owner?: string;
  };
  /**
   * Rebuilds a session from the state cookie when this instance does not know it. The address goes through the same
   * policy as a login (syntax, host and DNS) before anything is built; Moodle itself is not contacted.
   */
  async function rehydrate(
    context: Context,
  ): Promise<Session | undefined> {
    const state = context.carried;
    if (!state || state.exp <= now()) return undefined;
    const owner = context.owner ?? "local";
    if (owner !== "local") {
      const entry = rehydrations.get(owner);
      if (entry && entry.count >= LIMIT_REHYDRATIONS_PER_CLIENT) {
        context.throttled = true;
        return undefined;
      }
      rehydrations.delete(owner);
      rehydrations.set(owner, {
        time: entry?.time ?? now(),
        count: (entry?.count ?? 0) + 1,
      });
      while (rehydrations.size > LIMIT_ATTEMPT_TABLE) {
        const [first] = rehydrations.keys();
        if (first === undefined) break;
        rehydrations.delete(first);
      }
    }
    let client: MoodleClient;
    try {
      const base = canonicalMoodleUrl(state.url);
      await resolveDestination(base, config.resolve);
      client = new MoodleClient(base.href, config);
      client.http.importCookies(state.cookies);
    } catch {
      context.carried = null;
      return undefined;
    }
    // Always a fresh id: the id in the request is never adopted for a session rebuilt from a cookie.
    const newId = crypto.randomUUID();
    const rebuilt: Session = {
      client,
      name: state.name,
      expires: state.exp,
      busy: false,
      owner: context.owner ?? "local",
      operations: new Map(),
    };
    admit(newId, rebuilt);
    context.id = newId;
    context.issued = newId;
    return rebuilt;
  }
  /** Keeps the two cookies in step with what this instance now holds. */
  function settle(
    request: Request,
    result: Response,
    context: Context,
  ): Response {
    const names = result.headers
      .getSetCookie()
      .map((value) => value.slice(0, value.indexOf("=")));
    const clear = (name: string) =>
      result.headers.append("set-cookie", setCookie(request, name, "", 0));
    const live = context.ended ? undefined : context.session;
    const seconds = live ? Math.floor((live.expires - now()) / 1000) : 0;
    if (live && seconds <= 0) context.ended = true;
    if (!live) {
      // An eviction, a refused login or a throttled rebuild never get here with a reason to clear anything.
      if (!context.ended) return result;
      if (context.stateRaw !== undefined && !names.includes(STATE_COOKIE))
        clear(STATE_COOKIE);
      if (context.sessionRaw !== undefined && !names.includes(COOKIE))
        clear(COOKIE);
      return result;
    }
    if (context.issued && !names.includes(COOKIE))
      result.headers.append(
        "set-cookie",
        cookie(request, context.issued, seconds),
      );
    if (names.includes(STATE_COOKIE) || secretIssue) return result;
    const state: SessionState = {
      v: 1,
      url: live.client.http.base.href,
      cookies: live.client.http.exportCookies(),
      name: live.name,
      exp: live.expires,
    };
    const carried = context.carried;
    if (
      carried &&
      carried.url === state.url &&
      carried.exp === state.exp &&
      carried.name === state.name &&
      JSON.stringify(carried.cookies) === JSON.stringify(state.cookies)
    )
      return result;
    const sealed = sealSession(state, secret);
    if (sealed)
      result.headers.append(
        "set-cookie",
        setCookie(request, STATE_COOKIE, sealed, seconds),
      );
    else if (context.stateRaw !== undefined) clear(STATE_COOKIE);
    return result;
  }
  return async (request, action) => {
    const context: Context = {};
    return settle(request, await handle(request, action, context), context);
  };
  async function handle(
    request: Request,
    action: MoodleAction,
    context: Context,
  ): Promise<Response> {
    let session: Session | undefined,
      locked = false,
      disconnected = false;
    try {
      sweep();
      const mutation = [
        "login",
        "logout",
        "studentsPreview",
        "studentsConfirm",
        "datesPreview",
        "datesConfirm",
      ].includes(action);
      if (request.method !== (mutation ? "POST" : "GET"))
        return response(
          {
            ok: false,
            issues: [
              { code: "invalid_method", message: "Método HTTP não permitido." },
            ],
          },
          405,
        );
      if (mutation && !hasSameOrigin(request))
        throw new MoodleError(
          "invalid_origin",
          "A operação deve partir desta aplicação.",
        );
      // A GET carries no Origin, so the browser's own Fetch Metadata tells: another site (or a sibling subdomain, which
      // SameSite does not stop) cannot start the costly read. Clients that send no such header are not browsers on a page.
      const site = request.headers.get("sec-fetch-site");
      if (action === "metrics" && site && site !== "same-origin" && site !== "none")
        throw new MoodleError(
          "invalid_origin",
          "A operação deve partir desta aplicação.",
        );
      let id = sessionId(request);
      context.id = id;
      context.sessionRaw = cookieValue(request, COOKIE);
      context.stateRaw = cookieValue(request, STATE_COOKIE);
      context.carried =
        context.stateRaw === undefined || secretIssue
          ? undefined
          : openSession(context.stateRaw, secret, now());
      context.owner = clientKey(request.headers, {
        vercel: config.vercel ?? false,
        trustProxy: config.trustProxy ?? false,
      });
      session = id ? sessions.get(id) : undefined;
      // Most recently used goes last, so the first entries are the ones to evict.
      if (session && id) {
        sessions.delete(id);
        sessions.set(id, session);
      }
      // Another instance may have created this login: rebuild it from the cookie, without calling Moodle.
      if (!session && action !== "login") {
        session = await rehydrate(context);
        id = context.id;
        if (
          !session &&
          !context.throttled &&
          (context.stateRaw !== undefined || context.sessionRaw !== undefined)
        )
          context.ended = true;
      }
      context.session = session;
      if (action === "status") {
        let authenticated = false;
        // While a lookup is in flight Moodle holds the session for it: a status check would queue behind it, time out
        // and drop a session that is fine. The answer is "connected" until the lookup ends.
        if (session && !session.busy && !session.search) {
          // Only a clear "not logged in" from Moodle ends the session; a timeout or a failure leaves it alone.
          authenticated = await session.client.alive();
          if (!authenticated) {
            session.client.http.clear();
            if (id) sessions.delete(id);
            session = undefined;
            context.ended = true;
          }
        } else authenticated = Boolean(session);
        const connectedUrl = authenticated
          ? session?.client.http.base.href
          : undefined;
        const proof = compatibility(connectedUrl ?? defaultUrl, config);
        return response({
          available: true,
          configured: Boolean(connectedUrl ?? defaultUrl),
          validated: proof.verified,
          authenticated,
          profile: proof.profile,
          compatibility: proof,
          ...(defaultUrl ? { defaultUrl } : {}),
          ...(authenticated ? { name: session?.name, connectedUrl } : {}),
          ...(defaultIssue || secretIssue
            ? { issues: [defaultIssue, secretIssue].filter(Boolean) }
            : {}),
        });
      }
      if (action === "logout") {
        if (request.body) await parse(request, z.strictObject({}), 1024);
        if (session && id) {
          if (session.busy)
            throw new MoodleError(
              "operation_busy",
              "Aguarde a operação em andamento antes de desconectar.",
            );
          sessions.delete(id);
          session.operations.clear();
          session.search?.abort();
          try {
            await session.client.logout();
          } catch {
            session.client.http.clear();
          }
        }
        context.ended = true;
        return response({ ok: true }, 200, cookie(request, "", 0));
      }
      if (action === "login") {
        const credentials = await parse(request, loginSchema, 4096);
        const requestedUrl = credentials.url ?? defaultUrl;
        if (!requestedUrl)
          throw new MoodleError(
            "invalid_moodle_url",
            "Informe a URL base do Moodle para conectar.",
          );
        const targetUrl = canonicalMoodleUrl(requestedUrl).href;
        const owner = context.owner ?? "local";
        const account = JSON.stringify([
            "account",
            targetUrl,
            credentials.username.toLowerCase(),
          ]),
          key = JSON.stringify([
            owner,
            targetUrl,
            credentials.username.toLowerCase(),
          ]),
          total = JSON.stringify([owner]),
          shared = owner === "local";
        // Per client: the account, then the whole client; per account for everybody, whoever asks. The shared
        // "local" bucket is not one client, so only the per-account limit applies to it.
        const over = (entry: string, limit: number) =>
          (loginAttempts.get(entry)?.count ?? 0) >= limit;
        if (
          over(account, LIMIT_ATTEMPTS_PER_ACCOUNT) ||
          (!shared &&
            (over(key, LIMIT_ATTEMPTS) || over(total, LIMIT_ATTEMPTS_PER_CLIENT)))
        )
          throw new MoodleError(
            "login_rate_limit",
            "Aguarde um minuto antes de tentar conectar novamente.",
          );
        // A full table drops its oldest entries (insertion order) instead of refusing anybody.
        for (const entry of shared ? [account] : [account, key, total]) {
          const old = loginAttempts.get(entry);
          loginAttempts.delete(entry);
          while (loginAttempts.size >= LIMIT_ATTEMPT_TABLE) {
            const [first] = loginAttempts.keys();
            if (first === undefined) break;
            loginAttempts.delete(first);
          }
          loginAttempts.set(entry, {
            time: old?.time ?? now(),
            count: (old?.count ?? 0) + 1,
          });
        }
        if (session && id) {
          if (session.busy)
            throw new MoodleError(
              "operation_busy",
              "Aguarde a operação em andamento antes de reconectar.",
            );
          // A change of target invalidates every prior preview before credentials leave this process.
          sessions.delete(id);
          session.operations.clear();
          session.search?.abort();
          session.client.http.clear();
          session = undefined;
          context.session = undefined;
          context.ended = true;
          disconnected = true;
        }
        const client = new MoodleClient(targetUrl, config);
        let authenticated: { name: string };
        try {
          authenticated = await client.login(
            credentials.username,
            credentials.password,
          );
        } catch (error) {
          client.http.clear();
          throw error;
        }
        const newId = crypto.randomUUID();
        context.id = newId;
        const created: Session = {
          client,
          name: authenticated.name,
          expires: now() + SESSION_TTL,
          busy: false,
          owner,
          operations: new Map(),
        };
        admit(newId, created);
        context.session = created;
        context.ended = false;
        loginAttempts.delete(key);
        loginAttempts.delete(account);
        return response(
          {
            ok: true,
            name: authenticated.name,
            connectedUrl: targetUrl,
            compatibility: compatibility(targetUrl, config),
          },
          200,
          cookie(request, newId),
        );
      }
      if (!session)
        throw new MoodleError(
          "authentication_required",
          "Conecte sua sessão Moodle para continuar.",
        );
      // A lookup only reads, so it takes no lock: it never waits for, nor blocks, a preview or a confirmation, and typing
      // fast never meets "busy". The newest lookup of a session replaces the one before it.
      if (action === "courses") return await lookupCourses(session, request);
      if (session.busy)
        throw new MoodleError(
          "operation_busy",
          "Já existe uma operação Moodle em andamento nesta sessão.",
        );
      session.busy = true;
      locked = true;
      if (action === "course" || action === "metrics") {
        const url = new URL(request.url);
        if (
          [...url.searchParams.keys()].some((key) => key !== "courseId") ||
          url.searchParams.getAll("courseId").length !== 1
        )
          throw new MoodleError(
            "invalid_input",
            "Informe um único ID de curso.",
          );
        const raw = url.searchParams.get("courseId");
        if (!raw || !/^[1-9]\d*$/.test(raw))
          throw new MoodleError(
            "invalid_input",
            "Informe um ID de curso válido.",
          );
        const courseId = Number(raw);
        if (
          !Number.isSafeInteger(courseId) ||
          courseId < 2 ||
          courseId > 2_147_483_647
        )
          throw new MoodleError(
            "invalid_input",
            "Informe um ID de curso válido.",
          );
        // Metrics: Moodle checks each page against this person's own login, and readMetrics refuses unless the grader
        // report of this very course opens. Nothing is cached: every request reads Moodle again for whoever asks.
        if (action === "metrics") {
          const moodleSession = session.client.http
            .exportCookies()
            .filter((entry) => /^MoodleSession/i.test(entry.name))
            .map((entry) => entry.value)
            .join("|");
          const key = JSON.stringify([session.client.http.base.href, moodleSession || session.name]);
          if (metricsRunning.has(key))
            throw new MoodleError(
              "operation_busy",
              "As métricas ainda estão sendo lidas. Aguarde um instante.",
            );
          const reads = metricsReads.get(key);
          if (reads && reads.count >= LIMIT_METRICS_PER_MINUTE)
            throw new MoodleError(
              "metrics_rate_limit",
              "Muitas leituras seguidas. Aguarde um minuto e tente de novo.",
            );
          metricsReads.set(key, { time: reads?.time ?? now(), count: (reads?.count ?? 0) + 1 });
          while (metricsReads.size > LIMIT_ATTEMPT_TABLE) {
            const [first] = metricsReads.keys();
            if (first === undefined) break;
            metricsReads.delete(first);
          }
          metricsRunning.add(key);
          // Leaving the page (or picking another course) aborts the read: no Moodle page is asked after that.
          const signal = AbortSignal.any([request.signal, AbortSignal.timeout(METRICS_DEADLINE)]);
          try {
            return response({
              ok: true,
              metrics: await readMetrics(session.client, courseId, undefined, signal),
            });
          } finally {
            metricsRunning.delete(key);
          }
        }
        const course = await readCourse(session.client, courseId);
        return response({
          ok: true,
          course: course.course,
          targets: course.targets,
          issues: course.issues,
        });
      }
      if (action === "studentsPreview" || action === "datesPreview") {
        if (session.operations.size >= LIMIT_OPERATIONS)
          throw new MoodleError(
            "preview_limit",
            "Há prévias demais nesta sessão. Aguarde a expiração ou reconecte.",
          );
        const previewId = crypto.randomUUID();
        if (action === "studentsPreview") {
          const input = await parse(request, studentSchema, 6 * 1024 * 1024);
          const preview = await previewStudents(
            session.client,
            input.rows,
            input.options,
            input.expectedHash,
          );
          session.operations.set(previewId, {
            value: preview.operation,
            createdAt: now(),
            consumed: false,
          });
          return response({
            ok: true,
            previewId,
            hash: preview.operation.hash,
            rows: preview.rows,
            effectiveOptions: preview.effectiveOptions,
            issues: preview.issues,
          });
        }
        const input = await parse(request, dateSchema, 4096),
          preview = await previewDates(
            session.client,
            input.courseId,
            input.input,
          );
        session.operations.set(previewId, {
          value: preview.operation,
          createdAt: now(),
          consumed: false,
        });
        return response({
          ok: true,
          previewId,
          hash: preview.hash,
          plan: preview.plan,
          targets: preview.targets,
          issues: preview.issues,
        });
      }
      const input = await parse(request, confirmSchema, 4096);
      const operation = session.operations.get(input.previewId),
        kind = action === "studentsConfirm" ? "students" : "dates";
      // Previews live in this instance's memory only: another instance (or a restart) does not know this one.
      if (!operation)
        throw new MoodleError("stale_preview", PREVIEW_LOST[kind]);
      if (
        operation.consumed ||
        operation.value.kind !== kind ||
        operation.value.hash !== input.expectedHash ||
        now() - operation.createdAt > OPERATION_TTL
      )
        throw new MoodleError(
          "stale_preview",
          "A prévia está obsoleta, expirada ou já foi consumida. Gere e revise outra prévia.",
        );
      // Consumed before any await or POST. A rejected/uncertain confirmation cannot be blindly retried.
      operation.consumed = true;
      if (operation.value.kind === "students") {
        const result = await confirmStudents(session.client, operation.value);
        return response({
          ok: true,
          results: result.rows,
          counts: result.counts,
        });
      }
      return response({
        ok: true,
        ...(await confirmDates(session.client, operation.value)),
      });
    } catch (error) {
      const known = error instanceof MoodleError || error instanceof BodyError;
      const code = known ? error.code : "moodle_operation_failed";
      if (code === "session_expired" && session) {
        context.ended = true;
        session.search?.abort();
        session.client.http.clear();
        for (const [key, value] of sessions)
          if (value === session) sessions.delete(key);
      }
      const status =
        code === "invalid_origin" || code === "metrics_forbidden"
          ? 403
          : [
                "invalid_credentials",
                "authentication_required",
                "session_expired",
              ].includes(code)
            ? 401
            : [
                  "stale_preview",
                  "moodle_state_changed",
                  "operation_busy",
                  "preview_limit",
                ].includes(code)
              ? 409
              : code === "request_too_large"
                ? 413
                : code === "login_rate_limit" || code === "metrics_rate_limit"
                  ? 429
                  : [
                        "invalid_input",
                        "invalid_content_type",
                        "invalid_json",
                        "invalid_students",
                        "invalid_date_plan",
                        "metrics_too_large",
                        "invalid_moodle_url",
                        "unsafe_moodle_url",
                        "unsafe_moodle_address",
                      ].includes(code)
                    ? 422
                    : 502;
      return response(
        {
          ok: false,
          issues: [
            {
              code,
              message: known
                ? error.message
                : "Não foi possível concluir a operação Moodle. Os detalhes privados permanecem no servidor.",
            },
          ],
        },
        status,
        disconnected ? cookie(request, "", 0) : undefined,
      );
    } finally {
      if (locked && session) session.busy = false;
    }
  }
}

const registry = globalThis as typeof globalThis & {
  __moodleAiOps?: { key: string; api: ReturnType<typeof createMoodleApi> };
};
export function handleMoodleRequest(
  request: Request,
  action: MoodleAction,
): Promise<Response> {
  const url = process.env.MOODLE_URL,
    profile = process.env.MOODLE_CAPABILITY_PROFILE,
    sessionSecret = process.env.MOODLE_SESSION_SECRET,
    trustProxy = process.env.MOODLE_TRUST_PROXY === "1",
    vercel = Boolean(process.env.VERCEL),
    key = JSON.stringify([url, profile, sessionSecret, trustProxy, vercel]);
  if (!registry.__moodleAiOps || registry.__moodleAiOps.key !== key)
    registry.__moodleAiOps = {
      key,
      api: createMoodleApi({
        ...(url ? { url } : {}),
        ...(profile ? { profile } : {}),
        ...(sessionSecret ? { sessionSecret } : {}),
        trustProxy,
        vercel,
      }),
    };
  return registry.__moodleAiOps.api(request, action);
}
