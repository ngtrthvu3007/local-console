import { expect, it } from "vitest";
import { cognitoRoutes } from "#services/cognito/paths.ts";

it("keeps the create page apart from a client whose ID is create", () => {
  expect(cognitoRoutes.createClient("p1")).not.toBe(cognitoRoutes.client("p1", "create"));
});

it("opens Test sign-in under its user pool", () => {
  expect(cognitoRoutes.testSignIn("p1")).toBe("/cognito/user-pools/p1/test-sign-in");
});
