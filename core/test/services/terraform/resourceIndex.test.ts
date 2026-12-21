import { describe, expect, it } from "vitest";
import { indexKey } from "#services/cloudformation/resourceIndex.ts";
import {
  parseState,
  terraformIndex,
  terraformRoutes,
  type StateDetail,
  type TerraformIndex,
} from "#services/terraform/index.ts";
import { fixture, STATE_FIXTURE } from "./fixture.ts";

const REGION = "ap-southeast-1";
const detail: StateDetail = {
  bucket: "b",
  key: "app/terraform.tfstate",
  workspace: "default",
  state: parseState(fixture(STATE_FIXTURE)),
};
const index = terraformIndex([detail], REGION);
const lookup = (found: TerraformIndex, type: string, id: string) => found.get(indexKey(type, id));

describe("terraformIndex", () => {
  it("finds a managed resource by its CloudFormation type and physical ID", () => {
    expect(lookup(index, "AWS::S3::Bucket", "lc-e2e-tf-assets-default")).toEqual([
      {
        stateKey: "app/terraform.tfstate",
        address: "aws_s3_bucket.assets[0]",
        stateHref: terraformRoutes.state("b", "app/terraform.tfstate"),
      },
    ]);
  });
  it("matches a queue whose URL has another host", () => {
    expect(
      lookup(index, "AWS::SQS::Queue", "http://localhost:4566/000000000000/lc-e2e-tf-q-default"),
    ).toHaveLength(1);
  });
  it("skips data sources, types with no page, and resources in another region", () => {
    expect(terraformIndex([detail], "eu-west-1").size).toBe(0);
    expect([...index.values()].flat().some((e) => e.address.startsWith("data."))).toBe(false);
  });
  it("skips encrypted and empty states", () => {
    expect(
      terraformIndex(
        [
          { ...detail, state: { encrypted: true } },
          { ...detail, state: undefined },
        ],
        REGION,
      ).size,
    ).toBe(0);
  });
  it("keeps every state that holds the resource, in input order", () => {
    const entries = lookup(
      terraformIndex([detail, { ...detail, key: "env:/staging/app/terraform.tfstate" }], REGION),
      "AWS::S3::Bucket",
      "lc-e2e-tf-assets-default",
    );

    expect(entries?.map((e) => e.stateKey)).toEqual([
      "app/terraform.tfstate",
      "env:/staging/app/terraform.tfstate",
    ]);
  });
});
