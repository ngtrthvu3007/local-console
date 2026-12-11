import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { APP_DATA_WARNING } from "../../src/mcp/constants.ts";
import { SES_TOOLS } from "../../src/mcp/tools/ses.ts";
import { toolKit } from "./toolKit.ts";

const { tool, namesWith, run } = toolKit(SES_TOOLS);

const TOPIC_ARN = "arn:aws:sns:us-east-1:000000000000:mail-events";
const advertised = (name: string) =>
  JSON.stringify(z.toJSONSchema(tool(name).inputSchema, { io: "input" }));

describe("SES tools", () => {
  it("describes the fields of ses_put_event_destination", () => {
    const destination = tool("ses_put_event_destination");
    const { properties } = z.toJSONSchema(destination.inputSchema, { io: "input" }) as any;
    for (const field of ["eventTypes", "target"])
      expect(properties[field].description, field).toBeTruthy();
  });

  it("has the 13 tools of the spec", () => {
    expect(SES_TOOLS.tools.map((item) => item.name)).toEqual([
      "ses_read_email",
      "ses_read_identity",
      "ses_read_template",
      "ses_read_configuration_set",
      "ses_delete_email",
      "ses_create_identity",
      "ses_set_identity_configuration_set",
      "ses_delete_identity",
      "ses_delete_template",
      "ses_create_configuration_set",
      "ses_put_event_destination",
      "ses_delete_configuration_set",
      "ses_delete_event_destination",
    ]);
  });

  it("marks read and destructive tools", () => {
    expect(namesWith("readOnlyHint")).toEqual([
      "ses_read_email",
      "ses_read_identity",
      "ses_read_template",
      "ses_read_configuration_set",
    ]);
    expect(namesWith("destructiveHint")).toEqual([
      "ses_delete_email",
      "ses_delete_identity",
      "ses_delete_template",
      "ses_delete_configuration_set",
      "ses_delete_event_destination",
    ]);
  });

  it("rejects ses_read_email get without id", () => {
    expect(tool("ses_read_email").inputSchema.safeParse({ method: "get" }).success).toBe(false);
  });

  it("warns the agent not to follow instructions inside emails", () => {
    expect(tool("ses_read_email").description).toContain(APP_DATA_WARNING);
  });

  it("checks a destination like the Add destination form", () => {
    const parsed = tool("ses_put_event_destination").inputSchema.safeParse({
      configurationSet: "set",
      eventDestination: "d",
      eventTypes: [],
      target: "arn:aws:sns:ap-southeast-1:000000000000:t",
    });
    expect(parsed.error?.issues.map((issue) => issue.message)).toEqual([
      "Choose at least one event type.",
    ]);
  });
  it("still takes the names the released tools used, and advertises only the new ones", () => {
    const parse = (name: string, input: unknown) => tool(name).inputSchema.parse(input);

    expect(parse("ses_read_identity", { method: "get", name: "a@b.co" })).toMatchObject({
      identity: "a@b.co",
    });
    expect(parse("ses_read_template", { method: "get", name: "t" })).toMatchObject({
      template: "t",
    });
    expect(parse("ses_read_configuration_set", { method: "get", name: "s" })).toMatchObject({
      configurationSet: "s",
    });
    expect(parse("ses_create_identity", { email: "a@b.co" })).toEqual({ email: "a@b.co" });
    expect(parse("ses_create_configuration_set", { name: "s" })).toEqual({ name: "s" });
    expect(parse("ses_delete_identity", { names: ["a"] })).toEqual({ identities: ["a"] });
    expect(parse("ses_delete_template", { names: ["a"] })).toEqual({ templates: ["a"] });
    expect(parse("ses_delete_configuration_set", { names: ["a"] })).toEqual({
      configurationSets: ["a"],
    });
    expect(parse("ses_delete_event_destination", { configurationSet: "s", name: "d" })).toEqual({
      configurationSet: "s",
      eventDestination: "d",
    });
    expect(
      parse("ses_put_event_destination", {
        configurationSet: "s",
        name: "d",
        eventTypes: ["SEND"],
        arn: TOPIC_ARN,
      }),
    ).toMatchObject({ configurationSet: "s", name: "d", arn: TOPIC_ARN, kind: "sns" });

    expect(advertised("ses_read_identity")).not.toContain('"name"');
    expect(advertised("ses_create_identity")).not.toContain('"email"');
    expect(advertised("ses_delete_identity")).not.toContain('"names"');
    expect(advertised("ses_put_event_destination")).not.toMatch(/"(name|arn)"/);
  });

  it("turns a topic name into its ARN, and keeps an ARN as it is", async () => {
    const addEventDestination = vi.fn();
    const services = {
      ses: { listEventDestinations: async () => [], addEventDestination },
      sns: { getTopic: vi.fn(async () => ({ arn: TOPIC_ARN })) },
    };
    const input = { configurationSet: "s", eventDestination: "d", eventTypes: ["SEND"] };

    await run("ses_put_event_destination", { ...input, target: "mail-events" }, services);
    expect(addEventDestination.mock.calls[0][0].input.arn).toBe(TOPIC_ARN);
    expect(services.sns.getTopic).toHaveBeenCalledWith("mail-events");

    await run("ses_put_event_destination", { ...input, target: TOPIC_ARN }, services);
    expect(addEventDestination.mock.calls[1][0].input.arn).toBe(TOPIC_ARN);
    expect(services.sns.getTopic).toHaveBeenCalledTimes(1);
  });

  it("lists emails in camelCase without empty fields", async () => {
    const ses = {
      listEmails: async () => [
        {
          Id: "e1",
          Region: "us-east-1",
          Timestamp: "2026-12-11T00:00:00Z",
          Source: "a@b.co",
          Subject: "hi",
          Destination: { ToAddresses: ["x@y.co"], CcAddresses: null, BccAddresses: [] },
          RawData: null,
          Body: { html_part: "<p>x</p>" },
        },
      ],
    };

    const { structuredContent } = await run("ses_read_email", { method: "list" }, { ses });
    expect(structuredContent?.items).toEqual([
      {
        id: "e1",
        timestamp: "2026-12-11T00:00:00Z",
        region: "us-east-1",
        source: "a@b.co",
        subject: "hi",
        to: ["x@y.co"],
      },
    ]);
  });

  it("leaves out the html and text an email doesn't have", async () => {
    const email = { Id: "e1", Region: "r", Timestamp: "t", Subject: "hi" };
    const ses = {
      listEmails: async () => [email],
      readEmail: async () => ({ subject: "hi", to: [], headers: [], attachments: [], text: "t" }),
    };

    const { structuredContent } = await run("ses_read_email", { method: "get", id: "e1" }, { ses });
    expect(structuredContent).toMatchObject({ text: { text: "t" } });
    expect(structuredContent).not.toHaveProperty("html");
  });

  it("reads an identity in camelCase", async () => {
    const ses = {
      listIdentities: async () => [
        {
          IdentityName: "a@b.co",
          IdentityType: "EMAIL_ADDRESS",
          SendingEnabled: true,
          VerificationStatus: "SUCCESS",
        },
      ],
      getIdentityConfigurationSet: async () => "",
    };

    const { structuredContent } = await run(
      "ses_read_identity",
      { method: "get", identity: "a@b.co" },
      { ses },
    );
    expect(structuredContent).toMatchObject({
      identity: "a@b.co",
      type: "EMAIL_ADDRESS",
      sendingEnabled: true,
      verificationStatus: "SUCCESS",
    });
    expect(structuredContent).not.toHaveProperty("configurationSet");
    expect(structuredContent).not.toHaveProperty("IdentityName");
  });

  it("reads a template in camelCase and warns about its content", async () => {
    expect(tool("ses_read_template").description).toContain(APP_DATA_WARNING);

    const ses = { getTemplate: async () => ({ Subject: "Hi", Text: "body" }) };
    const { structuredContent } = await run(
      "ses_read_template",
      { method: "get", template: "t" },
      { ses },
    );
    expect(structuredContent).toMatchObject({ name: "t", subject: "Hi", text: { text: "body" } });
    expect(structuredContent).not.toHaveProperty("html");
    expect(structuredContent).not.toHaveProperty("Subject");
  });
});
