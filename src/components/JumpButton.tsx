import { type ReactNode } from "react";

import CircleButton from "./CircleButton";

export default function JumpButton({
  element,
  alignToTop = true,
  highlight,
  onJump,
  children,
  "aria-label": ariaLabel,
}: {
  element: Element | null;
  alignToTop?: boolean;
  highlight?: boolean;
  onJump?: () => void;
  children?: ReactNode;
  "aria-label"?: string;
}) {
  return (
    <CircleButton
      highlight={highlight}
      aria-label={ariaLabel}
      onClick={() => {
        const reduceMotion =
          typeof window !== "undefined" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        element?.scrollIntoView({
          block: alignToTop ? "start" : "end",
          behavior: reduceMotion ? "auto" : "smooth",
        });
        onJump?.();
      }}
    >
      {children}
    </CircleButton>
  );
}
