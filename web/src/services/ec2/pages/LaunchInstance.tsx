import { useEffect } from "react";
import { useWatch } from "react-hook-form";
import { useNavigate } from "react-router";
import Alert from "@cloudscape-design/components/alert";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { FormInput, FormPage, FormSelect, FormValueEditor } from "@shared/components/form";
import { notifyOutcome, useBreadcrumbs, useZodForm } from "@shared/hooks";
import { errorMessage } from "@localconsole/core/shared";
import {
  DEFAULT_INSTANCE_TYPE,
  amiWarning,
  defaultImage,
  instanceTypesFor,
  launchInstanceSchema,
  type LaunchInstanceForm,
} from "@localconsole/core/ec2";
import { OsIcon } from "../components/OsIcon.tsx";
import { useImages } from "../hooks/useImages.ts";
import { useLaunchInstance } from "../hooks/useInstances.ts";
import { ec2Routes } from "@localconsole/core/ec2";
import { ec2BaseCrumbs } from "../routes.ts";
import { SHORT_EDITOR_HEIGHT_PX } from "@shared/constants.ts";

const INITIAL_VALUES: LaunchInstanceForm = {
  name: "",
  imageId: "",
  instanceType: DEFAULT_INSTANCE_TYPE,
  userData: "",
};

export function LaunchInstance() {
  useBreadcrumbs([...ec2BaseCrumbs, { text: "Launch instance", href: ec2Routes.launchInstance }]);
  const navigate = useNavigate();
  const images = useImages();
  const launch = useLaunchInstance();
  const form = useZodForm(launchInstanceSchema, INITIAL_VALUES);

  const [imageId, instanceType] = useWatch({
    control: form.control,
    name: ["imageId", "instanceType"],
  });
  const image = images.data?.find((candidate) => candidate.ImageId === imageId);
  const warning = amiWarning(image);
  const instanceTypes = instanceTypesFor(image);

  const imageOptions = (images.data ?? []).map((image) => ({
    value: image.ImageId ?? "",
    label: `${image.Description ?? image.Name} (${image.Architecture})`,
    description: image.ImageId,
    iconSvg: <OsIcon image={image} />,
  }));
  const { getValues, setValue } = form;
  useEffect(() => {
    const initial = defaultImage(images.data ?? []);
    if (initial?.ImageId && !getValues("imageId")) setValue("imageId", initial.ImageId);
  }, [images.data, getValues, setValue]);

  useEffect(() => {
    if (!instanceTypes.includes(instanceType)) setValue("instanceType", instanceTypes[0]);
  }, [instanceTypes, instanceType, setValue]);

  const submit = form.handleSubmit((values) =>
    launch
      .mutateAsync(
        values,
        notifyOutcome({
          success: (id) => `Launched instance ${id}`,
          errorHeader: "Couldn't launch the instance",
          then: (id) => navigate(ec2Routes.instance(id)),
        }),
      )
      // Errors are already reported by notifyOutcome; the promise only tracks when sending finishes
      .catch(() => undefined),
  );

  return (
    <FormPage
      title='Launch an instance'
      description='Floci starts the instance as a container. The first time can take a minute while it pulls the image.'
      cancelHref={ec2Routes.instances}
      actionText='Launch instance'
      loading={launch.isPending}
      onSubmit={submit}
    >
      <Container header={<Header variant='h2'>Instance</Header>}>
        <SpaceBetween size='l'>
          <FormInput
            control={form.control}
            name='name'
            label='Name - optional'
            constraintText='Saved as the Name tag.'
            placeholder='web-1'
          />
          {images.isError && (
            <Alert
              type='error'
              header="Couldn't load the AMI list"
              action={<Button onClick={() => images.refetch()}>Retry</Button>}
            >
              {errorMessage(images.error)}
            </Alert>
          )}
          <FormSelect
            control={form.control}
            name='imageId'
            label='AMI'
            options={imageOptions}
            placeholder='Choose an AMI'
          />
          {warning && <Alert type='warning'>{warning}</Alert>}
          <FormSelect
            control={form.control}
            name='instanceType'
            label='Instance type'
            description="Floci limits the container's CPU and memory to this type."
            options={instanceTypes.map((type) => ({ value: type }))}
          />
          <FormValueEditor
            control={form.control}
            name='userData'
            label='User data - optional'
            description='Floci runs it after installing SSH in the container, about a minute after start. To reach an RDS database, use its endpoint from the RDS page.'
            height={SHORT_EDITOR_HEIGHT_PX}
            language='text'
          />
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}
