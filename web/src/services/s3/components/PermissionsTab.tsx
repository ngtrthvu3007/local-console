import SpaceBetween from "@cloudscape-design/components/space-between";
import { JsonSettingEditor } from "@shared/components/JsonSettingEditor.tsx";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";
import { prettyJson, reformatJson } from "@localconsole/core/shared";
import {
  EXAMPLE_CORS_RULES,
  examplePublicReadPolicy,
  bucketPolicySchema,
  corsRulesSchema,
} from "@localconsole/core/s3";
import {
  useBucketCors,
  useBucketPolicy,
  useSaveBucketCors,
  useSaveBucketPolicy,
} from "../hooks/useBucketSettings.ts";

const POLICY_DESCRIPTION =
  "JSON policy that grants or denies access to this bucket and its objects. As on AWS, a new bucket rejects public policies like the example (AccessDenied) until its Block Public Access settings are deleted with the CLI or SDK (DeletePublicAccessBlock).";

function PolicyEditor({ bucket }: { bucket: string }) {
  const policy = useBucketPolicy(bucket);
  const savePolicy = useSaveBucketPolicy(bucket);
  const savedText = policy.data ? reformatJson(policy.data) : null;

  const save = (text: string) =>
    savePolicy.mutate(
      text,
      notifyOutcome({ success: "Saved bucket policy", errorHeader: "Couldn't save the policy" }),
    );

  const remove = (then: () => void) =>
    savePolicy.mutate(
      null,
      notifyOutcome({
        success: "Deleted bucket policy",
        errorHeader: "Couldn't delete the policy",
        then,
      }),
    );

  return (
    <JsonSettingEditor
      title='Bucket policy'
      description={POLICY_DESCRIPTION}
      savedText={savedText}
      query={policy}
      validate={(value) => bucketPolicySchema.safeParse(value).error?.issues[0]?.message}
      saving={savePolicy.isPending}
      exampleText={prettyJson(examplePublicReadPolicy(bucket))}
      onSave={save}
      onDelete={remove}
    />
  );
}

function CorsEditor({ bucket }: { bucket: string }) {
  const cors = useBucketCors(bucket);
  const saveCors = useSaveBucketCors(bucket);
  const savedText = cors.data ? prettyJson(cors.data) : null;

  const save = (text: string) =>
    saveCors.mutate(
      corsRulesSchema.parse(JSON.parse(text)),
      notifyOutcome({ success: "Saved CORS rules", errorHeader: "Couldn't save CORS" }),
    );

  const remove = (then: () => void) =>
    saveCors.mutate(
      null,
      notifyOutcome({ success: "Deleted CORS rules", errorHeader: "Couldn't delete CORS", then }),
    );

  return (
    <JsonSettingEditor
      title='Cross-origin resource sharing (CORS)'
      description='A JSON array of rules. Needed when a web page uploads to or reads from this bucket directly.'
      savedText={savedText}
      query={cors}
      validate={(value) => corsRulesSchema.safeParse(value).error?.issues[0]?.message}
      saving={saveCors.isPending}
      exampleText={prettyJson(EXAMPLE_CORS_RULES)}
      onSave={save}
      onDelete={remove}
    />
  );
}

export function PermissionsTab({ bucket }: { bucket: string }) {
  return (
    <SpaceBetween size='l'>
      <PolicyEditor bucket={bucket} />
      <CorsEditor bucket={bucket} />
    </SpaceBetween>
  );
}
