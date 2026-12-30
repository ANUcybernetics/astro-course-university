# Entry points and collections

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

## Collections

`defineCourseCollections` builds each collection over `src/<dir>` (default
`content/<key>`) with `courseNodeSchema` or the spec's extension of it,
`passthrough` on unless told otherwise. The extension's second argument is
Astro's schema context, so a collection with an image field is
`schema: (node, { image }) => node.extend({ heroImage: image() })`. A collection
that doesn't fit the pattern is still a plain `defineCollection` over
`courseNodeSchema` next to the `...defineCourseCollections()` spread, and
`courseGraph` still accepts the explicit `[{ key, dir?, suffix? }]` list.
