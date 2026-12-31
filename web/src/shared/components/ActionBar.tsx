import Button from "@cloudscape-design/components/button";
import ButtonDropdown, {
  type ButtonDropdownProps,
} from "@cloudscape-design/components/button-dropdown";
import type { IconProps } from "@cloudscape-design/components/icon";
import { copyToClipboard } from "../clipboard.ts";
import { ResponsiveActions } from "./ResponsiveActions.tsx";
import { useFollow } from "../hooks/useFollow.ts";

export interface BarAction {
  id: string;
  text: string;
  onClick?: () => void;
  href?: string;
  disabled?: boolean;
  disabledReason?: string;
  loading?: boolean;
  iconName?: IconProps.Name;
  iconOnly?: boolean;
  primary?: boolean;
  // Primary slot, normal style: for pages that already have another primary button
  quiet?: boolean;
  // Stays its own button on narrow layouts unless a split button can absorb it
  pinned?: boolean;
}

interface Props {
  actions: BarAction[];
  menuItems?: ButtonDropdownProps.Item[];
  onMenuItemClick?: (id: string) => void;
  compact: boolean;
}

const MENU_TEXT = "Actions";
const MORE_ACTIONS_LABEL = "More actions";

interface RefetchableQuery {
  isFetching: boolean;
  refetch: () => unknown;
}

export const refreshAction = (...queries: RefetchableQuery[]): BarAction => ({
  id: "refresh",
  text: "Refresh",
  iconName: "refresh",
  iconOnly: true,
  pinned: true,
  loading: queries.some((query) => query.isFetching),
  onClick: () => queries.forEach((query) => query.refetch()),
});

export const copyAction = (text: string, value: string | undefined, noun: string): BarAction => ({
  id: "copy",
  text,
  iconName: "copy",
  disabled: !value,
  onClick: () => value && copyToClipboard(value, noun),
});

const toMenuItem = (action: BarAction): ButtonDropdownProps.Item => ({
  id: action.id,
  text: action.text,
  disabled: action.disabled || action.loading,
  disabledReason: action.disabledReason,
  href: action.href,
  iconName: action.iconName,
});

// Narrow layouts fold every action (Refresh too) into one split button so the header fits one row
export function ActionBar({ actions, menuItems = [], onMenuItemClick, compact }: Props) {
  const follow = useFollow();
  const primary = actions.find((action) => action.primary);
  const secondary = actions.filter((action) => !action.primary);
  const folded = compact ? secondary.filter((action) => primary || !action.pinned) : [];
  const visibleSecondary = secondary.filter((action) => !folded.includes(action));
  const dropdownItems = [...folded.map(toMenuItem), ...menuItems];

  const runItem = (id: string) => {
    const action = folded.find((candidate) => candidate.id === id);

    if (action) {
      if (!action.disabled && !action.loading) action.onClick?.();
      return;
    }

    onMenuItemClick?.(id);
  };

  const renderButton = (action: BarAction) => (
    <Button
      key={action.id}
      variant={action.primary && !action.quiet ? "primary" : "normal"}
      iconName={action.iconName}
      ariaLabel={action.iconOnly ? action.text : undefined}
      disabled={action.disabled}
      disabledReason={action.disabledReason}
      loading={action.loading}
      href={action.href}
      onFollow={follow}
      onClick={action.onClick}
    >
      {action.iconOnly ? undefined : action.text}
    </Button>
  );

  const onItemClick: ButtonDropdownProps["onItemClick"] = ({ detail }) => runItem(detail.id);

  const splitButton = primary && dropdownItems.length > 0 && (
    <ButtonDropdown
      variant={primary.quiet ? "normal" : "primary"}
      loading={primary.loading}
      ariaLabel={MORE_ACTIONS_LABEL}
      items={dropdownItems}
      onItemClick={onItemClick}
      onItemFollow={follow}
      mainAction={{
        text: primary.text,
        iconName: primary.iconName,
        href: primary.href,
        disabled: primary.disabled,
        disabledReason: primary.disabledReason,
        onFollow: follow,
        onClick: primary.onClick,
      }}
    />
  );

  const menuDropdown = dropdownItems.length > 0 && (
    <ButtonDropdown items={dropdownItems} onItemClick={onItemClick} onItemFollow={follow}>
      {MENU_TEXT}
    </ButtonDropdown>
  );

  if (compact && splitButton) {
    return <ResponsiveActions toolbar>{splitButton}</ResponsiveActions>;
  }

  return (
    <ResponsiveActions toolbar={compact}>
      {visibleSecondary.map(renderButton)}
      {menuDropdown}
      {primary && renderButton(primary)}
    </ResponsiveActions>
  );
}
