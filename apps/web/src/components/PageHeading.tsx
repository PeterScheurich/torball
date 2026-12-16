import { useEffect, useRef, type ReactNode } from "react";

/**
 * The heading of a page (h1) or of one area within a page (level 2). After navigation the focus
 * moves here, so a screen reader announces where we are and keyboard users start at the top instead
 * of somewhere in the old page.
 */
export function PageHeading({ children, level = 1 }: { children: ReactNode; level?: 1 | 2 | 3 }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  const Tag = `h${level}` as const;
  return (
    <Tag ref={ref} tabIndex={-1}>
      {children}
    </Tag>
  );
}
