import { useQuery } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import type { CreateGroupForm, MembershipChange } from "@localconsole/core/cognito";
import { COGNITO_QUERY_ROOT, useCognitoService } from "./useCognitoService.ts";

const groupsQueryKey = (poolId: string) => [COGNITO_QUERY_ROOT, "groups", poolId];
const groupKey = (poolId: string, group: string) => [COGNITO_QUERY_ROOT, "group", poolId, group];
const membersKeyPrefix = (poolId: string) => [COGNITO_QUERY_ROOT, "groupMembers", poolId];
const membersKey = (poolId: string, group: string) => [...membersKeyPrefix(poolId), group];
const userGroupsKeyPrefix = (poolId: string) => [COGNITO_QUERY_ROOT, "userGroups", poolId];

const userGroupsKey = (poolId: string, username: string) => [
  ...userGroupsKeyPrefix(poolId),
  username,
];

export function useGroups(poolId: string) {
  const cognito = useCognitoService();

  return useQuery({ queryKey: groupsQueryKey(poolId), queryFn: () => cognito.listGroups(poolId) });
}

export function useGroup(poolId: string, group: string) {
  const cognito = useCognitoService();

  return useQuery({
    queryKey: groupKey(poolId, group),
    retry: false,
    queryFn: () => cognito.getGroup(poolId, group),
  });
}

export function useGroupMembers(poolId: string, group: string) {
  const cognito = useCognitoService();

  return useQuery({
    queryKey: membersKey(poolId, group),
    queryFn: () => cognito.listGroupMembers(poolId, group),
  });
}

export function useUserGroups(poolId: string, username: string) {
  const cognito = useCognitoService();

  return useQuery({
    queryKey: userGroupsKey(poolId, username),
    queryFn: () => cognito.listUserGroups(poolId, username),
  });
}

export function useCreateGroup(poolId: string) {
  const cognito = useCognitoService();

  return useInvalidatingMutation(
    (form: CreateGroupForm) => cognito.createGroup(poolId, form),
    groupsQueryKey(poolId),
  );
}

export function useDeleteGroups(poolId: string) {
  const cognito = useCognitoService();

  // Không refetch chi tiết group vừa xóa (sẽ 404); khối Groups của user thì phải làm mới kẻo còn hiện group đã xóa
  return useInvalidatingMutation(
    (groups: string[]) => cognito.deleteGroups(poolId, groups),
    groupsQueryKey(poolId),
    userGroupsKeyPrefix(poolId),
  );
}

export function useSetMembership(poolId: string) {
  const cognito = useCognitoService();

  // Làm mới cả hai phía: bảng thành viên của group và khối Groups của user
  return useInvalidatingMutation(
    (change: MembershipChange) => cognito.setMembership(poolId, change),
    membersKeyPrefix(poolId),
    userGroupsKeyPrefix(poolId),
  );
}
