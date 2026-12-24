import clsx from "clsx";
import { type ReactNode } from "react";

export default function ToggleOnOff({
  toggled,
  incompatible = false,
  disabled = false,
  forced = false,
  children,
  onToggle,
}: {
  toggled: boolean;
  incompatible?: boolean;
  disabled?: boolean;
  forced?: boolean;
  children?: ReactNode;
  onToggle?: (toggled: boolean) => void;
}) {
  return (
    <div className="flex min-h-12 w-52 flex-row text-xl lg:w-80 lg:text-2xl">
      {forced ? (
        <button
          disabled
          className={clsx(
            "flex w-full items-center justify-center border border-rule p-1 lg:p-2",
            toggled
              ? "bg-accent text-accent-ink"
              : "bg-disabled text-disabled-ink",
          )}
        >
          {children}
        </button>
      ) : (
        <button
          className={clsx(
            "flex min-h-12 w-full items-center justify-center border border-rule p-1 disabled:bg-disabled disabled:text-disabled-ink lg:p-2",
            !toggled && incompatible
              ? "bg-disabled text-disabled-ink"
              : toggled
                ? "bg-accent text-accent-ink"
                : "bg-surface text-ink",
          )}
          disabled={disabled}
          onClick={
            onToggle &&
            ((e) => {
              e.preventDefault();
              onToggle(!toggled);
            })
          }
        >
          {children}
        </button>
      )}
    </div>
  );
}
