---
layout: home

hero:
  name: Local Console
  text: The AWS Console for your local AWS
  tagline: A web UI and MCP server for Floci, the local AWS cloud emulator. See the emails your app sent, the messages in a queue, the items in a table, the logs of the function that just ran.
  image:
    src: /logo.svg
    alt: Local Console logo
  actions:
    - theme: brand
      text: Get started
      link: /guide/getting-started
    - theme: alt
      text: Services
      link: /services/
    - theme: alt
      text: GitHub
      link: https://github.com/ngtrthvu3007/local-console

features:
  - icon:
      src: /icons/features/console.svg
    title: Looks like the AWS Console
    details: Built with Cloudscape, the design system of the AWS Console, so pages, tables and forms work the way you already know.
  - icon:
      src: /icons/features/services.svg
    title: 24 services
    details: S3, Lambda, API Gateway, DynamoDB, SQS, SNS, EventBridge, Step Functions, RDS, Cognito, CloudFormation, CloudWatch Logs and more.
  - icon:
      src: /icons/features/wired.svg
    title: Wired like AWS
    details: S3 notifications, queue and stream triggers, SNS fan-out. Connected resources link to each other, and you'll see when something points at a resource that's gone.
  - icon:
      src: /icons/features/errors.svg
    title: Error paths you can see
    details: Read every email your app sent, peek at queue messages without consuming them, redrive dead-letter queues and spot stack resources Floci only stubbed.
  - icon:
      src: /icons/features/mcp.svg
    title: MCP server built in
    details: Let your coding assistant read and change S3 buckets, Lambda functions, SQS queues, SES emails and DynamoDB tables at /mcp, with the same checks as the console forms.
  - icon:
      src: /icons/features/container.svg
    title: One container
    details: Runs as a Docker image next to Floci, or as Floci's own web console. No AWS account, no real credentials, nothing leaves your machine.
  - icon:
      src: /icons/features/news.svg
    title: Announcements
    details: What's new in each release, and which Floci version to run.
    link: /announcements
    linkText: Read the news
---

## See it in action

![Local Console home page](/images/home.png){.home-screenshot}
