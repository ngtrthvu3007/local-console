---
layout: home

hero:
  name: Local Console
  text: The AWS Console for your local AWS
  tagline: A web UI and MCP server for Floci, the local AWS cloud emulator. See the emails your app sent, the messages in a queue, the items in a table, the logs of the function that just ran.
  image:
    src: /images/home.png
    alt: Local Console home page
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
  - icon: 🧭
    title: Looks like the AWS Console
    details: Built with Cloudscape, the design system of the AWS Console, so pages, tables and forms work the way you already know.
  - icon: 🧰
    title: 24 services
    details: S3, Lambda, API Gateway, DynamoDB, SQS, SNS, EventBridge, Step Functions, RDS, Cognito, CloudFormation, CloudWatch Logs and more.
  - icon: 🔗
    title: Wired like AWS
    details: S3 notifications, queue and stream triggers, SNS fan-out. Connected resources link to each other, and references to deleted resources are flagged.
  - icon: ✉️
    title: Error paths you can see
    details: A mailbox of every email sent, peek at queue messages without consuming them, dead-letter queues and redrive, stack resources Floci stubbed.
  - icon: 🤖
    title: MCP server built in
    details: Let your coding assistant read and change SQS queues and SES emails at /mcp, with the same checks as the console forms.
  - icon: 🐳
    title: One container
    details: Runs as a Docker image next to Floci. No AWS account, no real credentials, nothing leaves your machine.
  - icon: 📣
    title: Announcements
    details: Releases, notable changes and the supported Floci version.
    link: /announcements
    linkText: Read the news
---
