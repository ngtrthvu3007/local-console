import { ResponsiveActions } from "@shared/components/ResponsiveActions.tsx";
import { useState } from "react";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import KeyValuePairs from "@cloudscape-design/components/key-value-pairs";
import RadioGroup from "@cloudscape-design/components/radio-group";
import SegmentedControl from "@cloudscape-design/components/segmented-control";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Toggle from "@cloudscape-design/components/toggle";
import { jsonHighlightIfValid } from "@shared/codeHighlight.ts";
import { CodeSnippet } from "@shared/components/CodeSnippet.tsx";
import { LazyCodeEditor } from "@shared/components/LazyCodeEditor.tsx";
import { NOT_AVAILABLE, jsonError, prettyJson } from "@localconsole/core/shared";
import { PHONE_MAX_WIDTH_PX } from "@shared/constants.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { notifyError, notifySuccess } from "@shared/hooks/useNotify.ts";
import {
  DEFAULT_EVENT_TEMPLATE,
  INVOCATION_TYPES,
  eventTemplates,
  type EventTemplateName,
  type InvocationType,
  testEventNameSchema,
  type InvokeResult,
  withParsedBody,
} from "@localconsole/core/lambda";
import { useInvoke } from "../hooks/useInvoke.ts";
import { useTestEvents } from "../hooks/useTestEvents.ts";

const EVENT_MODES = { create: "create", saved: "saved" } as const;
type EventMode = (typeof EVENT_MODES)[keyof typeof EVENT_MODES];

const INVOCATION_OPTIONS = [
  { id: INVOCATION_TYPES.sync, text: "Synchronous" },
  { id: INVOCATION_TYPES.async, text: "Asynchronous" },
];

const EDITOR_HEIGHT_PX = 240;
const RESULT_COLUMNS = 2;
const EMPTY_EVENT = "{}";

interface Props {
  functionName: string;
  hasUndeployedChanges: boolean;
  onOpenMonitor: () => void;
}

function InvokeResultView({
  result,
  onOpenMonitor,
}: {
  result: InvokeResult;
  onOpenMonitor: () => void;
}) {
  const [parseBody, setParseBody] = useState(true);

  if (result.status === "accepted") {
    return (
      <Alert type='info' header='Invocation accepted (202)'>
        The function runs in the background.{" "}
        <Button variant='inline-link' onClick={onOpenMonitor}>
          See its logs in Monitor
        </Button>
      </Alert>
    );
  }

  // A handler error or timeout is the invocation's result, not a console error
  const succeeded = result.status === "succeeded";
  const parsedResponse = withParsedBody(result.response ?? "");
  const shownResponse = parsedResponse && parseBody ? parsedResponse : result.response;

  const summary = [
    { label: "Duration", value: `${result.durationMs} ms (measured in the browser)` },
    { label: "Request ID", value: result.requestId ?? NOT_AVAILABLE },
  ];

  return (
    <Alert
      type={succeeded ? "success" : "error"}
      header={`Execution result: ${succeeded ? "succeeded" : "failed"}`}
    >
      <SpaceBetween size='m'>
        <KeyValuePairs columns={RESULT_COLUMNS} items={summary} />
        {/* Stacked like the AWS Console: long log lines and stack traces get cut off side by side */}
        <FormField label='Response' stretch>
          <SpaceBetween size='xs'>
            {parsedResponse && (
              <Toggle checked={parseBody} onChange={({ detail }) => setParseBody(detail.checked)}>
                Parse body as JSON
              </Toggle>
            )}
            <CodeSnippet
              code={shownResponse}
              highlight={jsonHighlightIfValid(shownResponse)}
              ariaLabel='Response'
            />
          </SpaceBetween>
        </FormField>
        <FormField label='Log output' stretch>
          <CodeSnippet code={result.logs || "No log output."} wrap ariaLabel='Log output' />
        </FormField>
      </SpaceBetween>
    </Alert>
  );
}

