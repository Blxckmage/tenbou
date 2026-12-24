import clsx from "clsx";
import { type ReactNode } from "react";

export default function ToggleThree({
  toggled,
  left,
  middle,
  right,
  forced = false,
  onToggle,
}: {
  toggled: 0 | 1 | 2;
  left: ReactNode;
  middle: ReactNode;
  right: ReactNode;
  forced?: boolean;
  onToggle?: (toggled: 0 | 1 | 2) => void;
}) {
  return (
    <div className="flex min-h-12 w-64 flex-row text-xl lg:w-80 lg:text-2xl">
      {forced ? (
        <button
          disabled
          className={clsx(
            "flex w-full items-center justify-center border border-rule p-1 lg:p-2",
            "bg-accent text-accent-ink",
          )}
        >
          {[left, middle, right][toggled]}
        </button>
      ) : (
        <>
          <button
            className={clsx(
              "flex min-h-12 w-1/3 items-center justify-center border border-rule p-1 disabled:bg-disabled disabled:text-disabled-ink lg:p-2",
              toggled === 0
                ? "bg-accent text-accent-ink"
                : "bg-surface text-ink",
            )}
            onClick={
              onToggle
                ? (e) => {
                    e.preventDefault();
                    if (toggled !== 0) onToggle(0);
                  }
                : undefined
            }
          >
            {left}
          </button>
          <button
            className={clsx(
              "flex min-h-12 w-1/3 items-center justify-center border border-l-0 border-rule p-1 disabled:bg-disabled disabled:text-disabled-ink lg:p-2",
              toggled === 1
                ? "bg-accent text-accent-ink"
                : "bg-surface text-ink",
            )}
            onClick={
              onToggle
                ? (e) => {
                    e.preventDefault();
                    if (toggled !== 1) onToggle(1);
                  }
                : undefined
            }
          >
            {middle}
          </button>
          <button
            className={clsx(
              "flex min-h-12 w-1/3 items-center justify-center border border-l-0 border-rule p-1 disabled:bg-disabled disabled:text-disabled-ink lg:p-2",
              toggled === 2
                ? "bg-accent text-accent-ink"
                : "bg-surface text-ink",
            )}
            onClick={
              onToggle
                ? (e) => {
                    e.preventDefault();
                    if (toggled !== 2) onToggle(2);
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
