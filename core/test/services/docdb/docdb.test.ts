import { describe, expect, it } from "vitest";
import { CreateDBInstanceCommand, type RDSClient } from "@aws-sdk/client-rds";
import {
  appConnectionString,
  groupClusters,
  instanceId,
  localConnectionString,
  socatCommand,
} from "#services/docdb/clusters.ts";
import {
  CLUSTER_IDENTIFIER_MAX_LENGTH,
  CLUSTER_IDENTIFIER_RULE,
  DOCDB_PORT,
  IDENTIFIER_MAX_LENGTH,
  IDENTIFIER_RULE,
  INSTANCE_COUNT,
  PASSWORD_LENGTH,
  PASSWORD_RULE,
  USER_PLACEHOLDER,
  USERNAME_MAX_LENGTH,
  USERNAME_RULE,
} from "#services/docdb/constants.ts";
import { addInstanceSchema, createClusterSchema } from "#services/docdb/schemas.ts";
import { docdbRoutes } from "#services/docdb/paths.ts";
import { createCluster } from "#services/docdb/operations/clusters.ts";

const cluster = (id: string) => ({ DBClusterIdentifier: id, Endpoint: "172.28.0.6", Port: 27017 });
const instance = (id: string, clusterId?: string) => ({
  DBInstanceIdentifier: id,
  DBClusterIdentifier: clusterId,
});

describe("groupClusters", () => {
  it("groups instances by cluster even though DBClusterMembers is empty", () => {
    const rows = groupClusters(
      [cluster("a"), cluster("b")],
      [instance("a-1", "a"), instance("a-2", "a"), instance("x-1", "x"), instance("lone")],
    );
    expect(rows.map((row) => [row.id, row.instances.map((i) => i.DBInstanceIdentifier)])).toEqual([
      ["a", ["a-1", "a-2"]],
      ["b", []],
    ]);
  });

  it("copies the cluster fields into the row", () => {
    const [row] = groupClusters(
      [
        {
          DBClusterIdentifier: "orders-db",
          Status: "available",
          Endpoint: "172.28.0.6",
          ReaderEndpoint: "172.28.0.7",
          Port: 27018,
          MasterUsername: "admin1",
          EngineVersion: "5.0.0",
        },
      ],
      [],
    );
    expect(row).toEqual({
      id: "orders-db",
      status: "available",
      endpoint: "172.28.0.6",
      readerEndpoint: "172.28.0.7",
      port: 27018,
      username: "admin1",
      engineVersion: "5.0.0",
      instances: [],
    });
  });

  it("falls back to an empty id and the DocumentDB port when Floci omits them", () => {
    const [row] = groupClusters([{}], [instance("lone")]);
    expect(row.id).toBe("");
    expect(row.port).toBe(DOCDB_PORT);
    expect(row.instances.map((i) => i.DBInstanceIdentifier)).toEqual(["lone"]);
  });
});

describe("connection", () => {
  it("builds the exact socat command: 127.0.0.1, --rm, network and target from the cluster container", () => {
    expect(socatCommand("orders-db", "ap-southeast-1")).toBe(
      [
        "docker run --rm -d --name docdb-forward-orders-db \\",
        `  --network "$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}}{{end}}' floci-aws-docdb-000000000000-ap-southeast-1-orders-db)" \\`,
        "  -p 127.0.0.1:27017:27017 alpine/socat:1.8.0.3 \\",
        "  tcp-listen:27017,fork,reuseaddr tcp-connect:floci-aws-docdb-000000000000-ap-southeast-1-orders-db:27017",
      ].join("\n"),
    );
  });

  it("builds connection strings for apps in compose and for Compass", () => {
    expect(appConnectionString({ endpoint: "172.28.0.6", port: 27017 }, "admin1")).toBe(
      "mongodb://admin1:<password>@172.28.0.6:27017/?directConnection=true&retryWrites=false",
    );
    expect(localConnectionString("admin1")).toBe(
      "mongodb://admin1:<password>@localhost:27017/?directConnection=true",
    );
  });

  it("puts a user placeholder in the connection strings when the username is unknown", () => {
    expect(appConnectionString({ endpoint: "172.28.0.6", port: 27017 })).toBe(
      `mongodb://${USER_PLACEHOLDER}:<password>@172.28.0.6:27017/?directConnection=true&retryWrites=false`,
    );
    expect(localConnectionString()).toBe(
      `mongodb://${USER_PLACEHOLDER}:<password>@localhost:27017/?directConnection=true`,
    );
  });
});

describe("instanceId", () => {
  it("numbers instances from 1", () => {
    expect(instanceId("orders-db", 0)).toBe("orders-db-1");
    expect(instanceId("orders-db", INSTANCE_COUNT.max - 1)).toBe(`orders-db-${INSTANCE_COUNT.max}`);
  });
});

