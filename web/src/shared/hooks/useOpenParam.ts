import { useNavigate, useSearchParams } from "react-router";

// Mục đang mở trong split panel nằm trên URL (?param=id), giữ các param khác của trang
export function useOpenParam(param: string) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const openId = searchParams.get(param) ?? undefined;

  const href = (id: string) => {
    const next = new URLSearchParams(searchParams);
    next.set(param, id);
    return `?${next}`;
  };

  // Đổi mục khi panel đang mở thì thay entry, để Back luôn đóng panel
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
