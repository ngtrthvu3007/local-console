import type { Container as TaskContainer, Task } from "@aws-sdk/client-ecs";
import Box from "@cloudscape-design/components/box";
import Header from "@cloudscape-design/components/header";
import { copyable, StatusBadge } from "@shared/components";
import { Table, type TableProps } from "@shared/components/table";
import { NOT_AVAILABLE } from "@localconsole/core/shared";
import { shellCommand } from "@localconsole/core/ecs";
import { TASK_STATUS_STYLES } from "../constants.ts";

interface Row {
  container: TaskContainer;
  command?: string[];
  environment: string[];
}

const COMMAND_COLUMN_MIN_WIDTH_PX = 240;

const code = (text?: string) => (text ? <Box variant='code'>{text}</Box> : NOT_AVAILABLE);

export function TaskContainersTab({ task }: { task: Task }) {
  const overrides = task.overrides?.containerOverrides ?? [];
  const rows: Row[] = (task.containers ?? []).map((container) => {
    const override = overrides.find((candidate) => candidate.name === container.name);
    return {
      container,
      command: override?.command,
      environment: (override?.environment ?? []).map((env) => `${env.name}=${env.value}`),
    };
  });

  const columns: TableProps.ColumnDefinition<Row>[] = [
    { id: "name", header: "Container", isRowHeader: true, cell: (row) => row.container.name },
    {
      id: "status",
      header: "Last status",
      cell: (row) => <StatusBadge status={row.container.lastStatus} styles={TASK_STATUS_STYLES} />,
    },
    { id: "exit", header: "Exit code", cell: (row) => row.container.exitCode ?? NOT_AVAILABLE },
    { id: "reason", header: "Reason", cell: (row) => row.container.reason ?? NOT_AVAILABLE },
    { id: "image", header: "Image", cell: (row) => row.container.image ?? NOT_AVAILABLE },
    {
      id: "shell",
      header: "Shell command",
      minWidth: COMMAND_COLUMN_MIN_WIDTH_PX,
      cell: (row) => copyable(shellCommand(row.container)),
    },
    {
      id: "command",
      header: "Command override",
      minWidth: COMMAND_COLUMN_MIN_WIDTH_PX,
      cell: (row) => code(row.command && JSON.stringify(row.command)),
    },
    {
      id: "environment",
      header: "Environment override",
      cell: (row) => code(row.environment.join("\n")),
    },
  ];

  return (
    <Table
      items={rows}
      trackBy={(row) => row.container.name ?? ""}
      columnDefinitions={columns}
      wrapLines
      header={
        <Header
          counter={`(${rows.length})`}
          description='Run the shell command on the machine that runs Docker. It needs a shell in the image.'
        >
          Containers
        </Header>
      }
    />
  );
}
