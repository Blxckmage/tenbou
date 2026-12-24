import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { type Wind } from "../../../shared/game";
import TileButton from "../calculator/TileButton";
import H from "../text/H";

export default function ScoreDisplay({
  score,
  oldScore = score,
  seatWind,
  isSanma,
  vertical = false,
  riichi = false,
  ownSeat = false,
  markOwnSeat = false,
  onScoreClick,
  onTileClick,
  onRiichiClick,
  playerLabel,
}: {
  score: number;
  oldScore?: number;
  seatWind: Wind;
  isSanma: boolean;
  vertical?: boolean;
  riichi?: boolean;
  ownSeat?: boolean;
  markOwnSeat?: boolean;
  onScoreClick?: () => void;
  onTileClick?: () => void;
  onRiichiClick?: () => void;
  playerLabel?: string;
}) {
  const { t } = useTranslation();
  const reduceMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [animDone, setAnimDone] = useState(false);
  useEffect(() => {
    if (oldScore !== score) {
      // oxlint-disable-next-line react/set-state-in-effect
      setAnimDone(false);
    }
  }, [score, oldScore]);
  const dices = isSanma
    ? [
        [1, 4, 7, 10],
        [2, 5, 8, 11],
        [3, 6, 9, 12],
      ][Number(seatWind) - 1]
    : [
        [1, 5, 9],
        [2, 6, 10],
        [3, 7, 11],
        [4, 8, 12],
      ][Number(seatWind) - 1];
  const showFinal = reduceMotion || animDone || oldScore === score;
  return (
    <div
      className={clsx(
        vertical
          ? "flex h-full w-31 flex-row-reverse lg:w-45"
          : "flex min-h-[76px] w-full flex-row items-stretch border-b border-rule",
        vertical ? "items-center justify-center gap-1" : "",
        ownSeat && !vertical
          ? markOwnSeat
            ? "border-l-[3px] border-accent bg-own-seat"
            : "bg-own-seat"
          : "",
      )}
    >
      <div className={clsx("flex items-stretch", vertical ? "flex-row items-center gap-x-2" : "h-full")}>
        <button
          onClick={onRiichiClick}
          aria-pressed={riichi}
          data-riichi={riichi ? "true" : "false"}
          className={clsx(
            "border-rule text-center text-sm md:text-lg lg:text-2xl",
            vertical
              ? "h-40 min-h-16 w-12 border px-1.5 py-8 lg:h-80 lg:w-14"
              : "min-h-[76px] min-w-16 self-stretch border-r px-4 py-1.5",
            riichi ? "bg-riichi text-riichi-ink" : "bg-surface text-muted",
          )}
        >
          <span className={clsx(vertical ? "[writing-mode:vertical-rl]" : "")}>
            {t("compass.riichi")}
          </span>
        </button>
        {playerLabel && (
          <div className="border border-grid bg-surface p-0.5 lg:p-1">
            <H>{playerLabel}</H>
          </div>
        )}
      </div>
      <div
        className={clsx(
          vertical
            ? "flex h-full w-fit flex-col p-1.5 lg:px-4 lg:py-2"
            : "flex min-h-[76px] w-full flex-row p-1.5 lg:px-2 lg:py-2",
          "items-center justify-between",
          ownSeat && !vertical ? "bg-own-seat" : "bg-surface",
        )}
      >
        <span
          className={clsx(
            isSanma
              ? vertical
                ? "h-5 w-16 [writing-mode:vertical-rl] lg:w-20"
                : "h-16 w-6 lg:h-20"
              : vertical
                ? "h-5 w-12 [writing-mode:vertical-rl] lg:w-20"
                : "h-12 w-6 lg:h-20",
            isSanma ? "lg:text-sm" : "lg:text-lg",
            "text-center text-[13px] font-semibold tabular-nums text-muted",
          )}
        >
          {dices.map((x, i, a) => (
            <>
              {x}
              {i !== a.length && <br />}
            </>
          ))}
        </span>
        <button
          className={clsx(
            "text-[30px] font-bold tabular-nums text-ink",
            vertical ? "h-52 w-12 lg:w-20" : "min-h-12 w-52 lg:h-16",
          )}
          onClick={onScoreClick}
        >
          <span className={clsx(vertical ? "[writing-mode:vertical-rl]" : "")}>
            {showFinal ? (
              <H>{score}</H>
            ) : oldScore > score ? (
              <H.Red>
                <AnimatedIncrement
                  start={oldScore / 100}
                  end={score / 100}
                  map={(x) => x * 100}
                  duration={1000}
                  onDone={() => setAnimDone(true)}
                />
              </H.Red>
            ) : (
              <H>
                <AnimatedIncrement
                  start={oldScore / 100}
                  end={score / 100}
                  map={(x) => x * 100}
                  duration={1000}
                  onDone={() => setAnimDone(true)}
                />
              </H>
            )}
          </span>
        </button>
        <div
          className={clsx(
            vertical ? "mx-2 -my-2 rotate-90" : "",
            "flex flex-col items-center justify-center",
          )}
        >
          <TileButton
            onClick={onTileClick}
            red={seatWind === "1"}
            size={56}
            tile={`${seatWind}z`}
          ></TileButton>
        </div>
      </div>
    </div>
  );
}

function AnimatedIncrement({
  start,
  end,
  map = (x) => x,
  duration,
  onDone,
}: {
  start: number;
  end: number;
  map?: (n: number) => number;
  duration: number;
  onDone?: () => void;
}) {
  const [value, setValue] = useState(start);
  const startTimestamp = useRef<number | null>(null);
  const step = (timestamp: number) => {
    if (!startTimestamp.current) startTimestamp.current = timestamp;
    const progress = Math.min(
      (timestamp - startTimestamp.current) / duration,
      1,
    );
    setValue(map(Math.floor(progress * (end - start) + start)));
    if (progress < 1) {
      window.requestAnimationFrame(step);
    } else {
      onDone?.();
    }
  };
  // oxlint-disable-next-line react/refs
  window.requestAnimationFrame(step);
  return <span className="score-count-anim">{value}</span>;
}
