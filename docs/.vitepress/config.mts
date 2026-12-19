import { defineConfig } from "vitepress";

const repo = "https://github.com/ngtrthvu3007/local-console";

const serviceGroups = [
  {
    text: "Compute",
    items: [
      ["AWS Lambda", "lambda"],
      ["Amazon EC2", "ec2"],
      ["Amazon ECS", "ecs"],
    ],
  },
  {
    text: "Storage & databases",
    items: [
      ["Amazon S3", "s3"],
      ["Amazon DynamoDB", "dynamodb"],
      ["Amazon RDS", "rds"],
      ["Amazon DocumentDB", "docdb"],
      ["Amazon ElastiCache", "elasticache"],
    ],
  },
  {
    text: "Networking & content delivery",
    items: [
      ["Amazon CloudFront", "cloudfront"],
      ["Amazon API Gateway", "apigateway"],
    ],
  },
  {
    text: "Messaging & integration",
    items: [
      ["Amazon SQS", "sqs"],
      ["Amazon SNS", "sns"],
      ["Amazon Kinesis", "kinesis"],
      ["Amazon EventBridge", "eventbridge"],
      ["AWS AppSync", "appsync"],
      ["AWS Step Functions", "stepfunctions"],
      ["Amazon MQ", "mq"],
      ["Amazon SES", "ses"],
    ],
  },
  {
    text: "Security & identity",
    items: [
      ["Amazon Cognito", "cognito"],
      ["AWS Secrets Manager", "secretsmanager"],
      ["AWS KMS", "kms"],
    ],
  },
  {
    text: "Management",
    items: [
      ["AWS CloudFormation", "cloudformation"],
      ["CloudWatch Logs", "logs"],
      ["SSM Parameter Store", "ssm"],
    ],
  },
].map(({ text, items }) => ({
  text,
  collapsed: false,
  items: items.map(([name, id]) => ({ text: name, link: `/services/${id}` })),
}));

const siteUrl = "https://ngtrthvu3007.github.io/local-console/";
const description =
  "The AWS Console for your local AWS: a web UI and MCP server for Floci, the open-source local AWS cloud emulator. Inspect S3, Lambda, SQS, SES, DynamoDB and 20+ services while you develop.";
const keywords =
  "local aws, aws emulator, cloud emulator, floci ui, floci console, aws console, local aws console, floci, localstack alternative, aws local development, mcp server, s3, lambda, sqs, ses, dynamodb, docker";
const ogImage = `${siteUrl}images/home.png`;

export default defineConfig({
  lang: "en-US",
  title: "Local Console",
  description,
  base: "/local-console/",
  sitemap: { hostname: siteUrl },
  head: [
    ["link", { rel: "icon", type: "image/svg+xml", href: "/local-console/logo.svg" }],
    ["meta", { name: "keywords", content: keywords }],
    ["meta", { property: "og:type", content: "website" }],
    ["meta", { property: "og:site_name", content: "Local Console" }],
    ["meta", { property: "og:image", content: ogImage }],
    ["meta", { name: "twitter:card", content: "summary_large_image" }],
    ["meta", { name: "twitter:image", content: ogImage }],
  ],
  transformPageData(pageData) {
    const title = pageData.title ? `${pageData.title} | Local Console` : "Local Console";
    pageData.frontmatter.head ??= [];
    pageData.frontmatter.head.push(
      ["meta", { property: "og:title", content: title }],
      ["meta", { property: "og:description", content: pageData.description || description }],
    );
  },
  cleanUrls: true,
  // Links to the console running on the user's machine
  ignoreDeadLinks: "localhostLinks",
  themeConfig: {
    logo: "/logo.svg",
    nav: [
      { text: "Guide", link: "/guide/getting-started" },
      { text: "Services", link: "/services/" },
      { text: "MCP", link: "/guide/mcp" },
      { text: "Roadmap", link: "/roadmap" },
      { text: "Announcements", link: "/announcements" },
    ],
    sidebar: [
      {
        text: "Guide",
        items: [
          { text: "Getting started", link: "/guide/getting-started" },
          { text: "Configuration", link: "/guide/configuration" },
          { text: "Upgrading Floci", link: "/guide/upgrading-floci" },
          { text: "MCP server", link: "/guide/mcp" },
          { text: "Terraform & OpenTofu", link: "/guide/terraform" },
          { text: "Known limitations", link: "/guide/limitations" },
          { text: "Troubleshooting", link: "/guide/troubleshooting" },
        ],
      },
      {
        text: "Services",
        link: "/services/",
        items: serviceGroups,
      },
      {
        text: "Project",
        items: [
          { text: "Roadmap", link: "/roadmap" },
          { text: "Announcements", link: "/announcements" },
          { text: "Versioning & releases", link: "/versioning" },
          { text: "Contributing", link: "/contributing" },
        ],
      },
    ],
    search: { provider: "local" },
    socialLinks: [{ icon: "github", link: repo }],
    footer: {
      message:
        "Released under the MIT License. Runs next to Floci. Not affiliated with Amazon Web Services.",
    },
  },
});
