---
title: "AWS Systems Manager Parameter Store"
description: "Local SSM Parameter Store console for Floci. Create, edit and read the configuration values your apps load at run time, so local code reads the same parameter names it uses on AWS."
---

# ![](/icons/services/ssm.svg) AWS Systems Manager Parameter Store

Create, edit and read the configuration values your apps load at run time, so local code reads the same parameter names it uses on AWS.

## Features

### Parameters

- List parameters with type, version and last modified date; find them by name or path.
- Create a `String`, `StringList` or `SecureString` parameter with a name or path (like `/app/dev/db-host`), description and value.
- Edit a parameter's description, type and value (the name stays fixed); each save adds a version.
- Delete one or several parameters.
- Choose a KMS key for a `SecureString` (or keep the default `aws/ssm` key).

### Parameter page

- Type, version, last modified date, description, ARN and, for a `SecureString`, the encryption key with a link to KMS.
- `SecureString` values are hidden until you click **Show**, in the form and on the page.
- Shows the CloudFormation stack that created the parameter (**Stack:** link).
- **Connect** card with Node.js and Python code that reads the parameter (decrypting a `SecureString`, splitting a `StringList`).

## Typical workflow

1. Open **Parameter Store** and choose **Create parameter**.
2. Enter a path such as `/app/dev/db-host`, pick a type and a value, then **Create parameter**.
3. Copy the code from the **Connect** card into your app.
4. Change the value with **Edit** and restart your app to pick it up.

## Works with

- [AWS KMS](./kms): `SecureString` parameters are encrypted with a key you choose.
- [AWS CloudFormation](./cloudformation): parameters made by a stack link to it; templates can resolve them with <span v-pre>`{{resolve:ssm}}`</span>.
- [Amazon ECS](./ecs): container secrets that read a parameter link to its page.

## Limitations

- Floci returns `SecureString` values in plain text even without `WithDecryption`; AWS doesn't. The console masks them, and the code samples always ask for decryption.
- Floci stores the KMS key of a `SecureString` but ignores its state: a disabled key keeps working.
