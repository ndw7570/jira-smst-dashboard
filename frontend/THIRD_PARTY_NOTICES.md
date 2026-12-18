# Third-party notices

The frontend bundles or adapts the open-source software below. Full license texts ship inside each package in `node_modules/<package>/LICENSE`.

## Tremor Raw (Apache License 2.0)

Source: https://github.com/tremorlabs/tremor (`src/components`, `src/utils`), copied 2026-12-18 from the `main` branch.
Licensed under the Apache License, Version 2.0: https://www.apache.org/licenses/LICENSE-2.0

The files below were copied from Tremor Raw and changed. Changes: Radix UI primitives replaced by plain elements (and, for the dialog and popover, by this project's own focus, Esc and outside-click handling), colours moved to this project's tokens, dark mode switched to the `data-theme` attribute, unused variants and icons removed, Korean labels.

| This repository | Tremor Raw origin |
|---|---|
| `src/lib/cx.ts` | `src/utils/cx.ts`, `src/utils/focusRing.ts` |
| `src/components/ui/Card.tsx` | `src/components/Card/Card.tsx` |
| `src/components/ui/Badge.tsx` | `src/components/Badge/Badge.tsx` |
| `src/components/ui/CategoryBar.tsx` | `src/components/CategoryBar/CategoryBar.tsx` |
| `src/components/ui/Table.tsx` | `src/components/Table/Table.tsx` |
| `src/components/ui/TabNavigation.tsx` | `src/components/TabNavigation/TabNavigation.tsx` |
| `src/components/ui/SegmentedControl.tsx` | `src/components/Tabs/Tabs.tsx` (solid variant) |
| `src/components/ui/Button.tsx` | `src/components/Button/Button.tsx` |
| `src/components/ui/Dialog.tsx` | `src/components/Dialog/Dialog.tsx` |
| `src/components/ui/Popover.tsx` | `src/components/Popover/Popover.tsx` |
| `src/period/RangePicker.tsx` (calendar class names) | `src/components/Calendar/Calendar.tsx`, `src/components/DatePicker/DatePicker.tsx` |

Tremor Raw states that its Dialog, Popover and DatePicker files use parts of shadcn/ui, radix-ui/themes and Medusa UI, which are under the MIT License.

## npm packages

| Package | License |
|---|---|
| echarts (Apache ECharts) | Apache-2.0 |
| zrender (renderer used by ECharts) | BSD-3-Clause |
| tailwindcss, @tailwindcss/vite | MIT |
| react-day-picker | MIT |
| date-fns | MIT |
| clsx | MIT |
| tailwind-merge | MIT |
| tailwind-variants | MIT |
