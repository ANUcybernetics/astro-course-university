export { default as courseGraph } from "./course-graph-integration.js";
export { default } from "./course-graph-integration.js";
export { courseMetaSchema } from "./course-graph-integration.js";
export type { CourseMetaInput } from "./course-graph-integration.js";
export { COURSE_API_SCHEMA_VERSION } from "./course-graph.js";
export type { CourseCollectionSpec, CourseCollectionsSpec } from "./collections.js";

export { resolveEdgeTarget } from "./course-graph.js";
export type {
  ContentNode,
  CourseMeta,
  ExternalLink,
  GraphEdge,
  GraphError,
  ResolvedGraph,
} from "./course-graph.js";

export { readCourseNodes } from "./course-content.js";
export { keyDatesMarkdown } from "./key-dates.js";
export type { KeyDatesOptions } from "./key-dates.js";
export type { CourseCollection } from "./course-content.js";
