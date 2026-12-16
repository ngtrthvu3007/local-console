import type {
  CacheBehavior,
  Distribution,
  DistributionConfig,
  DistributionSummary,
  InvalidationSummary,
  Origin,
} from "@aws-sdk/client-cloudfront";
import { z } from "zod";
import {
  BEHAVIOR_ORDER_NOTE,
  behaviorPolicyNames,
  behaviorSchema,
  behaviorsOf,
  bucketOfOriginDomain,
  CLOUDFRONT_SERVICE_ID,
  cloudfrontRoutes,
  CREATE_DISTRIBUTION_DEFAULTS,
  createDistributionSchema,
  DEFAULT_BEHAVIOR_PATH,
  DEFAULT_INVALIDATION_PATH,
  defaultOriginId,
  DISABLED_URL_NOTE,
  DISTRIBUTION_TABS,
  type DistributionSettings,
  DOMAIN_DESCRIPTION,
  errorResponsesOf,
  firstOriginId,
  FUNCTIONS_NOTE,
  hasFunctions,
  INVALIDATION_NOTE,
  invalidationSchema,
  isSpa,
  LOCAL_URL_NOTE,
  localUrl,
  MANAGED_CACHING_OPTIMIZED_ID,
  moveBehavior,
  newDistributionConfig,
  NO_CACHE_NOTE,
  ORIGIN_DEFAULTS,
  ORIGIN_PROTOCOLS,
  ORIGIN_TYPES,
  originFormOf,
  originFromForm,
  type OriginProtocol,
  originSchema,
  originsOf,
  originTypeOf,
  otherBehaviorPaths,
  otherOriginIds,
  portOf,
  protocolOf,
  settingsFormOf,
  settingsSchema,
  SPA_DESCRIPTION,
  withBehavior,
  withEnabled,
  withOrigin,
  withoutBehavior,
  withoutOrigin,
  withoutSpa,
  withProtocolPort,
  withSettings,
  type OriginForm,
  type OriginType,
  type PolicyNames,
} from "@localconsole/core/cloudfront";
import { enumOfKeys, withTab } from "@localconsole/core/shared";
import { GET_METHOD, LIST_METHOD } from "../constants.ts";
import {
  formInput,
  nameOf,
  pageShape,
  required,
  requiredUnlessList,
  sentFields,
  withoutEmpty,
} from "../input.ts";
import { ok, page } from "../result.ts";
import {
  CREATES,
  defineTool,
  DESTROYS,
  READ_ONLY,
  UPDATES,
  type ToolContext,
  type ToolGroup,
} from "../tool.ts";

const INVALIDATIONS_METHOD = "invalidations";
const MOVE_OFFSETS = { up: -1, down: 1 } as const;
const NO_CHANGES = "Send description, defaultRootObject, spa or enabled.";
const DEFAULT_PATH_LOCKED = "The path of the default behavior can't change.";

const ORIGIN_TYPE_OF_FIELD = {
  bucket: ORIGIN_TYPES.s3,
  domain: ORIGIN_TYPES.custom,
  protocol: ORIGIN_TYPES.custom,
  port: ORIGIN_TYPES.custom,
} as const;

const distributionId = nameOf("distribution").describe("Distribution ID.");
const originId = nameOf("id").describe("Origin ID.");
const behaviorPath = nameOf("path").describe("Path pattern, for example /api/*.");

const distributionUrl = (
  { consoleUrl }: ToolContext,
  id: string,
  tab: string = DISTRIBUTION_TABS.general,
) => consoleUrl(withTab(cloudfrontRoutes.distribution(id), tab, DISTRIBUTION_TABS.general));

const summaryView = (
  { services }: ToolContext,
  { Id = "", LastModifiedTime }: Pick<DistributionSummary, "Id" | "LastModifiedTime">,
  config: Pick<DistributionConfig, "Comment" | "Enabled">,
) => ({
  distribution: Id,
  enabled: config.Enabled,
  description: config.Comment,
  localUrl: localUrl(services.flociPublicUrl, Id),
  modifiedAt: LastModifiedTime,
});

