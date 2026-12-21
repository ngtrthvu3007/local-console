import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import Autosuggest, { type AutosuggestProps } from "@cloudscape-design/components/autosuggest";
import { servicePath, services, type ServiceDefinition } from "../../registry.ts";
import { SEARCH_SHORTCUT_KEY } from "../constants.ts";
import { usePinnedServices } from "../pinnedServices.ts";
import { useResourceSearch } from "../hooks/useResourceSearch.ts";
import { useRecentPages } from "../recentPages.ts";
import { matchPages, rankServices } from "../serviceRanking.ts";
import { ServiceIcon } from "./ServiceIcon.tsx";
import { DETAIL_SEPARATOR } from "@localconsole/core/shared";

const SEARCH_LABEL = "Search services and resources";
const NO_MATCH_TEXT = "No matching services or resources";
const RECENT_TITLE = "Recent";
const SERVICES_TITLE = "Services";
const PAGES_TITLE = "Pages";
const RESOURCES_TITLE = "Resources";
const SEARCHING_RESOURCES_TEXT = "Searching resources…";

const SERVICE_BY_ID = new Map(services.map((service) => [service.id, service]));

const toOption = (service: ServiceDefinition): AutosuggestProps.Option => ({
  value: servicePath(service),
  label: service.fullName,
  iconSvg: <ServiceIcon service={service} />,
});

// While typing in a field (filters, forms, Ace's textarea), "/" is a character, not the shortcut
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.matches("input, textarea, select") || target.isContentEditable);

export function ServiceSearch() {
  const navigate = useNavigate();
  const recent = useRecentPages();
  const { pinned } = usePinnedServices();
  const [value, setValue] = useState("");
  const ref = useRef<AutosuggestProps.Ref>(null);

  useEffect(() => {
    const focusOnShortcut = (event: KeyboardEvent) => {
      if (
        event.key !== SEARCH_SHORTCUT_KEY ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        isTyping(event.target)
      )
        return;

      event.preventDefault();
      ref.current?.focus();
    };

    document.addEventListener("keydown", focusOnShortcut);
    return () => document.removeEventListener("keydown", focusOnShortcut);
  }, []);

  const query = value.trim();
  const resourceSearch = useResourceSearch(query);
  const pinnedIds = pinned.map((service) => service.id);
  const recentMatches = rankServices(
    recent.map((page) => ({
      id: page.path,
      name: page.title,
      fullName: page.title,
      description: page.context,
      page,
    })),
    query,
    [],
  ).map(({ page }) => page);
  const pageMatches = query ? matchPages(services, query) : [];
  const resourceOptions = resourceSearch.resources.map((resource): AutosuggestProps.Option => {
    const service = SERVICE_BY_ID.get(resource.serviceId);
    return {
      value: resource.href,
      label: resource.name,
      description: service ? `${service.name}${DETAIL_SEPARATOR}${resource.kind}` : resource.kind,
      iconSvg: service && <ServiceIcon service={service} />,
    };
  });
  const shownPaths = new Set([
    ...pageMatches.map(({ link }) => link.href),
    ...resourceOptions.flatMap(({ value }) => (value ? [value] : [])),
  ]);
  const recentOptions = (
    query ? recentMatches.filter((page) => !shownPaths.has(page.path)) : recentMatches
  ).map(
    (page): AutosuggestProps.Option => ({
      value: page.path,
      label: page.title,
      description: page.context,
    }),
  );
  const serviceOptions = rankServices(services, query, pinnedIds).map(toOption);
  const pageOptions = pageMatches.map(
    ({ service, link }): AutosuggestProps.Option => ({
      value: link.href,
      label: link.text,
      description: service.fullName,
    }),
  );
  const groups = (
    query
      ? [
          { label: SERVICES_TITLE, options: serviceOptions },
          { label: RESOURCES_TITLE, options: resourceOptions },
          { label: PAGES_TITLE, options: pageOptions },
          { label: RECENT_TITLE, options: recentOptions },
        ]
      : [
          { label: RECENT_TITLE, options: recentOptions },
          { label: SERVICES_TITLE, options: serviceOptions },
        ]
  ).filter(({ options }) => options.length > 0);

  const onSelect = ({ detail }: { detail: AutosuggestProps.SelectDetail }) => {
    const path = detail.selectedOption?.value ?? groups[0]?.options[0]?.value;
    if (!path) return;
    setValue("");

    // Leave the search box so further typing (including "/") goes to the opened page
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    navigate(path, { viewTransition: true });
  };

  return (
    <Autosuggest
      ref={ref}
      value={value}
      onChange={({ detail }) => setValue(detail.value)}
      onSelect={onSelect}
      options={groups}
      filteringType='manual'
      hideEnteredTextOption
      statusType={resourceSearch.loading ? "loading" : "finished"}
      loadingText={SEARCHING_RESOURCES_TEXT}
      finishedText={query && groups.length === 0 ? NO_MATCH_TEXT : undefined}
      ariaLabel={SEARCH_LABEL}
      placeholder={`${SEARCH_LABEL} [${SEARCH_SHORTCUT_KEY}]`}
    />
  );
}
