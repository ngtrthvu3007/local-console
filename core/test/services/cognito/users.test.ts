import type { UserPoolType, UserType } from "@aws-sdk/client-cognito-identity-provider";
import { describe, expect, it } from "vitest";
import { ANY_STATUS, customAttributeExistsError } from "#services/cognito/constants.ts";
import {
  attributeChangeError,
  customAttributesOf,
  customAttributeTakenError,
  matchesUser,
  signsInWithEmail,
} from "#services/cognito/users.ts";

const user: UserType = {
  Username: "alice",
  UserStatus: "CONFIRMED",
  Attributes: [{ Name: "email", Value: "a@x.io" }],
};

const pool: UserPoolType = {
  SchemaAttributes: [{ Name: "email", Required: true }, { Name: "name" }],
};

describe("matchesUser", () => {
  it("matches username and email", () => {
    expect(matchesUser(user, "ali", ANY_STATUS)).toBe(true);
    expect(matchesUser(user, "a@x", ANY_STATUS)).toBe(true);
    expect(matchesUser(user, "zzz", ANY_STATUS)).toBe(false);
  });

  it("filters by status", () => {
    expect(matchesUser(user, "", "CONFIRMED")).toBe(true);
    expect(matchesUser(user, "", "UNCONFIRMED")).toBe(false);
  });
});

describe("signsInWithEmail", () => {
  it("reads UsernameAttributes", () => {
    expect(signsInWithEmail({ UsernameAttributes: ["email"] })).toBe(true);
    expect(signsInWithEmail({})).toBe(false);
  });
});

describe("attributeChangeError", () => {
  it("rejects locked, required and unknown attributes", () => {
    expect(attributeChangeError(pool, "sub", "update")).toBe("sub can't be changed.");
    expect(attributeChangeError(pool, "identities", "update")).toBe("identities can't be changed.");
    expect(attributeChangeError(pool, "email", "delete")).toContain("required by the pool");
    expect(attributeChangeError(pool, "foo", "update")).toBe(
      "foo isn't an attribute of this pool.",
    );
  });

  it("allows schema and custom attributes", () => {
    expect(attributeChangeError(pool, "name", "update")).toBeUndefined();
    expect(attributeChangeError(pool, "custom:x", "update")).toBeUndefined();
  });
});

describe("custom attributes", () => {
  const withRole: UserPoolType = {
    SchemaAttributes: [{ Name: "email" }, { Name: "custom:role" }],
  };

  it("lists only the custom ones", () => {
    expect(customAttributesOf(withRole)).toEqual([{ Name: "custom:role" }]);
    expect(customAttributesOf({})).toEqual([]);
  });

  it("names the ones the pool already has, case-sensitive", () => {
    expect(customAttributeTakenError(withRole, ["tenant", "role"])).toBe(
      "The pool already has custom:role. Remove it from the list.",
    );
    expect(customAttributeExistsError(["custom:role", "custom:team"])).toBe(
      "The pool already has custom:role, custom:team. Remove them from the list.",
    );
    expect(customAttributeTakenError(withRole, ["Role", "email"])).toBeUndefined();
  });
});
