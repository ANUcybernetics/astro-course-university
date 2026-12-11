import { describe, expect, test, vi } from "vitest";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "astro/zod";
import { toCourseCollections } from "./collections.js";
import { readCourseNodes } from "./course-content.js";
import { fsTest } from "./test-utils.js";

vi.mock("astro:content", () => ({
  defineCollection: (config: unknown) => config,
  reference: (collection: string) => z.string().transform((id) => ({ collection, id })),
}));

vi.mock("astro/loaders", () => ({
  glob: (opts: unknown) => opts,
}));

// Imports must come after vi.mock — vitest hoists mocks so this works.
import { courseNodeSchema, definePeopleCollection } from "./schemas.js";

type CollectionLike = { schema?: unknown };
type SchemaContext = { image: () => z.ZodTypeAny };

function isSchemaFactory(value: unknown): value is (ctx: SchemaContext) => unknown {
  return typeof value === "function";
}

function resolveSchema(
  collection: CollectionLike,
  ctx: SchemaContext = { image: () => z.any() },
): z.ZodType<Record<string, unknown>> {
  const s = collection.schema;
  const resolved = isSchemaFactory(s) ? s(ctx) : s;
  if (!(resolved instanceof z.ZodType)) throw new Error("collection schema is not a zod schema");
  return resolved.pipe(z.record(z.string(), z.unknown()));
}

// The `astro/loaders` mock above makes a loader the options it was built from.
function mockedGlobOptions(loader: unknown): {
  generateId: (options: { entry: string }) => string;
} {
  if (typeof loader === "object" && loader !== null && "generateId" in loader) {
    const { generateId } = loader;
    if (typeof generateId === "function") {
      return { generateId: (options) => String(generateId(options)) };
    }
  }
  throw new Error("loader has no generateId");
}

describe("courseNodeSchema", () => {
  test("parses a minimal node (title only)", () => {
    const parsed = courseNodeSchema.parse({ title: "Variables" });
    expect(parsed).toMatchObject({
      title: "Variables",
      tags: [],
      related: [],
      published: true,
      unlisted: false,
      draft: false,
    });
  });

  test("parses a fully-populated node", () => {
    const parsed = courseNodeSchema.parse({
      title: "Functions",
      description: "Reusable units of behaviour",
      tags: ["concept", "fundamentals"],
      related: ["variables", "scope"],
      links: [{ label: "MDN", url: "https://developer.mozilla.org" }],
      published: false,
      draft: true,
    });
    expect(parsed).toMatchObject({
      title: "Functions",
      description: "Reusable units of behaviour",
      tags: ["concept", "fundamentals"],
      related: ["variables", "scope"],
      links: [{ label: "MDN", url: "https://developer.mozilla.org" }],
      published: false,
      draft: true,
    });
  });

  test("links default to empty array", () => {
    const parsed = courseNodeSchema.parse({ title: "x" });
    expect(parsed.links).toEqual([]);
  });

  test("spec parses as an array of strings and defaults to empty", () => {
    const parsed = courseNodeSchema.parse({
      title: "x",
      spec: ["deployed and live by the cutoff"],
    });
    expect(parsed.spec).toEqual(["deployed and live by the cutoff"]);
    expect(courseNodeSchema.parse({ title: "x" }).spec).toEqual([]);
  });

  test("rejects a non-array spec", () => {
    expect(() => courseNodeSchema.parse({ title: "x", spec: "one big string" })).toThrow();
  });

  test("rejects links without a label", () => {
    expect(() =>
      courseNodeSchema.parse({ title: "x", links: [{ url: "https://example.com" }] }),
    ).toThrow();
  });

  test("rejects links with a malformed url", () => {
    expect(() =>
      courseNodeSchema.parse({ title: "x", links: [{ label: "bad", url: "not a url" }] }),
    ).toThrow();
  });

  test("rejects missing title", () => {
    expect(() => courseNodeSchema.parse({})).toThrow();
  });

  test("rejects non-string title", () => {
    expect(() => courseNodeSchema.parse({ title: 42 })).toThrow();
  });

  test("rejects quoted booleans for published, unlisted and draft", () => {
    for (const key of ["published", "unlisted", "draft"]) {
      expect(courseNodeSchema.safeParse({ title: "x", [key]: "false" }).success).toBe(false);
    }
  });

  test("respects explicit published: false", () => {
    const parsed = courseNodeSchema.parse({ title: "x", published: false });
    expect(parsed.published).toBe(false);
  });

  test("respects explicit unlisted: true", () => {
    const parsed = courseNodeSchema.parse({ title: "x", unlisted: true });
    expect(parsed.unlisted).toBe(true);
  });

  test("does not include week/repo/due/weight (consumer-defined)", () => {
    // courseNodeSchema is the bare graph shape — type-specific fields like
    // week or weight live on the consumer's extended schema. The bare
    // schema strips unknown fields when parsed strictly.
    const strict = courseNodeSchema.strict();
    expect(() => strict.parse({ title: "x", week: 1 })).toThrow();
  });

  test("extends cleanly with type-specific fields", () => {
    const critsSchema = courseNodeSchema.extend({
      week: z.number().int().min(1).max(13),
      repo: z.url().nullish(),
    });
    const parsed = critsSchema.parse({
      title: "Prototype 1 crit",
      week: 4,
      repo: "https://github.com/example/repo",
    });
    expect(parsed).toMatchObject({
      title: "Prototype 1 crit",
      week: 4,
      repo: "https://github.com/example/repo",
      tags: [],
      published: true,
    });
  });
});

