import { sesRoutes } from "@localconsole/core/ses";

export const sesBaseCrumbs = [{ text: "Amazon SES", href: sesRoutes.mailbox }];

export const templatesCrumbs = [...sesBaseCrumbs, { text: "Templates", href: sesRoutes.templates }];
