import type { TFunction } from "i18next";

import type { CalculatedValue } from "./hand";

export function formatHandSummary(
  result: Pick<
    CalculatedValue,
    "noYaku" | "yakuman" | "han" | "fu" | "yaku" | "name"
  >,
  t: TFunction,
): string {
  const yaku = t("calc.yakuCount", { count: result.yaku.length });
  if (result.yakuman > 0) {
    const name =
      result.name?.(t) ??
      (result.yakuman > 6
        ? t("common.yakuman.over", { value: result.yakuman })
        : t(`common.yakuman.${result.yakuman}`));
    return t("calc.yakumanSummary", { name, yaku });
  }
  if (result.noYaku) {
    return t("calc.noYaku");
  }
  return t("calc.handScoreSummary", {
    han: result.han,
    fu: result.fu,
    yaku,
  });
}
