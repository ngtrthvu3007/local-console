// Lists resources with a test prefix (lc-it-*, lc-e2e-*) left in Floci after test runs; --delete removes them.
// Usage: node it/leftovers.mjs [--delete]
import {
  DeleteSecretCommand,
  paginateListSecrets,
  SecretsManagerClient,
} from "@aws-sdk/client-secrets-manager";
import { DeleteStateMachineCommand, SFNClient } from "@aws-sdk/client-sfn";
import { instanceName, stateOf } from "../../core/src/services/ec2/instances.ts";
import { DEFAULT_BUS_NAME } from "../../core/src/services/eventbridge/constants.ts";
import { runEach } from "../../core/src/shared/utils/bulk.ts";
import { loadConfig } from "../../server/src/config.ts";
import { createServices } from "../../server/src/mcp/services.ts";
import { consoleConfig, mailbox, viaConsole, waitFor } from "./helpers.ts";

const TEST_NAME = /^lc-(it|e2e)-/;
const TEST_NAME_INSIDE = /lc-(it|e2e)-.*/;
const SMS_TEST_PHONE_PREFIX = "+8490000";
const DEFAULT_SCHEDULE_GROUP = "default";
const KMS_PENDING_DAYS = 7;

const isMine = (name) => TEST_NAME.test(name ?? "");
const testNameIn = (text) => text?.match(TEST_NAME_INSIDE)?.[0];

const { region, flociPublicUrl } = await consoleConfig();
const floci = createServices(loadConfig({ AWS_ENDPOINT_URL: flociPublicUrl, AWS_REGION: region }));
const secretsManager = new SecretsManagerClient(viaConsole(region));
const sfn = new SFNClient(viaConsole(region));

