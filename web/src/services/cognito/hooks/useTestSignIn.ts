import { useMutation } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import { COGNITO_QUERY_ROOT, useCognitoService } from "./useCognitoService.ts";

export function useSignIn() {
  const cognito = useCognitoService();

  return useMutation({ mutationFn: cognito.signIn });
}

export function useRespondNewPassword() {
  const cognito = useCognitoService();

  // User vừa đổi từ FORCE_CHANGE_PASSWORD sang CONFIRMED: làm mới danh sách / chi tiết user đang mở
  return useInvalidatingMutation(cognito.respondNewPassword, [COGNITO_QUERY_ROOT]);
}
