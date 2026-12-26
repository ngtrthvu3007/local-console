import type { CognitoIdentityProviderClient } from "@aws-sdk/client-cognito-identity-provider";
import { bindClient } from "#shared/utils/bindClient.ts";
import {
  createClient,
  deleteClients,
  getClient,
  listClients,
  updateClient,
} from "./operations/clients.ts";
import {
  createGroup,
  deleteGroups,
  getGroup,
  listGroupMembers,
  listGroups,
  listUserGroups,
  setMembership,
} from "./operations/groups.ts";
import {
  addCustomAttributes,
  createDomain,
  createUserPool,
  deleteDomain,
  deleteUserPools,
  getUserPool,
  listPoolTriggers,
  listTriggerUses,
  listUserPools,
  updateUserPool,
} from "./operations/pools.ts";
import {
  createProvider,
  deleteProviders,
  getProvider,
  listProviders,
  updateProvider,
} from "./operations/providers.ts";
import { respondNewPassword, signIn } from "./operations/signIn.ts";
import {
  createUser,
  deleteUserAttribute,
  getUser,
  listUsers,
  runUserAction,
  setUserPassword,
  updateUserAttributes,
} from "./operations/users.ts";

export const createCognitoService = (cognito: CognitoIdentityProviderClient) =>
  bindClient(cognito, {
    listUserPools,
    listPoolTriggers,
    listTriggerUses,
    getUserPool,
    createUserPool,
    deleteUserPools,
    updateUserPool,
    addCustomAttributes,
    createDomain,
    deleteDomain,

    listClients,
    getClient,
    createClient,
    updateClient,
    deleteClients,

    listGroups,
    getGroup,
    listGroupMembers,
    listUserGroups,
    createGroup,
    deleteGroups,
    setMembership,

    listUsers,
    getUser,
    createUser,
    runUserAction,
    setUserPassword,
    updateUserAttributes,
    deleteUserAttribute,

    listProviders,
    getProvider,
    createProvider,
    updateProvider,
    deleteProviders,

    signIn,
    respondNewPassword,
  });

export type CognitoService = ReturnType<typeof createCognitoService>;
