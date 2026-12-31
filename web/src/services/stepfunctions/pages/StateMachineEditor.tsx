import { useNavigate, useParams } from "react-router";
import Container from "@cloudscape-design/components/container";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { pageState, StackLink } from "@shared/components";
import { FormInput, FormPage, FormTiles, FormValueEditor } from "@shared/components/form";
import { LeaveModal } from "@shared/components/modal";
import {
  notifyOutcome,
  skipLeaveGuard,
  useBreadcrumbs,
  useFreshRead,
  useHelpPanel,
  useLeaveGuard,
  useZodForm,
} from "@shared/hooks";
import { reformatJson } from "@localconsole/core/shared";
import {
  DEFAULT_DEFINITION,
  editStateMachineSchema,
  isStateMachineMissing,
  type StateMachineDetails,
  type StateMachineForm,
  stateMachineSchema,
  stepfunctionsRoutes,
} from "@localconsole/core/stepfunctions";
import { STATE_MACHINE_TYPE_LABELS } from "../constants.ts";
import { StepFunctionsHelp } from "../help.tsx";
import {
  useCreateStateMachine,
  useStateMachine,
  useUpdateStateMachine,
} from "../hooks/useStateMachines.ts";
import { stateMachineCrumbs, stateMachinesCrumbs } from "../routes.ts";

const EDITOR_HEIGHT_PX = 480;
const CREATE_TEXT = "Create state machine";
const LEAVE_TEXT = "Your changes to the state machine aren't saved and will be lost.";
const NEW_STATE_MACHINE: StateMachineForm = {
  name: "",
  type: "STANDARD",
  definition: DEFAULT_DEFINITION,
};
const TYPE_TILES = [
  {
    value: "STANDARD",
    label: STATE_MACHINE_TYPE_LABELS.STANDARD,
    description: "Keeps the history of every execution.",
  },
  {
    value: "EXPRESS",
    label: STATE_MACHINE_TYPE_LABELS.EXPRESS,
    description: "For many short executions.",
  },
];

export function CreateStateMachine() {
  const navigate = useNavigate();
  const create = useCreateStateMachine();
  const form = useZodForm(stateMachineSchema, NEW_STATE_MACHINE);
  const { control } = form;

  useBreadcrumbs([
    ...stateMachinesCrumbs,
    { text: CREATE_TEXT, href: stepfunctionsRoutes.createStateMachine },
  ]);
  useHelpPanel(StepFunctionsHelp);

  const submit = form.handleSubmit((values) =>
    create.mutate(
      values,
      notifyOutcome({
        success: `Created state machine ${values.name}`,
        errorHeader: `Couldn't create ${values.name}`,
        then: () => navigate(stepfunctionsRoutes.stateMachine(values.name), skipLeaveGuard),
      }),
    ),
  );
  const leaveBlocker = useLeaveGuard(form.formState.isDirty);

  return (
    <>
      <FormPage
        title={CREATE_TEXT}
        cancelHref={stepfunctionsRoutes.stateMachines}
        actionText={CREATE_TEXT}
        loading={create.isPending}
        onSubmit={submit}
      >
        <Container>
          <SpaceBetween size='l'>
            <FormInput
              control={control}
              name='name'
              label='Name'
              placeholder='order-flow'
              autoFocus
            />
            <FormTiles control={control} name='type' label='Type' items={TYPE_TILES} />
            <FormValueEditor
              control={control}
              name='definition'
              label='Definition'
              language='json'
              height={EDITOR_HEIGHT_PX}
            />
          </SpaceBetween>
        </Container>
      </FormPage>
      <LeaveModal blocker={leaveBlocker}>{LEAVE_TEXT}</LeaveModal>
    </>
  );
}

function Editor({ machine }: { machine: StateMachineDetails }) {
  const { name, arn } = machine;
  const navigate = useNavigate();
  const update = useUpdateStateMachine(machine);
  const form = useZodForm(editStateMachineSchema, { definition: reformatJson(machine.definition) });
  const detailHref = stepfunctionsRoutes.stateMachine(name);

  const submit = form.handleSubmit(({ definition }) =>
    update.mutate(
      definition,
      notifyOutcome({
        success: `Saved state machine ${name}`,
        errorHeader: `Couldn't save ${name}`,
        then: () => navigate(detailHref, skipLeaveGuard),
      }),
    ),
  );
  const leaveBlocker = useLeaveGuard(form.formState.isDirty);

  return (
    <>
      <FormPage
        title={`Edit state machine ${name}`}
        description={<StackLink type='AWS::StepFunctions::StateMachine' physicalId={arn} />}
        cancelHref={detailHref}
        actionText='Save changes'
        loading={update.isPending}
        onSubmit={submit}
      >
        <Container>
          <FormValueEditor
            control={form.control}
            name='definition'
            label='Definition'
            language='json'
            height={EDITOR_HEIGHT_PX}
          />
        </Container>
      </FormPage>
      <LeaveModal blocker={leaveBlocker}>{LEAVE_TEXT}</LeaveModal>
    </>
  );
}

export function EditStateMachine() {
  const { name = "" } = useParams();
  const details = useFreshRead(useStateMachine(name));

  useBreadcrumbs([
    ...stateMachineCrumbs(name),
    { text: "Edit", href: stepfunctionsRoutes.editStateMachine(name) },
  ]);
  useHelpPanel(StepFunctionsHelp);

  const state = pageState(details, {
    ready: Boolean(details.data),
    notFound: isStateMachineMissing(details.error),
    title: `State machine ${name} not found`,
    backHref: stepfunctionsRoutes.stateMachines,
    backText: "View state machines",
  });
  if (state || !details.data) return state;

  return <Editor key={name} machine={details.data} />;
}
