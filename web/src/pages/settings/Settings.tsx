import Checkbox from "@cloudscape-design/components/checkbox";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { timeZoneLabel, UTC } from "@localconsole/core/shared";
import { SETTINGS_PATH, TABLE_PAGE_SIZE, TABLE_PAGE_SIZE_OPTIONS } from "@shared/constants.ts";
import { useBreadcrumbs } from "@shared/hooks";
import {
  applyTimeZone,
  autoRefreshStore,
  pageSizeStore,
  parsePageSize,
  parseTimeZone,
  timeZoneStore,
  usePageSize,
} from "@shared/settings.ts";

const TITLE = "Settings";
const PAGE_SIZE_CHOICES = TABLE_PAGE_SIZE_OPTIONS.map((size) => ({
  value: String(size),
  label: `${size} rows${size === TABLE_PAGE_SIZE ? " (default)" : ""}`,
}));

const LOCAL_TIME = { value: "", label: `Local time (${timeZoneLabel()}) (default)` };
const zoneOption = (name: string) => ({
  value: name,
  label: `${name} (${timeZoneLabel(undefined, name)})`,
});
const TIME_ZONE_CHOICES = [
  LOCAL_TIME,
  ...[...new Set([UTC, ...Intl.supportedValuesOf("timeZone")])].map(zoneOption),
];

export function Settings() {
  const pageSize = String(usePageSize());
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
          <FormField
            label='Rows per page'
            description='A table can still have its own, in its Preferences.'
          >
            <Select
              options={PAGE_SIZE_CHOICES}
              selectedOption={PAGE_SIZE_CHOICES.find(({ value }) => value === pageSize) ?? null}
              onChange={({ detail }) =>
                pageSizeStore.set(parsePageSize(detail.selectedOption.value ?? null))
              }
            />
          </FormField>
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
          <FormField
            label='Time zone'
            description='Local time is the time of the computer you use.'
          >
            <Select
              filteringType='auto'
              options={TIME_ZONE_CHOICES}
              selectedOption={timeZone ? zoneOption(timeZone) : LOCAL_TIME}
              onChange={({ detail }) => {
                timeZoneStore.set(parseTimeZone(detail.selectedOption.value ?? null));
                applyTimeZone();
              }}
            />
          </FormField>
        </Container>
      </SpaceBetween>
    </ContentLayout>
  );
}
