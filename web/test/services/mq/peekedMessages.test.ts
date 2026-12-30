import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PeekedMessages } from "../../../src/services/mq/components/QueueModals.tsx";

const message = (payload: string) => ({
  payload,
  payloadEncoding: "string",
  routingKey: "jobs",
  exchange: "",
  redelivered: false,
  truncated: false,
  properties: {},
});
const render = (...payloads: string[]) =>
  renderToStaticMarkup(createElement(PeekedMessages, { messages: payloads.map(message) }));
const countOf = (html: string, text: string) => html.split(text).length - 1;

describe("PeekedMessages", () => {
  it("opens the message when there is only one", () => {
    expect(countOf(render('{"id":1}'), 'aria-expanded="true"')).toBe(1);
  });

  it("closes several messages and shows how each payload starts", () => {
    const html = render("first job", "second job");

    expect(countOf(html, 'aria-expanded="false"')).toBe(2);
    expect(html).toContain("exchange (AMQP default) · first job");
    expect(html).toContain("exchange (AMQP default) · second job");
  });
});
