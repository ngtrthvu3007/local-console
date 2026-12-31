---
title: "Amazon Cognito"
description: "Local Amazon Cognito console for Floci. Create user pools in Floci, add users and app clients, and test sign-in, Lambda triggers and federated sign-in against your app, all without a real AWS account."
---

# ![](/icons/services/cognito.svg) Amazon Cognito

Create user pools in Floci, add users and app clients, and test sign-in, Lambda triggers and federated sign-in against your app, all without a real AWS account.

![Users of a Cognito user pool](/images/cognito.png)

## Features

### User pools

- List user pools with their pool ID and creation date; find by name.
- **Create user pool** with a name, sign-in with username or email (can't be changed later), auto-verified email and optional custom attributes.
- Custom attributes: enter `role` to get `custom:role`. Names are 1 to 20 characters with no spaces. They are created as mutable String, and can't be renamed or removed later. Set their values on a user, and the ID token carries them as claims.
- **Pool ID** (optional): choose the ID, such as `ap-southeast-1_orders`, so your app's config still works when you create the pool again after a data reset. Use the region the pool is in, `_`, then letters and numbers. Set your app's AWS region to the same one, or calls signed with AWS credentials, such as `AdminGetUser`, won't find the pool.
- **Use client names as client IDs** (optional): an app client named `web` gets the client ID `web`.
- Delete one or more pools, with their users, groups, app clients and domains.
- **Test sign-in**: choose an app client, enter a username and password, set a new password when Cognito asks for one, and see the decoded ID and access tokens (expiry, `cognito:groups`, header and payload) with copy buttons for each token and the refresh token.
- **Stack: X** link when the pool was created by CloudFormation.

### Users

- **Users** tab: list users with email, status and enabled state; find by username or email and filter by status.
- **Create user** with username (or email for email sign-in pools), email, verified flag, phone number, temporary password and other attributes of the pool, such as `given_name` or `custom:role`; send the invitation by email and/or SMS.
- **Confirm**, **Enable**, **Disable** and **Delete** one or more users.
- User page: username, `sub`, status, dates, email (with a **View emails** link to the SES mailbox), phone number (with a **View SMS** link) and an **Email verified** toggle.
- **Set password** (permanent or temporary), **Confirm sign-up**, **Reset password**, **Enable** / **Disable**, **Sign out everywhere** and **Delete**.
- Attributes: add, edit and delete user attributes (required ones can't be deleted, and `sub` and `identities` can't be changed); federated identities are listed one per line.
- Groups: see the user's groups, **Add to group** and **Remove**.

### Groups

- **Groups** tab: list groups with description and precedence; find by name or description.
- **Create group** with a name, optional description and precedence; delete groups.
- Group page: details and members; **Add users** and **Remove** users.

### App clients

- **App clients** tab: list clients with client ID and whether they have a secret; find by name or client ID; delete clients.
- **Create app client** and **Edit**: name, client secret (none or generated, set at creation), auth flows, callback URLs, sign-out URLs, OAuth flows (authorization code, implicit), OAuth scopes and identity providers.
- Client page: client ID, client secret (show, hide, copy), auth flows and OAuth settings.
- **Open hosted UI**: choose an identity provider (or the Cognito form) and a callback URL, and open the sign-in page; it redirects to your callback with `?code=`. The pool needs a domain first, and the client needs a callback URL and the authorization code flow.
- **Connect** card with Node.js and Python code that signs a user in with this client.

### Identity providers

- **Identity providers** tab: create and delete the pool's domain; Floci serves the hosted UI on its own URL whether or not the pool has a domain.
- **Create identity provider** and edit: OIDC (name, client ID and secret, scopes, issuer, authorize, token, userinfo and JWKS URLs) or Google (client ID and secret, scopes, with the redirect URI to register).
- Attribute mapping from IdP claims to user pool attributes.

### Triggers

- **Triggers** tab: see the Lambda function of each trigger (pre sign-up, post confirmation, pre / post authentication, pre token generation, custom message, custom auth challenge triggers, user migration).
- **Edit** to choose or remove the function for each trigger. Custom email and SMS senders are shown but not editable.

### Details

- **Details** tab: pool ID, ARN, sign-in attributes, auto-verified attributes, password policy and MFA setting.
- **Custom attributes** table with name, type and mutable; **Add** adds new ones to the pool.
- Endpoints: issuer, plus the JWKS and OpenID configuration URLs from your machine and from a container in the compose network.
- Email: send with the Cognito default sender or from an SES email identity, with a from and reply-to address.

## Typical workflow

1. Open **User pools** and choose **Create user pool**.
2. On the **App clients** tab, choose **Create app client**. Keep the default auth flows (they include `ALLOW_USER_PASSWORD_AUTH`) and create it.
3. On the **Users** tab, choose **Create user** and give it a username, an email and a temporary password.
4. Choose **Test sign-in** and pick the app client. Sign in with the temporary password, set a new one when asked, and check the decoded tokens.
5. Copy the code from the app client's **Connect** card. Then point your app's token checks at the issuer and JWKS URL on the **Details** tab.

## Works with

- [AWS Lambda](./lambda.md): user pool triggers; a function's Triggers tab lists the pools that use it.
- [Amazon SES](./ses.md): invitation and verification emails, sent from an SES identity and readable in the SES mailbox.
- [Amazon SNS](./sns.md): invitation SMS shows in the SNS SMS view.
- [Amazon API Gateway](./apigateway.md): Cognito user pool authorizers.
- [AWS AppSync](./appsync.md): run GraphQL queries as a Cognito user.
- [AWS CloudFormation](./cloudformation.md): pools created by a stack link to it.

## MCP tools

<!--@include: ../guide/mcp.md#cognito-->

Not on by default: add `cognito` to `services`, or use `services=all`. See the [MCP guide](../guide/mcp.md).

## Limitations

- A fixed pool ID and client names as client IDs are Floci features that don't exist on AWS. Set them when you create the pool; they can't be added later, and Floci doesn't show which pools use them.
- With client names as client IDs, give each client its own name across all pools. Floci replaces a client when another pool with this option creates one with the same name. In the same pool, the console refuses it.
- Floci doesn't send real email or SMS. Invitations and codes land in the SES mailbox and the SNS SMS view instead. Use an E.164 phone number, such as `+15555550100`.
- Floci creates a user without an attribute that the pool requires. AWS refuses it.
- **Reset password** moves the user to `RESET_REQUIRED`, but Floci before 2.7.0 doesn't email a code at this step. Use forgot password instead, and the code arrives in the SES mailbox.
- Floci 2.6.0 doesn't call the pre sign-up trigger for a user's first federated sign-in.
- Tokens carry the issuer on your machine's Floci URL, even when your app reaches Floci at another address. Verify `iss` against the issuer shown on the **Details** tab, and fetch keys from the JWKS URL your app can reach.
- The browser blocks sign-in calls from a web app to Floci until you allow the app's origin on Floci. See [My web app can't sign in to Cognito](../guide/troubleshooting.md#my-web-app-can-t-sign-in-to-cognito-cors-error).
- Floci calls an OIDC provider's token and userinfo URLs from inside its container. For an IdP on your machine, use `http://host.docker.internal:<port>`. The authorize URL opens in your browser, so `localhost` works there.
- Deleting an identity provider leaves its name in app clients. Remove it on each client's **Edit** page.
- Deleting a Lambda function leaves it set as a pool trigger, so sign-up and sign-in on that pool fail (Floci skips a failing post confirmation or custom message trigger). Lambda's delete dialog warns you about pools that use the function.
