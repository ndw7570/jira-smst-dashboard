import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Kpi, Spark, SPARK_GAP, SPARK_MIN_WIDTH, sparkFits } from "./charts";

function renderKpi() {
  const { container } = render(<Kpi label="회수율" value="6,564" unit="%" delta="직전 30일" spark={<Spark values={[1, 3, 2, 5]} color="red" />} />);
  return container;
}

describe("Kpi sparkline", () => {
  it("never positions anything absolutely", () => {
    const absolute = Array.from(renderKpi().querySelectorAll<HTMLElement>("*")).filter((el) => el.style.position === "absolute");
    expect(absolute).toEqual([]);
  });

  it("puts the sparkline inside the delta row beside the delta text", () => {
    const row = renderKpi().querySelector("[data-kpi-row]") as HTMLElement;
    expect(row.style.display).toBe("flex");
    expect(row.querySelector("svg")).not.toBeNull();
    const [delta, spark] = Array.from(row.children) as HTMLElement[];
    expect(delta).toHaveTextContent("직전 30일");
    expect(delta.style.flex).toMatch(/^(none|0 0 auto)$/);
    expect(spark.style.flex).toMatch(/^1/);
    expect(spark.style.minWidth).toBe("0px");
  });

  it("stretches the svg to the free width with a fixed stroke", () => {
    const svg = renderKpi().querySelector("svg") as SVGSVGElement;
    expect(svg.getAttribute("width")).toBe("100%");
    expect(svg.getAttribute("height")).toBe("40");
    expect(svg.getAttribute("preserveAspectRatio")).toBe("none");
    expect(svg.querySelector("polyline")?.getAttribute("vector-effect")).toBe("non-scaling-stroke");
  });
});

describe("sparkFits", () => {
  it("hides the sparkline when the free width is under 120px", () => {
    expect(sparkFits(400, 300)).toBe(false);
    expect(sparkFits(400, 400 - SPARK_GAP - SPARK_MIN_WIDTH + 1)).toBe(false);
  });

  it("keeps it when nothing is measured", () => {
    expect(sparkFits(0, 0)).toBe(true);
  });

  it("keeps it at 120px or more", () => {
    expect(sparkFits(400, 400 - SPARK_GAP - SPARK_MIN_WIDTH)).toBe(true);
    expect(sparkFits(440, 200)).toBe(true);
  });
});
