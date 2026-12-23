import { useWatch, useFieldArray } from "react-hook-form";
import { useNavigate } from "react-router";
import AttributeEditor from "@cloudscape-design/components/attribute-editor";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { FormRadioGroup, FormInput } from "@shared/components/form/FormFields.tsx";
import { FormPage } from "@shared/components/form/FormPage.tsx";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";
import { useZodForm } from "@shared/hooks/useZodForm.ts";
import { KeyFields } from "../components/KeyFields.tsx";
import { FormKeySelect } from "../../kms/components/KeySelect.tsx";
import { defaultKeyLabel } from "@localconsole/core/kms";
import {
  CREATE_TABLE_DEFAULTS,
  DYNAMODB_KEY_SERVICE,
  EMPTY_KEY,
  TABLE_ENCRYPTION,
  TABLE_NAME_LENGTH,
  createTableSchema,
  dynamodbRoutes,
  toCreateTableInput,
} from "@localconsole/core/dynamodb";
import { useCreateTable } from "../hooks/useTables.ts";
import { dynamodbBaseCrumbs } from "../routes.ts";

const NAME_CONSTRAINT = `${TABLE_NAME_LENGTH.min}–${TABLE_NAME_LENGTH.max} characters: letters, numbers, underscores, hyphens and dots.`;
const EMPTY_INDEX = { name: "", partitionKey: EMPTY_KEY, sortKey: EMPTY_KEY };

const ENCRYPTION_ITEMS = [
  {
    value: TABLE_ENCRYPTION.awsOwned,
    label: "Owned by Amazon DynamoDB",
    description: "Default. No KMS key.",
  },
  {
    value: TABLE_ENCRYPTION.awsManaged,
    label: "AWS managed key",
    description: "The aws/dynamodb key.",
  },
  {
    value: TABLE_ENCRYPTION.customer,
    label: "Customer managed key",
    description: "A KMS key you choose.",
  },
];

export function CreateTable() {
  useBreadcrumbs([
    ...dynamodbBaseCrumbs,
    { text: "Create table", href: dynamodbRoutes.createTable },
  ]);
  const navigate = useNavigate();
  const createTable = useCreateTable();
  const form = useZodForm(createTableSchema, CREATE_TABLE_DEFAULTS);
  const indexes = useFieldArray({ control: form.control, name: "indexes" });
  const encryption = useWatch({ control: form.control, name: "encryption" });
  const indexErrors = form.formState.errors.indexes;

  const submit = form.handleSubmit((values) =>
    createTable.mutate(
      toCreateTableInput(values),
      notifyOutcome({
        success: `Created table ${values.name}`,
        errorHeader: `Couldn't create ${values.name}`,
        then: () => navigate(dynamodbRoutes.table(values.name)),
      }),
    ),
  );

  const tableDetails = (
    <Container
      header={
        <Header
          variant='h2'
          description='On-demand capacity. Turn on TTL and streams later in Settings.'
        >
          Table details
        </Header>
      }
    >
      <SpaceBetween size='l'>
        <FormInput
          control={form.control}
          name='name'
          label='Table name'
          constraintText={NAME_CONSTRAINT}
          placeholder='orders'
          autoFocus
        />
        <KeyFields
          control={form.control}
          path='partitionKey'
          label='Partition key'
          placeholder='pk'
        />
        <KeyFields
          control={form.control}
          path='sortKey'
          label='Sort key'
          optional
          description='Leave the name empty for a table with a partition key only.'
          placeholder='sk'
        />
      </SpaceBetween>
    </Container>
  );

  const indexDefinition = [
    {
      label: "Index name",
      control: (_index: unknown, position: number) => (
        <FormInput
          control={form.control}
          name={`indexes.${position}.name`}
          placeholder='status-index'
        />
      ),
    },
    {
      label: "Partition key",
      control: (_index: unknown, position: number) => (
        <KeyFields
          control={form.control}
          path={`indexes.${position}.partitionKey`}
          placeholder='status'
        />
      ),
    },
    {
      label: "Sort key - optional",
      control: (_index: unknown, position: number) => (
        <KeyFields control={form.control} path={`indexes.${position}.sortKey`} />
      ),
    },
  ];

  const encryptionSection = (
    <Container header={<Header variant='h2'>Encryption at rest</Header>}>
      <SpaceBetween size='l'>
        <FormRadioGroup control={form.control} name='encryption' items={ENCRYPTION_ITEMS} />
        {encryption === TABLE_ENCRYPTION.customer && (
          <FormKeySelect
            control={form.control}
            name='kmsKeyId'
            label='Encryption key'
            defaultLabel={defaultKeyLabel(DYNAMODB_KEY_SERVICE)}
          />
        )}
      </SpaceBetween>
    </Container>
  );

  const globalIndexes = (
    <Container
      header={
        <Header
          variant='h2'
          counter={`(${indexes.fields.length})`}
          description='Query items by other attributes. Every attribute is copied to the index.'
        >
          Global secondary indexes - optional
        </Header>
      }
    >
      <AttributeEditor
        items={indexes.fields}
        definition={indexDefinition}
        addButtonText='Add index'
        removeButtonText='Remove'
        empty='No indexes.'
        additionalInfo={indexErrors?.root?.message}
        onAddButtonClick={() => indexes.append(EMPTY_INDEX)}
        onRemoveButtonClick={({ detail }) => indexes.remove(detail.itemIndex)}
      />
    </Container>
  );

  return (
    <FormPage
      title='Create table'
      cancelHref={dynamodbRoutes.tables}
      actionText='Create table'
      loading={createTable.isPending}
      onSubmit={submit}
    >
      <SpaceBetween size='l'>
        {tableDetails}
        {globalIndexes}
        {encryptionSection}
      </SpaceBetween>
    </FormPage>
  );
}
