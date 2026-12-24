import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  commandHighlight,
  connectionStringHighlight,
} from "../../src/shared/components/code/commandHighlight.ts";

const render = (code: string) => renderToStaticMarkup(commandHighlight(code));
const command = (name: string) => `<span class="ace_support ace_function">${name}</span>`;
const flag = (name: string) => `<span class="ace_constant ace_language">${name}</span>`;
const string = (text: string) => `<span class="ace_string">${text}</span>`;
const variable = (name: string) => `<span class="ace_variable">${name}</span>`;

describe("commandHighlight", () => {
  it("colors the command and its flags, not a hyphen inside an argument", () => {
    const html = render("claude mcp add --transport http local-console http://localhost:3000/mcp");

    expect(html).toContain(command("claude"));
    expect(html).toContain(flag("--transport"));
    expect(html).toContain(string("http://localhost:3000/mcp"));
    expect(html).toContain(" local-console ");
  });

  it("colors every line of an environment block", () => {
    const html = render("AWS_ACCESS_KEY_ID=test\nAWS_REGION=us-east-1");

    expect(html).toContain(variable("AWS_ACCESS_KEY_ID"));
    expect(html).toContain(string("test"));
    expect(html).toContain(variable("AWS_REGION"));
    expect(html).toContain(string("us-east-1"));
  });

  it("finds the command after variables on an earlier line", () => {
    const html = render(
      "AWS_ACCESS_KEY_ID=test \\\nAWS_ENDPOINT_URL=http://floci:4566 terraform init",
    );

    expect(html).toContain(variable("AWS_ENDPOINT_URL"));
    expect(html).toContain(command("terraform"));
    expect(html).not.toContain(command("init"));
  });

  it("keeps arguments on the next line as arguments", () => {
    const html = render("curl -X PUT \\\n  -T 'report.pdf' \\\n  'http://localhost:4566/b/k'");

    expect(html).toContain(command("curl"));
    expect(html).toContain(flag("-T"));
    expect(html).toContain(string("&#x27;report.pdf&#x27;"));
  });

  it("keeps the text unchanged", () => {
    const code = `docker run --network "$(docker inspect -f '{{.Id}}' floci)" it's`;

    expect(render(code).replace(/<[^>]+>/g, "")).toBe(
      renderToStaticMarkup(code).replace(/<[^>]+>/g, ""),
    );
  });
});

describe("connectionStringHighlight", () => {
  it("colors the scheme, the password placeholder and the options", () => {
    const html = renderToStaticMarkup(
      connectionStringHighlight("mongodb://admin:<password>@db:27017/?retryWrites=false"),
    );

    expect(html).toContain('<span class="ace_keyword">mongodb://</span>');
    expect(html).toContain(flag("&lt;password&gt;"));
    expect(html).toContain(variable("retryWrites"));
    expect(html).toContain(string("false"));
  });
});
