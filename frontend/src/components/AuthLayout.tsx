import type { InputHTMLAttributes, ReactNode } from "react";
import { cx, focusRing } from "../lib/cx";
import { Card } from "./ui/Card";

export function AuthLayout({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center px-4 py-6">
      <Card className="flex w-full max-w-sm flex-col gap-4 p-6">
        <span className="text-xs font-extrabold tracking-[.14em] text-gray-500">INTERX</span>
        {title ? <h1 className="text-xl font-semibold">{title}</h1> : null}
        {children}
      </Card>
    </div>
  );
}

export const inputClass = cx(
  "min-h-10 w-full rounded-md border px-3 text-[15px]",
  "border-gray-300 bg-white text-gray-900 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-50",
  focusRing,
);

export function Field({ label, ...props }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1 text-sm text-gray-600 dark:text-gray-400">
      {label}
      <input className={inputClass} {...props} />
    </label>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return <p className="text-sm text-gray-500 dark:text-gray-400">{children}</p>;
}

export function AlertBox({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="rounded-md border border-idle/40 bg-red-50 px-3 py-2.5 text-sm text-gray-900 dark:bg-red-400/10 dark:text-gray-50 [&_ul]:list-disc [&_ul]:pl-5"
    >
      {children}
    </div>
  );
}
