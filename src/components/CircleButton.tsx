import clsx from "clsx";
import { type ReactNode } from "react";

export default function CircleButton({
  onClick,
  highlight = false,
  children,
  "aria-label": ariaLabel,
}: {
  highlight?: boolean;
  onClick?: () => void;
  children?: ReactNode;
  "aria-label"?: string;
}) {
  return (
    <button
      aria-label={ariaLabel}
      className={clsx(
        "flex h-11 w-11 min-h-11 min-w-11 items-center justify-center border border-rule p-1 text-ink disabled:bg-disabled disabled:text-disabled-ink lg:h-12 lg:w-12",
        highlight ? "bg-accent text-accent-ink" : "bg-surface text-ink",
      )}
      onClick={(e) => {
        e.preventDefault();
        onClick?.();
      }}
    >
      <div className="flex h-6 w-6 flex-col items-center justify-center text-xl lg:text-2xl">
        {children}
      </div>
    </button>
  );
}
