import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { parse as parseYaml } from "yaml";
import {
  generateIndexJson,
  generateNodeJson,
  resolveEdgeTarget,
  resolveGraph,
  symmetriseRelated,
} from "./course-graph.js";
import type { ContentNode, CourseMeta, ExternalLink, ResolvedGraph } from "./course-graph.js";

/**
 * Configuration for a single graph-participating collection. `key` is
 * the Astro collection name, and it names everything: the graph node
 * type, the `/api/<key>/<slug>.json` path segment, and the
 * cross-collection prefix in refs (`related: ["<key>/<slug>"]`) — one
 * word, matching the site's `/<key>/<slug>/` URLs.
 */
export interface CourseCollection {
  key: string;
  /**
   * Directory to walk, relative to the project `src/` dir. Defaults to
   * `content/<key>`. Lets non-`src/content` collections (e.g. astromotion
   * decks in `src/decks/`) join the graph.
   */
  dir?: string;
  /**
   * Filename suffix to match and strip when deriving slugs (e.g.
   * `".deck.mdx"`). Files not ending in the suffix are skipped. Defaults
   * to plain `.md`/`.mdx` with the extension stripped.
   */
  suffix?: string;
}

/** Every `.md`/`.mdx` file under `dir`; none if the directory doesn't exist. */
async function collectMarkdownFiles(dir: string): Promise<string[]> {
  try {
    const entries = await readdir(dir, { recursive: true, withFileTypes: true });
    return entries
      .filter((e) => e.isFile() && /\.(md|mdx)$/.test(e.name))
      .map((e) => join(e.parentPath, e.name));
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return [];
    throw error;
  }
}

/** Agent instruction files, never content: collections and the graph skip them. */
export const AGENT_FILES = ["CLAUDE.md", "AGENTS.md"];

/**
 * The slug a content file has in the graph, and the id its Astro collection
 * entry must have (`defineCourseCollections` passes this to the glob loader's
 * `generateId`): the file's basename without `suffix`, or without its
 * `.md`/`.mdx` extension when there is no suffix. Directories play no part and
 * case is kept. `undefined` when the file doesn't match `suffix`, is an agent
 * instruction file (`CLAUDE.md`, `AGENTS.md`), or nothing is left of the name.
 */
export function courseSlug(path: string, suffix?: string): string | undefined {
  const filename = basename(path);
  if (AGENT_FILES.includes(filename)) return undefined;
  let slug: string;
  if (suffix) {
    if (!filename.endsWith(suffix)) return undefined;
    slug = filename.slice(0, -suffix.length);
  } else {
    slug = basename(filename, extname(filename));
  }
  return slug || undefined;
}

function toStringArray(val: unknown): string[] {
  if (Array.isArray(val)) return val.map(String);
  if (typeof val === "string" && val) return [val];
  return [];
}

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null;
}

function toExternalLinks(val: unknown): ExternalLink[] {
  if (!Array.isArray(val)) return [];
  return val.flatMap((item: unknown) => {
    if (!isRecord(item)) return [];
    const { label, url } = item;
    return typeof label === "string" && typeof url === "string" ? [{ label, url }] : [];
  });
}

/**
 * Frontmatter minus values that only mean something in the source tree: a
 * relative path (`heroImage: ../../assets/hero.avif`) resolves against the
 * markdown file, so a feed reader can do nothing with it.
 */
function publishableMeta(fields: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(fields).filter(
      ([, value]) => !(typeof value === "string" && /^\.\.?\//.test(value)),
    ),
  );
}

export async function readCourseNodes(
  srcDir: string,
  collections: CourseCollection[],
): Promise<ContentNode[]> {
  const nodes: ContentNode[] = [];

  for (const collection of collections) {
    const type = collection.key;
    const collectionDir = join(srcDir, collection.dir ?? join("content", collection.key));
    const files = await collectMarkdownFiles(collectionDir);

    for (const filePath of files) {
      const slug = courseSlug(filePath, collection.suffix);
      if (!slug) continue;

      const source = await readFile(filePath, "utf-8");
      const fmMatch = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
      if (!fmMatch) continue;

      const fm: unknown = parseYaml(fmMatch[1]);
      if (!isRecord(fm)) continue;

      // Out of the graph on either flag: `published: false` is not on the
      // site yet, `unlisted: true` is on it but linked from nowhere. A graph
      // node is a link from every related page and an /api/ entry, which is
      // exactly what unlisted means to opt out of.
      if (fm.published === false || fm.unlisted === true) continue;

      const title = fm.title;
      if (typeof title !== "string") continue;

      const id = `${type}/${slug}`;
      const body = fmMatch[2].trim();

      const related = [
        ...new Set(toStringArray(fm.related).map((r) => resolveEdgeTarget(type, r))),
      ];

      const {
        title: _t,
        description: _d,
        tags: _tags,
        related: _rel,
        links: _links,
        spec: _spec,
        published: _p,
        unlisted: _u,
        ...rest
      } = fm;

      nodes.push({
        id,
        type,
        slug,
        title,
        description: typeof fm.description === "string" ? fm.description : undefined,
        tags: toStringArray(fm.tags),
        related,
        links: toExternalLinks(fm.links),
        spec: toStringArray(fm.spec),
        meta: publishableMeta(rest),
        body,
      });
    }
  }

  // Collection order as declared, then numeric slug order within each, so
  // week-10 follows week-9 rather than week-1 — readdir order is unspecified.
  const order = new Map(collections.map((c, i) => [c.key, i]));
  return nodes.toSorted(
    (a, b) =>
      (order.get(a.type) ?? 0) - (order.get(b.type) ?? 0) ||
      a.slug.localeCompare(b.slug, "en", { numeric: true }),
  );
}

export interface CourseApiResult {
  graph: ResolvedGraph;
  filesWritten: number;
}

export async function writeCourseApi({
  srcDir,
  distPath,
  collections,
  timezone,
  course,
  canonicalUrl,
}: {
  srcDir: string;
  distPath: string;
  collections: CourseCollection[];
  timezone?: string;
  course?: CourseMeta;
  canonicalUrl?: string;
}): Promise<CourseApiResult> {
  const nodes = await readCourseNodes(srcDir, collections);
  const graph = resolveGraph(nodes);

  const apiDir = join(distPath, "api");
  await mkdir(apiDir, { recursive: true });

  await writeFile(
    join(apiDir, "index.json"),
    generateIndexJson(graph, timezone, course, canonicalUrl),
  );
  let filesWritten = 1;

  const related = symmetriseRelated(graph);
  for (const node of graph.nodes) {
    const nodeDir = join(apiDir, node.type);
    await mkdir(nodeDir, { recursive: true });
    await writeFile(
      join(nodeDir, `${node.slug}.json`),
      generateNodeJson(node, related.get(node.id), timezone),
    );
    filesWritten++;
  }

  return { graph, filesWritten };
}
