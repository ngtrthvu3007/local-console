import { useState } from "react";
import Checkbox from "@cloudscape-design/components/checkbox";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { lines, timeZoneLabel, UTC } from "@localconsole/core/shared";
import { LazyCodeEditor } from "@shared/components/code";
import {
  SETTINGS_PATH,
  SHORT_EDITOR_HEIGHT_PX,
  TABLE_PAGE_SIZE,
  TABLE_PAGE_SIZE_OPTIONS,
} from "@shared/constants.ts";
import {
  DARK_EDITOR_THEMES,
  DEFAULT_EDITOR_SETTINGS,
  EDITOR_FONT_SIZES_PX,
  EDITOR_TAB_SIZES,
  editorSettingsStore,
  LIGHT_EDITOR_THEMES,
} from "@shared/editorSettings.ts";
import { useBreadcrumbs } from "@shared/hooks";
import {
  applyTimeZone,
  autoRefreshStore,
  pageSizeStore,
  timeZoneStore,
  usePageSize,
} from "@shared/settings.ts";

const TITLE = "Settings";

const PAGE_SIZES = TABLE_PAGE_SIZE_OPTIONS.map((value) => ({ value, label: `${value} rows` }));
const TAB_SIZES = EDITOR_TAB_SIZES.map((value) => ({ value, label: `${value} spaces` }));
const FONT_SIZES = EDITOR_FONT_SIZES_PX.map((value) => ({ value, label: `${value} px` }));

const LOCAL_TIME = "";
const TIME_ZONES = [
  { value: LOCAL_TIME, label: `Local time (${timeZoneLabel()})` },
  ...[...new Set([UTC, ...Intl.supportedValuesOf("timeZone")])].map((value) => ({
    value,
    label: `${value} (${timeZoneLabel(undefined, value)})`,
  })),
];

const PREVIEW_CODE = lines(
  "// Try the Tab key here",
  "export const handler = async (event) => {",
  "    const total = event.items.reduce((sum, item) => sum + item.price * item.quantity, 0);",
  '    console.log("A long line, to see how it looks with and without Wrap long lines", { total, discount: null, currency: "USD", paid: true });',
  "    return { statusCode: 200, body: JSON.stringify({ total }) };",
  "};",
);

interface ChoiceProps<T> {
  label: string;
  description?: string;
  options: readonly { value: T; label: string }[];
  value: T;
  defaultValue: T;
  searchable?: boolean;
  onChange: (value: T) => void;
}

function Choice<T extends string | number>({
  label,
  description,
  options,
  value,
  defaultValue,
  searchable,
  onChange,
}: ChoiceProps<T>) {
  const items = options.map((option) => ({
    value: String(option.value),
    label: option.value === defaultValue ? `${option.label} (default)` : option.label,
  }));

  return (
    <FormField label={label} description={description}>
      <Select
        filteringType={searchable ? "auto" : "none"}
        options={items}
        // A browser update can rename a time zone that was chosen before
        selectedOption={
          items.find((item) => item.value === String(value)) ?? { value: String(value) }
        }
        onChange={({ detail }) => {
          const chosen = options.find(
            (option) => String(option.value) === detail.selectedOption.value,
          );
          if (chosen) onChange(chosen.value);
        }}
      />
    </FormField>
  );
}

function EditorSettings() {
  const settings = editorSettingsStore.use();
  const [code, setCode] = useState(PREVIEW_CODE);
  const { lightTheme, darkTheme, tabSize, fontSizePx, wrapLines } = settings;
  const change = (changes: Partial<typeof settings>) =>
    editorSettingsStore.set({ ...settings, ...changes });

  return (
    <SpaceBetween size='l'>
      <ColumnLayout columns={2}>
        <Choice
          label='Light theme'
          options={LIGHT_EDITOR_THEMES}
          value={lightTheme}
          defaultValue={DEFAULT_EDITOR_SETTINGS.lightTheme}
          onChange={(value) => change({ lightTheme: value })}
        />
        <Choice
          label='Dark theme'
          options={DARK_EDITOR_THEMES}
          value={darkTheme}
          defaultValue={DEFAULT_EDITOR_SETTINGS.darkTheme}
          onChange={(value) => change({ darkTheme: value })}
        />
        <Choice
          label='Tab size'
          options={TAB_SIZES}
          value={tabSize}
          defaultValue={DEFAULT_EDITOR_SETTINGS.tabSize}
          onChange={(value) => change({ tabSize: value })}
        />
        <Choice
          label='Font size'
          options={FONT_SIZES}
          value={fontSizePx}
          defaultValue={DEFAULT_EDITOR_SETTINGS.fontSizePx}
          onChange={(value) => change({ fontSizePx: value })}
        />
      </ColumnLayout>
      <Checkbox
        checked={wrapLines}
        onChange={({ detail }) => change({ wrapLines: detail.checked })}
      >
        Wrap long lines
      </Checkbox>
      <FormField label='Preview' stretch>
        <LazyCodeEditor
          // An editor reads these only when it opens
          key={`${tabSize}-${fontSizePx}-${wrapLines}`}
          value={code}
          onChange={setCode}
          language='javascript'
          height={SHORT_EDITOR_HEIGHT_PX}
        />
      </FormField>
    </SpaceBetween>
  );
}

export function Settings() {
  const pageSize = usePageSize();
  const autoRefresh = autoRefreshStore.use();
  const timeZone = timeZoneStore.use();

  useBreadcrumbs([{ text: TITLE, href: SETTINGS_PATH }]);

  return (
    <ContentLayout
      header={
        <Header variant='h1' description='Saved in this browser only.'>
          {TITLE}
        </Header>
      }
    >
      <SpaceBetween size='l'>
        <Container header={<Header variant='h2'>Tables</Header>}>
          <Choice
            label='Rows per page'
            description='A table can still have its own, in its Preferences.'
            options={PAGE_SIZES}
            value={pageSize}
            defaultValue={TABLE_PAGE_SIZE}
            onChange={pageSizeStore.set}
          />
        </Container>
        <Container header={<Header variant='h2'>Auto refresh</Header>}>
          <Checkbox
            checked={autoRefresh}
            description='For mailboxes, queues and logs. You can still turn it off on each page.'
            onChange={({ detail }) => autoRefreshStore.set(detail.checked)}
          >
            Turn on Auto refresh when a page opens
          </Checkbox>
        </Container>
        <Container header={<Header variant='h2'>Dates and times</Header>}>
          <Choice
            label='Time zone'
            description='Local time is the time of the computer you use.'
            options={TIME_ZONES}
            value={timeZone}
            defaultValue={LOCAL_TIME}
            searchable
            onChange={(zone) => {
              timeZoneStore.set(zone);
              applyTimeZone();
            }}
          />
        </Container>
        <Container
          header={
            <Header variant='h2' description='For the boxes where you edit code, JSON or text.'>
              Code editor
            </Header>
          }
        >
          <EditorSettings />
        </Container>
      </SpaceBetween>
    </ContentLayout>
  );
}
