import type { ReactNode } from "react";
import Button from "@cloudscape-design/components/button";
import Form from "@cloudscape-design/components/form";
import Header from "@cloudscape-design/components/header";
import { useFollow } from "../../hooks/useFollow.ts";
import { useSubmitOnce } from "../../hooks/useSubmitOnce.ts";
import { ResponsiveActions } from "../ResponsiveActions.tsx";

interface Props {
  title: string;
  description?: ReactNode;
  cancelHref: string;
  actionText: string;
  loading?: boolean;
  disabledReason?: string;
  onSubmit: () => Promise<unknown>;
  children: ReactNode;
}

export function FormPage(props: Props) {
  const {
    title,
    description,
    cancelHref,
    actionText,
    loading,
    disabledReason,
    onSubmit,
    children,
  } = props;

  const follow = useFollow();
  const submitOnce = useSubmitOnce(onSubmit);

  const actions = (
    <ResponsiveActions footer>
      <Button variant='link' href={cancelHref} onFollow={follow}>
        Cancel
      </Button>
      <Button
        variant='primary'
        formAction='submit'
        loading={loading}
        disabled={Boolean(disabledReason)}
        disabledReason={disabledReason}
      >
        {actionText}
      </Button>
    </ResponsiveActions>
  );

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submitOnce();
      }}
    >
      <Form
        header={
          <Header variant='h1' description={description}>
            {title}
          </Header>
        }
        actions={actions}
      >
        {children}
      </Form>
    </form>
  );
}
