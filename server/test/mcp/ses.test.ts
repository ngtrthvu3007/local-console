import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { TEMPLATE_SYNTAX_LIMIT } from "@localconsole/core/ses";
import { APP_DATA_WARNING, MCP_MAX_TEXT_CHARS } from "../../src/mcp/constants.ts";
import { SES_TOOLS } from "../../src/mcp/tools/ses.ts";
import { toolKit } from "./toolKit.ts";

const { tool, namesWith, messagesOf, run } = toolKit(SES_TOOLS);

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

  it("has the 15 tools of the spec", () => {
    expect(SES_TOOLS.tools.map((item) => item.name)).toEqual([
      "ses_read_email",
      "ses_read_identity",
      "ses_read_template",
      "ses_read_configuration_set",
      "ses_send_email",
      "ses_delete_email",
      "ses_create_identity",
      "ses_set_identity_configuration_set",
      "ses_delete_identity",
      "ses_put_template",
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
    ).toMatchObject({ configurationSet: "s", eventDestination: "d", target: TOPIC_ARN });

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
    expect(services.sns.getTopic).toHaveBeenLastCalledWith("mail-events");
  });

  it("takes the default event bus by name", async () => {
    const BUS_ARN = "arn:aws:events:us-east-1:000000000000:event-bus/default";
    const addEventDestination = vi.fn();
    await run(
      "ses_put_event_destination",
      {
        configurationSet: "s",
        eventDestination: "d",
        eventTypes: ["SEND"],
        kind: "eventbus",
        target: "default",
      },
      {
        ses: { listEventDestinations: async () => [], addEventDestination },
        eventbridge: { listBuses: async () => [{ name: "default", arn: BUS_ARN }] },
      },
    );
    expect(addEventDestination.mock.calls[0][0].input.arn).toBe(BUS_ARN);
  });

  describe("editing an event destination", () => {
    const edit = async (current: object, input: object) => {
      const updateEventDestination = vi.fn();
      const result = await run(
        "ses_put_event_destination",
        { configurationSet: "s", eventDestination: "d", ...input },
        {
          ses: {
            listEventDestinations: async () => [{ Name: "d", ...current }],
            updateEventDestination,
          },
          sns: { getTopic: async () => ({ arn: TOPIC_ARN }) },
        },
      );
      return { result, saved: updateEventDestination.mock.calls.map(([change]) => change.input) };
    };
    const topic = {
      Enabled: false,
      MatchingEventTypes: ["SEND", "REJECT"],
      SnsDestination: { TopicArn: "arn:aws:sns:us-east-1:000000000000:old" },
    };
    const cloudWatch = {
      Enabled: true,
      MatchingEventTypes: ["SEND"],
      CloudWatchDestination: { DimensionConfigurations: [{ DimensionName: "app" }] },
    };

    it("keeps what isn't sent", async () => {
      expect((await edit(topic, { eventTypes: ["BOUNCE"] })).saved).toEqual([
        { ...topic, MatchingEventTypes: ["BOUNCE"] },
      ]);
      expect((await edit(topic, { target: "mail-events" })).saved).toEqual([
        { ...topic, SnsDestination: { TopicArn: TOPIC_ARN } },
      ]);
      expect((await edit(cloudWatch, { enabled: false })).saved).toEqual([
        { ...cloudWatch, Enabled: false },
      ]);
    });

    it("takes back the event types it returned, but no new one Floci never sends", async () => {
      const { result, saved } = await edit(topic, { eventTypes: ["SEND", "REJECT"] });
      expect(saved).toHaveLength(1);
      expect(result.structuredContent?.eventDestinations).toEqual([
        {
          eventDestination: "d",
          enabled: false,
          eventTypes: ["SEND", "REJECT"],
          kind: "sns",
          target: topic.SnsDestination.TopicArn,
        },
      ]);

      const refused = await edit(topic, { eventTypes: ["OPEN"] });
      expect(refused.result.content[0].text).toContain("Floci never sends OPEN events");
      expect(refused.saved).toEqual([]);
    });

    it("doesn't replace a CloudWatch target", async () => {
      const { result, saved } = await edit(cloudWatch, { target: "mail-events" });
      expect(result.content[0].text).toContain("only its eventTypes and enabled can change");
      expect(saved).toEqual([]);
    });
  });

  it("warns that an identity still uses a deleted configuration set", async () => {
    const { structuredContent } = await run(
      "ses_delete_configuration_set",
      { configurationSets: ["used", "free"] },
      {
        ses: {
          listIdentities: async () => [{ IdentityName: "a@b.co" }, { IdentityName: "c@d.co" }],
          getIdentityConfigurationSet: async (name: string) => (name === "a@b.co" ? "used" : ""),
          deleteConfigurationSets: async () => ({ count: 2, failures: [] }),
          listConfigurationSets: async () => [],
        },
      },
    );
    expect(structuredContent?.warnings).toEqual([
      expect.stringContaining("a@b.co still uses used, so its emails fail."),
    ]);
  });

  describe("ses_read_template render", () => {
    const render = (content: object, renderTemplate: () => Promise<object>, input = {}) =>
      run(
        "ses_read_template",
        { method: "render", template: "welcome", ...input },
        { ses: { getTemplate: async () => content, renderTemplate } },
      );

    it("fills in the template with the data", async () => {
      const renderTemplate = vi.fn(async () => ({ subject: "Hi An", text: "Hello" }));
      const result = await render({ Subject: "Hi {{name}}" }, renderTemplate, {
        templateData: { name: "An" },
      });

      expect(renderTemplate).toHaveBeenCalledWith("welcome", '{"name":"An"}');
      expect(result.structuredContent).toEqual({
        name: "welcome",
        subject: "Hi An",
        text: { text: "Hello" },
        consoleUrl: "/ses/templates?template=welcome",
      });
    });

    it("says when the template uses syntax Floci doesn't fill in", async () => {
      const result = await render({ Text: "{{user.name}}" }, async () => ({ subject: "Hi" }));

      expect(result.structuredContent).toMatchObject({ limits: [TEMPLATE_SYNTAX_LIMIT] });
    });

    it("adds that limit to Floci's error", async () => {
      const missing = "Attribute 'else' is not present in the rendering data.";
      const refused = async () => {
        throw Object.assign(new Error(missing), { name: "BadRequestException" });
      };

      const errorOf = async (Text: string) => (await render({ Text }, refused)).content;

      expect(await errorOf("{{#if vip}}V{{else}}N{{/if}}")).toEqual([
        { type: "text", text: `BadRequestException: ${missing} ${TEMPLATE_SYNTAX_LIMIT}` },
      ]);
      expect(await errorOf("{{name}}")).toEqual([
        { type: "text", text: `BadRequestException: ${missing}` },
      ]);
    });

    it("takes templateData only for render", () => {
      expect(
        messagesOf("ses_read_template", { method: "get", template: "t", templateData: {} }),
      ).toEqual(["Set method to render to use templateData."]);
    });
  });

  describe("ses_put_template", () => {
    const CURRENT = { Subject: "Hi", Html: "<p>Hi</p>", Text: "Hi" };
    const TOO_LONG = "x".repeat(MCP_MAX_TEXT_CHARS + 1);
    const put = async (current: object | undefined, input: object) => {
      const createTemplate = vi.fn();
      const updateTemplate = vi.fn();
      const getTemplate = async () => {
        if (current) return current;
        throw Object.assign(new Error("Not found"), { $metadata: { httpStatusCode: 404 } });
      };
      const result = await run(
        "ses_put_template",
        { template: "welcome", ...input },
        { ses: { getTemplate, createTemplate, updateTemplate } },
      );
      return { result, created: createTemplate.mock.calls, updated: updateTemplate.mock.calls };
    };

    it("keeps the parts that aren't sent, also one too long to read here", async () => {
      const { result, updated } = await put(CURRENT, { subject: "Hello" });
      expect(updated).toEqual([["welcome", { ...CURRENT, Subject: "Hello" }]]);
      expect(result.structuredContent).toEqual({
        template: "welcome",
        created: false,
        consoleUrl: "/ses/templates?template=welcome",
      });

      const long = { ...CURRENT, Html: TOO_LONG };
      expect((await put(long, { subject: "Hello" })).updated).toEqual([
        ["welcome", { ...long, Subject: "Hello" }],
      ]);
    });

    it("clears a part sent as empty", async () => {
      expect((await put(CURRENT, { html: "" })).updated).toEqual([
        ["welcome", { Subject: "Hi", Text: "Hi" }],
      ]);
    });

    it("creates a template that doesn't exist", async () => {
      const { result, created, updated } = await put(undefined, { subject: "Hi", text: "Hi" });
      expect(created).toEqual([["welcome", { Subject: "Hi", Text: "Hi" }]]);
      expect(updated).toEqual([]);
      expect(result.structuredContent).toMatchObject({ created: true });
    });

    it.each([
      ["a new template without HTML or text", undefined, { subject: "Hi" }, "Enter HTML or text."],
      [
        "clearing the last part",
        { Subject: "Hi", Text: "Hi" },
        { text: "" },
        "Enter HTML or text.",
      ],
      [
        "replacing a part too long to read here",
        { ...CURRENT, Html: TOO_LONG },
        { html: "<p>new</p>" },
        "too large for MCP",
      ],
    ])("refuses %s", async (_case, current, input, message) => {
      const { result, created, updated } = await put(current, input);
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain(message);
      expect([...created, ...updated]).toEqual([]);
    });

    it("refuses a part over the MCP limit", () => {
      expect(messagesOf("ses_put_template", { template: "t", html: TOO_LONG })).toHaveLength(1);
    });

    it("says when the template uses syntax Floci doesn't fill in", async () => {
      const { result } = await put(CURRENT, { text: "{{user.name}}" });
      expect(result.structuredContent).toMatchObject({ limits: [TEMPLATE_SYNTAX_LIMIT] });
    });
  });

  describe("ses_send_email", () => {
    const FROM = "app@example.com";
    const TEXT = { subject: "Hi", body: "Text" };
    const send = async (input: object) => {
      const sendEmail = vi.fn(async (_email: object) => "m-1");
      const result = await run("ses_send_email", { from: FROM, ...input }, { ses: { sendEmail } });
      return { result, sent: sendEmail.mock.calls.map(([email]) => email) };
    };

    it("sends to the simulator address of a scenario and links to the email", async () => {
      const { result, sent } = await send({ scenario: "bounce", ...TEXT });
      const to = "bounce@simulator.amazonses.com";

      expect(sent).toEqual([{ from: FROM, to, configurationSet: undefined, content: TEXT }]);
      expect(result.structuredContent).toEqual({
        id: "m-1",
        to,
        consoleUrl: "/ses/mailbox?email=m-1",
      });
    });

    it("takes template data as an object or as text", async () => {
      const data = '{"name":"An"}';
      for (const templateData of [{ name: "An" }, data]) {
        const { sent } = await send({
          to: "me@example.com",
          template: "welcome",
          templateData,
          configurationSet: "events",
        });
        expect(sent).toEqual([
          {
            from: FROM,
            to: "me@example.com",
            configurationSet: "events",
            content: { template: "welcome", data },
          },
        ]);
      }

      const { sent } = await send({ scenario: "success", template: "welcome" });
      expect(sent).toMatchObject([{ content: { template: "welcome", data: "{}" } }]);
    });

    it("says how to verify the sender", async () => {
      const refused = Object.assign(new Error("Email address is not verified. shop@example.com"), {
        name: "MessageRejected",
      });
      const result = await run(
        "ses_send_email",
        { from: FROM, scenario: "success", ...TEXT },
        { ses: { sendEmail: async () => Promise.reject(refused) } },
      );
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("ses_create_identity");
    });

    const ONE_RECIPIENT = "Send either to or scenario.";
    const ONE_CONTENT = "Send either subject and body, or template.";
    const to = "me@example.com";
    it.each([
      ["no recipient", TEXT, ONE_RECIPIENT],
      ["two recipients", { to, scenario: "bounce", ...TEXT }, ONE_RECIPIENT],
      ["no content", { to }, ONE_CONTENT],
      ["half a text", { to, subject: "Hi" }, ONE_CONTENT],
      ["text with a template", { to, ...TEXT, template: "welcome" }, ONE_CONTENT],
      [
        "data without a template",
        { to, ...TEXT, templateData: {} },
        "templateData needs template.",
      ],
      ["data that is a list", { to, template: "t", templateData: "[]" }, "Must be a JSON object."],
    ])("refuses %s", (_case, input, message) => {
      expect(messagesOf("ses_send_email", { from: FROM, ...input })).toEqual([message]);
    });
  });

  describe("ses_delete_email", () => {
    const mailbox = () => {
      const deleteEmails = vi.fn(async (ids: string[]) => ({ count: ids.length, failures: [] }));
      const ses = { listEmails: async () => [{ Id: "e1" }, { Id: "e2" }], deleteEmails };
      return { ses, deleteEmails };
    };
    const ID_OR_ALL = "Send id, or all: true to delete every email of this region.";

    it.each([
      ["nothing", {}, ID_OR_ALL],
      ["id with all", { id: "e1", all: true }, ID_OR_ALL],
      ["all false", { all: false }, ID_OR_ALL],
      ["a mistyped id", { ids: ["e1"] }, 'Unrecognized key: "ids"'],
    ])("refuses %s instead of emptying the mailbox", (_case, input, message) => {
      expect(messagesOf("ses_delete_email", input)).toContain(message);
    });

    it("deletes one email, or every one with all", async () => {
      const { ses, deleteEmails } = mailbox();

      await run("ses_delete_email", { id: "e2" }, { ses });
      await run("ses_delete_email", { all: true }, { ses });
      expect(deleteEmails.mock.calls).toEqual([[["e2"]], [["e1", "e2"]]]);
    });

    it("says an email isn't there instead of counting it", async () => {
      const { ses, deleteEmails } = mailbox();
      const result = await run("ses_delete_email", { id: "nope" }, { ses });

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toBe("Email nope not found.");
      expect(deleteEmails).not.toHaveBeenCalled();
    });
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
