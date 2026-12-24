import clsx from "clsx";
import { useMediaQuery } from "react-responsive";

import useLocalStorage from "../../hooks/useLocalStorage";
import { type TileCode } from "../../lib/hand";
import { shortForTile } from "../../lib/tiles";
import Tile from "../Tile";

export default function TileButton<T extends TileCode | "00" = TileCode>({
  tile,
  agari = false,
  dora = false,
  red = false,
  disabled = false,
  forced = false,
  small = false,
  rotate = false,
  size,
  onClick,
}: {
  tile: T;
  agari?: boolean;
  dora?: boolean;
  red?: boolean;
  disabled?: boolean;
  forced?: boolean;
  small?: boolean;
  rotate?: boolean;
  size?: number;
  onClick?: (tile: T) => void;
}) {
  const isLg = useMediaQuery({ query: "(min-width: 1024px)" });
  const [brightTiles] = useLocalStorage("brightTiles");
  const sizeStyle = size != null ? { width: size, height: size } : undefined;

  const face = (
    <Tile tile={tile} small={small} rotate={rotate} />
  );

  return forced ? (
    <div
      data-theme={brightTiles === "true" ? "light" : null}
      style={sizeStyle}
      className={clsx(
        "interactive-tile border border-grid bg-surface",
        small && !isLg ? "" : "",
        agari ? "border-accent" : "",
        red
          ? "border-riichi bg-riichi text-riichi-ink"
          : dora
            ? "border-accent"
            : tile === "00"
              ? "bg-disabled"
              : "bg-surface",
      )}
    >
      {face}
    </div>
  ) : (
    <button
      aria-label={tile === "00" ? undefined : shortForTile(tile)[1]}
      onClick={
        onClick &&
        ((e) => {
          e.preventDefault();
          onClick(tile);
        })
      }
      disabled={disabled}
      data-theme={brightTiles === "true" ? "light" : null}
      style={sizeStyle}
      className={clsx(
        "interactive-tile min-h-12 min-w-12 border border-grid bg-surface disabled:bg-disabled disabled:opacity-100",
        agari ? "border-accent" : "",
        red
          ? "border-riichi bg-riichi text-riichi-ink"
          : dora
            ? "border-accent"
            : tile === "00"
              ? "bg-disabled"
              : "bg-surface",
      )}
    >
      {face}
    </button>
  );
}
