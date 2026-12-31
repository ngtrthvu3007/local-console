---
title: "AWS KMS"
description: "Local AWS KMS console for Floci. Create keys and aliases in Floci and try encryption, signing and MACs on them. You can then pick them as the encryption key for other services' resources."
---

# ![](/icons/services/kms.svg) AWS KMS

Create keys and aliases in Floci and try encryption, signing and MACs on them. You can then pick them as the encryption key for other services' resources.

![Encrypting text with a KMS key on the Try it tab](/images/kms.png)

## Features

### Keys

- **Customer managed keys**: list with alias, key ID, status, key type and key usage; find by alias or ID, filter by status.
- **AWS managed keys**: the default keys of AWS services in Floci, read only.
- **Create key**: symmetric (encrypt and decrypt), asymmetric (sign and verify, or encrypt and decrypt) or HMAC, with a key spec (RSA, ECC or HMAC sizes), an optional alias and description.
- **Enable**, **Disable**, **Schedule deletion** with a waiting period of 7–30 days, and **Cancel deletion**, from the list or the key page.
- Pending-deletion keys show their deletion date.

### Key page

- **Details** tab: key ID, ARN, status, key type, key usage, algorithms, origin, creation date and description; **Edit description**.
- **Connect** card with Node.js and Python code for the key's usage: encrypt / decrypt, sign / verify, or generate / verify a MAC.
- **Aliases** tab: create and delete aliases. Creating an alias that belongs to another key asks before pointing it to this key.
- **Key policy** tab: view the key policy.
- **Try it** tab: run operations against the key; nothing is saved.
  - Symmetric keys: encrypt and decrypt with an optional encryption context, and generate a data key.
  - Asymmetric encryption keys: encrypt and decrypt with a chosen algorithm.
  - **Decrypt this** copies the ciphertext (and the encryption context) into **Decrypt**.
  - Signing keys: sign and verify a message with a chosen algorithm, and view the public key (PEM).
  - HMAC keys: generate and verify a MAC.
- **Stack: X** link when the key was created by CloudFormation.

### Keys in other services

- Choose a key when you create a secret, SecureString parameter, bucket, upload, queue, topic, table, database or Lambda environment, or type a key ARN by hand.
- Resource pages link to the key they use and mark it "(not found)" when the key no longer exists.

## Typical workflow

1. Open **Customer managed keys** and choose **Create key**.
2. Keep **Symmetric**, enter an alias such as `alias/orders` and choose **Create key**.
3. On the key page, open **Try it**, type some text under **Encrypt** and choose **Encrypt**. Then choose **Decrypt this** and **Decrypt** to get your text back.
4. Copy the code from the **Connect** card on the **Details** tab, or choose the key when you create a secret, queue or table.

## Works with

- [AWS Secrets Manager](./secretsmanager.md): encrypt secrets with a key.
- [AWS Systems Manager Parameter Store](./ssm.md): encrypt SecureString parameters.
- [Amazon S3](./s3.md): bucket default encryption and per-upload keys.
- [Amazon SQS](./sqs.md): queue encryption.
- [Amazon SNS](./sns.md): topic encryption.
- [Amazon DynamoDB](./dynamodb.md): table encryption.
- [Amazon RDS](./rds.md): database encryption.
- [AWS Lambda](./lambda.md): encrypt environment variables.
- [AWS CloudFormation](./cloudformation.md): keys created by a stack link to it.

## MCP tools

<!--@include: ../guide/mcp.md#kms-->

Not on by default: add `kms` to `services`, or use `services=all`. See the [MCP guide](../guide/mcp.md).

## Limitations

- Other services store the key ID but don't check the key state after you pick it. A disabled or pending-deletion key keeps working for existing secrets, parameters, buckets, queues, topics, tables, functions and databases. Only creating a secret or database with it fails. The disable and delete dialogs remind you of this.
- Floci doesn't enforce key policies, so the **Key policy** tab is read only.
- **Cancel deletion** leaves the key Disabled, like AWS. Floci before 2.8.0 enables it again.
- Floci 2.6.0 reports `Enabled: true` for a key pending deletion, so check `KeyState` instead.
- Floci accepts a deletion window of 6 or 31 days, but the console blocks it.
