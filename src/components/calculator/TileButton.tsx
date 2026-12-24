import clsx from "clsx";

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
  const [brightTiles] = useLocalStorage("brightTiles");
  const sizeStyle = size != null ? { width: size, height: size } : undefined;
  const fit = size != null;

  const face = (
    <Tile
      tile={tile}
      small={small}
      rotate={rotate}
      fit={fit}
      dealer={red}
      dimmed={disabled}
    />
  );

  const tone = disabled
    ? "border-grid bg-disabled"
    : red
      ? "border-riichi bg-riichi text-riichi-ink"
      : agari
        ? "border-2 border-accent bg-surface"
        : dora
          ? "border-accent bg-surface"
        : tile === "00"
          ? "border-grid bg-disabled"
          : "border-grid bg-surface";

  return forced ? (
    <div
      data-theme={brightTiles === "true" ? "light" : null}
      style={sizeStyle}
      className={clsx(
        "interactive-tile flex items-center justify-center overflow-hidden border",
        tone,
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
        "interactive-tile flex min-h-12 min-w-12 items-center justify-center overflow-hidden border disabled:opacity-100",
        tone,
      )}
    >
      {face}
    </button>
  );
}
