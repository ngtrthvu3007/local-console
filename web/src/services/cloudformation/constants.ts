export const RESOURCE_INDEX_STALE_MS = 30_000;
// Floci doesn't skip already-missing resources when deleting a stack: the user fixes them and deletes again
export const DELETE_FAILED_HINT =
  "Floci couldn't delete these resources. Fix them, then delete the stack again. A resource deleted by hand must be created again with the same name first.";
export const TLS_HINT =
  "Node.js custom resources (CDK autoDeleteObjects, BucketDeployment…) need Floci started with FLOCI_TLS_ENABLED=true.";
export const EDIT_TEMPLATE_NOTE =
  "Deploying this stack again from a file replaces changes made here.";
export const NO_CHANGES_NOTICE = "No changes to deploy.";
export const TEMPLATE_EDITOR_HEIGHT_PX = 480;
