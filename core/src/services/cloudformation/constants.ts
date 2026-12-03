export const STACK_POLL_INTERVAL_MS = 2000;
export const DELETE_WAIT_MAX_POLLS = 30;

// Reason Floci writes for stubbed resources (only in events)
export const STUB_REASON_MARKER = "was stubbed and nothing was created";

// CDK Node custom resources need Floci with TLS enabled
export const TLS_ERROR_MARKERS = ["ECONNREFUSED", ":443"] as const;

export const NESTED_STACK_TYPE = "AWS::CloudFormation::Stack";
export const DELETE_COMPLETE_STATUS = "DELETE_COMPLETE";
export const DELETE_FAILED_STATUS = "DELETE_FAILED";
export const REVIEW_IN_PROGRESS_STATUS = "REVIEW_IN_PROGRESS";
export const FAILED_STATUS_SUFFIX = "_FAILED";
export const IN_PROGRESS_STATUS_SUFFIX = "_IN_PROGRESS";
export const CDK_METADATA_TYPE = "AWS::CDK::Metadata";
// cdk bootstrap stacks (CDKToolkit) have no CDK::Metadata but always have this output
export const CDK_BOOTSTRAP_OUTPUT = "BootstrapVersion";

export const STACK_NAME_PATTERN = /^[A-Za-z][-A-Za-z0-9]*$/;
export const STACK_NAME_MAX_LENGTH = 128;

export const STARTER_TEMPLATE = `Resources:
  Queue:
    Type: AWS::SQS::Queue
Outputs:
  QueueUrl:
    Value: !Ref Queue
`;

// Floci returns this when an update changes nothing; not a real error
export const NO_UPDATES_MESSAGE = "No updates are to be performed";
export const CDK_EDIT_LOCK_REASON =
  "Deployed by CDK: edit it in your CDK app. cdk deploy would overwrite changes made here.";
export const RUNNING_EDIT_LOCK_REASON = "Wait until the stack finishes.";
export const LOADING_EDIT_LOCK_REASON = "Loading the stack's resources…";
