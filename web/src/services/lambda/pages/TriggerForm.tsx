import { useNavigate, useParams } from "react-router";
import Button from "@cloudscape-design/components/button";
import { pageState } from "@shared/components";
import { notifyOutcome, useBreadcrumbs, useFollow } from "@shared/hooks";
import {
  FUNCTION_TABS,
  lambdaRoutes,
  TRIGGER_SOURCES,
  type TriggerFormOutput,
} from "@localconsole/core/lambda";
import { s3Routes } from "@localconsole/core/s3";
import { AddTriggerForm } from "../components/AddTriggerForm.tsx";
import { EditTriggerForm } from "../components/EditTriggerForm.tsx";
import { useFunction } from "../hooks/useFunctions.ts";
import { useAddTrigger, useEditTrigger, useTriggers } from "../hooks/useTriggers.ts";
import { functionCrumbs } from "../routes.ts";
import { editableMappingId } from "../triggerSelection.ts";

function UploadButton({ bucket }: { bucket: string }) {
  const follow = useFollow();

  return (
    <Button href={s3Routes.upload(bucket)} onFollow={follow}>
      Upload a file
    </Button>
  );
}

interface ViewProps {
  functionName: string;
  functionArn: string;
  uuid?: string;
}

function TriggerFormView({ functionName, functionArn, uuid }: ViewProps) {
  const navigate = useNavigate();
  const triggers = useTriggers(functionName, functionArn);
  const addTrigger = useAddTrigger(functionName, functionArn);
  const editTrigger = useEditTrigger(functionName);
  const triggersHref = lambdaRoutes.function(functionName, FUNCTION_TABS.triggers);
  const backToTriggers = () => navigate(triggersHref);

  const edited = uuid ? triggers.data?.find((row) => editableMappingId(row) === uuid) : undefined;

  // Adding works without the list, and a refetch must not drop what was typed
  const canAdd = !uuid && triggers.isFetched;
  const state = canAdd
    ? undefined
    : pageState(triggers, {
        ready: Boolean(triggers.data),
        notFound: Boolean(uuid && triggers.data && !edited),
        title: `Trigger ${uuid} not found`,
        backHref: triggersHref,
        backText: "View triggers",
      });
  if (state) return state;

  if (edited) {
    return (
      <EditTriggerForm
        row={edited}
        saving={editTrigger.isPending}
        cancelHref={triggersHref}
        onSave={({ batchSize, options }) =>
          editTrigger.mutate(
            { row: edited, batchSize, options },
            notifyOutcome({
              success: `Updated trigger ${edited.resource}`,
              errorHeader: "Couldn't update the trigger",
              then: backToTriggers,
            }),
          )
        }
      />
    );
  }

  const add = (values: TriggerFormOutput) =>
    addTrigger.mutate(
      values,
      notifyOutcome({
        success: `Added ${TRIGGER_SOURCES[values.source]} trigger`,
        successAction: values.source === "s3" ? <UploadButton bucket={values.bucket} /> : undefined,
        errorHeader: "Couldn't add the trigger",
        then: backToTriggers,
      }),
    );

  return (
    <AddTriggerForm
      linkedSourceArns={(triggers.data ?? []).flatMap((row) => row.mapping?.EventSourceArn ?? [])}
      saving={addTrigger.isPending}
      cancelHref={triggersHref}
      onSave={add}
    />
  );
}

export function TriggerForm() {
  const { name = "", uuid } = useParams();
  const details = useFunction(name);
  const functionArn = details.data?.Configuration?.FunctionArn;

  useBreadcrumbs([
    ...functionCrumbs(name),
    uuid
      ? { text: "Edit trigger", href: lambdaRoutes.editTrigger(name, uuid) }
      : { text: "Add trigger", href: lambdaRoutes.createTrigger(name) },
  ]);

  const state = pageState(details, {
    ready: Boolean(functionArn),
    title: `Function ${name} not found`,
    backHref: lambdaRoutes.functions,
    backText: "View functions",
  });
  if (state || !functionArn) return state;

  return <TriggerFormView functionName={name} functionArn={functionArn} uuid={uuid} />;
}
