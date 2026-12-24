import clsx from "clsx";
import { type ReactNode } from "react";

export default function Toggle({
  toggled,
  left,
  right,
  forced = false,
  onToggle,
}: {
  toggled: boolean;
  left: ReactNode;
  right: ReactNode;
  forced?: boolean;
  onToggle?: (toggled: boolean) => void;
}) {
  return (
    <div className="flex min-h-12 w-52 flex-row text-xl lg:w-80 lg:text-2xl">
      {forced ? (
        <button
          disabled
          className={clsx(
            "flex w-full items-center justify-center border border-rule p-1 lg:p-2",
            "bg-accent text-accent-ink",
          )}
        >
          {toggled ? right : left}
        </button>
      ) : (
        <>
          <button
            className={clsx(
              "flex min-h-12 w-1/2 items-center justify-center border border-rule p-1 disabled:bg-disabled disabled:text-disabled-ink lg:p-2",
              !toggled
                ? "bg-accent text-accent-ink"
                : "bg-surface text-ink",
            )}
            onClick={
              onToggle
                ? (e) => {
                    e.preventDefault();
                    if (toggled) onToggle(false);
                  }
                : undefined
            }
          >
            {left}
          </button>
          <button
            className={clsx(
              "flex min-h-12 w-1/2 items-center justify-center border border-l-0 border-rule p-1 disabled:bg-disabled disabled:text-disabled-ink lg:p-2",
              toggled
                ? "bg-accent text-accent-ink"
                : "bg-surface text-ink",
            )}
            onClick={
              onToggle
                ? (e) => {
                    e.preventDefault();
                    if (!toggled) onToggle(true);
                  }
                : undefined
            }
          >
            {right}
          </button>
        </>
      )}
    </div>
  );
}
