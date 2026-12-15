---
title: "Amazon Cognito"
description: "Local Amazon Cognito console for Floci. Create user pools in Floci, add users and app clients, and test sign-in, Lambda triggers and federated sign-in against your app, all without a real AWS account."
---

# ![](/icons/services/cognito.svg) Amazon Cognito

Create user pools in Floci, add users and app clients, and test sign-in, Lambda triggers and federated sign-in against your app, all without a real AWS account.

## Features

### User pools

- List user pools with their pool ID and creation date; find by name.
- **Create user pool** with a name, sign-in with username or email (can't be changed later) and auto-verified email.
- Delete one or more pools, with their users, groups, app clients and domains.
- **Test sign-in**: choose an app client, enter a username and password, set a new password when Cognito asks for one, and see the decoded ID and access tokens (expiry, `cognito:groups`, header and payload) with copy buttons for each token and the refresh token.
- **Stack: X** link when the pool was created by CloudFormation.

### Users

- **Users** tab: list users with email, status and enabled state; find by username or email and filter by status.
- **Create user** with username (or email for email sign-in pools), email, verified flag, phone number and temporary password; send the invitation by email and/or SMS.
- **Confirm**, **Enable**, **Disable** and **Delete** one or more users.
- User page: username, `sub`, status, dates, email (with a **View emails** link to the SES mailbox), phone number (with a **View SMS** link) and an **Email verified** toggle.
- **Set password** (permanent or temporary), **Confirm sign-up**, **Reset password**, **Enable** / **Disable**, **Sign out everywhere** and **Delete**.
- Attributes: add, edit and delete user attributes (required ones and `sub` / `identities` are protected); federated identities are listed one per line.
- Groups: see the user's groups, **Add to group** and **Remove**.

### Groups

- **Groups** tab: list groups with description and precedence; find by name or description.
- **Create group** with a name, optional description and precedence; delete groups.
- Group page: details and members; **Add users** and **Remove** users.

### App clients

- **App clients** tab: list clients with client ID and whether they have a secret; find by name or client ID; delete clients.
- **Create app client** and **Edit**: name, client secret (none or generated, set at creation), auth flows, callback URLs, sign-out URLs, OAuth flows (authorization code, implicit), OAuth scopes and identity providers.
- Client page: client ID, client secret (show, hide, copy), auth flows and OAuth settings.
- **Open hosted UI**: choose an identity provider (or the Cognito form) and a callback URL, and open the sign-in page; it redirects to your callback with `?code=`.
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
- Endpoints: issuer, plus the JWKS and OpenID configuration URLs from your machine and from a container in the compose network.
- Email: send with the Cognito default sender or from an SES email identity, with a from and reply-to address.

## Typical workflow

1. Open **User pools** and choose **Create user pool**.
2. On the **App clients** tab, choose **Create app client**. Keep the default auth flows (they include `ALLOW_USER_PASSWORD_AUTH`) and create it.
3. On the **Users** tab, choose **Create user** and give it an email and a temporary password.
4. Choose **Test sign-in** and pick the app client. Sign in with the temporary password, set a new one when asked, and check the decoded tokens.
5. Copy the code from the app client's **Connect** card. Then point your app's token checks at the issuer and JWKS URL on the **Details** tab.

## Works with

- [AWS Lambda](./lambda): user pool triggers; a function's Triggers tab lists the pools that use it.
- [Amazon SES](./ses): invitation and verification emails, sent from an SES identity and readable in the SES mailbox.
- [Amazon SNS](./sns): invitation SMS shows in the SNS SMS view.
- [Amazon API Gateway](./apigateway): Cognito user pool authorizers.
- [AWS AppSync](./appsync): run GraphQL queries as a Cognito user.
- [AWS CloudFormation](./cloudformation): pools created by a stack link to it.

## MCP tools

| Tool                               | Read only | What it does                                                                                                                     |
| ---------------------------------- | :-------: | -------------------------------------------------------------------------------------------------------------------------------- |
| `cognito_read_user_pool`           |    ✅     | List user pools, or get one with its sign-in setting, issuer, JWKS URL, password policy, MFA, email, domain and Lambda triggers. |
| `cognito_read_user`                |    ✅     | List users of a pool (filter by username, email or status), or get one with its attributes and groups.                           |
| `cognito_read_group`               |    ✅     | List groups of a pool, or get one with its members.                                                                              |
| `cognito_read_client`              |    ✅     | List app clients of a pool, or get one with its secret, sign-in flows, URLs, OAuth flows and scopes.                             |
| `cognito_read_identity_provider`   |    ✅     | List identity providers of a pool, or get one with its client ID, secret, URLs, scopes and attribute mapping.                    |
| `cognito_create_user_pool`         |           | Create a user pool. Send only `name` for the usual pool, or `signInWith: email`.                                                 |
| `cognito_update_user_pool`         |           | Change Lambda triggers, the email sender or the hosted UI domain: what you leave out stays as it is.                             |
| `cognito_delete_user_pool`         |           | Delete user pools together with their users, groups and app clients.                                                             |
| `cognito_create_user`              |           | Create a user with a temporary password or an invitation by email or SMS.                                                        |
| `cognito_update_user`              |           | Change a user's attributes, password, confirmation or enabled state in one call.                                                 |
| `cognito_reset_user_password`      |           | Reset a user's password: the old one stops working.                                                                              |
| `cognito_sign_out_user`            |           | Sign a user out everywhere.                                                                                                      |
| `cognito_delete_user`              |           | Delete users from a pool.                                                                                                        |
| `cognito_create_group`             |           | Create a group with an optional precedence.                                                                                      |
| `cognito_delete_group`             |           | Delete groups. Their members stay in the pool.                                                                                   |
| `cognito_add_group_member`         |           | Add users to a group.                                                                                                            |
| `cognito_remove_group_member`      |           | Remove users from a group. The users stay in the pool.                                                                           |
| `cognito_create_client`            |           | Create an app client. Send only `name` for the usual public client.                                                              |
| `cognito_update_client`            |           | Change an app client: fields you leave out keep their value.                                                                     |
| `cognito_delete_client`            |           | Delete app clients.                                                                                                              |
| `cognito_put_identity_provider`    |           | Create a Google or OIDC provider, or edit it: fields you leave out keep their value, but `mapping` replaces the whole set.       |
| `cognito_delete_identity_provider` |           | Delete identity providers.                                                                                                       |
| `cognito_sign_in_user`             |           | Sign a user in with a password and get the tokens, with the claims decoded. Answers a new-password challenge in a second call.   |

See the [MCP guide](../guide/mcp).

## Limitations

- Floci doesn't send real email or SMS. Invitations and codes land in the SES mailbox and the SNS SMS view instead. Use an E.164 phone number, such as `+15555550100`.
- **Reset password** moves the user to `RESET_REQUIRED`, but Floci 2.6.0 doesn't email a code at this step. Use forgot password instead, and the code arrives in the SES mailbox.
- Floci 2.6.0 doesn't call the pre sign-up trigger for a user's first federated sign-in.
- Tokens carry the issuer on your machine's Floci URL, even when your app reaches Floci at `floci:4566`. Verify `iss` against the issuer shown on the **Details** tab, and fetch keys from the JWKS URL your app can reach.
- Floci calls an OIDC provider's token and userinfo URLs from inside its container. For an IdP on your machine, use `http://host.docker.internal:<port>`. The authorize URL opens in your browser, so `localhost` works there.
- Deleting an identity provider leaves its name in app clients. Remove it on each client's **Edit** page.
- Deleting a Lambda function leaves it set as a pool trigger, so sign-up and sign-in on that pool fail (Floci skips a failing post confirmation or custom message trigger). Lambda's delete dialog warns you about pools that use the function.
