import clsx from "clsx";
import { useMediaQuery } from "react-responsive";

import useLocalStorage from "../hooks/useLocalStorage";
import { useTheme } from "../hooks/useTheme";
import type { TileCode } from "../lib/hand";
import { shortForTile, svgForTile } from "../lib/tiles";

export default function Tile({
  tile,
  small = false,
  rotate = false,
  fit = false,
  dealer = false,
  dimmed = false,
}: {
  tile: TileCode | "00";
  small?: boolean;
  rotate?: boolean;
  fit?: boolean;
  dealer?: boolean;
  dimmed?: boolean;
}) {
  const theme = useTheme();
  const [showTileName] = useLocalStorage("showTileName");
  const isLg = useMediaQuery({ query: "(min-width: 1024px)" });
  const [brightTiles] = useLocalStorage("brightTiles");

  const [text, label, color] =
    tile === "00" ? ([" ", " "] as const) : shortForTile(tile);

  if (small && !isLg) {
    return (
      <div
        className={clsx(
          "flex flex-col items-center justify-center text-lg font-bold select-none lg:text-3xl",
          rotate
            ? "h-6 min-h-6 w-8 lg:h-12 lg:min-h-12 lg:w-16"
            : "h-8 w-6 min-w-6 lg:h-16 lg:w-12 lg:min-w-12",
          dealer
            ? "text-riichi-ink"
            : color === "red"
              ? "text-danger"
              : color === "green"
                ? "text-positive"
                : color === "blue"
                  ? "text-accent"
                  : "text-ink",
        )}
      >
        {text}
      </div>
    );
  }
  const file = (tile === "00" ? svgForTile("5z") : svgForTile(tile))[
    brightTiles === "true" ? 0 : theme === "dark" ? 1 : 0
  ];
  return (
    <div
      className={clsx(
        "relative flex flex-col items-center justify-center overflow-hidden",
        brightTiles === "true" && !dealer ? "bright-tile-face" : "",
        brightTiles === "true" && !dealer && dimmed
          ? "bright-tile-face-disabled"
          : "",
        fit
          ? "h-full w-full"
          : small
            ? rotate
              ? "h-12 min-h-12 w-16"
              : "h-16 w-12 min-w-12"
            : rotate
              ? "h-12 min-h-12 w-16 lg:h-15 lg:min-h-15 lg:w-20"
              : "h-16 w-12 min-w-12 lg:h-20 lg:w-15 lg:min-w-15",
      )}
    >
      <img
        src={file}
        alt=""
        className={clsx(
          "object-contain p-1",
          fit
            ? "h-full w-full"
            : small
              ? rotate
                ? "h-14 w-16 rotate-90"
                : "h-16 w-12 lg:h-20"
              : rotate
                ? "h-14 w-16 rotate-90 lg:h-18 lg:w-20"
                : "h-16 w-12 lg:h-20 lg:w-15",
          fit && rotate ? "rotate-90" : "",
          dealer ? "dealer-tile-glyph" : "",
        )}
      ></img>
      {showTileName === "true" && (
        <div
          className={clsx(
            "absolute top-0 right-0 m-1 text-sm font-extrabold",
            dealer
              ? "text-riichi-ink"
              : brightTiles === "true"
                ? "text-inherit"
                : "text-ink",
          )}
        >
          {label}
        </div>
      )}
    </div>
  );
}

export function Placeholder() {
  return (
    <div className="h-16 w-12 min-w-12 border border-dashed border-grid p-2 lg:h-20 lg:w-15 lg:min-w-15"></div>
  );
}
