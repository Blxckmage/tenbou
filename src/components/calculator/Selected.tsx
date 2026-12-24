import { type ForwardedRef, forwardRef } from "react";

import { type Hand, isDora, type Meld, type TileCode } from "../../lib/hand";
import MeldButton from "./MeldButton";
import TileButton from "./TileButton";

export default forwardRef(function Selected(
  {
    hand,
    sanma,
    onTileClick,
    onMeldClick,
  }: {
    hand: Hand;
    sanma: boolean;
    onTileClick?: (tile: TileCode, i: number) => void;
    onMeldClick?: (meld: Meld, i: number) => void;
  },
  ref: ForwardedRef<HTMLDivElement>,
) {
  const filled = hand.tiles.length > 0 || hand.melds.length > 0;
  return (
    <div ref={ref} className="flex w-full max-w-[390px] flex-col gap-1">
      <div className="grid w-full grid-cols-7 gap-1">
        {filled
          ? hand.tiles.map((t, i) => (
              <TileButton
                key={i}
                tile={t}
                agari={i === hand.agariIndex}
                dora={isDora(t, hand, sanma)}
                onClick={onTileClick && ((clicked) => onTileClick(clicked, i))}
              />
            ))
          : Array.from({ length: 14 }, (_, i) => (
              <div
                key={i}
                className="h-16 w-full border border-dashed border-grid"
              />
            ))}
      </div>
      {hand.melds.length > 0 && (
        <div className="flex flex-row flex-wrap items-end justify-center gap-1">
          {hand.melds.map((m, i) => (
            <MeldButton
              key={i}
              meld={m}
              hand={hand}
              sanma={sanma}
              onClick={onMeldClick && ((meld) => onMeldClick(meld, i))}
            />
          ))}
        </div>
      )}
    </div>
  );
});
