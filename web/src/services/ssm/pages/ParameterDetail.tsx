import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import type { Parameter } from "@aws-sdk/client-ssm";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Tabs, { type TabsProps } from "@cloudscape-design/components/tabs";
import { DetailPairs } from "@shared/components/DetailPairs.tsx";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { ConnectCard } from "@shared/components/CodeSamples.tsx";
import { copyable } from "@shared/components/CopyButton.tsx";
import { pageState } from "@shared/components/PageState.tsx";
import { DETAIL_SEPARATOR, NOT_AVAILABLE, formatDate } from "@localconsole/core/shared";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { useTabParam } from "@shared/hooks/useTabParam.ts";
import { StackLink } from "@shared/StackLink.tsx";
import { parameterSample } from "../codeSamples.ts";
import { SsmHelp } from "../help.tsx";
import { KeyLink } from "../../kms/components/KeyLink.tsx";
import { defaultKeyLabel } from "@localconsole/core/kms";
import {
  SECURE_STRING,
  SSM_KEY_SERVICE,
  isParameterMissing,
  PARAMETER_TABS,
  SEARCH_PARAMS,
  ssmRoutes,
} from "@localconsole/core/ssm";
import { DeleteParametersModal } from "../components/DeleteParametersModal.tsx";
import { HistoryTab } from "../components/HistoryTab.tsx";
import { ParameterValue } from "../components/ParameterValue.tsx";
import { useParameter } from "../hooks/useParameters.ts";
import { parameterCrumbs } from "../routes.ts";

interface ViewProps {
  name: string;
  parameter: Parameter;
  description: string;
  keyId: string;
  query: ReturnType<typeof useParameter>;
}

function ParameterView({ name, parameter, description, keyId, query }: ViewProps) {
  const navigate = useNavigate();
  const { ref, compact } = useIsCompact();
  const [deleting, setDeleting] = useState(false);
  const [tab, setTab] = useTabParam(PARAMETER_TABS, PARAMETER_TABS.details, [SEARCH_PARAMS.name]);
  const arn = parameter.ARN ?? "";

  const barActions: BarAction[] = [
    refreshAction(query),
    { id: "delete", text: "Delete", onClick: () => setDeleting(true) },
    { id: "edit", text: "Edit", primary: true, href: ssmRoutes.editParameter(name) },
  ];

  const header = (
    <Header
      variant='h1'
      description={<StackLink type='AWS::SSM::Parameter' physicalId={name} />}
      actions={<ActionBar compact={compact} actions={barActions} />}
    >
      {name}
    </Header>
  );

  const tabs: TabsProps.Tab[] = [
    {
      id: PARAMETER_TABS.details,
      label: "Details",
      content: (
        <SpaceBetween size='l'>
          <Container header={<Header variant='h2'>Parameter details</Header>}>
            <DetailPairs
              columns={2}
              wideItems={[{ label: "ARN", value: copyable(arn) }]}
              items={[
                { label: "Type", value: parameter.Type },
                {
                  label: "Version",
                  value: [parameter.Version, formatDate(parameter.LastModifiedDate)].join(
                    DETAIL_SEPARATOR,
                  ),
                },
                {
                  label: "Value",
                  value: <ParameterValue type={parameter.Type} value={parameter.Value ?? ""} />,
                },
                { label: "Description", value: description || NOT_AVAILABLE },
                ...(parameter.Type === SECURE_STRING
                  ? [
                      {
                        label: "Encryption",
                        value: keyId ? <KeyLink value={keyId} /> : defaultKeyLabel(SSM_KEY_SERVICE),
                      },
                    ]
                  : []),
              ]}
            />
          </Container>
          <ConnectCard sample={parameterSample(name, parameter.Type)} />
        </SpaceBetween>
      ),
    },
    { id: PARAMETER_TABS.history, label: "History", content: <HistoryTab name={name} /> },
  ];

  return (
    <div ref={ref}>
      <ContentLayout header={header}>
        <Tabs activeTabId={tab} tabs={tabs} onChange={({ detail }) => setTab(detail.activeTabId)} />
      </ContentLayout>

      {deleting && (
        <DeleteParametersModal
          names={[name]}
          onDismiss={() => setDeleting(false)}
          onDone={() => navigate(ssmRoutes.parameters)}
        />
      )}
    </div>
  );
}

export function ParameterDetail() {
  const [searchParams] = useSearchParams();
  const name = searchParams.get(SEARCH_PARAMS.name) ?? "";
  const details = useParameter(name);

  useBreadcrumbs(parameterCrumbs(name));
  useHelpPanel(SsmHelp);

  const state = pageState(details, {
    ready: Boolean(details.data),
    notFound: details.isError && isParameterMissing(details.error),
    title: `Parameter ${name} not found`,
    backHref: ssmRoutes.parameters,
    backText: "View parameters",
  });
  if (state || !details.data) return state;

  return <ParameterView name={name} {...details.data} query={details} />;
}
