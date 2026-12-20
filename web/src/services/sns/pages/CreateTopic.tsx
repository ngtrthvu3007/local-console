import { useWatch } from "react-hook-form";
import { useNavigate } from "react-router";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import SpaceBetween from "@cloudscape-design/components/space-between";
import {
  FormToggle,
  FormCheckbox,
  FormInput,
  FormTiles,
} from "@shared/components/form/FormFields.tsx";
import { FormPage } from "@shared/components/form/FormPage.tsx";
import { NAME_TAKEN_ERROR } from "@shared/constants.ts";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";
import { useZodForm } from "@shared/hooks/useZodForm.ts";
import {
  CREATE_TOPIC_DEFAULTS,
  FIFO_SUFFIX,
  SNS_KEY_SERVICE,
  TOPIC_NAME_MAX_LENGTH,
  TOPIC_TYPES,
  createTopicSchema,
  topicExistsMessage,
  type CreateTopicForm,
  snsRoutes,
} from "@localconsole/core/sns";
import { FormKeySelect } from "../../kms/components/KeySelect.tsx";
import { defaultKeyLabel } from "@localconsole/core/kms";
import { useCreateTopic } from "../hooks/useTopics.ts";
import { useSnsService } from "../hooks/useSnsService.ts";
import { snsBaseCrumbs } from "../routes.ts";

const NAME_CONSTRAINT = `Up to ${TOPIC_NAME_MAX_LENGTH} characters: letters, numbers, hyphens and underscores. A FIFO topic name ends with ${FIFO_SUFFIX}.`;

const TYPE_ITEMS = [
  {
    value: "standard",
    label: TOPIC_TYPES.standard,
    description: "Best-effort order, at-least-once delivery.",
  },
  {
    value: "fifo",
    label: TOPIC_TYPES.fifo,
    description: "Strict order within a message group, no duplicates.",
  },
];

const INITIAL_VALUES: CreateTopicForm = { ...CREATE_TOPIC_DEFAULTS, name: "" };

export function CreateTopic() {
  useBreadcrumbs([...snsBaseCrumbs, { text: "Create topic", href: snsRoutes.createTopic }]);
  const navigate = useNavigate();
  const follow = useFollow();
  const sns = useSnsService();
  const createTopic = useCreateTopic();
  const form = useZodForm(createTopicSchema, INITIAL_VALUES);
  const nameTaken = form.formState.errors.name?.type === NAME_TAKEN_ERROR;
  const type = useWatch({ control: form.control, name: "type" });
  const encrypted = useWatch({ control: form.control, name: "encrypted" });

  const submit = form.handleSubmit(async (values) => {
    if (await sns.topicExists(values.name).catch(() => false))
      return form.setError("name", {
        type: NAME_TAKEN_ERROR,
        message: topicExistsMessage(values.name),
      });

    createTopic.mutate(
      values,
      notifyOutcome({
        success: `Created topic ${values.name}`,
        errorHeader: `Couldn't create ${values.name}`,
        then: () => navigate(snsRoutes.topic(values.name)),
      }),
    );
  });

  return (
    <FormPage
      title='Create topic'
      cancelHref={snsRoutes.topics}
      actionText='Create topic'
      loading={createTopic.isPending || form.formState.isSubmitting}
      onSubmit={submit}
    >
      <SpaceBetween size='l'>
        <Container header={<Header variant='h2'>Details</Header>}>
          <SpaceBetween size='l'>
            <FormTiles control={form.control} name='type' label='Type' items={TYPE_ITEMS} />
            <FormInput
              control={form.control}
              name='name'
              label='Name'
              constraintText={NAME_CONSTRAINT}
              placeholder={type === "fifo" ? `order-events${FIFO_SUFFIX}` : "order-events"}
              description={
                nameTaken && (
                  <Link href={snsRoutes.topic(form.getValues("name"))} onFollow={follow}>
                    Open the existing topic
                  </Link>
                )
              }
              autoFocus
            />
            {type === "fifo" && (
              <FormCheckbox
                control={form.control}
                name='contentBasedDedup'
                text='Content-based deduplication'
                description='Use a hash of the body as the deduplication ID, so publishers can leave it out.'
              />
            )}
          </SpaceBetween>
        </Container>
        <Container header={<Header variant='h2'>Encryption</Header>}>
          <SpaceBetween size='l'>
            <FormToggle
              control={form.control}
              name='encrypted'
              text='Encrypt messages with a KMS key'
            />
            {encrypted && (
              <FormKeySelect
                control={form.control}
                name='kmsKeyId'
                label='Encryption key'
                defaultLabel={defaultKeyLabel(SNS_KEY_SERVICE)}
              />
            )}
          </SpaceBetween>
        </Container>
      </SpaceBetween>
    </FormPage>
  );
}
