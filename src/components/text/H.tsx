import { type ReactNode } from "react";

export default function H({ children }: { children?: ReactNode }) {
  return <span className="text-ink">{children}</span>;
}

H.Gold = function Gold({ children }: { children?: ReactNode }) {
  return <span className="text-ink">{children}</span>;
};

H.B = function B({ children }: { children?: ReactNode }) {
  return <span className="font-bold">{children}</span>;
};

H.Red = function Red({ children }: { children?: ReactNode }) {
  return <span className="text-danger">{children}</span>;
};
