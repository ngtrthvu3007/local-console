import { useTabParam } from "@shared/hooks/useTabParam.ts";
import { pageState } from "@shared/components/PageState.tsx";
import { ActionBar, type BarAction } from "@shared/components/ActionBar.tsx";
import { useCallback, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router";
import Box from "@cloudscape-design/components/box";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Tabs, { type TabsProps } from "@cloudscape-design/components/tabs";
import { ConfirmModal } from "@shared/components/ConfirmModal.tsx";
import { DETAIL_SEPARATOR } from "@localconsole/core/shared";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";
import { DeleteBrokersModal } from "../components/DeleteBrokersModal.tsx";
import { MqHelp } from "../help.tsx";
import { DetailsTab } from "../components/DetailsTab.tsx";
import { ExchangesTab } from "../components/ExchangesTab.tsx";
import { QueuesTab } from "../components/QueuesTab.tsx";
import { SignIn } from "../components/SignIn.tsx";
import {
  BROKER_RUNNING,
  ENGINE_LABEL,
  BROKER_TABS,
  REBOOT_NOTE,
  mqRoutes,
} from "@localconsole/core/mq";
import { useBrokerAuthorization } from "../credentials.ts";
import { useBroker, useRebootBroker } from "../hooks/useBrokers.ts";
import { brokerCrumbs } from "../routes.ts";

const WRONG_CREDENTIALS = "Wrong username or password.";

export function BrokerDetail() {
  const { broker: brokerId = "" } = useParams();
  const navigate = useNavigate();
  const [tab, setTab] = useTabParam(BROKER_TABS, BROKER_TABS.queues);
  const details = useBroker(brokerId);
  const reboot = useRebootBroker(brokerId);
  const [authorization, setAuthorization] = useBrokerAuthorization(brokerId);
  const [signInError, setSignInError] = useState<string>();
  const [username, setUsername] = useState<string>();
  const [deleting, setDeleting] = useState(false);
  const [rebooting, setRebooting] = useState(false);
  const { ref, compact } = useIsCompact();
  const broker = details.data;
  const name = broker?.BrokerName ?? brokerId;

  useBreadcrumbs(brokerCrumbs(brokerId, name));
  useHelpPanel(MqHelp);

  const signOutWithError = useCallback(() => {
    setAuthorization(undefined);
    setSignInError(WRONG_CREDENTIALS);
  }, [setAuthorization]);

  const state = pageState(details, {
    ready: Boolean(broker),
    title: `Broker ${brokerId} not found`,
    description: "It may have been deleted, or the ID is wrong.",
    backHref: mqRoutes.brokers,
    backText: "View brokers",
  });
  if (state || !broker) return state;

  const running = broker.BrokerState === BROKER_RUNNING;
  const signIn = (
    <SignIn
      brokerName={name}
      error={signInError}
      username={username}
      onSignIn={(value, user) => {
        setSignInError(undefined);
        setUsername(user);
        setAuthorization(value);
      }}
    />
  );
  const rabbitContent = (content: (authorization: string) => ReactNode) => {
    if (!running) {
      return (
        <Container>
          <Box textAlign='center' padding={{ vertical: "s" }}>
            <StatusIndicator type='in-progress'>Broker is {broker.BrokerState}</StatusIndicator>
          </Box>
        </Container>
      );
    }
    return authorization ? content(authorization) : signIn;
  };

  const tabs: TabsProps.Tab[] = [
    {
      id: BROKER_TABS.queues,
      label: "Queues",
      content: rabbitContent((value) => (
        <QueuesTab broker={brokerId} authorization={value} onUnauthorized={signOutWithError} />
      )),
    },
    {
      id: BROKER_TABS.exchanges,
      label: "Exchanges",
      content: rabbitContent((value) => (
        <ExchangesTab broker={brokerId} authorization={value} onUnauthorized={signOutWithError} />
      )),
    },
    { id: BROKER_TABS.details, label: "Details", content: <DetailsTab broker={broker} /> },
  ];

  const rebootBroker = () =>
    reboot.mutate(
      undefined,
      notifyOutcome({
        success: `Rebooting ${name}`,
        errorHeader: `Couldn't reboot ${name}`,
        then: () => setRebooting(false),
      }),
    );

  const barActions: BarAction[] = [
    ...(authorization
      ? [{ id: "sign-out", text: "Sign out", onClick: () => setAuthorization(undefined) }]
      : []),
    { id: "reboot", text: "Reboot", disabled: !running, onClick: () => setRebooting(true) },
    { id: "delete", text: "Delete", onClick: () => setDeleting(true) },
  ];

  const description = [
    `${ENGINE_LABEL} ${broker.EngineVersion ?? ""}`.trim(),
    running ? undefined : broker.BrokerState,
  ]
    .filter(Boolean)
    .join(DETAIL_SEPARATOR);

  return (
    <div ref={ref}>
      <ContentLayout
        header={
          <Header
            variant='h1'
            description={description}
            actions={<ActionBar compact={compact} actions={barActions} />}
          >
            {name}
          </Header>
        }
      >
        <Tabs activeTabId={tab} tabs={tabs} onChange={({ detail }) => setTab(detail.activeTabId)} />
        <ConfirmModal
          visible={rebooting}
          header={`Reboot ${name}?`}
          actionText='Reboot'
          loading={reboot.isPending}
          onConfirm={rebootBroker}
          onDismiss={() => setRebooting(false)}
        >
          {REBOOT_NOTE}
        </ConfirmModal>
        {deleting && (
          <DeleteBrokersModal
            brokers={[{ id: brokerId, name }]}
            onDismiss={() => setDeleting(false)}
            onDone={() => navigate(mqRoutes.brokers)}
          />
        )}
      </ContentLayout>
    </div>
  );
}