describe("createClusterSchema", () => {
  const valid = {
    identifier: "orders-db",
    username: "admin1",
    password: "it's a pass",
    confirmPassword: "it's a pass",
    instanceClass: "db.t3.medium",
    instanceCount: "1",
  };
  const messages = (form: Partial<Record<keyof typeof valid, unknown>>) =>
    createClusterSchema
      .safeParse({ ...valid, ...form })
      .error?.issues.map((issue) => issue.message) ?? [];
  const withPassword = (password: string) => messages({ password, confirmPassword: password });

  it("accepts a valid form, trimmed, with the instance count as a number", () => {
    expect(
      createClusterSchema.parse({ ...valid, identifier: " orders-db ", username: " admin1 " }),
    ).toEqual({
      ...valid,
      identifier: "orders-db",
      username: "admin1",
      instanceCount: 1,
    });
    expect(createClusterSchema.parse({ ...valid, instanceCount: 3 }).instanceCount).toBe(3);
  });

  it("checks AWS naming rules Floci doesn't", () => {
    for (const identifier of ["", "Orders", "1db", "a--b", "db-", "a_b"]) {
      expect(messages({ identifier }), identifier).toEqual([CLUSTER_IDENTIFIER_RULE]);
    }
  });

  it("keeps cluster names short enough for their instance ids", () => {
    expect(messages({ identifier: "a".repeat(CLUSTER_IDENTIFIER_MAX_LENGTH) })).toEqual([]);
    expect(messages({ identifier: "a".repeat(CLUSTER_IDENTIFIER_MAX_LENGTH + 1) })).toEqual([
      CLUSTER_IDENTIFIER_RULE,
    ]);
  });

  it("checks the master username", () => {
    expect(messages({ username: "a".repeat(USERNAME_MAX_LENGTH) })).toEqual([]);
    expect(messages({ username: "a".repeat(USERNAME_MAX_LENGTH + 1) })).toEqual([USERNAME_RULE]);
    for (const username of ["", "1admin", "admin_1"]) {
      expect(messages({ username }), username).toEqual([USERNAME_RULE]);
    }
  });

  it("checks the AWS password rules Floci doesn't", () => {
    expect(withPassword("a".repeat(PASSWORD_LENGTH.min))).toEqual([]);
    expect(withPassword("a".repeat(PASSWORD_LENGTH.max))).toEqual([]);
    expect(withPassword("a".repeat(PASSWORD_LENGTH.min - 1))).toEqual([PASSWORD_RULE]);
    expect(withPassword("a".repeat(PASSWORD_LENGTH.max + 1))).toEqual([PASSWORD_RULE]);
    for (const password of ["has@at!!", "has/slash", 'has"quote']) {
      expect(withPassword(password), password).toEqual([PASSWORD_RULE]);
    }
  });

  it("requires the confirmation to match, on the confirmation field", () => {
    const issues =
      createClusterSchema.safeParse({ ...valid, confirmPassword: "other pass" }).error?.issues ??
      [];
    expect(issues.map((issue) => [issue.path, issue.message])).toEqual([
      [["confirmPassword"], "Passwords don't match."],
    ]);
  });

  it("checks the instance class and count", () => {
    expect(messages({ instanceClass: "db.t2.micro" })).toHaveLength(1);
    expect(messages({ instanceCount: String(INSTANCE_COUNT.max) })).toEqual([]);
    for (const instanceCount of ["0", String(INSTANCE_COUNT.max + 1), "1.5", ""]) {
      expect(messages({ instanceCount }), instanceCount).toEqual([
        `Enter a whole number from ${INSTANCE_COUNT.min} to ${INSTANCE_COUNT.max}.`,
      ]);
    }
  });
});

describe("addInstanceSchema", () => {
  const valid = { identifier: "orders-db-2", instanceClass: "db.r5.large" };
  const messages = (form: Partial<typeof valid>) =>
    addInstanceSchema
      .safeParse({ ...valid, ...form })
      .error?.issues.map((issue) => issue.message) ?? [];

  it("takes the full identifier length, so it fits a cluster name plus suffix", () => {
    expect(addInstanceSchema.parse({ ...valid, identifier: " orders-db-2 " })).toEqual(valid);
    expect(
      messages({
        identifier: `${"a".repeat(CLUSTER_IDENTIFIER_MAX_LENGTH)}-${INSTANCE_COUNT.max}`,
      }),
    ).toEqual([]);
    expect(messages({ identifier: "a".repeat(IDENTIFIER_MAX_LENGTH + 1) })).toEqual([
      IDENTIFIER_RULE,
    ]);
  });

  it("applies the identifier pattern and the instance class list", () => {
    expect(messages({ identifier: "Orders" })).toEqual([IDENTIFIER_RULE]);
    expect(messages({ instanceClass: "db.t2.micro" })).toHaveLength(1);
  });
});

describe("docdbRoutes", () => {
  it("builds the cluster path", () => {
    expect(docdbRoutes.cluster("orders-db")).toBe("/docdb/clusters/orders-db");
  });
});

describe("createCluster", () => {
  it("returns the cluster and the instances that failed instead of throwing", async () => {
    const sent: string[] = [];
    const client = {
      send: async (command: { input: { DBInstanceIdentifier?: string } }) => {
        if (command instanceof CreateDBInstanceCommand) {
          sent.push(command.input.DBInstanceIdentifier ?? "");
          if (command.input.DBInstanceIdentifier === "orders-db-2") throw new Error("boom");
        }
      },
    } as unknown as RDSClient;
    const result = await createCluster(client, {
      identifier: "orders-db",
      username: "admin1",
      password: "secret999",
      confirmPassword: "secret999",
      instanceClass: "db.t3.medium",
      instanceCount: 3,
    });
    expect(sent).toEqual(["orders-db-1", "orders-db-2", "orders-db-3"]);
    expect(result).toEqual({ id: "orders-db", count: 2, failures: ["orders-db-2: boom"] });
  });
});
