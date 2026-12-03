import { useNavigate, useSearchParams } from "react-router";

export function useOpenParam(param: string) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const openId = searchParams.get(param) ?? undefined;

  const href = (id: string) => {
    const next = new URLSearchParams(searchParams);
    next.set(param, id);
    return `?${next}`;
  };

  // Replace the entry when switching items so Back always closes the panel
  const open = (id: string) => navigate(href(id), { replace: Boolean(openId) });

  const close = () =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete(param);
        return next;
      },
      { replace: true },
    );

  return { openId, href, open, close };
}
