import {
  AddCustomAttributesCommand,
  AdminConfirmSignUpCommand,
  AdminGetUserCommand,
  CognitoIdentityProviderClient,
  CreateUserPoolDomainCommand,
  DescribeUserPoolCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { describe, expect, it, vi } from "vitest";
import { DOMAIN_EXISTS_ERROR } from "#services/cognito/constants.ts";
import { addCustomAttributes, createDomain } from "#services/cognito/operations/pools.ts";
import { runUserAction } from "#services/cognito/operations/users.ts";

function clientWith(reply: Record<string, unknown>) {
  const client = new CognitoIdentityProviderClient({ region: "us-east-1" });
  const send = vi.spyOn(client, "send").mockImplementation(async () => reply as never);
  return { client, sent: () => send.mock.calls.map(([command]) => command.constructor) };
}

describe("runUserAction confirm", () => {
  it("fails users that aren't unconfirmed", async () => {
    const { client, sent } = clientWith({ UserStatus: "FORCE_CHANGE_PASSWORD" });
    const result = await runUserAction(client, "p1", { action: "confirm", usernames: ["a"] });
    expect(JSON.stringify(result.failures)).toContain("User a isn't waiting for confirmation.");
    expect(sent()).not.toContain(AdminConfirmSignUpCommand);
  });

  it("confirms unconfirmed users", async () => {
    const { client, sent } = clientWith({ UserStatus: "UNCONFIRMED" });
    await runUserAction(client, "p1", { action: "confirm", usernames: ["a"] });
    expect(sent()).toEqual([AdminGetUserCommand, AdminConfirmSignUpCommand]);
  });
});

describe("createDomain", () => {
  it("refuses a pool that already has a domain", async () => {
    const { client, sent } = clientWith({ UserPool: { Domain: "d" } });
    await expect(createDomain(client, "p1", "new")).rejects.toThrow(DOMAIN_EXISTS_ERROR);
    expect(sent()).toEqual([DescribeUserPoolCommand]);
    expect(sent()).not.toContain(CreateUserPoolDomainCommand);
  });
});

describe("addCustomAttributes", () => {
  const reply = { UserPool: { SchemaAttributes: [{ Name: "custom:role" }] } };

  it("sends nothing when a name is taken", async () => {
    const { client, sent } = clientWith(reply);
    await expect(addCustomAttributes(client, "p1", ["tenant", "role"])).rejects.toThrow(
      "custom:role",
    );
    expect(sent()).toEqual([DescribeUserPoolCommand]);
  });

  it("adds all names in one call", async () => {
    const { client, sent } = clientWith(reply);
    await addCustomAttributes(client, "p1", ["tenant", "team"]);
    expect(sent()).toEqual([DescribeUserPoolCommand, AddCustomAttributesCommand]);
  });
});
