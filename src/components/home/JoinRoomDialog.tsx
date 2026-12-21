import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { isRoomCode, ROOM_CODE_LENGTH } from "../../../shared/room";
import useLocalStorage from "../../hooks/useLocalStorage";
import { NICKNAME_STORAGE_KEY } from "../../lib/nickname";
import Button from "../Button";
import CustomDialog from "../layout/CustomDialog";

export function JoinRoomDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [invalid, setInvalid] = useState(false);
  // A Nickname is a device-local label, not an account or Seat; it must be set.
  const [nickname, setNickname] = useLocalStorage(NICKNAME_STORAGE_KEY);

  const submit = () => {
    const normalized = code.trim().toUpperCase();
    if (!isRoomCode(normalized)) {
      setInvalid(true);
      return;
    }
    const label = nickname?.trim();
    if (!label) {
      setInvalid(true);
      return;
    }
    setNickname(label);
    void navigate(`/room/${normalized}`, { replace: true });
  };

  return (
    <CustomDialog title={t("home.joinRoom")} onClose={onClose}>
      <div className="flex flex-col items-center justify-center gap-y-4">
        <p className="text-xl lg:text-2xl">{t("home.enterRoomCode")}</p>
        {code && (
          <div className="font-mono text-7xl tracking-widest text-slate-900 dark:text-slate-100">
            {code.trim().toUpperCase()}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="flex flex-col items-center justify-center gap-y-2"
        >
          <input
            autoFocus
            value={code}
            maxLength={ROOM_CODE_LENGTH}
            className="h-14 w-64 rounded-xl bg-slate-300 p-2 text-center font-mono text-3xl tracking-widest uppercase dark:bg-sky-900"
            onChange={(e) => {
              setCode(e.target.value);
              setInvalid(false);
            }}
          />
          <label className="flex flex-col items-center justify-center gap-y-1">
            <span className="text-lg">{t("home.nickname")}</span>
            <input
              value={nickname ?? ""}
              maxLength={32}
              placeholder={t("home.nicknamePlaceholder")}
              className="h-10 w-64 rounded-xl bg-slate-300 p-2 text-center text-xl dark:bg-sky-900"
              onChange={(e) => setNickname(e.target.value || null)}
            />
          </label>
        </form>
        {invalid && (
          <div className="text-red-500">{t("home.invalidRoomCode")}</div>
        )}
        <Button onClick={submit}>{t("common.continue")}</Button>
      </div>
    </CustomDialog>
  );
}

