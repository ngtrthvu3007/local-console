import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toTemplateContent, type TemplateForm } from "@localconsole/core/ses";
import { useInvalidatingMutation } from "@shared/hooks";
import { useSesService } from "./useSesService.ts";

const templatesQueryKey = ["ses", "templates"];

export function useTemplates() {
  const ses = useSesService();

  return useQuery({ queryKey: templatesQueryKey, queryFn: ses.listTemplates });
}

export function useTemplate(name?: string) {
  const ses = useSesService();

  return useQuery({
    queryKey: [...templatesQueryKey, name],
    queryFn: () => ses.getTemplate(name!),
    enabled: !!name,
    retry: false,
  });
}

export function useRenderTemplate(name: string) {
  const ses = useSesService();

  return useMutation({ mutationFn: (data: string) => ses.renderTemplate(name, data) });
}

export function useSaveTemplate(isNew: boolean) {
  const ses = useSesService();
  const save = isNew ? ses.createTemplate : ses.updateTemplate;

  return useInvalidatingMutation(
    (form: TemplateForm) => save(form.name, toTemplateContent(form)),
    templatesQueryKey,
  );
}

export function useDeleteTemplates() {
  const ses = useSesService();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (names: string[]) => ses.deleteTemplates(names),
    // exact: don't refetch the deleted template's details (404)
    onSuccess: () => queryClient.invalidateQueries({ queryKey: templatesQueryKey, exact: true }),
  });
}
