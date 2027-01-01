import { useEffect, useState, type ReactNode } from "react";
import { useLocation } from "react-router";
import ExpandableSection from "@cloudscape-design/components/expandable-section";
import { useAiStatus } from "@shared/hooks";

// Its address (#id) opens it and brings it into view, also when the page is already open
export function GoodToKnowSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  // A new object on every navigation, also to the same address
  const location = useLocation();
  const targeted = location.hash === `#${id}`;
  const [expanded, setExpanded] = useState(targeted);
  const [seenLocation, setSeenLocation] = useState(location);
  if (seenLocation !== location) {
    setSeenLocation(location);
    if (targeted) setExpanded(true);
  }

  // The Get started box above grows when the first status check answers
  const checked = useAiStatus().state !== "checking";
  useEffect(() => {
    if (location.hash !== `#${id}`) return;
    // Cloudscape measures its columns after the first render, which moves the section too
    const frame = requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
    return () => cancelAnimationFrame(frame);
  }, [location, id, checked]);

  return (
    <ExpandableSection
      id={id}
      className='console-anchor-section'
      variant='container'
      headingTagOverride='h3'
      headerText={title}
      expanded={expanded}
      onChange={({ detail }) => setExpanded(detail.expanded)}
    >
      {children}
    </ExpandableSection>
  );
}
