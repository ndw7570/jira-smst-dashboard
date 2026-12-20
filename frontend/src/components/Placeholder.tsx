import { Card } from "./ui/Card";

export function Placeholder({ title }: { title: string }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">{title}</h2>
      <Card>
        <p className="text-sm text-ink-3">준비 중</p>
      </Card>
    </section>
  );
}
