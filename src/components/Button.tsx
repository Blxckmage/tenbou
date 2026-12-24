import clsx from "clsx";
import { type ReactNode } from "react";

export default function Button({
  active = false,
  disabled = false,
  small = false,
  primary = false,
  fullWidth = false,
  onClick,
  children,
  className,
  "aria-label": ariaLabel,
}: {
  active?: boolean;
  disabled?: boolean;
  small?: boolean;
  primary?: boolean;
  fullWidth?: boolean;
  onClick?: () => void;
  children?: ReactNode;
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <button
      aria-label={ariaLabel}
      className={clsx(
        "border p-1 lg:p-2",
        fullWidth ? "w-full" : small ? "w-32 lg:w-80" : "w-52 lg:w-80",
        className,
        primary || fullWidth ? "min-h-12 text-xl lg:text-2xl" : "min-h-11 text-xl lg:min-h-12 lg:text-2xl",
        disabled
          ? "border-grid bg-disabled text-disabled-ink"
          : active || primary
            ? "border-rule bg-accent text-accent-ink"
            : "border-rule bg-surface text-ink",
      )}
      onClick={(e) => {
        e.preventDefault();
        onClick?.();
      }}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
