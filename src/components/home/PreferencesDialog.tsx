import clsx from "clsx";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { HiChip, HiQuestionMarkCircle } from "react-icons/hi";

import useLocalStorage from "../../hooks/useLocalStorage";
import { updateTheme } from "../../lib/util";
import Button from "../Button";
import CustomDialog from "../layout/CustomDialog";
import { HTrans } from "../text/Localized";

export default function PreferencesDialog({
  onClose,
}: {
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();

  const [theme, setTheme] = useLocalStorage("theme");
  const [language, setLanguage] = useLocalStorage("language");
  const [showTileName, setShowTileName] = useLocalStorage("showTileName");
  const [brightTiles, setBrightTiles] = useLocalStorage("brightTiles");

  return (
    <CustomDialog title={t("home.preferences")} onClose={onClose}>
      <div className="flex flex-col items-center justify-center gap-y-8">
        <div className="flex flex-col items-center justify-center gap-y-2">
          <SettingRow
            name={t("settings.theme.$")}
            help={
              <span>
                <HTrans i18nKey="settings.theme.help" />
              </span>
            }
          >
            <div className="grid w-full grid-cols-2">
            <Button
              fullWidth
              className="border-r-0"
              active={theme === "light"}
              onClick={() => {
                if (theme === "light") setTheme(null);
                else setTheme("light");
                updateTheme();
              }}
            >
              {t("common.light")}
            </Button>
            <Button
              fullWidth
              active={theme === "dark"}
              onClick={() => {
                if (theme === "dark") setTheme(null);
                else setTheme("dark");
                updateTheme();
              }}
            >
              {t("common.dark")}
            </Button>
            </div>
          </SettingRow>
          <SettingRow
            name={t("settings.language.$")}
            help={
              <span>
                <HTrans i18nKey="settings.language.help" />
              </span>
            }
          >
            <div className="grid w-full grid-cols-2">
            <Button
              fullWidth
              className="border-r-0"
              active={language === "en" || language == null}
              onClick={() => {
                setLanguage("en");
                void i18n.changeLanguage("en");
              }}
            >
              English
            </Button>
            <Button
              fullWidth
              active={language === "weeb"}
              onClick={() => {
                setLanguage("weeb");
                void i18n.changeLanguage("weeb");
              }}
            >
              English (Japanese)
            </Button>
            </div>
            {/* <Button
              active={language === "ja"}
              onClick={() => {
                setLanguage("ja");
                void i18n.changeLanguage("ja");
              }}
            >
              日本語
            </Button> */}
          </SettingRow>
          <SettingRow
            name={t("settings.showTileNames.$")}
            help={
              <span>
                <HTrans i18nKey="settings.showTileNames.help" />
              </span>
            }
          >
            <div className="grid w-full grid-cols-2">
            <Button
              fullWidth
              className="border-r-0"
              active={showTileName === "true"}
              onClick={() => setShowTileName("true")}
            >
              {t("settings.common.show")}
            </Button>
            <Button
              fullWidth
              active={showTileName !== "true"}
              onClick={() => setShowTileName("false")}
            >
              {t("settings.common.hide")}
            </Button>
            </div>
          </SettingRow>
          <SettingRow
            name={t("settings.brightTiles.$")}
            help={
              <span>
                <HTrans i18nKey="settings.brightTiles.help" />
              </span>
            }
          >
            <div className="grid w-full grid-cols-2">
            <Button
              fullWidth
              className="border-r-0"
              active={brightTiles === "true"}
              onClick={() => setBrightTiles("true")}
            >
              {t("settings.common.enable")}
            </Button>
            <Button
              fullWidth
              active={brightTiles !== "true"}
              onClick={() => setBrightTiles("false")}
            >
              {t("settings.common.disable")}
            </Button>
            </div>
          </SettingRow>
        </div>
        <div className="flex flex-col items-center justify-center gap-y-2">
          <Button
            onClick={() => {
              onClose();
            }}
          >
            {t("common.close")}
          </Button>
        </div>
      </div>
    </CustomDialog>
  );
}

function SettingRow({
  name,
  help,
  compass = false,
  last = false,
  children,
}: {
  name: string;
  help: ReactNode;
  compass?: boolean;
  last?: boolean;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const [helpOpened, setHelpOpened] = useState(false);
  return (
    <div
      className={clsx(
        "flex flex-row flex-wrap items-center justify-center gap-2 lg:flex-nowrap",
        !last && "border-b border-rule pb-2",
      )}
    >
      <div className="flex w-60 flex-row items-center justify-between gap-2 lg:w-[20rem]">
        <span className="relative text-xl lg:text-2xl">
          {name}
          {compass && (
            <span
              className="absolute mx-1 h-4 w-4"
              title={t("settings.affectsTheCompass")}
            >
              <HiChip />
            </span>
          )}
        </span>
        <HelpButton
          highlight={helpOpened}
          label={name}
          onClick={() => setHelpOpened(!helpOpened)}
        />
      </div>
      <div className="flex w-full min-w-56 flex-row flex-wrap items-start justify-center gap-0 md:w-108 lg:w-164">
        {children}
      </div>
      {helpOpened && (
        <CustomDialog title={name} onClose={() => setHelpOpened(false)}>
          <div className="text-lg lg:text-xl">{help}</div>
        </CustomDialog>
      )}
    </div>
  );
}

function HelpButton({
  highlight,
  label,
  onClick,
}: {
  highlight?: boolean;
  label: string;
  onClick?: () => void;
}) {
  return (
    <button
      aria-label={label}
      className={clsx(
        "min-h-11 min-w-11 border border-rule p-1 text-ink disabled:bg-disabled disabled:text-disabled-ink",
        highlight
          ? "bg-accent text-accent-ink"
          : "bg-surface text-ink",
      )}
      onClick={(e) => {
        e.preventDefault();
        onClick?.();
      }}
    >
      <div className="flex h-6 w-6 flex-col items-center justify-center lg:h-8 lg:w-8">
        <HiQuestionMarkCircle className="text-2xl" />
      </div>
    </button>
  );
}
