import { defineCollection } from "astro:content";
import type { SchemaContext } from "astro/content/config";
import { z } from "astro/zod";
import { glob } from "astro/loaders";
import type { CourseCollectionsSpec } from "./collections.js";
import { AGENT_FILES, courseSlug } from "./course-content.js";
import { courseNodeSchema } from "./node-schema.js";

export type { CourseCollectionSpec, CourseCollectionsSpec } from "./collections.js";
export { courseNodeSchema } from "./node-schema.js";

export interface DefineCourseCollectionOptions {
  /** Base directory for the content glob. Defaults to a per-collection convention. */
  base?: string;
  /** Glob pattern for content files. Defaults to `**\/*.{md,mdx}`. */
  pattern?: string;
  /** Allow arbitrary additional frontmatter fields (default: true). */
  passthrough?: boolean;
}

function loader(base: string, pattern = "**/*.{md,mdx}", generateId?: (entry: string) => string) {
  return glob({
    pattern: [pattern, ...AGENT_FILES.map((name) => `!**/${name}`)],
    base,
    ...(generateId && { generateId: ({ entry }) => generateId(entry) }),
  });
}

function maybePassthrough<S extends z.ZodRawShape>(schema: z.ZodObject<S>, passthrough: boolean) {
  return passthrough ? schema.loose() : schema;
}

/**
 * `people` collection — the cast of the course: convenor, TAs, guest
 * lecturers, and anyone else who gets a byline. Entries may be referenced
 * by `author` fields on other collections. The markdown body is an optional bio.
 *
 * Photos use Astro's `image()` helper so they go through the image
 * pipeline like every other image in the theme. That `image()` wiring
 * is the reason this still ships as a factory rather than as a bare
 * schema like `courseNodeSchema`.
 */
export function definePeopleCollection(options: DefineCourseCollectionOptions = {}) {
  const { base = "src/content/people", pattern, passthrough = true } = options;
  return defineCollection({
    loader: loader(base, pattern),
    schema: ({ image }) =>
      maybePassthrough(
        z.object({
          title: z.string(),
          affiliation: z.string().nullish(),
          role: z.enum(["convenor", "tutor", "guest", "other"]).nullish(),
          email: z.email().nullish(),
          url: z.url().nullish(),
          photo: image().nullish(),
          published: z.boolean().default(true),
        }),
        passthrough,
      ),
  });
}

// Inferred from the callback's return type alone: matching its parameter as
// well fails in consumers, where the package's zod types and the site's are
// separate instantiations even though they are the same version.
type SpecSchema<C> = C extends { schema: (...args: never[]) => infer S }
  ? S
  : typeof courseNodeSchema;

/**
 * What `defineCourseCollections` returns per key: the shape Astro's generated
 * `astro:content` types read (`schema` for the entry data, `loader` for the
 * entry ids). Spelled out structurally because in a consumer `astro:content`
 * declares `defineCollection` without generics, so `ReturnType<typeof
 * defineCollection<S>>` would collapse every key to the base schema.
 */
export interface CourseCollectionConfig<S> {
  loader: ReturnType<typeof glob>;
  schema: (context: SchemaContext) => S;
}

type CourseCollectionsOf<T extends CourseCollectionsSpec> = {
  [K in keyof T as T[K] extends { collection: false } ? never : K]: CourseCollectionConfig<
    SpecSchema<T[K]>
  >;
};

export interface DefineCourseCollectionsOptions {
  /** Allow arbitrary additional frontmatter fields on every collection
   *  (default: true). Unknown keys land in each node's `meta` in the API. */
  passthrough?: boolean;
}

/**
 * Turn one collections declaration into the Astro collections it names, so
 * `src/content.config.ts` and `courseGraph()` read the same object:
 *
 * ```ts
 * // src/course-collections.ts — a plain module both config files import
 * import { z } from "astro/zod";
 * import type { CourseCollectionsSpec } from "astro-course-university";
 *
 * export const courseCollections = {
 *   topics: {},
 *   labs: { schema: (node) => node.extend({ week: z.number().int() }) },
 *   lectures: { dir: "decks", suffix: ".deck.mdx", collection: false },
 * } satisfies CourseCollectionsSpec;
 *
 * // src/content.config.ts
 * export const collections = {
 *   ...defineCourseCollections(courseCollections),
 *   people: definePeopleCollection(),
 * };
 *
 * // astro.config.ts
 * courseGraph({ collections: courseCollections });
 * ```
 *
 * Each key becomes a collection over `src/<dir>` (default `content/<key>`)
 * matching `suffix` (default `.md`/`.mdx`), with `courseNodeSchema` or the
 * spec's extension of it (which also receives Astro's schema context, for
 * `image()` fields). `collection: false` keys are graph-only and are skipped
 * here.
 */
export function defineCourseCollections<T extends CourseCollectionsSpec>(
  spec: T,
  options: DefineCourseCollectionsOptions = {},
): CourseCollectionsOf<T> {
  const { passthrough = true } = options;
  const collections: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(spec)) {
    if (entry.collection === false) continue;
    const base = `src/${entry.dir ?? `content/${key}`}`;
    const pattern = entry.suffix ? `**/*${entry.suffix}` : undefined;
    collections[key] = defineCollection({
      loader: loader(
        base,
        pattern,
        // The graph's slug, so `getRelatedEntries` finds `collection/id`.
        (file) => courseSlug(file, entry.suffix) ?? file,
      ),
      // A function, so Astro hands over its context (`image()`) to the spec.
      schema: (context: SchemaContext) =>
        maybePassthrough(
          entry.schema ? entry.schema(courseNodeSchema, context) : courseNodeSchema,
          passthrough,
        ),
    });
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- keys are only known at runtime; a mapped type over generic T cannot be built from a Record
  return collections as CourseCollectionsOf<T>;
}
