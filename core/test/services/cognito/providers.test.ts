import type { UserPoolType } from "@aws-sdk/client-cognito-identity-provider";
import { describe, expect, it } from "vitest";
import { HOSTED_UI_PATHS } from "#services/cognito/constants.ts";
import {
  googleRedirectUri,
  localUrlWarning,
  mappingAttributeError,
} from "#services/cognito/providers.ts";
import { emailIdentityError } from "#services/cognito/schemas.ts";
import { HOST_FROM_CONTAINER } from "#services/sns/constants.ts";

const pool = { SchemaAttributes: [{ Name: "name" }, { Name: "sub" }] } as UserPoolType;
const ses = { source: "ses", identity: "a@x.com", from: "", replyTo: "" } as const;

describe("emailIdentityError", () => {
  it("only checks SES", () => {
    expect(emailIdentityError({ ...ses, source: "cognito" }, [])).toBeUndefined();
  });

  it("rejects a domain or a missing identity", () => {
    const message = "a@x.com isn't an email identity in SES. Add it in SES first.";
    expect(emailIdentityError(ses, [])).toBe(message);
    expect(emailIdentityError(ses, [{ name: "a@x.com", type: "DOMAIN" }])).toBe(message);
  });

  it("accepts an email identity", () => {
    expect(
      emailIdentityError(ses, [{ name: "a@x.com", type: "EMAIL_ADDRESS" }]),
    ).toBeUndefined();
  });
});

describe("mappingAttributeError", () => {
  it("rejects locked attributes", () => {
    expect(mappingAttributeError(pool, "sub", {})).toBe(
      "sub can't be mapped: use an attribute of this pool other than sub and identities.",
    );
  });

  it("accepts schema attributes and ones already mapped", () => {
    expect(mappingAttributeError(pool, "name", {})).toBeUndefined();
    expect(mappingAttributeError(pool, "foo", { foo: "claim" })).toBeUndefined();
  });

  it("ignores inherited keys of current", () => {
    expect(mappingAttributeError(pool, "constructor", {})).toContain("can't be mapped");
  });

  it("rejects unknown attributes", () => {
    expect(mappingAttributeError(pool, "foo", {})).toContain("can't be mapped");
  });
});

describe("localUrlWarning", () => {
  it("warns for local URLs called from the container", () => {
    expect(localUrlWarning("tokenUrl", "http://localhost:8080/token")).toContain(
      HOST_FROM_CONTAINER,
    );
  });

  it("ignores normal URLs and browser-side fields", () => {
    expect(localUrlWarning("tokenUrl", "https://idp.example.com/token")).toBeUndefined();
    expect(localUrlWarning("authorizeUrl", "http://localhost:8080/a")).toBeUndefined();
  });
});

describe("googleRedirectUri", () => {
  it("ends with the idpresponse path", () => {
    expect(googleRedirectUri("http://localhost:4566")).toBe(
      `http://localhost:4566${HOSTED_UI_PATHS.idpResponse}`,
    );
  });
});
