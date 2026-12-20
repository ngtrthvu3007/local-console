import { createElement, useMemo } from "react";
import { useLocation } from "react-router";
import type { SideNavigationProps } from "@cloudscape-design/components/side-navigation";
import { servicePath, services, type ServiceDefinition } from "../../registry.ts";
import { EditPinnedButton } from "../components/EditPinnedModal.tsx";
import { ServiceIcon } from "../components/ServiceIcon.tsx";
import { HOME_PATH, SERVICE_GROUPS } from "../constants.ts";
import {
  navGroups,
  serviceIdFromPath,
  parseOpenGroups,
  SERVICE_GROUP_IDS,
  toggleOpenGroup,
  type NavGroup,
} from "../navGroups.ts";
import { usePinnedServices } from "../pinnedServices.ts";
import { createStoredStore } from "../storage.ts";

const HOME_TEXT = "Console Home";
const PINNED_TITLE = "Pinned";
const OPEN_GROUPS_STORAGE_KEY = "localconsole:open-nav-groups";

const openGroupsStore = createStoredStore(OPEN_GROUPS_STORAGE_KEY, parseOpenGroups, JSON.stringify);

const isWithin = (pathname: string, path: string) =>
  pathname === path || pathname.startsWith(`${path}/`);

function serviceItem(
  service: ServiceDefinition,
): SideNavigationProps.Link | SideNavigationProps.ExpandableLinkGroup {
  const icon = createElement(ServiceIcon, { service });
  const [onlyPage, ...otherPages] = service.navigation;

  if (onlyPage && !otherPages.length) {
    return { type: "link", text: service.name, href: onlyPage.href, icon };
  }

  // No defaultExpanded: Cloudscape then opens only the current page's group, keeping the sidebar short
  return {
    type: "expandable-link-group",
    text: service.name,
    href: servicePath(service),
    icon,
    items: service.navigation.map((link) => ({ type: "link", text: link.text, href: link.href })),
  };
}

const groupSection = ({ group, members, expanded }: NavGroup): SideNavigationProps.Section => ({
  type: "section",
  text: SERVICE_GROUPS[group].label,
  defaultExpanded: expanded,
  items: members.map(serviceItem),
});

function navigationItems(
  pinned: readonly ServiceDefinition[],
  groups: readonly NavGroup[],
): SideNavigationProps.Item[] {
  return [
    { type: "link", text: HOME_TEXT, href: HOME_PATH },
    { type: "divider" },
    {
      type: "section-group",
      title: PINNED_TITLE,
      info: createElement(EditPinnedButton),
      items: pinned.map(serviceItem),
    },
    ...groups.map(groupSection),
  ];
}

const groupOfSection = (text: string) =>
  SERVICE_GROUP_IDS.find((group) => SERVICE_GROUPS[group].label === text);

/** Only user toggles are stored: a group opened for the current page is not. */
function rememberToggle({ detail }: { detail: SideNavigationProps.ChangeDetail }) {
  if (detail.item.type !== "section") return;
  const group = groupOfSection(detail.item.text);
  if (!group) return;
  const open = openGroupsStore.get();
  const next = toggleOpenGroup(open, group, detail.expanded);
  if (next !== open) openGroupsStore.set(next);
}

const NAVIGABLE_PATHS = [
  HOME_PATH,
  ...services.flatMap((service) => [
    servicePath(service),
    ...service.navigation.map((link) => link.href),
  ]),
];

const byLongestFirst = (left: string, right: string) => right.length - left.length;

const SERVICE_IDS = services.map((service) => service.id);

/**
 * Cloudscape resets every section to `defaultExpanded` when the items change identity. So the items
 * change only with the pins or the active group, never with the page or a toggle: open groups are
 * read, not subscribed to, as Cloudscape already shows the toggle and a rebuild would reopen the
 * active group the user just closed.
 */
export function useSideNavigation() {
  const { pathname } = useLocation();
  const { pinned } = usePinnedServices();
  const activeHref =
    NAVIGABLE_PATHS.filter((path) => isWithin(pathname, path)).sort(byLongestFirst)[0] ?? HOME_PATH;
  const pinnedIds = useMemo(() => pinned.map((service) => service.id), [pinned]);
  const activeServiceId = serviceIdFromPath(pathname, SERVICE_IDS);
  const activeGroup = navGroups(services, pinnedIds, [], activeServiceId).find(
    (entry) => entry.expanded,
  )?.group;

  const items = useMemo(() => {
    const openGroups = openGroupsStore.get();
    const expandedGroups = activeGroup ? [...openGroups, activeGroup] : openGroups;

    return navigationItems(pinned, navGroups(services, pinnedIds, expandedGroups));
  }, [pinned, pinnedIds, activeGroup]);

  return { items, activeHref, onChange: rememberToggle };
}
