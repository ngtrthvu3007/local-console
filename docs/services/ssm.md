---
title: "AWS Systems Manager Parameter Store"
description: "Local SSM Parameter Store console for Floci. Create, edit and read the configuration values your apps load at run time. Your local code reads the same parameter names it uses on AWS."
---

# ![](/icons/services/ssm.svg) AWS Systems Manager Parameter Store

Create, edit and read the configuration values your apps load at run time. Your local code reads the same parameter names it uses on AWS.

## Features

### Parameters

- List parameters with type, version and last modified date; find by name or path.
- Read every parameter under a path, with or without subpaths, and see their values, the way your app loads them with `GetParametersByPath`.
- Create a `String`, `StringList` or `SecureString` parameter with a name or path (like `/app/dev/db-host`), description and value.
- Edit a parameter's description, type and value (the name stays fixed); each save adds a version.
- Delete one or several parameters.
- Choose a KMS key for a `SecureString` (or keep the default `aws/ssm` key).

### Parameter page

- Type, version, last modified date, description, ARN and, for a `SecureString`, the encryption key with a link to KMS.
- `SecureString` values are hidden until you choose **Show**, in the form and on the page.
- **History** tab: every version with its value, type, date and description.
- **Stack: X** link to the CloudFormation stack that created the parameter.
- **Connect** card with Node.js and Python code that reads the parameter (decrypting a `SecureString`, splitting a `StringList`).

## Typical workflow

1. Open **Parameter Store** and choose **Create parameter**.
2. Enter a path such as `/app/dev/db-host`, pick a type and enter a value. Then choose **Create parameter**.
3. Copy the code from the **Connect** card into your app.
4. To change the value, choose **Edit**, then restart your app so it picks up the new value. The **History** tab keeps the old values.
5. To see what your app loads from a path, enter the path (like `/app/dev/`) in **Path** on the parameter list. Turn on **Include subpaths** if your app reads them recursively.

## Works with

- [AWS KMS](./kms): `SecureString` parameters are encrypted with a key you choose.
- [AWS CloudFormation](./cloudformation): parameters made by a stack link to it; templates can resolve them with <span v-pre>`{{resolve:ssm}}`</span>.
- [Amazon ECS](./ecs): container secrets that read a parameter link to its page.

## MCP tools

| Tool                   | What it does                                                                                 |
| ---------------------- | -------------------------------------------------------------------------------------------- |
| `ssm_read_parameter`   | List parameters, get one with its value, read its versions, or read everything under a path. |
| `ssm_put_parameter`    | Create a parameter, or update it: only the fields you send change.                           |
| `ssm_delete_parameter` | Delete parameters and their version history.                                                 |

See the [MCP guide](../guide/mcp).

## Limitations

- A `SecureString` written by Floci before 2.5.0, or with a disabled or pending-deletion key, stays in plain text, so reading it without `WithDecryption` still returns the value. To fix it, write the parameter again with an enabled key.
- Floci stores the KMS key of a `SecureString` but ignores its state, so a disabled key keeps working.
- Floci keeps a description only on the version that set it, so **History** shows it on that version alone.
