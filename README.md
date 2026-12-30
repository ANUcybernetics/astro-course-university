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

Early development, so the API may change between minor versions.

## Setup

The package isn't published to npm; install it from an exact
[release tag](https://github.com/ANUcybernetics/astro-course-university/tags):

```sh
pnpm add "github:ANUcybernetics/astro-course-university#vX.Y.Z"
```

Requires `astro ^7.0.0` as a peer dependency. To upgrade, change the tag and run
`pnpm install`.

## Pairing with a theme

This package renders only small components. A course site pairs it with a theme
for layouts and styling, typically
[astro-theme-university](https://github.com/ANUcybernetics/astro-theme-university)
(whose docs have a
[course sites guide](https://anucybernetics.github.io/astro-theme-university/docs/guides/brand-packages/#course-sites))
plus an institution's brand package, and with
[astromotion](https://github.com/ANUcybernetics/astromotion) for lecture slide
decks. The integrations sit side by side in `astro.config.ts`; the minimal
config under [Usage](#usage) shows this package's part.

## Usage

A minimal consumer config:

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
declared once.

A node's address is its ref, `<collection>/<slug>`, and nodes connect through
[`related:` frontmatter](docs/content-graph.md#refs). The same page covers the
[`spec:` field](docs/content-graph.md#specs) and the
[static JSON API that `courseGraph()` emits](docs/content-graph.md#json-api),
including its `canonicalUrl`, `timezone` and `course` fields. There are more
[`defineCourseCollections` options and entry points](docs/entry-points.md) than
the minimal config uses.

## Documentation

- [Entry points and collections](docs/entry-points.md)
- [The content graph: refs, specs and the JSON API](docs/content-graph.md)

## Licence

[MIT](LICENSE)
