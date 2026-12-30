# astro-course-university

Brand-neutral course-site infrastructure for Astro. It deliberately contains no
university's visual identity, legal text, logos or other brand assets, so pair
it with whichever theme and brand layer a site chooses.

Provides a typed content-graph layer over your own Astro collections, a `people`
collection schema (built through `definePeopleCollection` so it can use your
site's `image()` helper), and a build-time Astro integration that validates the
graph and emits a static JSON API.

The package is theme-agnostic. It handles data and validation, and the
consumer's chosen theme handles visual presentation.

## Install

The package isn't published to npm; install it from an exact
[release tag](https://github.com/ANUcybernetics/astro-course-university/tags):

```sh
pnpm add "github:ANUcybernetics/astro-course-university#vX.Y.Z"
```

Requires `astro ^7.0.0` as a peer dependency. To upgrade, change the tag and run
`pnpm install`.

## Pairing with a theme

This package renders only two small components. A course site pairs it with a
theme for layouts and styling, typically
[astro-theme-university](https://github.com/ANUcybernetics/astro-theme-university)
(whose docs have a
[course sites guide](https://anucybernetics.github.io/astro-theme-university/docs/guides/brand-packages/#course-sites))
plus an institution's brand package, and with
[astromotion](https://github.com/ANUcybernetics/astromotion) for lecture slide
decks. The three integrations sit side by side in `astro.config.ts`; the minimal
config below shows this package's part.

## Minimal consumer config

```js
// astro.config.ts
import { defineConfig } from "astro/config";
import courseGraph from "astro-course-university";
import { courseCollections } from "./src/course-collections";

export default defineConfig({
  integrations: [
    courseGraph({
      // the same object src/content.config.ts builds its collections from
      collections: courseCollections,
      // optional: IANA zone the site's bare frontmatter dates are local to
      timezone: "Australia/Canberra",
      // optional: course-record facts, emitted as a `course` block on
      // /api/index.json (validated at config time by courseMetaSchema)
      course: {
        code: "COMP1234",
        title: "Example Course",
        session: "Semester 2, 2026",
        year: 2026,
        level: 1,
        startDate: "2026-07-27",
        endDate: "2026-10-30",
        description: "A one-paragraph description of the course.",
        tags: ["examples", "teaching"],
        learningOutcomes: ["explain examples", "produce examples"],
      },
    }),
  ],
});
```

```ts
// src/course-collections.ts, a plain module both config files import
import { z } from "astro/zod";
import type { CourseCollectionsSpec } from "astro-course-university";

const week = z.coerce.number().int().min(1).max(13);

export const courseCollections = {
  topics: {},
  labs: { schema: (node) => node.extend({ week }) },
  assessments: {
    schema: (node) =>
      node.extend({
        week,
        due: z.coerce.date().nullish(),
        weight: z.coerce.number().nullish(),
      }),
  },
  // graph-only: astromotion handles the decks, so no Astro collection is defined
  lectures: { dir: "decks", suffix: ".deck.mdx", collection: false },
} satisfies CourseCollectionsSpec;
```

```ts
// src/content.config.ts
import {
  defineCourseCollections,
  definePeopleCollection,
} from "astro-course-university/schemas";
import { courseCollections } from "./course-collections";

export const collections = {
  ...defineCourseCollections(courseCollections),
  people: definePeopleCollection(),
};
```

and `courseGraph({ collections: courseCollections, … })` in `astro.config.ts`
takes the same object, so the collection keys, directories and suffixes are
declared once. `defineCourseCollections` builds each collection over `src/<dir>`
(default `content/<key>`) with `courseNodeSchema` or the spec's extension of it,
`passthrough` on unless told otherwise. The extension's second argument is
Astro's schema context, so a collection with an image field is
`schema: (node, { image }) => node.extend({ heroImage: image() })`. A collection
that doesn't fit the pattern is still a plain `defineCollection` over
`courseNodeSchema` next to the spread, and `courseGraph` still accepts the
explicit `[{ key, dir?, suffix? }]` list.

At build time, `courseGraph()` walks the configured directories, validates the
graph, and emits a static JSON API at `/api/index.json` +
`/api/<collection>/<slug>.json` for each node. The index declares
`schemaVersion: 1` and a `canonicalUrl`. By default this comes from Astro's
`site` and deployment base path; pass `canonicalUrl` to `courseGraph()` when a
stable catalogue URL differs from the source deployment. Index entries carry
`{id, type, title, description, tags, related, spec, meta}`. `spec` is the list
of marking considerations described under [Specs](#specs), and `meta` is the
node's leftover frontmatter, such as `week`, `due` and `draft`. Both are omitted
when empty, and `meta` leaves out any relative path such as
`heroImage: ../../assets/hero.avif`, which only resolves inside the source tree.
Per-node JSON adds `links` and the full markdown `body`. Nodes are ordered by
collection as declared, then numerically by slug, so `week-10` follows `week-9`.
A node's `related` list includes incoming edges as well as declared ones,
matching what `RelatedContent` renders on the page; the top-level `edges` array
records declared direction.

If the integration is given a `timezone` (an IANA zone name, validated at config
time), it is emitted verbatim as a `timezone` field on the index and on every
per-node JSON, so consumers can interpret bare frontmatter dates like
`due: 2026-08-17` without guessing. The dates themselves are never rewritten to
UTC offsets, because a zone _name_ stays correct across DST transitions and a
fixed offset doesn't.

If the integration is given a `course` (validated at config time by
`courseMetaSchema`, exported from the package root), it is emitted as a `course`
block at the top of `/api/index.json`, making the API self-describing: `code`,
`title`, `session`, teaching `startDate`/`endDate` (bare ISO `YYYY-MM-DD`
strings, local to `timezone` like every other date), a one-paragraph
`description`, and optional `year`, numeric `level`, `tags`, and
`learningOutcomes`. The schema is strict, so an unknown field name fails the
build. A new course site built from an existing one won't build until the
required facts are filled in.

## Refs

A node has one address, its **ref** (`<collection>/<slug>`), which is used in
`related:` frontmatter entries, graph node ids, API paths and (by the site's own
routing convention) page URLs at `/<collection>/<slug>/`. A bare slug is
shorthand for "same collection as the declaring node". The collection `key` is
the collection name, node type, ref prefix and API path segment. `dir` (relative
to `src/`, default `content/<key>`) and `suffix` (e.g. `".deck.mdx"`) only exist
so collections outside `src/content/` can join the graph.

Nodes connect through `related:` frontmatter, which holds refs to other nodes in
the site, undirected and build-validated (dangling or self refs fail the build).

External URLs live in the separate `links:` frontmatter field (`{ label, url }`
pairs). They are rendered alongside related content and exposed in the API, but
they aren't graph edges.

## Specs

Anything that gets a mark (an assignment, a weekly lab or crit) can declare a
`spec:` field, which is an array of plain sentences saying what the markers will
be considering when they judge whether the submitted work matches what was
required. Some lines may be machine-checkable (a starter repo's conformance
suite can assert them); many need human judgement. It is deliberately _not_ an
input to automatic grading and produces no score.

The field is part of `courseNodeSchema`, flows through the JSON API as a
top-level `spec` field on index entries and per-node JSON (omitted when empty),
and renders on detail pages via the `SpecList` component:

```astro
---
import SpecList from "astro-course-university/components/SpecList.astro";
---

<SpecList spec={entry.data.spec} />
```

The preamble sentence is a slot with a course-neutral default; the heading
defaults to "The spec".

## Entry points

- `astro-course-university`: default export is `courseGraph(options)`; named
  exports for `courseMetaSchema`, `readCourseNodes`, `resolveEdgeTarget`,
  `keyDatesMarkdown`, `COURSE_API_SCHEMA_VERSION`, plus the types `ContentNode`,
  `CourseMeta`, `CourseMetaInput`, `ExternalLink`, `GraphEdge`, `GraphError`,
  `ResolvedGraph`, `CourseCollection`, `CourseCollectionSpec`,
  `CourseCollectionsSpec`, `KeyDatesOptions`
- `astro-course-university/schemas`: `defineCourseCollections` (Astro
  collections from the shared spec), `courseNodeSchema` (the bare graph-node Zod
  shape the spec extends), plus `definePeopleCollection`
- `astro-course-university/content`: `getPublishedCollection(name, filter?)`,
  `getCourseStaticPaths(name)` (a detail route's `getStaticPaths` over the
  listable entries) and `getRelatedEntries(entry, collections)` (the render-time
  counterpart of the build-time graph: every listable entry connected to `entry`
  in either direction). Both filter out `published: false` entries in production
  builds only, so staged content stays previewable on the dev server. They
  filter out `unlisted: true` entries everywhere, because that flag is a
  permanent property of the entry
- `astro-course-university/components/RelatedContent.astro`: drop-in
  related-content block for detail pages: internal related entries plus external
  `links`, rendering nothing when the node has neither
- `astro-course-university/components/SpecList.astro`: drop-in spec block for
  detail pages: the deliverable's `spec:` lines as a list, rendering nothing
  when the entry declares none

## Status

Early development, so the API may change between minor versions.

## Licence

MIT. See the `LICENSE` file at the repo root.
