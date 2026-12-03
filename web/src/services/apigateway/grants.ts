// Keeping the same function on edit skips the grant: a duplicate statement makes Lambda return 409,
// which the browser logs as console.error.
// sameTarget = false: the SourceArn changed (new route key), so grant again even for the same function
export const grantIfChanged = <T extends { grant: boolean; functionArn: string }>(
  values: T,
  currentArn = "",
  sameTarget = true,
) => ({
  ...values,
  grant: values.grant && (values.functionArn !== currentArn || !sameTarget),
});
