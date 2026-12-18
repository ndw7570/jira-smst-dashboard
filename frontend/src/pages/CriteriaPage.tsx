import { Criteria } from "../components/Criteria";
import { Card } from "../components/ui/Card";

export function CriteriaPage() {
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <h2 className="text-xl font-semibold">판단 기준</h2>
      <Card>
        <Criteria />
      </Card>
    </section>
  );
}
