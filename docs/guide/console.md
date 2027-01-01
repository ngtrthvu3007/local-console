---
description: "Find a service or a resource with /, pin the services you use, switch region, open the help panel, pick light or dark mode, choose your settings, share a filtered table, and see what your browser remembers."
---

# Using the console

These parts work the same on every page. Each service has its own page under [Services](../services/index.md).

## Search

Press `/` anywhere to jump to the search box in the top bar. Type part of a name to find:

- a service, such as `sqs` or `queue`;
- a page of a service, such as EventBridge **Schedules**;
- one of your resources, such as a bucket, a queue, a function or a table, in the region you're viewing.

The first search after you open the console can take a moment. RabbitMQ queues show up once you've signed in to their broker. With the box empty, it lists the pages you opened last, then every service.

## Home

Once you've opened a few pages, Console Home lists them under **Continue where you left off**, for the region you're viewing, so you can get back to work in one click.

On your first visit, **Get started** walks you through three steps. It goes away once you're done, or when you click **Hide**. Want it back? Open the help panel on Home and click **Show it again**.

## Sidebar and pinned services

Services you use every day go on top of the sidebar, under **Pinned**. S3, Lambda, SQS, DynamoDB and SES are pinned at first.

- **Pin a service:** click the star next to the page title. Click it again to unpin.
- **Pin or unpin several at once:** click **Edit** next to **Pinned**.

The other services sit in seven groups, much like the AWS Console. The last one, **AI**, has Overview and Bedrock, the pages for the [AI service](./ai.md). Open the ones you use and close the rest: the console keeps them that way. You can also hide the whole sidebar to get more room.

## Region

The console starts in your `AWS_REGION`. To look at another region, pick it from the region menu in the top bar.

This only changes what your browser shows. Your app and the MCP server keep using `AWS_REGION`, so a banner tells you which region you're browsing. Click **Switch to** in the banner, or **Reset to AWS_REGION** in the menu, to go back. To change `AWS_REGION` itself, see [Getting started › Region](./getting-started.md#region).

Lists empty but your app made resources? See [Troubleshooting](./troubleshooting.md#lists-are-empty-but-my-app-created-resources).

## Help panel

Click the (i) button on the right of Console Home, or of any list or detail page of a service. On a service page, the panel shows:

- **Common tasks**: what developers usually do on that page.
- **Use with your agent**: which [MCP](./mcp.md) tools of that service your agent has, or how to turn them on.
- **Differs from AWS**: what Floci does differently, for the Floci version you run.

The two AI pages have a shorter panel, with no MCP tools: there are none for Bedrock.

The panel closes when you go to another page.

## Appearance

Pick **System**, **Light** or **Dark** from the last menu in the top bar. It shows your choice, **System** at first, which follows your computer's setting.

The console works on phones and tablets too. The sidebar opens from the menu button (☰), and the region and appearance menus move under **More**.

## Settings

Click the gear at the end of the top bar, or **More** > **Settings** on a phone. A choice applies at once, and is saved in this browser only.

- **Rows per page:** how many rows tables show, 25 at first. Kinesis records and S3 Vectors load in pages of their own size.
- **Auto refresh:** open mailboxes, queues and logs with **Auto refresh** already on. Off at first. The switch on a page changes that page only, until you leave it.
- **Time zone:** your computer's time at first, or UTC, or any other time zone. A time in another zone says so, like `2026-12-31 08:30:05 GMT+9`. Raw JSON, the text of a log line and EventBridge schedules keep their own time.
- **Code editor:** the theme, tab size, font size and line wrapping of every editor. See below.

### Code editor

These settings are for the boxes where you edit code, JSON or text, such as a Lambda function's code or the body of an SQS message. Try them in the **Preview**: you can type in it.

| Setting             | Choices                                                                      | At first          |
| ------------------- | ---------------------------------------------------------------------------- | ----------------- |
| **Light theme**     | Dawn, Cloud Editor, Eclipse, IPlastic, TextMate, Xcode                       | Dawn              |
| **Dark theme**      | Cloud Editor Dark, Dracula, Gruvbox, Monokai, Solarized Dark, Tomorrow Night | Cloud Editor Dark |
| **Tab size**        | 2, 4 or 8 spaces                                                             | 4 spaces          |
| **Font size**       | 12, 14 or 16 px                                                              | 14 px             |
| **Wrap long lines** | On or off                                                                    | On                |

- **Themes follow [Appearance](#appearance).** Editors use your light theme in light mode and your dark theme in dark mode, and change as soon as the mode does.
- **Tab size** is how many spaces the Tab key adds. Text that's already there keeps its spaces.
- **One editor at a time:** the gear in the corner of an editor turns wrapping on or off for that editor only. The next one you open follows Settings again.
- **Read-only code**, such as the samples in a **Connect** card, keeps its own colors and size.
- Console open in another tab? Reload it to see the new settings there.

## Tables

- **Search, sort and page** of most lists are part of the page's URL. Copy the link and someone else opens the same table. Extra filters, like the EC2 state, and the region aren't in the link.
- **Rows and columns:** tables show the **Rows per page** you chose in [Settings](#settings). DynamoDB items, SQS messages and the SES mailbox also have a **Preferences** button (gear), to pick another number for that table only, and for DynamoDB items, which columns.

## Links between resources

The console links resources the same way AWS wires them, so you can follow a message from one service to the next.

- 🔗 **Wired like AWS.** S3 notifications → Lambda / SQS / SNS, queue and stream triggers for Lambda, SNS fan-out. Queues, topics and functions list what sends to them. References to deleted resources show as "(not found)" instead of failing silently.
- 📚 **Stack links.** Resource pages say which CloudFormation stack made them.
- 📜 **Logs everywhere.** Service pages that write logs link to CloudWatch Logs, and back.
- 🏗️ **Terraform state.** The **Terraform** page lists the states in your S3 buckets, with links from their resources to their pages. See [Terraform & OpenTofu](./terraform.md).
- 🧩 **Code samples.** Most resource pages have a **Connect** card with Node.js and Python code to copy, using the AWS SDK or the client the resource needs (database, Redis, RabbitMQ), with the resource's name, URL or ARN already filled in.

## What your browser remembers

The console keeps no data of its own, so a few settings live in your browser instead:

- the pages you opened last (**Reset data** clears them);
- your pinned services, the sidebar groups you opened, and whether the sidebar is open;
- the sections you closed on Console Home, and whether **Get started** is done;
- the region you're viewing and the appearance;
- your choices in **Settings**;
- table columns and page size;
- your Lambda test events and AppSync queries.

A private window, or another browser, starts with none of this. RabbitMQ broker passwords are kept only until you close the tab.
