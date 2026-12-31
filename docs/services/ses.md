---
title: "Amazon SES"
description: "Local Amazon SES console for Floci. Floci keeps every email your app sends instead of delivering it. The console shows them in a local mailbox, along with sender identities, templates and configuration sets."
---

# ![](/icons/services/ses.svg) Amazon SES

Floci keeps every email your app sends instead of delivering it. The console shows them in a local mailbox, along with sender identities, templates and configuration sets.

![SES mailbox with an email open](/images/ses.png)

## Features

### Mailbox

- List the emails sent in the current region: recipients, subject, sender and time; find by recipient, sender or subject.
- Open an email to see its HTML (rendered safely), text and headers, and download attachments. The raw message shows too when Floci kept it, which it does for emails sent raw or with attachments.
- Rejected emails show the reason.
- **Auto refresh** shows new emails as they arrive.
- Delete one or several emails, or **Delete all** emails of the region.

### Identities

- List identities with type, verification status and default configuration set.
- **Add email** to create an email identity; Floci verifies it at once.
- Open an identity for Node.js and Python code that sends an email from it.
- **Send test email** from a verified identity without writing code: to any address, or to a simulator address that delivers, bounces or complains.
- **Set configuration set** chooses the default set for mail sent from an identity.
- Delete one or several identities.

### Templates

- List the templates in Floci, with creation date.
- **Create template** and **Edit** change the subject, HTML and text in an editor. A template's name can't change.
- Open a template to preview its HTML and text.
- **Test template** fills in its variables with your JSON and shows the subject, HTML and text. **Send with this data** sends it as a test email, and you stay on the page to change the data and send again.
- Delete one or several templates.

### Configuration sets

- List configuration sets with their event destinations and the identities that use them by default.
- Create and delete configuration sets; deleting warns when an identity still uses the set.
- Add an event destination: Send, Delivery, Bounce and Complaint events to an SNS topic or the default event bus.
- Enable, disable or delete a destination.
- Hints for the simulator addresses (`success@`, `bounce@`, `complaint@simulator.amazonses.com`) that produce each event. Floci sends Delivery and Bounce events only for these simulator addresses; other addresses get Send only.

## Typical workflow

1. Open **Identities**, choose **Add email** and enter the address your app sends from.
2. Choose the identity and copy the code into your app. To try it first, select the identity and choose **Send test email**.
3. Run your app, then open **Mailbox** and turn on **Auto refresh**. Choose the email to check its HTML, text and attachments.
4. If your app sends templates, create one under **Templates**, or select one your app made, and choose **Test template** to check it with real data before your app uses it.
5. To react to mail events, create a configuration set, add an event destination, and set it as the identity's default.

## Works with

- [Amazon SNS](./sns.md): configuration sets send mail events to a topic.
- [Amazon EventBridge](./eventbridge.md): configuration sets send mail events to the default event bus (source `aws.ses`).
- [Amazon Cognito](./cognito.md): user pools send email from an SES identity; their pages link to the mailbox.

## MCP tools

<!--@include: ../guide/mcp.md#ses-->

See the [MCP guide](../guide/mcp.md).

## Limitations

- Nothing is delivered. Every email stays in the Floci mailbox.
- A domain identity stays pending until its DKIM CNAME records exist in a Route 53 hosted zone on Floci. Until then, SES rejects mail from it. Send from an email identity instead.
- Templates only fill in simple variables like <code v-pre>{{name}}</code>. Conditions, loops and nested fields such as <code v-pre>{{user.name}}</code> work on AWS but not here. The editor and **Test template** warn when a template uses them.
- Previews in **Mailbox** and **Templates** load remote images, like a browser does. If an image URL contains a template variable, **Render** sends its value to that host, so use made-up data.
- Floci never sends Delivery delay events, and sends Reject only for mail with the EICAR test string.
- An event bus destination can only be the default event bus, as on AWS. To catch the events, add a rule on it for source `aws.ses`.
