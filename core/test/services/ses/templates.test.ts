import type { SESv2Client } from "@aws-sdk/client-sesv2";
import { describe, expect, it } from "vitest";
import { renderTemplate } from "#services/ses/operations/templates.ts";
import { templateFormValues, toTemplateContent } from "#services/ses/templateContent.ts";
import { usesUnsupportedSyntax } from "#services/ses/templateSyntax.ts";

const mimeOf = (...lines: string[]) => ["Subject: Hi", "MIME-Version: 1.0", ...lines].join("\r\n");
const TEXT_PART = [
  "Content-Type: text/plain; charset=UTF-8",
  "Content-Transfer-Encoding: quoted-printable",
  "",
  "Hi V=C5=A9",
];
const HTML_PART = ["Content-Type: text/html; charset=UTF-8", "", "<p>Hi</p>"];

const render = (RenderedTemplate: string) => {
  const send = async () => ({ RenderedTemplate });
  return renderTemplate({ send } as unknown as SESv2Client, "welcome", "{}");
};

describe("renderTemplate", () => {
  it("reads the subject and both parts, with accents", async () => {
    const rendered = await render(
      mimeOf(
        'Content-Type: multipart/alternative; boundary="b1"',
        "",
        "--b1",
        ...TEXT_PART,
        "--b1",
        ...HTML_PART,
        "--b1--",
      ),
    );

    expect(rendered.subject).toBe("Hi");
    expect(rendered.text?.trim()).toBe("Hi Vũ");
    expect(rendered.html?.trim()).toBe("<p>Hi</p>");
  });

  it("leaves out the part a template doesn't have", async () => {
    expect((await render(mimeOf(...TEXT_PART))).html).toBeUndefined();
    expect((await render(mimeOf(...HTML_PART))).text).toBeUndefined();
  });
});

describe("template content", () => {
  const CURRENT = { name: "welcome", subject: "Hi", html: "<p>Hi</p>", text: "Hi" };

  it("leaves out an empty part, and reads a missing one as empty", () => {
    const content = { Subject: "Hi", Text: "Hi" };

    expect(toTemplateContent({ ...CURRENT, html: "" })).toEqual(content);
    expect(templateFormValues("welcome", content)).toEqual({ ...CURRENT, html: "" });
  });
});

describe("usesUnsupportedSyntax", () => {
  it.each(["{{name}}", "{{ name }}", "{{{name}}}", "{{user-name}}", "{ {a.b} }", ""])(
    "is false for %j",
    (Text) => expect(usesUnsupportedSyntax({ Text })).toBe(false),
  );

  it.each([
    "{{#if vip}}V{{/if}}",
    "{{user.name}}",
    "{{#each items}}{{this}}{{/each}}",
    "{{! note }}",
    "{{> footer}}",
    "{{upper name}}",
  ])("is true for %j", (Text) => expect(usesUnsupportedSyntax({ Text })).toBe(true));

  it("checks the subject and the HTML too", () => {
    expect(usesUnsupportedSyntax({ Subject: "{{a.b}}" })).toBe(true);
    expect(usesUnsupportedSyntax({ Html: "{{a.b}}" })).toBe(true);
  });
});
