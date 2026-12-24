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
  tileFirst = false,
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
  tileFirst?: boolean;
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
          ? "flex h-full w-fit items-center justify-center portrait:flex-row portrait:gap-0.5 landscape:flex-row-reverse landscape:gap-1"
          : "flex min-h-12 w-full flex-1 flex-row items-stretch border-b border-b-rule",
        !vertical && markOwnSeat
          ? "border-l-[3px] border-l-accent bg-own-seat"
          : "",
      )}
    >
      <div className={clsx("flex items-stretch", vertical ? "flex-row items-center portrait:gap-0.5 landscape:gap-1" : "")}>
        <button
          onClick={onRiichiClick}
          aria-pressed={riichi}
          data-riichi={riichi ? "true" : "false"}
          className={clsx(
            "border-rule text-center text-sm md:text-lg lg:text-2xl",
            vertical
              ? "h-40 min-h-16 border px-1 py-4 text-sm portrait:w-11 landscape:w-12 lg:h-80 lg:w-16"
              : "min-h-12 min-w-16 self-stretch px-3 py-1.5",
            riichi
              ? "border border-rule bg-riichi text-riichi-ink"
              : "border border-rule bg-riichi-rest text-riichi-rest-ink",
          )}
        >
          <span
            className={clsx(
              "flex items-center justify-center gap-1",
              vertical ? "flex-col [writing-mode:vertical-rl]" : "flex-col",
            )}
          >
            <span
              aria-hidden="true"
              className={clsx(
                "h-6 w-[5px] rounded-[3px]",
                riichi ? "bg-riichi-ink" : "bg-riichi",
              )}
            />
            <span>{t("compass.riichi")}</span>
          </span>
        </button>
      </div>
      <div
        className={clsx(
          vertical
            ? clsx(
                "flex w-fit portrait:h-full portrait:justify-between portrait:gap-2 portrait:p-1 landscape:h-full landscape:justify-between landscape:p-1.5 lg:px-4 lg:py-2",
                tileFirst ? "portrait:flex-col-reverse landscape:flex-col" : "flex-col",
              )
            : "flex min-h-12 w-full min-w-0 flex-row p-1.5 lg:px-2 lg:py-2",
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
            "text-center font-mono text-[13px] font-semibold tabular-nums text-muted",
          )}
        >
          {dices.map((x, i, a) => (
            <>
              {x}
              {i !== a.length && <br />}
            </>
          ))}
        </span>
        {playerLabel ? (
          <span
            className={clsx(
              "min-w-0 truncate px-1 text-[13px] text-muted",
              vertical
                ? "max-h-16 [writing-mode:vertical-rl]"
                : "flex-1 text-center",
            )}
          >
            {playerLabel}
          </span>
        ) : null}
        <button
          className={clsx(
            "font-mono font-bold tabular-nums text-ink",
            vertical
              ? "h-52 w-12 text-[30px] lg:w-20"
              : ownSeat
                ? playerLabel
                  ? "min-h-14 w-auto min-w-[6.5rem] shrink-0 px-1 text-[32px] lg:h-20"
                  : "min-h-14 w-52 max-w-full text-[40px] lg:h-20"
                : playerLabel
                  ? "min-h-12 w-auto min-w-[6.5rem] shrink-0 px-1 text-[28px] lg:h-16"
                  : "min-h-12 w-52 max-w-full text-[30px] lg:h-16",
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
            vertical ? "portrait:mx-0 landscape:mx-2 -my-2 rotate-90" : "",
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
