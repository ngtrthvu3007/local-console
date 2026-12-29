import type { SESv2Client } from "@aws-sdk/client-sesv2";
import { describe, expect, it, vi } from "vitest";
import { type NewEmail, sendEmail } from "#services/ses/operations/emails.ts";

const ADDRESSES = { from: "app@example.com", to: "me@example.com" };

async function sent(email: NewEmail) {
  const send = vi.fn(async (_command: { input: unknown }) => ({ MessageId: "m-1" }));
  const id = await sendEmail({ send } as unknown as SESv2Client, email);
  return { id, input: send.mock.calls[0][0].input };
}

describe("sendEmail", () => {
  it("sends text and returns the ID the mailbox uses", async () => {
    expect(await sent({ ...ADDRESSES, content: { subject: "Hi", body: "Text" } })).toEqual({
      id: "m-1",
      input: {
        FromEmailAddress: ADDRESSES.from,
        Destination: { ToAddresses: [ADDRESSES.to] },
        ConfigurationSetName: undefined,
        Content: { Simple: { Subject: { Data: "Hi" }, Body: { Text: { Data: "Text" } } } },
      },
    });
  });

  it("sends a template with its data through a configuration set", async () => {
    const data = '{"name":"An"}';
    const { input } = await sent({
      ...ADDRESSES,
      configurationSet: "events",
      content: { template: "welcome", data },
    });

    expect(input).toMatchObject({
      ConfigurationSetName: "events",
      Content: { Template: { TemplateName: "welcome", TemplateData: data } },
    });
  });
});
