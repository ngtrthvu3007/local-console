import { useWatch } from "react-hook-form";
import Alert from "@cloudscape-design/components/alert";
import SpaceBetween from "@cloudscape-design/components/space-between";
import {
  FormAutosuggest,
  FormCheckbox,
  FormInput,
  FormRadioGroup,
  FormSelect,
} from "@shared/components/form/FormFields.tsx";
import { FormModal } from "@shared/components/form/FormModal.tsx";
import { notifyBulkOutcome } from "@shared/hooks/useNotify.ts";
import { useZodForm } from "@shared/hooks/useZodForm.ts";
import {
  API_TYPES,
  API_VERSIONS,
  AUTH_NONE,
  CONNECT_ROUTE,
  DEFAULT_KEY,
  DISCONNECT_ROUTE,
  LOCKED_INTEGRATION,
  METHOD_ORDER,
  ONE_WAY_ROUTES,
  ROUTE_FORM_DEFAULTS,
  ROUTE_KEY_HINT,
  ROUTE_PATH_HINT,
  TWO_WAY_LABEL,
  TWO_WAY_LOCKED,
  SELECTION_EXPRESSION_REPLIES,
  routeFormOf,
  routeSchema,
  type ApiType,
  type RouteRow,
} from "@localconsole/core/apigateway";
import { useAuthorizers, useSaveRoute } from "../hooks/useApiDetail.ts";
import { LambdaFunctionFields } from "./LambdaFunctionFields.tsx";
import { INTEGRATION_ITEMS, authorizationOptions } from "./MethodModal.tsx";

const METHOD_OPTIONS = METHOD_ORDER.map((name) => ({ value: name }));
const WEBSOCKET_KEYS = [CONNECT_ROUTE, DISCONNECT_ROUTE, DEFAULT_KEY].map((value) => ({ value }));

interface Props {
  apiId: string;
  apiType: ApiType;
  existingKeys: readonly string[];
  route?: RouteRow;
  onDismiss: () => void;
}

export function RouteModal({ apiId, apiType, existingKeys, route, onDismiss }: Props) {
  const saveRoute = useSaveRoute(apiId, apiType);
  const authorizers = useAuthorizers(API_VERSIONS.v2, apiId);
  const others = existingKeys.filter((key) => key !== route?.key);
  const initial = route ? routeFormOf(apiType, route) : ROUTE_FORM_DEFAULTS;
  const form = useZodForm(routeSchema(apiType, others), initial);
  const [integration, isDefault, routeKey] = useWatch({
    control: form.control,
    name: ["integration", "isDefault", "routeKey"],
  });
  const webSocket = apiType === API_TYPES.websocket;
  const hasTwoWay = webSocket && !ONE_WAY_ROUTES.includes(routeKey);
  const hasAuthorizer = !webSocket || routeKey === CONNECT_ROUTE;

  const submit = form.handleSubmit((values) => {
    const authorization = hasAuthorizer ? values.authorization : AUTH_NONE;
    saveRoute.mutate(
      { route, values: { ...values, authorization } },
      notifyBulkOutcome({
        success: () => `${route ? "Saved" : "Created"} route ${values.routeKey}`,
        errorHeader: `Couldn't save route ${values.routeKey}`,
        then: onDismiss,
      }),
    );
  });

  return (
    <FormModal
      header={route ? "Edit route" : "Create route"}
      actionText={route ? "Save" : "Create"}
      loading={saveRoute.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      {webSocket ? (
        <FormAutosuggest
          control={form.control}
          name='routeKey'
          label='Route key'
          constraintText={ROUTE_KEY_HINT}
          placeholder='sendMessage'
          options={WEBSOCKET_KEYS}
          enteredTextLabel={(value) => `Use: ${value}`}
        />
      ) : (
        <SpaceBetween size='m'>
          <FormCheckbox
            control={form.control}
            name='isDefault'
            text='$default route'
            description='Catches requests no other route matches.'
          />
          {!isDefault && (
            <SpaceBetween size='m'>
              <FormSelect
                control={form.control}
                name='method'
                label='Method'
                options={METHOD_OPTIONS}
              />
              <FormInput
                control={form.control}
                name='path'
                label='Path'
                constraintText={ROUTE_PATH_HINT}
                placeholder='/items/{id}'
              />
            </SpaceBetween>
          )}
        </SpaceBetween>
      )}
      {integration === "other" ? (
        <Alert type='info'>{LOCKED_INTEGRATION}</Alert>
      ) : (
        <SpaceBetween size='m'>
          {!webSocket && (
            <FormRadioGroup
              control={form.control}
              name='integration'
              label='Integration'
              items={INTEGRATION_ITEMS}
            />
          )}
          {integration === "lambda" ? (
            <LambdaFunctionFields
              control={form.control}
              functionName='functionArn'
              grantName='grant'
              label='Lambda function'
              currentArn={initial.functionArn}
            />
          ) : (
            <FormInput
              control={form.control}
              name='url'
              label='URL'
              constraintText='HTTP proxy: the request goes to this URL.'
              placeholder='https://example.com'
            />
          )}
        </SpaceBetween>
      )}
      {hasTwoWay && (
        <FormCheckbox
          control={form.control}
          name='twoWay'
          text={TWO_WAY_LABEL}
          description={
            route?.twoWay
              ? `${TWO_WAY_LOCKED} ${SELECTION_EXPRESSION_REPLIES}`
              : SELECTION_EXPRESSION_REPLIES
          }
          disabled={route?.twoWay}
        />
      )}
      {hasAuthorizer && (
        <FormSelect
          control={form.control}
          name='authorization'
          label='Authorization'
          options={authorizationOptions(authorizers.data)}
        />
      )}
    </FormModal>
  );
}
