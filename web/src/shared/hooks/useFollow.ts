import { useNavigate } from "react-router";

interface FollowEvent {
  preventDefault(): void;
  detail: { href?: string; external?: boolean };
}

// Pass `href` when the event has none, e.g. TopNavigation's identity
export function useFollow() {
  const navigate = useNavigate();
  return (event: FollowEvent, href = event.detail.href) => {
    if (event.detail.external || !href) return;
    event.preventDefault();
    // The View Transitions cross-fade timing is set in Layout.css
    navigate(href, { viewTransition: true });
  };
}
