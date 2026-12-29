/**
 * Theme tokens — the single source of truth for all MCP semantic token values.
 *
 * Every key in McpUiStyleVariableKey must be present in both lightTokens and
 * darkTokens. The TypeScript compiler enforces this: if the SDK adds a new key,
 * the build breaks until both maps are updated.
 *
 * Values are applied to :root via style.setProperty() before first paint
 * (see renderer.tsx). main.css only registers the variable names for Tailwind
 * class generation — it does NOT define values.
 *
 * These tokens serve two purposes:
 *  1. Goose desktop — applied to :root per resolved theme.
 *  2. MCP apps — encoded as light-dark() in hostContext.styles.variables.
 */
import type {
  McpUiHostStyles,
  McpUiStyleVariableKey,
  McpUiStyles,
} from '@modelcontextprotocol/ext-apps/app-bridge';
import figtreeLatin from '../assets/fonts/figtree-latin-wght-normal.woff2?inline';

type ThemeTokens = Record<McpUiStyleVariableKey, string>;

// Subset of keys that are the same across both themes.
type BaseTokenKey = Extract<
  McpUiStyleVariableKey,
  `--font-${string}` | `--border-radius-${string}` | `--border-width-${string}`
>;

type ColorTokenKey = Exclude<McpUiStyleVariableKey, BaseTokenKey>;

// ---------------------------------------------------------------------------
// Base tokens — shared across light and dark themes
// ---------------------------------------------------------------------------
const baseTokens: Pick<ThemeTokens, BaseTokenKey> = {
  // Typography — families
  '--font-sans': "'Figtree Variable', 'Segoe UI', system-ui, sans-serif",
  '--font-mono': 'monospace',

  // Typography — weights
  '--font-weight-normal': '400',
  '--font-weight-medium': '500',
  '--font-weight-semibold': '600',
  '--font-weight-bold': '700',

  // Typography — text sizes
  '--font-text-xs-size': '0.75rem',
  '--font-text-sm-size': '0.875rem',
  '--font-text-md-size': '1rem',
  '--font-text-lg-size': '1.125rem',

  // Typography — heading sizes
  '--font-heading-xs-size': '1rem',
  '--font-heading-sm-size': '1.125rem',
  '--font-heading-md-size': '1.25rem',
  '--font-heading-lg-size': '1.5rem',
  '--font-heading-xl-size': '1.875rem',
  '--font-heading-2xl-size': '2.25rem',
  '--font-heading-3xl-size': '3rem',

  // Typography — text line heights
  '--font-text-xs-line-height': '1rem',
  '--font-text-sm-line-height': '1.25rem',
  '--font-text-md-line-height': '1.5rem',
  '--font-text-lg-line-height': '1.75rem',

  // Typography — heading line heights
  '--font-heading-xs-line-height': '1.5rem',
  '--font-heading-sm-line-height': '1.75rem',
  '--font-heading-md-line-height': '1.75rem',
  '--font-heading-lg-line-height': '2rem',
  '--font-heading-xl-line-height': '2.25rem',
  '--font-heading-2xl-line-height': '2.5rem',
  '--font-heading-3xl-line-height': '3.5rem',

  // Border radius
  '--border-radius-xs': '2px',
  '--border-radius-sm': '4px',
  '--border-radius-md': '8px',
  '--border-radius-lg': '12px',
  '--border-radius-xl': '16px',
  '--border-radius-full': '9999px',

  // Border width
  '--border-width-regular': '1px',
};

// Theme-specific color/shadow tokens only.
type ColorTokens = Pick<ThemeTokens, ColorTokenKey>;

// ---------------------------------------------------------------------------
// Light theme — colors & shadows
// ---------------------------------------------------------------------------
const lightColorTokens: ColorTokens = {
  // Backgrounds
  '--color-background-primary': '#ffffff',
  '--color-background-secondary': '#f7f7f8',
  '--color-background-tertiary': '#efeff1',
  '--color-background-inverse': '#161618',
  '--color-background-ghost': 'transparent',
  '--color-background-info': '#7157ff',
  '--color-background-danger': '#ff6a2b',
  '--color-background-success': '#7157ff',
  '--color-background-warning': '#ff6a2b',
  '--color-background-disabled': '#efeff1',

  // Text
  '--color-text-primary': '#161618',
  '--color-text-secondary': '#63636b',
  '--color-text-tertiary': '#6d6d75',
  '--color-text-inverse': '#ffffff',
  '--color-text-ghost': '#63636b',
  '--color-text-info': '#5234e0',
  '--color-text-danger': '#c7420c',
  '--color-text-success': '#5234e0',
  '--color-text-warning': '#c7420c',
  '--color-text-disabled': '#a9a9b2',

  // Borders
  '--color-border-primary': '#e8e8eb',
  '--color-border-secondary': '#d2d2d8',
  '--color-border-tertiary': '#c4c4cb',
  '--color-border-inverse': '#161618',
  '--color-border-ghost': 'transparent',
  '--color-border-info': '#7157ff',
  '--color-border-danger': '#ff6a2b',
  '--color-border-success': '#7157ff',
  '--color-border-warning': '#ff6a2b',
  '--color-border-disabled': '#e8e8eb',

  // Rings
  '--color-ring-primary': '#7157ff',
  '--color-ring-secondary': '#c4c4cb',
  '--color-ring-inverse': '#ffffff',
  '--color-ring-info': '#7157ff',
  '--color-ring-danger': '#ff6a2b',
  '--color-ring-success': '#7157ff',
  '--color-ring-warning': '#ff6a2b',

  // Shadows
  '--shadow-hairline': '0 0 0 1px rgba(0, 0, 0, 0.05)',
  '--shadow-sm': '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
  '--shadow-md': '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -2px rgba(0, 0, 0, 0.1)',
  '--shadow-lg': '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -4px rgba(0, 0, 0, 0.1)',
};

