---
status: accepted
---

# ADR-0007: CSS Cascade Layers & Unified Design Tokens

## Decision

Frontend styling enforces a deterministic CSS cascade order and single-source-of-truth design tokens across Ant Design 6, Tailwind CSS v4, and Chart.js:

1. **Explicit CSS Cascade Layers** ([globals.css:1-2](file:///d:/Sky-Lux-Business/frontend/app/globals.css#L1-L2), [antd-provider.tsx:15](file:///d:/Sky-Lux-Business/frontend/components/providers/antd-provider.tsx#L15)):
   - `globals.css` declares `@layer theme, base, antd, components, utilities;` before `@import "tailwindcss";`.
   - `AntdProvider` wraps the application in `<AntdRegistry layer>` (`@ant-design/nextjs-registry`), placing Ant Design CSS-in-JS styles inside the `antd` layer so Tailwind utility classes (`utilities`) and custom component rules (`components`) override Ant Design cleanly without `!important` hacks.
2. **Unified Design Tokens** ([tokens.config.ts](file:///d:/Sky-Lux-Business/frontend/lib/theme/tokens.config.ts)):
   - `themeTokens` defines brand, semantic, neutral, chart, table, and segment palettes in one module, exported to both `antThemeConfig` (for Ant Design `ConfigProvider`) and `canonicalCssVariables` (1:1 parity with `:root` custom properties in `globals.css`).

## Considered Options

- **Unlayered Ant Design + Tailwind**: Rejected because Ant Design's injected styles or Tailwind Preflight easily collide in Next.js App Router SSR/hydration, causing unpredictable button/input/padding overrides.
- **Separate theme constants per chart/dashboard**: Rejected because color drift across Chart.js, Ant Design tags, and CSS classes violates brand consistency and complicates WCAG AA contrast verification.

## Consequences

- [theme-tokens.test.ts](file:///d:/Sky-Lux-Business/frontend/__tests__/theme-tokens.test.ts) verifies token completeness, valid 6-digit hex values, and WCAG AA contrast ratios in CI.
- Any new CSS custom properties or Ant Design token overrides must be added to `tokens.config.ts` and mirrored in `globals.css` `:root`.
