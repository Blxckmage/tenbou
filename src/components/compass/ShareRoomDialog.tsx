import { useState } from "react";
import { useTranslation } from "react-i18next";

import { roomLink } from "../../data/remote";
import type { PresenceEntry } from "../../../shared/room";
import Button from "../Button";
import CustomDialog from "../layout/CustomDialog";

function copyToClipboard(
  text: string,
  onSuccess: () => void,
  onError: () => void,
) {
  if (navigator.clipboard?.writeText) {
    void navigator.clipboard
      .writeText(text)
      .then(onSuccess)
      .catch(onError);
  } else {
    onError();
  }
}

export function ShareRoomDialog({
  code,
  phones = [],
  penHolder = null,
  onClose,
}: {
  code: string;
  phones?: PresenceEntry[];
  penHolder?: string | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const link = roomLink(code);

  const handleCopyCode = () => {
    copyToClipboard(
      code,
      () => {
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 2000);
      },
      () => {
        setCopiedCode(false);
      },
    );
  };

  const handleCopyLink = () => {
    copyToClipboard(
      link,
      () => {
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2000);
      },
      () => {
        setCopiedLink(false);
      },
    );
  };

  return (
    <CustomDialog title={t("compass.shareRoom")} onClose={onClose}>
      <div className="flex flex-col items-center justify-center gap-y-4">
        <p className="text-xl lg:text-2xl">{t("compass.roomCode")}</p>
        <div className="font-mono text-5xl tabular-nums lg:text-6xl">
          {code}
        </div>
        <Button onClick={handleCopyCode}>
          {copiedCode ? t("compass.copied") : t("compass.copy")}
        </Button>
        <p className="text-xl lg:text-2xl">{t("compass.roomLink")}</p>
        <input
          readOnly
          value={link}
          className="h-12 w-full border border-rule bg-surface p-2 text-center font-mono text-base text-ink"
          onFocus={(e) => e.target.select()}
        />
        <Button onClick={handleCopyLink}>
          {copiedLink ? t("compass.copied") : t("compass.copy")}
        </Button>
        <p className="text-xl lg:text-2xl">
          {t("presence.title", { count: phones.length })}
        </p>
        <ul
          data-presence-list
          className="max-h-40 w-full overflow-y-auto border border-rule bg-surface px-2 py-1 text-sm text-ink"
        >
          {phones.map((entry) => (
            <li key={entry.clientId} className="truncate py-0.5">
              {entry.nickname}
              {entry.clientId === penHolder ? " ✎" : ""}
            </li>
          ))}
        </ul>
      </div>
    </CustomDialog>
  );
}
