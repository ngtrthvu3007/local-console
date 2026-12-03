// Lists lc-it-* / lc-e2e-* resources left in Floci after test runs.
//   node it/leftovers.mjs            list
//   node it/leftovers.mjs --delete   delete (only resources with a test prefix)
import { execFileSync } from "node:child_process";
import { AWS_PROXY_URL, consoleConfig, deleteMail, mailbox, viaConsole } from "./helpers.ts";
import {
  AppSyncClient,
  paginateListGraphqlApis,
  DeleteGraphqlApiCommand,
} from "@aws-sdk/client-appsync";
import {
  CloudFrontClient,
  paginateListDistributions,
  GetDistributionConfigCommand,
  UpdateDistributionCommand,
  DeleteDistributionCommand,
} from "@aws-sdk/client-cloudfront";
import {
  KMSClient,
  paginateListAliases,
  paginateListKeys,
  DescribeKeyCommand,
  DeleteAliasCommand,
  ScheduleKeyDeletionCommand,
} from "@aws-sdk/client-kms";
import {
  S3Client,
  ListBucketsCommand,
  ListObjectVersionsCommand,
  DeleteObjectsCommand,
  DeleteBucketCommand,
} from "@aws-sdk/client-s3";
import { DynamoDBClient, ListTablesCommand, DeleteTableCommand } from "@aws-sdk/client-dynamodb";
import { LambdaClient, ListFunctionsCommand, DeleteFunctionCommand } from "@aws-sdk/client-lambda";
import {
  SESv2Client,
  ListConfigurationSetsCommand,
  DeleteConfigurationSetCommand,
  ListEmailIdentitiesCommand,
  ListEmailTemplatesCommand,
  DeleteEmailIdentityCommand,
  DeleteEmailTemplateCommand,
} from "@aws-sdk/client-sesv2";
import { SQSClient, ListQueuesCommand, DeleteQueueCommand } from "@aws-sdk/client-sqs";
import { SNSClient, ListTopicsCommand, DeleteTopicCommand } from "@aws-sdk/client-sns";
import {
  SchedulerClient,
  ListScheduleGroupsCommand,
  ListSchedulesCommand,
  DeleteScheduleCommand,
  DeleteScheduleGroupCommand,
} from "@aws-sdk/client-scheduler";
import {
  SFNClient,
  ListStateMachinesCommand,
  DeleteStateMachineCommand,
} from "@aws-sdk/client-sfn";
import {
  CloudFormationClient,
  DescribeStacksCommand,
  DeleteStackCommand,
} from "@aws-sdk/client-cloudformation";
import {
  CognitoIdentityProviderClient,
  ListUserPoolsCommand,
  DescribeUserPoolCommand,
  DeleteUserPoolDomainCommand,
  DeleteUserPoolCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import {
  SecretsManagerClient,
  paginateListSecrets,
  DeleteSecretCommand,
} from "@aws-sdk/client-secrets-manager";
import {
  CloudWatchLogsClient,
  DeleteLogGroupCommand,
  paginateDescribeLogGroups,
} from "@aws-sdk/client-cloudwatch-logs";
import {
  RDSClient,
  paginateDescribeDBClusters,
  paginateDescribeDBInstances,
  DeleteDBClusterCommand,
  DeleteDBInstanceCommand,
} from "@aws-sdk/client-rds";
import {
  EC2Client,
  paginateDescribeInstances,
  TerminateInstancesCommand,
} from "@aws-sdk/client-ec2";
import {
  SSMClient,
  paginateDescribeParameters,
  DeleteParametersCommand,
} from "@aws-sdk/client-ssm";
import {
  EventBridgeClient,
  ListEventBusesCommand,
  ListRulesCommand,
  ListTargetsByRuleCommand,
  RemoveTargetsCommand,
  DeleteRuleCommand,
  DeleteEventBusCommand,
} from "@aws-sdk/client-eventbridge";
import {
  APIGatewayClient,
  GetRestApisCommand,
  DeleteRestApiCommand,
} from "@aws-sdk/client-api-gateway";
import { ApiGatewayV2Client, GetApisCommand, DeleteApiCommand } from "@aws-sdk/client-apigatewayv2";
import { KinesisClient, paginateListStreams, DeleteStreamCommand } from "@aws-sdk/client-kinesis";
import {
  ECSClient,
  paginateListClusters,
  paginateListTaskDefinitionFamilies,
  paginateListTaskDefinitions,
  ListServicesCommand,
  ListTasksCommand,
  StopTaskCommand,
  DeleteServiceCommand,
  DeleteClusterCommand,
  DeregisterTaskDefinitionCommand,
  DeleteTaskDefinitionsCommand,
} from "@aws-sdk/client-ecs";
import {
  ElastiCacheClient,
  DescribeReplicationGroupsCommand,
  DescribeCacheClustersCommand,
  DeleteReplicationGroupCommand,
  DeleteCacheClusterCommand,
} from "@aws-sdk/client-elasticache";
import { MqClient, ListBrokersCommand, DeleteBrokerCommand } from "@aws-sdk/client-mq";
import { NodeHttpHandler } from "@smithy/node-http-handler";

const config = viaConsole((await consoleConfig()).region);
const PREFIXES = ["lc-it-", "lc-e2e-"];
const isMine = (name) => PREFIXES.some((prefix) => name?.startsWith(prefix));
const mine = (names) => names.filter(isMine);
// DeleteParameters and DeleteTaskDefinitions take at most 10 names per call
const BATCH = 10;
const chunks = (items) =>
  Array.from({ length: Math.ceil(items.length / BATCH) }, (_, i) =>
    items.slice(i * BATCH, (i + 1) * BATCH),
  );

const s3 = new S3Client({ ...config, forcePathStyle: true });
const dynamodb = new DynamoDBClient(config);
const lambda = new LambdaClient(config);
const sqs = new SQSClient(config);
const sns = new SNSClient(config);
const ses = new SESv2Client(config);
const eventbridge = new EventBridgeClient(config);
const scheduler = new SchedulerClient(config);
const sfn = new SFNClient(config);
const cloudformation = new CloudFormationClient(config);
const cognito = new CognitoIdentityProviderClient(config);
const secretsManager = new SecretsManagerClient(config);
const ssm = new SSMClient(config);
const rds = new RDSClient(config);
const apigateway = new APIGatewayClient(config);
const apigatewayV2 = new ApiGatewayV2Client(config);
const logs = new CloudWatchLogsClient(config);
const ec2 = new EC2Client(config);
const kms = new KMSClient(config);
const cloudfront = new CloudFrontClient(config);
const appsync = new AppSyncClient(config);
const elastiCache = new ElastiCacheClient(config);
const mq = new MqClient(config);

const buckets = mine(
  ((await s3.send(new ListBucketsCommand({}))).Buckets ?? []).map((bucket) => bucket.Name),
);
const tables = mine((await dynamodb.send(new ListTablesCommand({}))).TableNames ?? []);
const functions = mine(
  ((await lambda.send(new ListFunctionsCommand({}))).Functions ?? []).map((fn) => fn.FunctionName),
);
const queues = [];
for (const prefix of PREFIXES) {
  queues.push(
    ...((await sqs.send(new ListQueuesCommand({ QueueNamePrefix: prefix }))).QueueUrls ?? []),
  );
}
const identities = mine(
  ((await ses.send(new ListEmailIdentitiesCommand({}))).EmailIdentities ?? []).map(
    (item) => item.IdentityName,
  ),
);
const configurationSets = mine(
  (await ses.send(new ListConfigurationSetsCommand({}))).ConfigurationSets ?? [],
);
const templates = mine(
  ((await ses.send(new ListEmailTemplatesCommand({}))).TemplatesMetadata ?? []).map(
    (item) => item.TemplateName,
  ),
);
// Mailbox entries have no name: filter by Source or recipient (Cognito sends from the default From), delete by id
const emails = (await mailbox())
  .filter((mail) => isMine(mail.Source) || mail.Destination?.ToAddresses?.some(isMine))
  .map((mail) => mail.Id)
  .filter(Boolean);

const topics = ((await sns.send(new ListTopicsCommand({}))).Topics ?? [])
  .map((topic) => topic.TopicArn)
  .filter((arn) => isMine(arn?.split(":").pop()));

// Floci returns no NextToken for ListUserPools: one max-size page is enough
const LIST_POOLS_PAGE_SIZE = 60;
const pools = (
  (await cognito.send(new ListUserPoolsCommand({ MaxResults: LIST_POOLS_PAGE_SIZE }))).UserPools ??
  []
)
  .filter((pool) => isMine(pool.Name))
  .map((pool) => pool.Id);

// Test rules on the default bus (test buses are deleted whole)
const defaultRules = mine(
  ((await eventbridge.send(new ListRulesCommand({ EventBusName: "default" }))).Rules ?? []).map(
    (rule) => rule.Name,
  ),
);
const buses = mine(
  ((await eventbridge.send(new ListEventBusesCommand({}))).EventBuses ?? []).map((bus) => bus.Name),
);

// Test schedules in the default group (test groups are deleted whole, schedules included)
const defaultSchedules = mine(
  ((await scheduler.send(new ListSchedulesCommand({ GroupName: "default" }))).Schedules ?? []).map(
    (schedule) => schedule.Name,
  ),
);
const scheduleGroups = mine(
  ((await scheduler.send(new ListScheduleGroupsCommand({}))).ScheduleGroups ?? []).map(
    (group) => group.Name,
  ),
);

const stateMachines = ((await sfn.send(new ListStateMachinesCommand({}))).stateMachines ?? [])
  .filter((machine) => isMine(machine.name))
  .map((machine) => machine.stateMachineArn);

// Fully deleted stacks (DELETE_COMPLETE) stay listed for a while, so skip them
const stacks = mine(
  ((await cloudformation.send(new DescribeStacksCommand({}))).Stacks ?? [])
    .filter((stack) => stack.StackStatus !== "DELETE_COMPLETE")
    .map((stack) => stack.StackName),
);

// Secrets pending deletion keep their name (recreating it fails), so include them
const secrets = [];
for await (const page of paginateListSecrets(
  { client: secretsManager },
  { IncludePlannedDeletion: true },
)) {
  secrets.push(...mine((page.SecretList ?? []).map((secret) => secret.Name)));
}
// Path-style parameter names start with "/": strip it before matching the prefix
const parameters = [];
for await (const page of paginateDescribeParameters({ client: ssm }, {})) {
  parameters.push(
    ...(page.Parameters ?? [])
      .map((parameter) => parameter.Name)
      .filter((name) => isMine(name?.replace(/^\//, ""))),
  );
}
// Docker volumes of deleted DBs remain (Floci hybrid mode): remove them with docker volume rm if needed
const databases = [];
for await (const page of paginateDescribeDBInstances({ client: rds }, {})) {
  databases.push(
    ...mine((page.DBInstances ?? []).map((database) => database.DBInstanceIdentifier)),
  );
}
// Floci 2.4.0 returns everything at once, no paging needed (REST: the default limit is 25, so set it high)
const API_LIST_LIMIT = 500;
const restApis = (
  (await apigateway.send(new GetRestApisCommand({ limit: API_LIST_LIMIT }))).items ?? []
)
  .filter((api) => isMine(api.name))
  .map((api) => api.id);
const httpApis = ((await apigatewayV2.send(new GetApisCommand({}))).Items ?? [])
  .filter((api) => isMine(api.Name))
  .map((api) => api.ApiId);
// DocumentDB clusters: their instances are already in `databases` (same RDS API); delete the cluster afterwards
const docdbClusters = [];
for await (const page of paginateDescribeDBClusters(
  { client: rds },
  { Filters: [{ Name: "engine", Values: ["docdb"] }] },
)) {
  docdbClusters.push(
    ...mine((page.DBClusters ?? []).map((cluster) => cluster.DBClusterIdentifier)),
  );
}
// Log groups have the resource name in the middle (/aws/lambda/lc-e2e-…, /lc-it-…): match "contains", not "starts with".
// Amazon MQ groups only carry the broker ID (b-…), so they can't be recognized; skip them
const logGroups = [];
for await (const page of paginateDescribeLogGroups({ client: logs }, {})) {
  logGroups.push(
    ...(page.logGroups ?? [])
      .map((group) => group.logGroupName)
      .filter((name) => PREFIXES.some((prefix) => name?.includes(prefix))),
  );
}
// Floci keeps Terminated instances (AWS drops them after an hour): only collect live ones
const instances = [];
for await (const page of paginateDescribeInstances({ client: ec2 }, {})) {
  for (const { Instances = [] } of page.Reservations ?? []) {
    for (const instance of Instances) {
      const name = instance.Tags?.find((tag) => tag.Key === "Name")?.Value;
      if (isMine(name) && instance.State?.Name !== "terminated")
        instances.push(instance.InstanceId);
    }
  }
}
// Deleting a replication group deletes its nodes; a single-node cluster (CreateCacheCluster) belongs to no group
const replicationGroups = mine(
  ((await elastiCache.send(new DescribeReplicationGroupsCommand({}))).ReplicationGroups ?? []).map(
    (group) => group.ReplicationGroupId,
  ),
);
const cacheClusters = mine(
  ((await elastiCache.send(new DescribeCacheClustersCommand({}))).CacheClusters ?? [])
    .filter((cluster) => !cluster.ReplicationGroupId)
    .map((cluster) => cluster.CacheClusterId),
);
const brokers = ((await mq.send(new ListBrokersCommand({}))).BrokerSummaries ?? [])
  .filter((broker) => isMine(broker.BrokerName))
  .map((broker) => broker.BrokerId);
// KMS: test aliases, plus keys with a test-prefixed description / alias not yet scheduled for deletion (Floci doesn't delete keys right away)
const kmsAliases = [];
for await (const page of paginateListAliases({ client: kms }, {})) {
  kmsAliases.push(
    ...(page.Aliases ?? []).filter((alias) => isMine(alias.AliasName?.replace(/^alias\//, ""))),
  );
}
const aliasTargets = new Set(kmsAliases.map((alias) => alias.TargetKeyId));
const kmsKeys = [];
for await (const page of paginateListKeys({ client: kms }, {})) {
  for (const { KeyId } of page.Keys ?? []) {
    const { KeyMetadata } = await kms.send(new DescribeKeyCommand({ KeyId }));
    const ours = aliasTargets.has(KeyId) || isMine(KeyMetadata?.Description);
    if (ours && KeyMetadata?.KeyState !== "PendingDeletion") kmsKeys.push(KeyId);
  }
}
const aliases = kmsAliases.map((alias) => alias.AliasName);
// The Node Kinesis SDK defaults to HTTP/2; the console's /aws proxy only speaks HTTP/1.1 (calling Floci directly works)
const kinesis = new KinesisClient({ ...config, requestHandler: new NodeHttpHandler() });
const streams = [];
for await (const page of paginateListStreams({ client: kinesis }, {})) {
  streams.push(...mine(page.StreamNames ?? []));
}
const ecs = new ECSClient(config);
const ecsClusters = [];
for await (const page of paginateListClusters({ client: ecs }, {})) {
  ecsClusters.push(...mine((page.clusterArns ?? []).map((arn) => arn.split("/").pop())));
}
// Deregistered families still have INACTIVE revisions: DeleteTaskDefinitions is needed
const taskDefinitions = [];
for (const status of ["ACTIVE", "INACTIVE"]) {
  for await (const page of paginateListTaskDefinitionFamilies({ client: ecs }, { status })) {
    for (const family of mine(page.families ?? [])) {
      for await (const revisions of paginateListTaskDefinitions(
        { client: ecs },
        { familyPrefix: family, status },
      ))
        taskDefinitions.push(
          ...(revisions.taskDefinitionArns ?? []).map((arn) => ({ arn, status })),
        );
    }
  }
}
const graphqlApis = [];
for await (const page of paginateListGraphqlApis({ client: appsync }, {})) {
  for (const api of page.graphqlApis ?? []) {
    if (isMine(api.name)) graphqlApis.push(api.apiId);
  }
}
// Distributions have no name: recognize them by an S3 origin that is a test bucket (<bucket>.s3[.<region>].amazonaws.com)
const distributions = [];
for await (const page of paginateListDistributions({ client: cloudfront }, {})) {
  for (const summary of page.DistributionList?.Items ?? []) {
    const domains = (summary.Origins?.Items ?? []).map((origin) => origin.DomainName ?? "");
    if (domains.some((domain) => isMine(domain.split(".s3.")[0]))) distributions.push(summary.Id);
  }
}
// SMS is only listed, not deleted: Floci can't delete single messages, DELETE /_aws/sns wipes the mailbox of every region
const SMS_TEST_PHONE_PREFIX = "+8490000";
const smsInbox = (await (await fetch(`${AWS_PROXY_URL}/_aws/sns`)).json()).messages ?? [];
const texts = smsInbox
  .filter((sms) => sms.PhoneNumber?.startsWith(SMS_TEST_PHONE_PREFIX))
  .map((sms) => sms.Id)
  .filter(Boolean);

console.log(
  JSON.stringify(
    {
      graphqlApis,
      distributions,
      buckets,
      tables,
      functions,
      queues,
      topics,
      pools,
      buses,
      defaultRules,
      defaultSchedules,
      scheduleGroups,
      stateMachines,
      stacks,
      secrets,
      parameters,
      databases,
      restApis,
      httpApis,
      docdbClusters,
      logGroups,
      instances,
      aliases,
      kmsKeys,
      streams,
      ecsClusters,
      taskDefinitions: taskDefinitions.map((definition) => definition.arn),
      replicationGroups,
      cacheClusters,
      brokers,
      identities,
      configurationSets,
      templates,
      emails,
      texts,
    },
    null,
    2,
  ),
);

if (process.argv.includes("--delete")) {
  if (stacks.length) {
    // Delete stacks first, then run again: deleting a stack's resources one by one makes DeleteStack fail with DELETE_FAILED
    for (const name of stacks)
      await cloudformation.send(new DeleteStackCommand({ StackName: name }));
    execFileSync(process.execPath, [process.argv[1], "--delete"], { stdio: "inherit" });
    process.exit();
  }
  for (const apiId of graphqlApis) await appsync.send(new DeleteGraphqlApiCommand({ apiId }));
  // CloudFront only deletes disabled distributions; the ETag changes after each update
  for (const id of distributions) {
    const current = await cloudfront.send(new GetDistributionConfigCommand({ Id: id }));
    const { ETag } = current.DistributionConfig?.Enabled
      ? await cloudfront.send(
          new UpdateDistributionCommand({
            Id: id,
            IfMatch: current.ETag,
            DistributionConfig: { ...current.DistributionConfig, Enabled: false },
          }),
        )
      : current;
    await cloudfront.send(new DeleteDistributionCommand({ Id: id, IfMatch: ETag }));
  }
  for (const bucket of buckets) {
    // Buckets must be empty (every version) before they can be deleted
    const { Versions = [], DeleteMarkers = [] } = await s3.send(
      new ListObjectVersionsCommand({ Bucket: bucket }),
    );
    const objects = [...Versions, ...DeleteMarkers].map(({ Key, VersionId }) => ({
      Key,
      VersionId,
    }));
    if (objects.length)
      await s3.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: objects } }));
    await s3.send(new DeleteBucketCommand({ Bucket: bucket }));
  }
  for (const table of tables) await dynamodb.send(new DeleteTableCommand({ TableName: table }));
  for (const name of functions)
    await lambda.send(new DeleteFunctionCommand({ FunctionName: name }));
  for (const url of queues) await sqs.send(new DeleteQueueCommand({ QueueUrl: url }));
  for (const arn of topics) await sns.send(new DeleteTopicCommand({ TopicArn: arn }));
  // Floci won't delete a pool that still has a domain: delete the domain first
  for (const id of pools) {
    const { UserPool } = await cognito.send(new DescribeUserPoolCommand({ UserPoolId: id }));
    if (UserPool?.Domain)
      await cognito.send(
        new DeleteUserPoolDomainCommand({ UserPoolId: id, Domain: UserPool.Domain }),
      );
    await cognito.send(new DeleteUserPoolCommand({ UserPoolId: id }));
  }
  // A rule must have all targets removed before it can be deleted
  const deleteRule = async (bus, name) => {
    const { Targets = [] } = await eventbridge.send(
      new ListTargetsByRuleCommand({ EventBusName: bus, Rule: name }),
    );
    if (Targets.length)
      await eventbridge.send(
        new RemoveTargetsCommand({
          EventBusName: bus,
          Rule: name,
          Ids: Targets.map((target) => target.Id),
        }),
      );
    await eventbridge.send(new DeleteRuleCommand({ EventBusName: bus, Name: name }));
  };
  for (const name of defaultRules) await deleteRule("default", name);
  for (const bus of buses) {
    const { Rules = [] } = await eventbridge.send(new ListRulesCommand({ EventBusName: bus }));
    for (const { Name } of Rules) await deleteRule(bus, Name);
    await eventbridge.send(new DeleteEventBusCommand({ Name: bus }));
  }
  for (const name of defaultSchedules)
    await scheduler.send(new DeleteScheduleCommand({ GroupName: "default", Name: name }));
  for (const name of scheduleGroups)
    await scheduler.send(new DeleteScheduleGroupCommand({ Name: name }));
  for (const arn of stateMachines)
    await sfn.send(new DeleteStateMachineCommand({ stateMachineArn: arn }));
  for (const name of secrets) {
    await secretsManager.send(
      new DeleteSecretCommand({ SecretId: name, ForceDeleteWithoutRecovery: true }),
    );
  }
  for (const batch of chunks(parameters))
    await ssm.send(new DeleteParametersCommand({ Names: batch }));
  for (const id of databases)
    await rds.send(
      new DeleteDBInstanceCommand({ DBInstanceIdentifier: id, SkipFinalSnapshot: true }),
    );
  for (const id of restApis) await apigateway.send(new DeleteRestApiCommand({ restApiId: id }));
  for (const id of httpApis) await apigatewayV2.send(new DeleteApiCommand({ ApiId: id }));
  for (const id of docdbClusters)
    await rds.send(
      new DeleteDBClusterCommand({ DBClusterIdentifier: id, SkipFinalSnapshot: true }),
    );
  for (const name of logGroups) await logs.send(new DeleteLogGroupCommand({ logGroupName: name }));
  if (instances.length) await ec2.send(new TerminateInstancesCommand({ InstanceIds: instances }));
  for (const name of aliases) await kms.send(new DeleteAliasCommand({ AliasName: name }));
  for (const id of kmsKeys)
    await kms.send(new ScheduleKeyDeletionCommand({ KeyId: id, PendingWindowInDays: 7 }));
  for (const name of streams)
    await kinesis.send(
      new DeleteStreamCommand({ StreamName: name, EnforceConsumerDeletion: true }),
    );
  // A cluster with services / tasks can't be deleted: delete the services (force) and stop the tasks first
  for (const cluster of ecsClusters) {
    const { serviceArns = [] } = await ecs.send(new ListServicesCommand({ cluster }));
    for (const service of serviceArns)
      await ecs.send(new DeleteServiceCommand({ cluster, service, force: true }));
    const { taskArns = [] } = await ecs.send(new ListTasksCommand({ cluster }));
    for (const task of taskArns) await ecs.send(new StopTaskCommand({ cluster, task }));
    await ecs.send(new DeleteClusterCommand({ cluster }));
  }
  for (const { arn, status } of taskDefinitions)
    if (status === "ACTIVE")
      await ecs.send(new DeregisterTaskDefinitionCommand({ taskDefinition: arn }));
  for (const batch of chunks(taskDefinitions.map((definition) => definition.arn)))
    await ecs.send(new DeleteTaskDefinitionsCommand({ taskDefinitions: batch }));
  for (const id of replicationGroups)
    await elastiCache.send(new DeleteReplicationGroupCommand({ ReplicationGroupId: id }));
  for (const id of cacheClusters)
    await elastiCache.send(new DeleteCacheClusterCommand({ CacheClusterId: id }));
  for (const id of brokers) await mq.send(new DeleteBrokerCommand({ BrokerId: id }));
  for (const name of identities)
    await ses.send(new DeleteEmailIdentityCommand({ EmailIdentity: name }));
  for (const name of configurationSets)
    await ses.send(new DeleteConfigurationSetCommand({ ConfigurationSetName: name }));
  for (const name of templates)
    await ses.send(new DeleteEmailTemplateCommand({ TemplateName: name }));
  for (const id of emails) await deleteMail(id);
  console.log("deleted");
}
