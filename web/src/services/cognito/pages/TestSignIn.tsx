import { useState } from "react";
import { useParams } from "react-router";
import type { AuthenticationResultType } from "@aws-sdk/client-cognito-identity-provider";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Container from "@cloudscape-design/components/container";
import Grid, { type GridProps } from "@cloudscape-design/components/grid";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { pageState } from "@shared/components";
import { FormInput, FormPage, FormSelect } from "@shared/components/form";
import { useBreadcrumbs, useFollow, useHelpPanel, useZodForm } from "@shared/hooks";
import { errorMessage } from "@localconsole/core/shared";
import {
  USER_PASSWORD_AUTH_FLOW,
  newPasswordSchema,
  signInSchema,
  type NewPasswordForm,
  type SignInForm,
  type SignInResult,
  cognitoRoutes,
  isCognitoMissing,
} from "@localconsole/core/cognito";
import { USER_PASSWORD_AUTH_ALERT } from "../constants.ts";
import { TokenView } from "../components/TokenView.tsx";
import { CognitoHelp } from "../help.tsx";
import { useClients } from "../hooks/useClients.ts";
import { useUserPool } from "../hooks/usePools.ts";
import { useRespondNewPassword, useSignIn } from "../hooks/useTestSignIn.ts";
import { poolCrumbs } from "../routes.ts";

const SIGN_IN_VALUES: SignInForm = { clientId: "", username: "", password: "" };
const NEW_PASSWORD_VALUES: NewPasswordForm = { newPassword: "" };

type NewPasswordChallenge = Extract<SignInResult, { kind: "newPassword" }>;

const FORM_AND_TOKENS: GridProps.ElementDefinition[] = [
  { colspan: { default: 12, s: 4 } },
  { colspan: { default: 12, s: 8 } },
];

function TestSignInView({ poolId }: { poolId: string }) {
  const follow = useFollow();
  const clients = useClients(poolId);
  const signIn = useSignIn();
  const respond = useRespondNewPassword();
  const signInForm = useZodForm(signInSchema, SIGN_IN_VALUES);
  const newPasswordForm = useZodForm(newPasswordSchema, NEW_PASSWORD_VALUES);
  const [challenge, setChallenge] = useState<NewPasswordChallenge | null>(null);
  const [tokens, setTokens] = useState<AuthenticationResultType | null>(null);

  const clientId = signInForm.watch("clientId");
  const client = clients.data?.find((item) => item.ClientId === clientId);
  const lacksPasswordFlow =
    Boolean(client) && !client?.ExplicitAuthFlows?.includes(USER_PASSWORD_AUTH_FLOW);
  const error = signIn.error ?? respond.error;

  const clientOptions = (clients.data ?? []).map(({ ClientId = "", ClientName }) => ({
    value: ClientId,
    label: ClientName ?? ClientId,
    description: ClientId,
  }));

  const submitSignIn = signInForm.handleSubmit(({ username, password }) => {
    if (!client) return;
    respond.reset();
    setTokens(null);

    signIn.mutate(
      { client, username, password },
      {
        onSuccess: (result) => {
          if (result.kind === "tokens") return setTokens(result.tokens);
          // The unmounted form keeps its values: clear them so the next user doesn't see the previous password
          newPasswordForm.reset();
          setChallenge(result);
        },
      },
    );
  });

  const submitNewPassword = newPasswordForm.handleSubmit(({ newPassword }) => {
    if (!client || !challenge) return;

    respond.mutate(
      { client, username: challenge.username, session: challenge.session, newPassword },
      {
        onSuccess: (result) => {
          setChallenge(null);
          setTokens(result);
        },
        // An expired or invalid session keeps failing on retry: go back to the sign-in form for a new one
        onError: () => setChallenge(null),
      },
    );
  });

  return (
    <FormPage
      title='Test sign-in'
      actionText={challenge ? "Set new password" : "Sign in"}
      cancelHref={cognitoRoutes.pool(poolId)}
      loading={signIn.isPending || respond.isPending}
      disabledReason={!challenge && lacksPasswordFlow ? USER_PASSWORD_AUTH_ALERT : undefined}
      onSubmit={challenge ? submitNewPassword : submitSignIn}
    >
      <Grid gridDefinition={FORM_AND_TOKENS}>
        <Container header={<Header variant='h2'>User</Header>}>
          <SpaceBetween size='m'>
            {error && <Alert type='error'>{errorMessage(error)}</Alert>}
            {challenge ? (
              <FormInput
                control={newPasswordForm.control}
                name='newPassword'
                label='New password'
                type='password'
                autoFocus
              />
            ) : (
              <SpaceBetween size='m'>
                <FormSelect
                  control={signInForm.control}
                  name='clientId'
                  label='App client'
                  placeholder='Choose an app client'
                  empty='No app clients'
                  options={clientOptions}
                />
                {lacksPasswordFlow && (
                  <Alert type='warning'>
                    {USER_PASSWORD_AUTH_ALERT}{" "}
                    <Link href={cognitoRoutes.editClient(poolId, clientId)} onFollow={follow}>
                      Edit app client
                    </Link>
                  </Alert>
                )}
                <FormInput control={signInForm.control} name='username' label='Username' />
                <FormInput
                  control={signInForm.control}
                  name='password'
                  label='Password'
                  type='password'
                />
              </SpaceBetween>
            )}
          </SpaceBetween>
        </Container>
        <Container header={<Header variant='h2'>Tokens</Header>}>
          {tokens ? (
            <TokenView tokens={tokens} />
          ) : (
            <Box color='text-body-secondary'>Sign in to see the decoded tokens.</Box>
          )}
        </Container>
      </Grid>
    </FormPage>
  );
}

export function TestSignIn() {
  const { poolId = "" } = useParams();
  const pool = useUserPool(poolId);

  useBreadcrumbs([
    ...poolCrumbs(poolId, pool.data?.Name ?? poolId),
    { text: "Test sign-in", href: cognitoRoutes.testSignIn(poolId) },
  ]);
  useHelpPanel(CognitoHelp);

  const state = pageState(pool, {
    ready: Boolean(pool.data),
    notFound: pool.isError && isCognitoMissing(pool.error),
    title: `User pool ${poolId} not found`,
    backHref: cognitoRoutes.pools,
    backText: "View user pools",
  });
  if (state) return state;

  return <TestSignInView key={poolId} poolId={poolId} />;
}
