import { Dialog, DialogPanel } from "@headlessui/react";
import { type ReactNode, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { HiX } from "react-icons/hi";

import CircleButton from "../CircleButton";

export default function CustomDialog({
  onClose,
  initialFocus,
  title,
  children,
}: {
  onClose: () => void;
  initialFocus?: RefObject<HTMLElement | null>;
  title?: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open onClose={onClose} initialFocus={initialFocus}>
      <div className="fixed inset-0 z-20 bg-ink/40" aria-hidden="true" />
      <div className="fixed inset-0 z-20 flex flex-col items-center justify-center">
        <div className="flex flex-col items-center justify-center">
          <DialogPanel className="max-h-screen max-w-[100vw]">
            <div className="flex max-h-screen max-w-[100vw] flex-col px-4 py-8 text-ink">
              <div className="flex h-[52px] w-full flex-row items-center justify-between border border-rule bg-surface px-2">
                <div className="ml-1 text-xl font-bold lg:ml-2 lg:text-2xl">
                  {title}
                </div>
                <CircleButton aria-label={t("common.close")} onClick={onClose}>
                  <HiX />
                </CircleButton>
              </div>
              <div className="overflow-auto border border-t-0 border-rule bg-surface px-4 py-4 lg:px-8">
                {children}
              </div>
            </div>
          </DialogPanel>
        </div>
      </div>
    </Dialog>
  );
}
