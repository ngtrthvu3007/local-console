import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import Autosuggest, { type AutosuggestProps } from "@cloudscape-design/components/autosuggest";
import { servicePath, services, type ServiceDefinition } from "../../registry.ts";
import { SEARCH_SHORTCUT_KEY } from "../constants.ts";
import { usePinnedServices } from "../pinnedServices.ts";
import { useRecentPages } from "../recentPages.ts";
import { matchPages, rankServices } from "../serviceRanking.ts";
import { ServiceIcon } from "./ServiceIcon.tsx";

const SEARCH_LABEL = "Search services";
const NO_MATCH_TEXT = "No matching services";
const RECENT_TITLE = "Recent";
const SERVICES_TITLE = "Services";
const PAGES_TITLE = "Pages";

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
  const pagePaths = pageMatches.map(({ link }) => link.href);
  const recentOptions = (
    query ? recentMatches.filter((page) => !pagePaths.includes(page.path)) : recentMatches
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
      finishedText={query && groups.length === 0 ? NO_MATCH_TEXT : undefined}
      ariaLabel={SEARCH_LABEL}
      placeholder={`${SEARCH_LABEL} [${SEARCH_SHORTCUT_KEY}]`}
    />
  );
}
