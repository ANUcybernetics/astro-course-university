# The content graph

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

## JSON API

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
