import clsx from "clsx";
import { type ReactNode } from "react";
import { HiMinus, HiPlus } from "react-icons/hi";

export default function Counter({
  onIncrement,
  onDecrement,
  canIncrement = true,
  canDecrement = true,
  children,
}: {
  onIncrement?: () => void;
  onDecrement?: () => void;
  canIncrement?: boolean;
  canDecrement?: boolean;
  children?: ReactNode;
}) {
  return (
    <div
      className={clsx(
        "flex min-h-12 w-52 flex-row items-stretch justify-center font-mono text-xl tabular-nums lg:w-80 lg:text-2xl",
      )}
    >
      <button
        onClick={onDecrement}
        disabled={!canDecrement}
        aria-label="Decrease"
        className={clsx(
          "flex min-h-12 min-w-11 w-[15%] items-center justify-center border border-r-0 border-rule",
          canDecrement ? "bg-surface text-ink" : "bg-disabled text-disabled-ink",
        )}
      >
        <div className="h-4 w-4 lg:h-6 lg:w-6">
          <HiMinus />
        </div>
      </button>
      <div className="flex w-[70%] items-center justify-center border border-rule bg-surface p-1 text-ink lg:p-2">
        {children}
      </div>
      <button
        onClick={onIncrement}
        disabled={!canIncrement}
        aria-label="Increase"
        className={clsx(
          "flex min-h-12 min-w-11 w-[15%] items-center justify-center border border-l-0 border-rule",
          canIncrement ? "bg-surface text-ink" : "bg-disabled text-disabled-ink",
        )}
      >
        <div className="h-4 w-4 lg:h-6 lg:w-6">
          <HiPlus />
        </div>
      </button>
    </div>
  );
}
