---
layout: home

hero:
  name: Local Console
  text: The AWS Console for your local AWS
  tagline: Build and test with AWS on your own machine, with a web UI and MCP server running on Floci. See the emails your app sent, the messages in a queue, the items in a table, the logs of the function that just ran.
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
    title: 26 services
    details: S3, Lambda, API Gateway, DynamoDB, SQS, SNS, EventBridge, Step Functions, RDS, Cognito, CloudFormation, CloudWatch Logs and more.
  - icon:
      src: /icons/features/wired.svg
    title: Wired like AWS
    details: S3 notifications, queue and stream triggers, SNS fan-out. Follow the links from one resource to the next, and spot the ones that point at something you deleted.
  - icon:
      src: /icons/features/errors.svg
    title: Error paths you can see
    details: Read every email your app sent, peek at a queue without taking its messages, and send failed messages back for another try.
  - icon:
      src: /icons/features/mcp.svg
    title: MCP server built in
    details: Your coding assistant can look around and change things too, in every service but Bedrock, with the same checks as the console forms.
  - icon:
      src: /icons/features/container.svg
    title: One container
    details: Runs as a Docker image next to Floci, or as Floci's own web console. No AWS account, no real credentials, nothing leaves your machine.
  - icon:
      src: /icons/features/search.svg
    title: Find it fast
    details: Press / to jump to a service or one of your resources. Pin the services you use, and open the help panel on any service page but the AI pages for common tasks.
    link: /guide/console
    linkText: Using the console
  - icon:
      src: /icons/features/versions.svg
    title: Your Floci version
    details: Works with Floci 2.6.0 and newer, tested with 2.8.0. Notes on each page follow the version you run, so you upgrade Floci when you're ready.
    link: /guide/upgrading-floci
    linkText: Upgrading Floci
  - icon:
      src: /icons/features/news.svg
    title: Announcements
    details: What's new in each release, and which Floci version to run.
    link: /announcements
    linkText: Read the news
---

## See it in action

![Local Console home page](/images/home.png){.home-screenshot}
