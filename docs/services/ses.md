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
- Open an email to see its HTML (rendered safely), text, headers and raw message, and download attachments.
- Rejected emails show the reason.
- **Auto refresh** shows new emails as they arrive.
- Delete one or several emails, or **Delete all** emails of the region.

### Identities

- List identities with type, verification status and default configuration set.
- **Add email** to create an email identity; Floci verifies it at once.
- Open an identity for Node.js and Python code that sends an email from it.
- **Set configuration set** chooses the default set for mail sent from an identity.
- Delete one or several identities.

### Templates

- List the templates your app or CDK created, with creation date.
- Open a template to preview its HTML and text.
- Delete one or several templates.

### Configuration sets

- List configuration sets with their event destinations and the identities that use them by default.
- Create and delete configuration sets; deleting warns when an identity still uses the set.
- Add an event destination: Send, Delivery, Bounce and Complaint events to an SNS topic or the default event bus.
- Enable, disable or delete a destination.
- Hints for the simulator addresses (`success@`, `bounce@`, `complaint@simulator.amazonses.com`) that produce each event. Floci sends Delivery and Bounce events only for these simulator addresses; other addresses get Send only.

## Typical workflow

1. Open **Identities**, choose **Add email** and enter the address your app sends from.
2. Choose the identity and copy the code into your app.
3. Run your app, then open **Mailbox** and turn on **Auto refresh**. Choose the email to check its HTML, text and attachments.
4. To react to mail events, create a configuration set, add an event destination, and set it as the identity's default.

## Works with

- [Amazon SNS](./sns): configuration sets send mail events to a topic.
- [Amazon EventBridge](./eventbridge): configuration sets send mail events to the default event bus (source `aws.ses`).
- [Amazon Cognito](./cognito): user pools send email from an SES identity; their pages link to the mailbox.

## MCP tools

| Tool                                 | What it does                                                                   |
| ------------------------------------ | ------------------------------------------------------------------------------ |
| `ses_read_email`                     | List the emails apps sent (search by recipient, sender, subject), or read one. |
| `ses_read_identity`                  | List or get sender identities with their default configuration set.            |
| `ses_read_template`                  | List or get email templates.                                                   |
| `ses_read_configuration_set`         | List or get configuration sets with their event destinations.                  |
| `ses_delete_email`                   | Delete one email, or every email of the region.                                |
| `ses_create_identity`                | Add a sender identity (verified at once on Floci).                             |
| `ses_set_identity_configuration_set` | Set or remove an identity's default configuration set.                         |
| `ses_delete_identity`                | Delete identities.                                                             |
| `ses_delete_template`                | Delete templates.                                                              |
| `ses_create_configuration_set`       | Create a configuration set.                                                    |
| `ses_put_event_destination`          | Send a set's events to an SNS topic or the default event bus.                  |
| `ses_delete_configuration_set`       | Delete configuration sets.                                                     |
| `ses_delete_event_destination`       | Delete one event destination.                                                  |

See the [MCP guide](../guide/mcp).

## Limitations

- Nothing is delivered. Every email stays in the Floci mailbox.
- Domain identities stay pending until their DKIM CNAME records exist in a Route 53 hosted zone on Floci, and SES rejects mail from them until then. Send from an email identity instead.
- Delivery delay events aren't emitted, and Reject only for mail that contains the EICAR test string.
- An event destination can only be the default event bus, as on AWS. To catch the events, add a rule on it for source `aws.ses`.
