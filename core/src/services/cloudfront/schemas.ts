import { z } from "zod";
import { enumOfKeys, isWholeNumberIn, issueAdder } from "#shared/validation/schemas.ts";
import {
  DEFAULT_BEHAVIOR_PATH,
  ORIGIN_PORTS,
  ORIGIN_PROTOCOL_LABELS,
  ORIGIN_PROTOCOLS,
  ORIGIN_TYPES,
  PORT_RANGE,
} from "./constants.ts";

// Floci accepts configs AWS rejects; validate here so the local URL doesn't return 502

const PATH_PREFIX = "/";
const DESCRIPTION_MAX_LENGTH = 128;

// AWS treats path patterns with and without a leading "/" as the same
const withoutPrefix = (path: string) =>
  path.startsWith(PATH_PREFIX) ? path.slice(PATH_PREFIX.length) : path;

const settingsShape = {
  description: z
    .string()
    .trim()
    .max(DESCRIPTION_MAX_LENGTH, `Use at most ${DESCRIPTION_MAX_LENGTH} characters.`),
  // AWS rejects a root object starting with "/"; Floci accepts it
  defaultRootObject: z
    .string()
    .trim()
    .refine((name) => !name.startsWith(PATH_PREFIX), `Don't start with ${PATH_PREFIX}.`),
  spa: z.boolean(),
};

const spaNeedsRoot = <T extends { spa: boolean; defaultRootObject: string }>(values: T) =>
  !values.spa || Boolean(values.defaultRootObject);
const SPA_ROOT_ERROR = { path: ["spa"], message: "Set a default root object first." };

export const settingsSchema = z.object(settingsShape).refine(spaNeedsRoot, SPA_ROOT_ERROR);

export const createDistributionSchema = z
  .object({ bucket: z.string().min(1, "Choose a bucket."), ...settingsShape })
  .refine(spaNeedsRoot, SPA_ROOT_ERROR);

const isOriginPath = (path: string) =>
  !path || (path.startsWith(PATH_PREFIX) && !path.endsWith(PATH_PREFIX));
const HOST_ONLY = /^[^/:\s]+$/;

export const originSchema = (existingIds: readonly string[]) =>
  z
    .object({
      type: enumOfKeys(ORIGIN_TYPES),
      bucket: z.string(),
      domain: z.string().trim(),
      protocol: enumOfKeys(ORIGIN_PROTOCOL_LABELS),
      port: z.string().trim(),
      path: z
        .string()
        .trim()
        .refine(isOriginPath, "Start with / and don't end with /, or leave empty."),
      id: z
        .string()
        .trim()
        .min(1, "Enter an origin ID.")
        .refine((id) => !existingIds.includes(id), "Another origin has this ID."),
    })
    .superRefine((values, context) => {
      const addIssue = issueAdder(context);
      if (values.type === ORIGIN_TYPES.s3) {
        if (!values.bucket) addIssue("bucket", "Choose a bucket.");
        return;
      }
      if (!HOST_ONLY.test(values.domain))
        addIssue("domain", "Enter a host name only, like api.example.com.");
      if (!isWholeNumberIn(values.port, PORT_RANGE))
        addIssue("port", `Enter a port from ${PORT_RANGE.min} to ${PORT_RANGE.max}.`);
    });
export type OriginForm = z.input<ReturnType<typeof originSchema>>;

export const behaviorSchema = (existingPaths: readonly string[], editingDefault = false) =>
  z.object({
    path: editingDefault
      ? z.string()
      : z
          .string()
          .trim()
          .min(1, "Enter a path pattern.")
          .refine(
            (path) => path !== DEFAULT_BEHAVIOR_PATH,
            "The default behavior already matches *.",
          )
          .refine(
            (path) => !existingPaths.map(withoutPrefix).includes(withoutPrefix(path)),
            "Another behavior has this path.",
          ),
    originId: z.string().min(1, "Choose an origin."),
  });

// Add a missing leading "/" (Floci accepts it, AWS rejects it)
export const invalidationSchema = z.object({
  paths: z
    .string()
    .transform((text) =>
      text
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((path) => (path.startsWith(PATH_PREFIX) ? path : `${PATH_PREFIX}${path}`)),
    )
    .refine((paths) => paths.length > 0, "Enter at least one path."),
});

export const ORIGIN_DEFAULTS = {
  type: ORIGIN_TYPES.s3,
  bucket: "",
  domain: "",
  protocol: ORIGIN_PROTOCOLS.http,
  port: String(ORIGIN_PORTS[ORIGIN_PROTOCOLS.http]),
  path: "",
  id: "",
} satisfies OriginForm;
