export function ErrorBox({ reason }: { reason: string }) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-idle/40 bg-red-50 px-4 py-3 text-sm text-gray-900 dark:bg-red-400/10 dark:text-gray-50"
    >
      데이터를 불러오지 못했습니다. {reason}
    </div>
  );
}