// Deleted in this order: a stack's resources must go with the stack, and KMS keys are recognized by
// their alias. `name` gives the test name of an item; items without one are never touched
const KINDS = {
  stacks: {
    list: floci.cloudformation.listStacks,
    name: (stack) => stack.StackName,
    removeOne: (stack) => floci.cloudformation.deleteStack(stack.StackName),
  },
  graphqlApis: {
    list: floci.appsync.listApis,
    name: (api) => api.name,
    removeOne: (api) => floci.appsync.deleteApi(api.apiId),
  },
  // Distributions have no name: recognize them by an S3 origin that is a test bucket
  distributions: {
    list: floci.cloudfront.listDistributions,
    name: ({ Origins }) =>
      Origins?.Items?.map((origin) => origin.DomainName?.split(".s3.")[0]).find(isMine),
    removeOne: async ({ Id }) => {
      await floci.cloudfront.updateDistribution(Id, (config) => ({ ...config, Enabled: false }));
      await floci.cloudfront.deleteDistribution(Id);
    },
  },
  buckets: {
    list: floci.s3.listBuckets,
    name: (bucket) => bucket.Name,
    removeOne: (bucket) => floci.s3.deleteBucket({ bucket: bucket.Name, emptyFirst: true }),
  },
  vectorBuckets: {
    list: floci.s3vectors.listBuckets,
    name: (bucket) => bucket.vectorBucketName,
    remove: (buckets) =>
      floci.s3vectors.deleteBucketsWithIndexes(buckets.map((bucket) => bucket.vectorBucketName)),
  },
  tables: {
    list: floci.dynamodb.listTables,
    name: (table) => table.TableName,
    remove: (tables) => floci.dynamodb.deleteTables(tables.map((table) => table.TableName)),
  },
  functions: {
    list: floci.lambda.listFunctions,
    name: (fn) => fn.FunctionName,
    remove: (functions) =>
      floci.lambda.deleteFunctions({
        functions: functions.map((fn) => ({ name: fn.FunctionName })),
        deleteLogGroups: false,
        deleteTriggers: true,
      }),
  },
  queues: {
    list: floci.sqs.listQueues,
    name: (queue) => queue.name,
    remove: floci.sqs.deleteQueues,
  },
  topics: {
    list: floci.sns.listTopics,
    name: (topic) => topic.name,
    remove: floci.sns.deleteTopics,
  },
  pools: {
    list: floci.cognito.listUserPools,
    name: (pool) => pool.Name,
    remove: floci.cognito.deleteUserPools,
  },
  defaultRules: {
    list: () => floci.eventbridge.listRuleRows(DEFAULT_BUS_NAME),
    name: (rule) => rule.name,
    remove: floci.eventbridge.deleteRules,
  },
  buses: {
    list: floci.eventbridge.listBuses,
    name: (bus) => bus.name,
    remove: floci.eventbridge.deleteBuses,
  },
  defaultSchedules: {
    list: () => floci.eventbridge.listSchedules(DEFAULT_SCHEDULE_GROUP),
    name: (schedule) => schedule.name,
    remove: floci.eventbridge.deleteSchedules,
  },
  scheduleGroups: {
    list: floci.eventbridge.listScheduleGroups,
    name: String,
    removeOne: floci.eventbridge.deleteScheduleGroup,
  },
  stateMachines: {
    list: floci.stepfunctions.listStateMachines,
    name: (machine) => machine.name,
    removeOne: ({ arn }) => sfn.send(new DeleteStateMachineCommand({ stateMachineArn: arn })),
  },
  // Secrets pending deletion keep their name (recreating it fails), so include them and
  // skip the recovery window
  secrets: {
    list: async () =>
      (
        await Array.fromAsync(
          paginateListSecrets({ client: secretsManager }, { IncludePlannedDeletion: true }),
        )
      ).flatMap((page) => page.SecretList ?? []),
    name: (secret) => secret.Name,
    removeOne: ({ Name }) =>
      secretsManager.send(
        new DeleteSecretCommand({ SecretId: Name, ForceDeleteWithoutRecovery: true }),
      ),
  },
  parameters: {
    list: floci.ssm.listParameters,
    name: (parameter) => parameter.Name?.replace(/^\//, ""),
    remove: (parameters) =>
      floci.ssm.deleteParameters(parameters.map((parameter) => parameter.Name)),
  },
  // The Docker volume of a deleted database stays (Floci hybrid mode): docker volume rm
  databases: {
    list: floci.rds.listDatabases,
    name: (database) => database.DBInstanceIdentifier,
    removeOne: (database) =>
      floci.rds.runDatabaseAction({ id: database.DBInstanceIdentifier, action: "delete" }),
  },
  docdbClusters: {
    list: floci.docdb.listClusters,
    name: (cluster) => cluster.id,
    remove: floci.docdb.deleteClusters,
  },
  apis: {
    list: async () => (await floci.apigateway.listApis()).rows,
    name: (api) => api.name,
    removeOne: ({ version, id }) => floci.apigateway.deleteApi({ version, apiId: id }),
  },
  // Log groups have the test name in the middle. Amazon MQ groups only carry the broker ID, so they stay
  logGroups: {
    list: () => floci.logs.listLogGroups(""),
    name: (group) => testNameIn(group.logGroupName),
    remove: (groups) => floci.logs.deleteLogGroups(groups.map((group) => group.logGroupName)),
  },
  // Floci keeps terminated instances
  instances: {
    list: async () =>
      (await floci.ec2.listInstances()).filter((instance) => stateOf(instance) !== "terminated"),
    name: instanceName,
    removeOne: ({ InstanceId }) =>
      floci.ec2.runInstanceAction({ id: InstanceId, action: "terminate" }),
  },
  kmsKeys: {
    list: async () =>
      (await floci.kms.listKeys("CUSTOMER")).filter(
        ({ meta }) => meta.KeyState !== "PendingDeletion",
      ),
    name: ({ meta, aliases }) => [meta.Description, ...aliases.map(testNameIn)].find(isMine),
    removeOne: ({ meta }) =>
      floci.kms.keyAction({
        keyId: meta.KeyId,
        action: "scheduleDeletion",
        days: KMS_PENDING_DAYS,
      }),
  },
  aliases: {
    list: floci.kms.listAliases,
    name: (alias) => alias.AliasName?.replace(/^alias\//, ""),
    removeOne: (alias) => floci.kms.deleteAlias(alias.AliasName),
  },
  streams: {
    list: floci.kinesis.listStreams,
    name: (stream) => stream.name,
    remove: (streams) => floci.kinesis.deleteStreams(streams.map((stream) => stream.name)),
  },
  // A cluster with services or tasks can't be deleted
  ecsClusters: {
    list: floci.ecs.listClusters,
    name: (cluster) => cluster.name,
    remove: async (clusters) => {
      const names = clusters.map((cluster) => cluster.name);
      for (const name of names) {
        const services = await floci.ecs.listServices(name);
        await floci.ecs.deleteServices(
          name,
          services.map((service) => service.serviceName),
        );
        const tasks = await floci.ecs.listTasks(name, { desiredStatus: "RUNNING" });
        await floci.ecs.stopTasks(
          name,
          tasks.map((task) => task.taskArn),
        );
        await waitFor(`the tasks of ${name} to stop`, async () =>
          (await floci.ecs.getCluster(name))?.runningTasksCount ? undefined : true,
        );
      }
      return floci.ecs.deleteClusters(names);
    },
  },
  // Floci never finishes deleting a revision: it stays in DELETE_IN_PROGRESS
  taskDefinitions: {
    list: async () => {
      const families = await Promise.all(["ACTIVE", "INACTIVE"].map(floci.ecs.listFamilies));
      const mine = [...new Set(families.flat())].filter(isMine);
      const revisions = await Promise.all(mine.map((family) => floci.ecs.listRevisions(family)));
      return revisions.flat().filter(({ status }) => status !== "DELETE_IN_PROGRESS");
    },
    name: ({ family, revision }) => `${family}:${revision}`,
    remove: async (revisions) => {
      const active = revisions.filter((revision) => revision.status === "ACTIVE");
      await floci.ecs.deregisterRevisions(active.map((revision) => revision.arn));
      return floci.ecs.deleteRevisions(revisions.map((revision) => revision.arn));
    },
  },
  cacheClusters: {
    list: floci.elasticache.listClusters,
    name: (cluster) => cluster.id,
    remove: floci.elasticache.deleteClusters,
  },
  brokers: {
    list: floci.mq.listBrokers,
    name: (broker) => broker.BrokerName,
    remove: (brokers) =>
      floci.mq.deleteBrokers(
        brokers.map(({ BrokerId, BrokerName }) => ({ id: BrokerId, name: BrokerName })),
      ),
  },
  identities: {
    list: floci.ses.listIdentities,
    name: (identity) => identity.IdentityName,
    remove: (identities) =>
      floci.ses.deleteIdentities(identities.map((identity) => identity.IdentityName)),
  },
  configurationSets: {
    list: floci.ses.listConfigurationSets,
    name: String,
    remove: floci.ses.deleteConfigurationSets,
  },
  templates: {
    list: floci.ses.listTemplates,
    name: (template) => template.TemplateName,
    remove: (templates) =>
      floci.ses.deleteTemplates(templates.map((template) => template.TemplateName)),
  },
  // Mail has no name: Cognito sends from the default From address, so check the recipients too
  emails: {
    list: mailbox,
    name: ({ Source, Destination }) => [Source, ...(Destination?.ToAddresses ?? [])].find(isMine),
    remove: (emails) => floci.ses.deleteEmails(emails.map((email) => email.Id)),
  },
};

const deleting = process.argv.includes("--delete");
const found = {};
const failures = [];

for (const [kind, { list, name, remove, removeOne }] of Object.entries(KINDS)) {
  const items = (await list()).filter((item) => isMine(name(item)));
  if (!items.length) continue;
  found[kind] = items.map(name);
  if (!deleting) continue;

  const result = await (remove?.(items) ?? runEach(items, name, removeOne));
  failures.push(...result.failures.map((failure) => `${kind}: ${failure}`));
}

// Only listed: Floci can't delete single text messages, its DELETE wipes the inbox of every region
const texts = (await floci.sns.listSms()).filter((sms) =>
  sms.PhoneNumber?.startsWith(SMS_TEST_PHONE_PREFIX),
);
if (texts.length) found.texts = texts.map((sms) => sms.PhoneNumber);

console.log(JSON.stringify(found, null, 2));
if (failures.length) {
  console.error(failures.join("\n"));
  process.exitCode = 1;
}
