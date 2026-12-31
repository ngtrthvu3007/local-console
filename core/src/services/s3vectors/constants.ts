export const RESOURCE_NAME_LENGTH = { min: 3, max: 63 } as const;
export const VECTOR_BUCKET_NAME_PATTERN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;
export const VECTOR_INDEX_NAME_PATTERN = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/;

export const DISTANCE_METRICS = { cosine: "Cosine", euclidean: "Euclidean" } as const;
type DistanceMetric = keyof typeof DISTANCE_METRICS;
export const DEFAULT_DISTANCE_METRIC: DistanceMetric = "cosine";

export const DIMENSION = { min: 1, max: 4096 } as const;
export const DEFAULT_DIMENSION = 1024;
export const VECTOR_DATA_TYPE = "float32";

export const NON_FILTERABLE_KEYS_LIMIT = 10;
export const NON_FILTERABLE_KEY_MAX_LENGTH = 63;
export const NON_FILTERABLE_KEY_ERRORS = {
  limit: `An index can have up to ${NON_FILTERABLE_KEYS_LIMIT} non-filterable keys.`,
  length: `Use 1–${NON_FILTERABLE_KEY_MAX_LENGTH} characters.`,
  duplicate: "This key is already in the list.",
} as const;

export const SIMILAR_COUNT = { min: 1, max: 100 } as const;
export const DEFAULT_SIMILAR_COUNT = 5;
export const VECTORS_PAGE_SIZE = 50;

export const VECTOR_KEY_MAX_LENGTH = 1024;
export const GET_VECTORS_MAX_KEYS = 100;
export const DELETE_VECTORS_LIMIT = { min: 1, max: 500 } as const;

export const INDEX_PERMANENT_NOTE = "These settings can't be changed after the index is created.";