function originTargetView(origin: Origin) {
  if (originTypeOf(origin) === ORIGIN_TYPES.custom) {
    const protocol = protocolOf(origin);

    return { domain: origin.DomainName, protocol, port: portOf(origin, protocol) };
  }

  const bucket = bucketOfOriginDomain(origin.DomainName ?? "");

  return bucket ? { bucket } : { domain: origin.DomainName };
}

const originView = (origin: Origin) =>
  withoutEmpty({
    id: origin.Id,
    type: originTypeOf(origin),
    ...originTargetView(origin),
    path: origin.OriginPath,
  });

const behaviorView = (behavior: CacheBehavior, names: PolicyNames) =>
  withoutEmpty({
    path: behavior.PathPattern,
    originId: behavior.TargetOriginId,
    ...behaviorPolicyNames(behavior, names),
    functions: hasFunctions(behavior) || undefined,
  });

const distributionView = (
  context: ToolContext,
  distribution: Distribution,
  config: DistributionConfig,
  names: PolicyNames,
) =>
  withoutEmpty({
    ...summaryView(context, distribution, config),
    arn: distribution.ARN,
    defaultRootObject: config.DefaultRootObject,
    spa: isSpa(config),
    errorPages: errorResponsesOf(config).map((response) =>
      withoutEmpty({
        errorCode: response.ErrorCode,
        responsePagePath: response.ResponsePagePath,
        responseCode: response.ResponseCode,
      }),
    ),
    origins: originsOf(config).map(originView),
    behaviors: behaviorsOf(config).map((behavior) => behaviorView(behavior, names)),
  });

const invalidationView = ({ Id, Status, CreateTime }: InvalidationSummary) =>
  withoutEmpty({ id: Id, status: Status, createdAt: CreateTime });

const newestFirst = (a: InvalidationSummary, b: InvalidationSummary) =>
  Number(b.CreateTime) - Number(a.CreateTime);

async function bucketOrThrow({ services }: ToolContext, bucket: string) {
  const buckets = await services.s3.listBuckets();
  if (!buckets.some(({ Name }) => Name === bucket))
    throw new Error(`Bucket ${bucket} doesn't exist.`);
}

/** The form ignores the fields of the other type, so an agent that sent one would be told its change was saved. */
function refuseOtherTypeFields(type: OriginType, sent: Partial<OriginForm>) {
  for (const [field, owner] of Object.entries(ORIGIN_TYPE_OF_FIELD))
    if (field in sent && owner !== type)
      throw new Error(`${field} is for ${owner} origins only: to create one, send type ${owner}.`);
}