describe("definePeopleCollection", () => {
  const schema = resolveSchema(definePeopleCollection());

  test("parses a valid person with all fields", () => {
    const parsed = schema.parse({
      title: "Ben Swift",
      affiliation: "Example University",
      role: "convenor",
      email: "teacher@example.edu",
      url: "https://benswift.me",
      photo: { src: "/x.avif", width: 100, height: 100, format: "avif" },
    });
    expect(parsed).toMatchObject({
      title: "Ben Swift",
      affiliation: "Example University",
      role: "convenor",
      email: "teacher@example.edu",
      url: "https://benswift.me",
      published: true,
    });
  });

  test("parses a minimal person (title only)", () => {
    const parsed = schema.parse({ title: "Anonymous" });
    expect(parsed).toMatchObject({ title: "Anonymous", published: true });
  });

  test("rejects missing title", () => {
    expect(() => schema.parse({})).toThrow();
  });

  test("rejects invalid role", () => {
    expect(() => schema.parse({ title: "x", role: "administrator" })).toThrow();
  });

  test("rejects malformed email", () => {
    expect(() => schema.parse({ title: "x", email: "not-an-email" })).toThrow();
  });

  test("rejects malformed url", () => {
    expect(() => schema.parse({ title: "x", url: "not a url" })).toThrow();
  });

  test("published defaults to true", () => {
    const parsed = schema.parse({ title: "x" });
    expect(parsed.published).toBe(true);
  });

  test("rejects a quoted published", () => {
    expect(schema.safeParse({ title: "x", published: "false" }).success).toBe(false);
  });

  test("published: false is respected", () => {
    const parsed = schema.parse({ title: "x", published: false });
    expect(parsed.published).toBe(false);
  });

  test("passthrough preserves unknown fields", () => {
    const parsed = schema.parse({ title: "x", twitter: "@someone" });
    expect(parsed.twitter).toBe("@someone");
  });
});

describe("defineCourseCollections", () => {
  // Imported here rather than at the top so the vi.mock shims above apply.
  test("builds one Astro collection per key with the node schema", async () => {
    const { defineCourseCollections } = await import("./schemas.js");
    const collections = defineCourseCollections({ topics: {}, labs: {} });
    expect(Object.keys(collections)).toEqual(["topics", "labs"]);
    expect(collections.topics.loader).toMatchObject({
      base: "src/content/topics",
      pattern: ["**/*.{md,mdx}", "!**/CLAUDE.md", "!**/AGENTS.md"],
    });
    const parsed = resolveSchema(collections.topics).parse({ title: "Variables", extra: 1 });
    expect(parsed).toMatchObject({ title: "Variables", published: true, extra: 1 });
  });

  test("applies schema extensions, dir, suffix and passthrough: false", async () => {
    const { defineCourseCollections } = await import("./schemas.js");
    const collections = defineCourseCollections(
      {
        labs: { schema: (node) => node.extend({ week: z.number().int() }) },
        notes: { dir: "notes", suffix: ".note.md" },
      },
      { passthrough: false },
    );
    const labs = resolveSchema(collections.labs);
    expect(labs.parse({ title: "Lab 1", week: 2 })).toMatchObject({ week: 2 });
    expect(() => labs.parse({ title: "Lab 1" })).toThrow();
    // passthrough: false strips unknown keys (zod's default) rather than rejecting them
    expect(labs.parse({ title: "Lab 1", week: 1, extra: 1 })).not.toHaveProperty("extra");
    expect(collections.notes.loader).toMatchObject({
      base: "src/notes",
      pattern: ["**/*.note.md", "!**/CLAUDE.md", "!**/AGENTS.md"],
    });
  });

  fsTest("loader ids match the graph slugs, for a suffix and a nested file", async ({ tmpDir }) => {
    const { defineCourseCollections } = await import("./schemas.js");
    const spec = { decks: { dir: "decks", suffix: ".deck.mdx" } };
    const { decks } = defineCourseCollections(spec);
    const { generateId } = mockedGlobOptions(decks.loader);

    const files = ["week-1.deck.mdx", "intro/Week-2.deck.mdx"];
    await mkdir(join(tmpDir, "decks", "intro"), { recursive: true });
    for (const file of files) {
      await writeFile(join(tmpDir, "decks", file), "---\ntitle: A deck\n---\n");
    }

    const slugs = (await readCourseNodes(tmpDir, toCourseCollections(spec))).map((n) => n.slug);
    expect(slugs.toSorted()).toEqual(["Week-2", "week-1"]);
    expect(files.map((entry) => generateId({ entry })).toSorted()).toEqual(slugs.toSorted());
  });

  test("passes Astro's schema context to a spec's schema extension", async () => {
    const { defineCourseCollections } = await import("./schemas.js");
    const collections = defineCourseCollections({
      assessments: { schema: (node, { image }) => node.extend({ heroImage: image() }) },
    });
    const image = vi.fn(() => z.object({ src: z.string() }));
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a stand-in for Astro's image function
    const ctx = { image } as unknown as SchemaContext;
    const schema = resolveSchema(collections.assessments, ctx);
    expect(image).toHaveBeenCalledOnce();
    expect(schema.parse({ title: "A1", heroImage: { src: "/a.avif" } })).toMatchObject({
      heroImage: { src: "/a.avif" },
    });
    expect(() => schema.parse({ title: "A1" })).toThrow();
  });

  test("skips graph-only keys", async () => {
    const { defineCourseCollections } = await import("./schemas.js");
    const collections = defineCourseCollections({
      topics: {},
      lectures: { dir: "decks", suffix: ".deck.mdx", collection: false },
    });
    expect(Object.keys(collections)).toEqual(["topics"]);
  });
});
