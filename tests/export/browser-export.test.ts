import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import tar from "tar-stream";
import { exportCourse } from "../../src/shared/export/index.ts";
import type { CourseDraft } from "../../src/domain/course/index.ts";
import { draft as buildDraft, forum, section } from "./mbz.ts";

const fixture = (): CourseDraft =>
  JSON.parse(
    readFileSync(
      new URL("../fixtures/course-valid.json", import.meta.url),
      "utf8",
    ),
  );
const profileId = "moodle-4.1-core-v1" as const;

async function untar(tarBytes: Uint8Array): Promise<Map<string, Buffer>> {
  const result = new Map<string, Buffer>();
  const extract = tar.extract();
  const done = new Promise<Map<string, Buffer>>((resolve, reject) => {
    extract.on("entry", (header, stream, next) => {
      const chunks: Buffer[] = [];
      stream.on("data", (chunk: unknown) => chunks.push(chunk as Buffer));
      stream.on("end", () => {
        if (header.type === "file")
          result.set(header.name, Buffer.concat(chunks));
        next();
      });
      stream.on("error", reject);
    });
    extract.on("finish", () => resolve(result));
    extract.on("error", reject);
  });
  extract.end(Buffer.from(tarBytes));
  return done;
}

test("o exportador compartilhado gera um tar válido e hashes SHA-1 idênticos aos do Node", async () => {
  const draft = fixture();
  const bytes = new Map(
    draft.attachments.map((ref, index) => [
      ref.id,
      new Uint8Array(ref.size).fill(65 + index),
    ]),
  );
  const result = await exportCourse(draft, {
    profileId,
    resolveAttachment: async (id) => bytes.get(id) ?? null,
  });
  assert.ok(result.ok);
  assert.equal(
    result.artifact.sha256,
    createHash("sha256").update(result.artifact.bytes).digest("hex"),
  );
  const archive = await untar(gunzipSync(result.artifact.bytes));
  assert.ok(archive.has("moodle_backup.xml"));
  assert.ok(archive.has("course/course.xml"));
  for (const [id, content] of bytes) {
    const hash = createHash("sha1").update(content).digest("hex");
    assert.ok(draft.attachments.some((ref) => ref.id === id));
    const stored = archive.get(`files/${hash.slice(0, 2)}/${hash}`);
    assert.ok(stored, `arquivo ${hash} deve estar no pacote`);
    assert.deepEqual(new Uint8Array(stored), content);
    assert.ok(archive.get("files.xml")!.toString("utf8").includes(hash));
  }
});

test("disciplina com mais de 5 MB de imagens exporta sem nenhuma chamada ao servidor", async () => {
  const draft = fixture();
  const size = 3 * 1024 * 1024;
  draft.attachments = [
    { id: "img-a", name: "a.png", size, mediaType: "image/png" },
    { id: "img-b", name: "b.png", size, mediaType: "image/png" },
  ];
  draft.sections = draft.sections.map((section) => ({
    ...section,
    activities: section.activities.map((activity) => ({
      ...activity,
      attachmentIds: [],
    })),
  }));
  draft.sections[0]!.activities[0]!.attachmentIds = ["img-a", "img-b"];
  const noise = () => {
    const out = new Uint8Array(size);
    for (let i = 0; i < size; i += 65536)
      crypto.getRandomValues(out.subarray(i, i + 65536));
    return out;
  };
  const bytes = new Map([
    ["img-a", noise()],
    ["img-b", noise()],
  ]);
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    throw new Error("sem rede");
  }) as typeof fetch;
  try {
    const result = await exportCourse(draft, {
      profileId,
      resolveAttachment: async (id) => bytes.get(id) ?? null,
    });
    assert.ok(result.ok, JSON.stringify(result));
    assert.ok(result.artifact.bytes.byteLength > 5 * 1024 * 1024);
    const archive = await untar(gunzipSync(result.artifact.bytes));
    for (const content of bytes.values()) {
      const hash = createHash("sha1").update(content).digest("hex");
      assert.equal(
        archive.get(`files/${hash.slice(0, 2)}/${hash}`)?.byteLength,
        size,
      );
    }
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(calls, 0);
});

test("lista de blocos vazia com texto simples exporta o texto simples", async () => {
  const { draft, bytes } = buildDraft([
    section("s1", [
      forum("f1", {
        description: "Apresente-se aqui.",
        descriptionBlocks: [],
      }),
    ]),
  ]);
  const result = await exportCourse(draft, {
    profileId,
    resolveAttachment: async (id) => bytes.get(id) ?? null,
  });
  assert.ok(result.ok, JSON.stringify(result));
  const archive = await untar(gunzipSync(result.artifact.bytes));
  const forumXml = [...archive]
    .filter(([name]) => /forum\.xml$/.test(name))
    .map(([, content]) => content.toString("utf8"))
    .join("");
  assert.ok(forumXml.includes("&lt;p&gt;Apresente-se aqui.&lt;/p&gt;"));
});