export function TestTab({ functionName, hasUndeployedChanges, onOpenMonitor }: Props) {
  const { region } = useLoadedConfig();
  const templates = eventTemplates(region);
  const testEvents = useTestEvents(functionName);
  const savedNames = Object.keys(testEvents.events).sort();
  const invoke = useInvoke(functionName);
  // Read at render time: resizing only applies on the next render
  const narrow = window.innerWidth <= PHONE_MAX_WIDTH_PX;

  const [savedName, setSavedName] = useState<string>();
  const [newName, setNewName] = useState("");
  const [nameError, setNameError] = useState<string>();
  const [templateName, setTemplateName] = useState<EventTemplateName>(DEFAULT_EVENT_TEMPLATE);
  const [invocationType, setInvocationType] = useState<InvocationType>(INVOCATION_TYPES.sync);
  const [eventJson, setEventJson] = useState(() => prettyJson(templates[DEFAULT_EVENT_TEMPLATE]));

  const syntaxError = jsonError(eventJson);

  const openSaved = (name: string) => {
    setSavedName(name);
    setEventJson(testEvents.events[name]);
  };

  const chooseMode = (nextMode: EventMode) =>
    nextMode === EVENT_MODES.saved ? openSaved(savedNames[0]) : setSavedName(undefined);

  const chooseTemplate = (name: EventTemplateName) => {
    setTemplateName(name);
    setEventJson(prettyJson(templates[name]));
  };

  const save = () => {
    if (savedName !== undefined) {
      testEvents.save(savedName, eventJson);
      return notifySuccess(`Saved test event ${savedName}`);
    }

    const parsed = testEventNameSchema(savedNames).safeParse(newName);
    if (!parsed.success) return setNameError(parsed.error.issues[0].message);
    testEvents.save(parsed.data, eventJson);
    setNameError(undefined);
    setNewName("");
    setSavedName(parsed.data);
    notifySuccess(`Saved test event ${parsed.data}`);
  };

  const remove = () => {
    if (savedName === undefined) return;
    testEvents.remove(savedName);
    setSavedName(undefined);
    notifySuccess(`Deleted test event ${savedName}`);
  };

  const runTest = () =>
    invoke.mutate(
      { payload: eventJson.trim() || EMPTY_EVENT, invocationType },
      { onError: (error) => notifyError(error, `Couldn't invoke ${functionName}`) },
    );

  const modeItems = [
    { value: EVENT_MODES.create, label: "Create new event" },
    { value: EVENT_MODES.saved, label: "Edit saved event", disabled: !savedNames.length },
  ];

  const savedOptions = savedNames.map((name) => ({ value: name }));
  const templateOptions = Object.keys(templates).map((name) => ({ value: name }));

  const eventPicker =
    savedName !== undefined ? (
      <FormField label='Saved event'>
        <Select
          options={savedOptions}
          selectedOption={{ value: savedName, label: savedName }}
          onChange={({ detail }) => openSaved(detail.selectedOption.value!)}
        />
      </FormField>
    ) : (
      <ColumnLayout columns={2}>
        <FormField
          label='Event name'
          constraintText='Needed only to save the event.'
          errorText={nameError}
        >
          <Input
            value={newName}
            placeholder='my-event'
            onChange={({ detail }) => setNewName(detail.value)}
          />
        </FormField>
        <FormField label='Template'>
          <Select
            options={templateOptions}
            selectedOption={{ value: templateName, label: templateName }}
            onChange={({ detail }) =>
              chooseTemplate(detail.selectedOption.value as EventTemplateName)
            }
          />
        </FormField>
      </ColumnLayout>
    );

  const actionButtons = (
    <>
      <Button disabled={savedName === undefined} onClick={remove}>
        Delete
      </Button>
      <Button disabled={Boolean(syntaxError)} onClick={save}>
        Save
      </Button>
      <Button
        variant='primary'
        disabled={Boolean(syntaxError)}
        loading={invoke.isPending}
        onClick={runTest}
      >
        Test
      </Button>
    </>
  );

  const header = (
    <Header
      variant='h2'
      description='Saved events are kept in this browser only.'
      actions={narrow ? undefined : <ResponsiveActions>{actionButtons}</ResponsiveActions>}
    >
      Test event
    </Header>
  );

  return (
    <SpaceBetween size='l'>
      <Container header={header}>
        <SpaceBetween size='l'>
          {hasUndeployedChanges && (
            <Alert type='warning' header='Deploy your changes first'>
              The code tab has changes that aren't deployed. Tests run the deployed code.
            </Alert>
          )}
          <FormField label='Event'>
            <RadioGroup
              direction='horizontal'
              items={modeItems}
              value={savedName === undefined ? EVENT_MODES.create : EVENT_MODES.saved}
              onChange={({ detail }) => chooseMode(detail.value as EventMode)}
            />
          </FormField>
          {eventPicker}
          <FormField label='Invocation'>
            <SegmentedControl
              options={INVOCATION_OPTIONS}
              selectedId={invocationType}
              onChange={({ detail }) => setInvocationType(detail.selectedId as InvocationType)}
            />
          </FormField>
          <FormField label='Event JSON' stretch errorText={syntaxError}>
            <LazyCodeEditor value={eventJson} onChange={setEventJson} height={EDITOR_HEIGHT_PX} />
          </FormField>
          {narrow && <ResponsiveActions toolbar>{actionButtons}</ResponsiveActions>}
          {invoke.isPending && (
            <Box color='text-body-secondary'>
              First run of a runtime may take a while: Floci downloads its image.
            </Box>
          )}
        </SpaceBetween>
      </Container>
      {invoke.data && <InvokeResultView result={invoke.data} onOpenMonitor={onOpenMonitor} />}
    </SpaceBetween>
  );
}
