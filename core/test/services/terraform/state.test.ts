import { assert, describe, expect, it } from "vitest";
import { NOT_A_STATE_MESSAGE, parseState } from "#services/terraform/index.ts";
import { ENCRYPTED_FIXTURE, fixture, STATE_FIXTURE } from "./fixture.ts";

describe("parseState", () => {
  it("reads the Terraform fixture", () => {
    const state = parseState(fixture(STATE_FIXTURE));
    assert(!state.encrypted);

    const managed = state.resources.filter((row) => row.mode === "managed");
    expect(new Set(managed.map((row) => row.address.replace(/\[.*\]$/, ""))).size).toBe(4);
    expect(state.resources.filter((row) => row.mode === "data")).toHaveLength(1);
    expect(state.outputs).toEqual([
      { name: "account", sensitive: false },
      { name: "password", sensitive: true },
    ]);
    expect(state).toMatchObject({ terraformVersion: "1.17.2", serial: 1 });
  });

  it("gives one row per instance with id, region and a link", () => {
    const state = parseState(fixture(STATE_FIXTURE));
    assert(!state.encrypted);

    expect(state.resources).toContainEqual({
      address: 'aws_ssm_parameter.flags["b"]',
      mode: "managed",
      type: "aws_ssm_parameter",
      id: "/lc-e2e-tf/default/flag-b",
      region: "ap-southeast-1",
      href: expect.stringContaining("/ssm/"),
    });
    expect(state.resources.map((row) => row.address)).toContain("module.queue.aws_sqs_queue.this");
  });

  it("links managed resources only", () => {
    const state = parseState(fixture(STATE_FIXTURE));
    assert(!state.encrypted);

    const data = state.resources.find((row) => row.mode === "data");
    expect(data).toMatchObject({ id: "000000000000" });
    expect(data?.href).toBeUndefined();
  });

  it("gives no link to a data source of a linkable type", () => {
    const state = parseState(
      JSON.stringify({
        terraform_version: "1.17.2",
        serial: 1,
        resources: [
          {
            mode: "data",
            type: "aws_s3_bucket",
            name: "logs",
            instances: [{ attributes: { id: "logs" } }],
          },
        ],
      }),
    );
    assert(!state.encrypted);
    expect(state.resources[0].href).toBeUndefined();
  });

  it("takes the region from the identity, else from the attributes", () => {
    const state = parseState(
      JSON.stringify({
        terraform_version: "1.17.2",
        serial: 1,
        resources: [
          {
            mode: "managed",
            type: "aws_sqs_queue",
            name: "both",
            instances: [
              { attributes: { id: "q", region: "us-east-1" }, identity: { region: "eu-west-1" } },
            ],
          },
        ],
      }),
    );
    assert(!state.encrypted);
    expect(state.resources[0].region).toBe("eu-west-1");
    const fixtureState = parseState(fixture(STATE_FIXTURE));
    assert(!fixtureState.encrypted);
    expect(fixtureState.resources).toContainEqual(
      expect.objectContaining({
        address: "module.queue.aws_sqs_queue.this",
        region: "ap-southeast-1",
      }),
    );
  });

  it("returns no secret", () => {
    expect(JSON.stringify(parseState(fixture(STATE_FIXTURE)))).not.toContain("s3cr3t-value");
  });

  it("recognises OpenTofu encryption", () => {
    expect(parseState(fixture(ENCRYPTED_FIXTURE))).toEqual({ encrypted: true });
  });

  it.each(["not json", "{}", '{"a":1}', "[]"])("rejects %s", (text) => {
    expect(() => parseState(text)).toThrow(NOT_A_STATE_MESSAGE);
  });
});
