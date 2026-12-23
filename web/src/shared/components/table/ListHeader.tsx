import type { ReactNode } from "react";
import Header from "@cloudscape-design/components/header";
import { useLoadedConfig } from "../../hooks/useConfig.ts";
import { PinServiceButton } from "../PinServiceButton.tsx";
import { RegionName } from "../RegionName.tsx";

interface Props {
  title: string;
  count?: number;
  description?: ReactNode;
  showRegion?: boolean;
  actions: ReactNode;
}

export function ListHeader({ title, count, description, showRegion, actions }: Props) {
  const { region } = useLoadedConfig();

  return (
    <Header
      variant='awsui-h1-sticky'
      info={<PinServiceButton />}
      counter={count === undefined ? undefined : `(${count})`}
      description={
        showRegion ? (
          <>
            {description}
            <br />
            Region: <RegionName region={region} />.
          </>
        ) : (
          description
        )
      }
      actions={actions}
    >
      {title}
    </Header>
  );
}