// ---------------------------------------------------------------------------
// Dark theme: colors and shadows
// ---------------------------------------------------------------------------
const darkColorTokens: ColorTokens = {
  // Backgrounds
  '--color-background-primary': '#191919',
  '--color-background-secondary': '#242424',
  '--color-background-tertiary': '#2c2c2c',
  '--color-background-inverse': '#ffffff',
  '--color-background-ghost': 'transparent',
  '--color-background-info': '#7157ff',
  '--color-background-danger': '#ff6a2b',
  '--color-background-success': '#7157ff',
  '--color-background-warning': '#ff6a2b',
  '--color-background-disabled': '#2c2c2c',

  // Text
  '--color-text-primary': '#f3f3f3',
  '--color-text-secondary': '#aeaeae',
  '--color-text-tertiary': '#969696',
  '--color-text-inverse': '#0a0a0a',
  '--color-text-ghost': '#aeaeae',
  '--color-text-info': '#b3a5ff',
  '--color-text-danger': '#ff8f5e',
  '--color-text-success': '#b3a5ff',
  '--color-text-warning': '#ff8f5e',
  '--color-text-disabled': '#666666',

  // Borders
  '--color-border-primary': '#313131',
  '--color-border-secondary': '#404040',
  '--color-border-tertiary': '#4d4d4d',
  '--color-border-inverse': '#ffffff',
  '--color-border-ghost': 'transparent',
  '--color-border-info': '#7157ff',
  '--color-border-danger': '#ff6a2b',
  '--color-border-success': '#7157ff',
  '--color-border-warning': '#ff6a2b',
  '--color-border-disabled': '#313131',

  // Rings
  '--color-ring-primary': '#7157ff',
  '--color-ring-secondary': '#4d4d4d',
  '--color-ring-inverse': '#0a0a0a',
  '--color-ring-info': '#7157ff',
  '--color-ring-danger': '#ff6a2b',
  '--color-ring-success': '#7157ff',
  '--color-ring-warning': '#ff6a2b',

  // Shadows
  '--shadow-hairline': '0 0 0 1px rgba(255, 255, 255, 0.06)',
  '--shadow-sm': '0 1px 2px 0 rgba(0, 0, 0, 0.4)',
  '--shadow-md': '0 4px 6px -1px rgba(0, 0, 0, 0.5), 0 2px 4px -2px rgba(0, 0, 0, 0.4)',
  '--shadow-lg': '0 10px 15px -3px rgba(0, 0, 0, 0.5), 0 4px 6px -4px rgba(0, 0, 0, 0.4)',
};

// ---------------------------------------------------------------------------
// Merged token maps — used by applyThemeTokens() and buildMcpHostStyles()
// ---------------------------------------------------------------------------
export const lightTokens: ThemeTokens = { ...baseTokens, ...lightColorTokens };
export const darkTokens: ThemeTokens = { ...baseTokens, ...darkColorTokens };

// ---------------------------------------------------------------------------
// Theme registry — the set of selectable named themes.
// `variant` drives the .dark/.light class and colorScheme for anything outside
// the token system; `tokens` is the map applied to :root. Adding a future theme
// is a single entry here plus its token map above.
// ---------------------------------------------------------------------------
export type ThemeId = 'light' | 'dark';
export type ThemeVariant = 'light' | 'dark';

interface ThemeDefinition {
  variant: ThemeVariant;
  tokens: ThemeTokens;
}

export const themes: Record<ThemeId, ThemeDefinition> = {
  light: { variant: 'light', tokens: lightTokens },
  dark: { variant: 'dark', tokens: darkTokens },
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// @font-face rules passed to MCP apps so sandboxed iframes can load host fonts.
const HOST_FONT_CSS = `
@font-face {
  font-family: 'Figtree Variable';
  src: url(${figtreeLatin}) format('woff2-variations');
  font-weight: 300 900;
  font-style: normal;
}
`.trim();

/**
 * Build the McpUiHostStyles object for MCP apps.
 *
 * Color keys use light-dark() so a single payload resolves correctly against
 * the guest's color-scheme. Non-color keys use the theme's own values.
 * css.fonts provides @font-face rules so sandboxed apps can load host fonts.
 */
export function buildMcpHostStyles(themeId: ThemeId = 'light'): McpUiHostStyles {
  const tokens = (themes[themeId] ?? themes.light).tokens;
  const variables: McpUiStyles = {} as McpUiStyles;
  for (const key of Object.keys(lightTokens) as McpUiStyleVariableKey[]) {
    if (key.startsWith('--color-')) {
      variables[key] = `light-dark(${lightTokens[key]}, ${darkTokens[key]})`;
    } else {
      variables[key] = tokens[key];
    }
  }
  return { variables, css: { fonts: HOST_FONT_CSS } };
}

/**
 * Resolve the current theme id from localStorage / system preference.
 * Best-effort pre-paint resolution; the authoritative preference lives in the
 * Electron settings store and is applied by ThemeContext once loaded.
 */
export function getResolvedTheme(): ThemeId {
  const useSystem = localStorage.getItem('use_system_theme') !== 'false';
  if (useSystem) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  const stored = localStorage.getItem('theme');
  return stored === 'dark' ? 'dark' : 'light';
}

/**
 * Apply a theme's tokens to the document root as CSS custom properties.
 * When called without an argument, resolves the theme from localStorage.
 */
export function applyThemeTokens(theme?: ThemeId): void {
  const resolved = theme ?? getResolvedTheme();
  const { tokens } = themes[resolved] ?? themes.light;
  const root = document.documentElement;
  for (const [key, value] of Object.entries(tokens)) {
    root.style.setProperty(key, value);
  }
}
