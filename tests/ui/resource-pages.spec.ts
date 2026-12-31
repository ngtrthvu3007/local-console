import { PutVectorsCommand, S3VectorsClient } from "@aws-sdk/client-s3vectors";
import {
  CreateEmailTemplateCommand,
  DeleteEmailTemplateCommand,
  SESv2Client,
} from "@aws-sdk/client-sesv2";
import {
  createIndexSchema,
  createS3VectorsService,
} from "../../core/src/services/s3vectors/index.ts";
import { expect, test, uniqueName } from "../e2e/fixtures.ts";
import { consoleConfig, viaConsole } from "../it/helpers.ts";
import { checkLayout } from "./layout.ts";

// Pages that need a resource, so they're not in responsive.spec.ts

const bucket = uniqueName("uivectors");
const template = uniqueName("uitemplate");
const index = "products";
const VECTOR_KEY = "unbroken-key".repeat(20);

let vectors: S3VectorsClient;
let ses: SESv2Client;

test.beforeAll(async () => {
  const client = viaConsole((await consoleConfig()).region);
  vectors = new S3VectorsClient(client);
  ses = new SESv2Client(client);
  const s3vectors = createS3VectorsService(vectors);

  await s3vectors.createBucket(bucket);
  await s3vectors.createIndex(
    bucket,
    createIndexSchema.parse({
      name: index,
      dimension: "3",
      distanceMetric: "cosine",
      nonFilterableKeys: [],
    }),
  );
  await vectors.send(
    new PutVectorsCommand({
      vectorBucketName: bucket,
      indexName: index,
      vectors: [{ key: VECTOR_KEY, data: { float32: [1, 2, 3] }, metadata: { source: "a.md" } }],
    }),
  );
  await ses.send(
    new CreateEmailTemplateCommand({
      TemplateName: template,
      TemplateContent: { Subject: "Order {{orderId}}", Html: "<h1>Thanks {{name}}</h1>" },
    }),
  );
});

test.afterAll(async () => {
  await createS3VectorsService(vectors).deleteBucketsWithIndexes([bucket]);
  await ses.send(new DeleteEmailTemplateCommand({ TemplateName: template }));
});

const indexPath = `/s3vectors/buckets/${bucket}/indexes/${index}`;

const PAGES = [
  { slug: "s3vectors-bucket", path: `/s3vectors/buckets/${bucket}`, ready: index },
  {
    slug: "s3vectors-index-create",
    path: `/s3vectors/buckets/${bucket}/indexes/create`,
    ready: "Distance metric",
  },
  { slug: "s3vectors-index", path: indexPath, ready: VECTOR_KEY },
  {
    slug: "s3vectors-vector",
    path: `${indexPath}?vector=${VECTOR_KEY}`,
    ready: '"source": "a.md"',
  },
  {
    slug: "ses-template-edit",
    path: `/ses/templates/edit?template=${template}`,
    ready: "Thanks {{name}}",
  },
];

for (const { slug, path, ready } of PAGES) {
  test(`${slug}: layout, headings and names`, async ({ page }, testInfo) => {
    await page.goto(path);
    await expect(page.getByText(ready).first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    await checkLayout(page, testInfo, slug);
  });
}
