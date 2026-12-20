export function ErrorBox({ reason }: { reason: string }) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-bad/40 bg-bad-soft px-4 py-3 text-sm text-bad-ink"
    >
      데이터를 불러오지 못했습니다. {reason}
    </div>
  );
}