const readDistribution = defineTool({
  name: "cloudfront_read_distribution",
  description: `Reads CloudFront distributions. method list: every distribution with its origin domains and localUrl; get: one distribution with its settings, error pages, origins and behaviors (in the order they match, default * last) with their policy names; invalidations: its invalidations, newest first. localUrl: ${LOCAL_URL_NOTE} ${NO_CACHE_NOTE} functions: true: ${FUNCTIONS_NOTE}`,
  inputSchema: z
    .strictObject({
      method: z.enum([LIST_METHOD, GET_METHOD, INVALIDATIONS_METHOD]),
      distribution: distributionId
        .optional()
        .describe("Distribution ID. Required unless method is list."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("distribution")),
  annotations: READ_ONLY,
  handler: async ({ method, distribution, limit, nextToken }, context) => {
    const { cloudfront } = context.services;

    if (method === LIST_METHOD) {
      const { items, ...rest } = page(await cloudfront.listDistributions(), limit, nextToken);

      return ok(
        {
          ...rest,
          items: items.map((summary) =>
            withoutEmpty({
              ...summaryView(context, summary, summary),
              origins: (summary.Origins?.Items ?? []).map((origin) => origin.DomainName),
            }),
          ),
        },
        context.consoleUrl(cloudfrontRoutes.distributions),
      );
    }

    const id = required(distribution, "distribution");

    if (method === INVALIDATIONS_METHOD) {
      const invalidations = (await cloudfront.listInvalidations(id)).toSorted(newestFirst);
      const { items, ...rest } = page(invalidations, limit, nextToken);

      return ok(
        { ...rest, items: items.map(invalidationView) },
        distributionUrl(context, id, DISTRIBUTION_TABS.invalidations),
      );
    }

    const found = await cloudfront.getDistribution(id);
    if (!found?.DistributionConfig) throw new Error(`Distribution ${id} not found.`);
    const names = await cloudfront.listPolicyNames();

    return ok(
      distributionView(context, found, found.DistributionConfig, names),
      distributionUrl(context, id),
    );
  },
});

const createDistribution = defineTool({
  name: "cloudfront_create_distribution",
  description: `Creates a distribution in front of an S3 bucket and returns its localUrl, which works at once. spa: true: ${SPA_DESCRIPTION} localUrl: ${LOCAL_URL_NOTE}`,
  inputSchema: formInput(createDistributionSchema, CREATE_DISTRIBUTION_DEFAULTS, {}),
  annotations: CREATES,
  handler: async (values, context) => {
    const { cloudfront, flociPublicUrl, region } = context.services;
    await bucketOrThrow(context, values.bucket);
    const id = await cloudfront.createDistribution(newDistributionConfig({ ...values, region }));

    return ok(
      { distribution: id, localUrl: localUrl(flociPublicUrl, id) },
      distributionUrl(context, id),
    );
  },
});

/** IaC can store settings the form refuses: only what is sent is checked. */
function editedSettings(latest: DistributionConfig, sent: Partial<DistributionSettings>) {
  const settings = { ...settingsFormOf(latest), ...sent };
  const isChecked = sent.spa !== undefined || sent.defaultRootObject !== undefined;
  return isChecked ? settingsSchema.parse(settings) : settings;
}

const updateDistribution = defineTool({
  name: "cloudfront_update_distribution",
  description: `Edits the settings of a distribution, enables or disables it: fields not sent stay as they are. enabled: false: ${DISABLED_URL_NOTE} spa: false removes only the single-page app error pages and keeps the others.`,
  inputSchema: z
    .strictObject({
      distribution: distributionId,
      description: settingsSchema.shape.description.optional(),
      defaultRootObject: z.string().optional().describe("File served at /, like index.html."),
      spa: z.boolean().optional().describe(SPA_DESCRIPTION),
      enabled: z.boolean().optional(),
    })
    .refine(
      ({ distribution: _distribution, ...changes }) => Object.keys(changes).length > 0,
      NO_CHANGES,
    ),
  annotations: UPDATES,
  handler: async ({ distribution, enabled, ...settings }, context) => {
    const hasSettings = Object.keys(settings).length > 0;

    await context.services.cloudfront.updateDistribution(distribution, (latest) => {
      const edited = hasSettings ? withSettings(latest, editedSettings(latest, settings)) : latest;
      const next = settings.spa === false ? withoutSpa(edited) : edited;

      return enabled === undefined ? next : withEnabled(next, enabled);
    });

    return ok({ distribution }, distributionUrl(context, distribution));
  },
});

const deleteDistribution = defineTool({
  name: "cloudfront_delete_distribution",
  description:
    "Deletes a distribution. Only a disabled one can be deleted: send enabled: false with cloudfront_update_distribution first. The bucket and its files stay.",
  inputSchema: z.strictObject({ distribution: distributionId }),
  annotations: DESTROYS,
  handler: async ({ distribution }, context) => {
    await context.services.cloudfront.deleteDistribution(distribution);

    return ok({ deleted: distribution }, context.consoleUrl(cloudfrontRoutes.distributions));
  },
});

/** The form shows match-viewer as http-only and keeps it; a protocol sent here must really be set. */
const withSentProtocol = (origin: Origin, protocol?: OriginProtocol): Origin =>
  protocol && origin.CustomOriginConfig
    ? {
        ...origin,
        CustomOriginConfig: { ...origin.CustomOriginConfig, OriginProtocolPolicy: protocol },
      }
    : origin;

const putOrigin = defineTool({
  name: "cloudfront_put_origin",
  description: `Creates an origin, or edits the one with this id: fields not sent stay as they are. The type can't change. s3 origins take bucket; custom origins take domain, protocol and port. ${DOMAIN_DESCRIPTION}`,
  inputSchema: z.strictObject({
    distribution: distributionId,
    id: originId
      .optional()
      .describe("Origin ID. An existing one is edited. Default for a new origin: its domain."),
    type: z.enum(ORIGIN_TYPES).optional().describe(`Default ${ORIGIN_DEFAULTS.type}.`),
    bucket: nameOf("bucket").optional().describe("S3 only: bucket name."),
    domain: z
      .string()
      .optional()
      .describe("Custom only: host name without protocol, port or path, like api.example.com."),
    protocol: z
      .enum(ORIGIN_PROTOCOLS)
      .optional()
      .describe(
        `Custom only. Default ${ORIGIN_DEFAULTS.protocol}. Changing it moves port to 80 or 443 unless you send port.`,
      ),
    port: z.int().optional().describe("Custom only. Default: the port of the protocol, 80 or 443."),
    path: z.string().optional().describe("Path added before the request path, like /v1."),
  }),
  annotations: UPDATES,
  handler: async ({ distribution, id, port, ...fields }, context) => {
    const { cloudfront, region } = context.services;
    const sent = sentFields({ ...fields, port: port?.toString() });
    if (sent.bucket) await bucketOrThrow(context, sent.bucket);

    let saved: object = {};

    await cloudfront.updateDistribution(distribution, (latest) => {
      const current = originsOf(latest).find((origin) => origin.Id === id);
      const form = withProtocolPort(current ? originFormOf(current) : ORIGIN_DEFAULTS, sent);
      refuseOtherTypeFields(form.type, sent);

      const values = originSchema(otherOriginIds(latest, current?.Id)).parse({
        ...form,
        id: id ?? defaultOriginId(form, region),
      });
      saved = { created: !current, id: values.id };

      return withOrigin(
        latest,
        withSentProtocol(originFromForm(values, region, current), sent.protocol),
        { replace: Boolean(current) },
      );
    });

    return ok(saved, distributionUrl(context, distribution, DISTRIBUTION_TABS.origins));
  },
});

const deleteOrigin = defineTool({
  name: "cloudfront_delete_origin",
  description:
    "Deletes an origin. One still used by a behavior is refused: point the behavior at another origin or delete it first.",
  inputSchema: z.strictObject({ distribution: distributionId, id: originId }),
  annotations: DESTROYS,
  handler: async ({ distribution, id }, context) => {
    await context.services.cloudfront.updateDistribution(distribution, (latest) =>
      withoutOrigin(latest, id),
    );

    return ok({ deleted: id }, distributionUrl(context, distribution, DISTRIBUTION_TABS.origins));
  },
});

const KEPT_POLICY_WARNING =
  "The behavior keeps CachingOptimized, so this origin gets no query string, cookie or Authorization header. A new behavior for its paths forwards them.";

const putBehavior = defineTool({
  name: "cloudfront_put_behavior",
  description: `Creates a behavior, or edits the one with this path: which origin serves it and its place in the order. Returns the paths in order. A new one goes last, before the default. ${BEHAVIOR_ORDER_NOTE} A new behavior to a custom origin uses CachingDisabled and AllViewerExceptHostHeader, so the origin gets every query string, cookie and header except Host; editing keeps the policies. ${DEFAULT_BEHAVIOR_PATH} is the default behavior: only its originId can change.`,
  inputSchema: z
    .strictObject({
      distribution: distributionId,
      path: behaviorPath,
      originalPath: nameOf("originalPath")
        .optional()
        .describe("Current path of the behavior, to change its path."),
      originId: nameOf("originId")
        .optional()
        .describe("Origin ID. Default for a new behavior: the first origin."),
      move: enumOfKeys(MOVE_OFFSETS).optional().describe("Moves the behavior one place."),
    })
    .refine(
      ({ path, originalPath = path }) =>
        originalPath !== DEFAULT_BEHAVIOR_PATH || path === DEFAULT_BEHAVIOR_PATH,
      DEFAULT_PATH_LOCKED,
    ),
  annotations: CREATES,
  handler: async ({ distribution, path, originalPath, originId: sentOriginId, move }, context) => {
    const currentPath = originalPath ?? path;
    let saved: object = {};

    await context.services.cloudfront.updateDistribution(distribution, (latest) => {
      const isCustom = (id?: string) =>
        originsOf(latest).some(
          (origin) => origin.Id === id && originTypeOf(origin) === ORIGIN_TYPES.custom,
        );
      const existing = behaviorsOf(latest).find(({ PathPattern }) => PathPattern === currentPath);
      const currentOriginId = existing ? existing.TargetOriginId : firstOriginId(latest);
      const schema = behaviorSchema(
        otherBehaviorPaths(latest, existing?.PathPattern),
        currentPath === DEFAULT_BEHAVIOR_PATH,
      );

      const values = schema.parse({ path, originId: sentOriginId ?? currentOriginId });
      const edited = withBehavior(latest, {
        ...values,
        originalPath: originalPath ?? existing?.PathPattern,
      });
      const next = move ? moveBehavior(edited, values.path, MOVE_OFFSETS[move]) : edited;

      saved = {
        created: !existing,
        behaviors: behaviorsOf(next).map(({ PathPattern = "" }) => PathPattern),
        ...(existing?.CachePolicyId === MANAGED_CACHING_OPTIMIZED_ID &&
          !isCustom(existing.TargetOriginId) &&
          isCustom(values.originId) && { warning: KEPT_POLICY_WARNING }),
      };

      return next;
    });

    return ok(saved, distributionUrl(context, distribution, DISTRIBUTION_TABS.behaviors));
  },
});

const deleteBehavior = defineTool({
  name: "cloudfront_delete_behavior",
  description:
    "Deletes a behavior: its requests then go to the next one that matches. The default behavior can't be deleted.",
  inputSchema: z.strictObject({ distribution: distributionId, path: behaviorPath }),
  annotations: DESTROYS,
  handler: async ({ distribution, path }, context) => {
    await context.services.cloudfront.updateDistribution(distribution, (latest) =>
      withoutBehavior(latest, path),
    );

    return ok(
      { deleted: path },
      distributionUrl(context, distribution, DISTRIBUTION_TABS.behaviors),
    );
  },
});

const createInvalidation = defineTool({
  name: "cloudfront_create_invalidation",
  description: `Creates an invalidation. ${INVALIDATION_NOTE}`,
  inputSchema: z.strictObject({
    distribution: distributionId,
    paths: z
      .array(z.string())
      .default([DEFAULT_INVALIDATION_PATH])
      .describe(`Paths, for example /index.html or ${DEFAULT_INVALIDATION_PATH} (every file).`),
  }),
  annotations: CREATES,
  handler: async ({ distribution, paths: sentPaths }, context) => {
    const { paths } = invalidationSchema.parse({ paths: sentPaths.join("\n") });

    return ok(
      await context.services.cloudfront.createInvalidation(distribution, paths),
      distributionUrl(context, distribution, DISTRIBUTION_TABS.invalidations),
    );
  },
});

export const CLOUDFRONT_TOOLS: ToolGroup = {
  id: CLOUDFRONT_SERVICE_ID,
  tools: [
    readDistribution,
    createDistribution,
    updateDistribution,
    deleteDistribution,
    putOrigin,
    deleteOrigin,
    putBehavior,
    deleteBehavior,
    createInvalidation,
  ],
};
