---
name: InterviewPrepAI
colors:
  surface: '#14121b'
  surface-dim: '#14121b'
  surface-bright: '#3a3842'
  surface-container-lowest: '#0f0d16'
  surface-container-low: '#1c1a24'
  surface-container: '#201e28'
  surface-container-high: '#2b2933'
  surface-container-highest: '#36333e'
  on-surface: '#e6e0ee'
  on-surface-variant: '#c9c4d8'
  inverse-surface: '#e6e0ee'
  inverse-on-surface: '#312f39'
  outline: '#938ea1'
  outline-variant: '#484555'
  surface-tint: '#cabeff'
  primary: '#cabeff'
  on-primary: '#31009a'
  primary-container: '#947dff'
  on-primary-container: '#2a0088'
  inverse-primary: '#603ce2'
  secondary: '#5de6ff'
  on-secondary: '#00363e'
  secondary-container: '#00cbe6'
  on-secondary-container: '#00515d'
  tertiary: '#ffb780'
  on-tertiary: '#4e2600'
  tertiary-container: '#d7791f'
  on-tertiary-container: '#442000'
  error: '#ffb4ab'
  on-error: '#690005'
  error-container: '#93000a'
  on-error-container: '#ffdad6'
  primary-fixed: '#e6deff'
  primary-fixed-dim: '#cabeff'
  on-primary-fixed: '#1c0062'
  on-primary-fixed-variant: '#4816cb'
  secondary-fixed: '#a2eeff'
  secondary-fixed-dim: '#2fd9f4'
  on-secondary-fixed: '#001f25'
  on-secondary-fixed-variant: '#004e5a'
  tertiary-fixed: '#ffdcc4'
  tertiary-fixed-dim: '#ffb780'
  on-tertiary-fixed: '#2f1400'
  on-tertiary-fixed-variant: '#6f3800'
  background: '#14121b'
  on-background: '#e6e0ee'
  surface-variant: '#36333e'
typography:
  display-lg:
    fontFamily: Inter
    fontSize: 48px
    fontWeight: '700'
    lineHeight: '1.1'
    letterSpacing: -0.02em
  display-lg-mobile:
    fontFamily: Inter
    fontSize: 32px
    fontWeight: '700'
    lineHeight: '1.2'
    letterSpacing: -0.02em
  headline-md:
    fontFamily: Inter
    fontSize: 24px
    fontWeight: '600'
    lineHeight: '1.3'
    letterSpacing: -0.01em
  title-sm:
    fontFamily: Inter
    fontSize: 18px
    fontWeight: '600'
    lineHeight: '1.4'
  body-base:
    fontFamily: Inter
    fontSize: 15px
    fontWeight: '400'
    lineHeight: '1.6'
  body-sm:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: '400'
    lineHeight: '1.5'
  code-base:
    fontFamily: JetBrains Mono
    fontSize: 14px
    fontWeight: '400'
    lineHeight: '1.6'
  code-sm:
    fontFamily: JetBrains Mono
    fontSize: 12px
    fontWeight: '400'
    lineHeight: '1.5'
  label-caps:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: '600'
    lineHeight: '1.2'
    letterSpacing: 0.05em
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
  full: 9999px
spacing:
  unit: 4px
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 40px
  container-max: 1200px
  gutter: 20px
---

## Brand & Style

The design system for this product is engineered for high-performance learning and technical preparation. It adopts a **Developer-Centric Minimalism** style, prioritizing focus, speed, and information density. Inspired by modern productivity tools, the aesthetic is characterized by deep blacks, crisp borders, and subtle accents that guide the eye without causing fatigue.

The target audience—engineers and technical candidates—expects a workspace that feels like an IDE: structured, reliable, and "out of the way." The UI evokes a sense of quiet confidence and intellectual rigor through a utilitarian but highly polished interface.

## Colors

The palette is optimized for long sessions of reading and coding. In **Dark Mode** (the primary experience), we utilize a tiered grayscale system to create structure through value rather than color. The **Electric Violet** primary accent is used for high-intent actions and progress, while the **Cyan** secondary accent is reserved for information highlights and technical statuses.

**Light Mode** provides a high-contrast alternative for daytime use, shifting to a paper-white aesthetic with soft neutral borders. Semantic colors for Success, Warning, and Error should follow standard utility patterns but remain slightly desaturated to fit the professional tone.

## Typography

This design system uses **Inter** for all UI elements to ensure maximum legibility and a modern, neutral tone. **JetBrains Mono** is utilized for code snippets, technical data, and small metadata labels, providing a familiar environment for developers.

Tight letter-spacing is applied to larger headlines to maintain a compact, "engineered" look. Body text uses a 15px base to balance information density with readability during long interview simulations.

## Layout & Spacing

The layout follows a **4px baseline grid** to ensure mathematical consistency. We utilize a **Fluid-Fixed hybrid model**: Sidebars and navigation panels are fixed width (e.g., 240px) while the main content area scales within a 1200px container.

- **Desktop:** 12-column grid, 20px gutters, 40px outer margins.
- **Tablet:** 8-column grid, 16px gutters, 24px outer margins.
- **Mobile:** 4-column grid, 12px gutters, 16px outer margins.

High density is preferred; vertical rhythm should be tight, using `16px` for standard element spacing and `8px` for related sub-components.

## Elevation & Depth

In **Dark Mode**, depth is communicated through **Tonal Layering** and **Crisp Borders**.
- **Surface (Level 0):** Background (#0A0A0B).
- **Container (Level 1):** Surface (#131316) with a 1px border (#26262C).
- **Overlay (Level 2):** Elevated Surface (#1B1B20) with a subtle 1px border. Shadows are omitted or kept at a 0%–10% opacity black glow for modals only.

In **Light Mode**, depth is achieved via **Soft Ambient Shadows**. Use a 1px border (#E5E5EA) combined with a 4px blur, 2px Y-offset shadow at 5% opacity to lift elements without creating visual clutter.

## Shapes

The shape language is precise and disciplined. 
- **6px (Small):** Buttons, Input fields, and small UI widgets.
- **10px (Medium):** Standard cards and content containers.
- **14px (Large):** Modals, dialogs, and large section wraps.
- **Full (Pill):** Status badges, chips, and tags.

This progression ensures that as elements grow in size, their corners feel proportional and intentionally softer, while maintaining the overall geometric integrity of the design system.

## Components

### Buttons
Primary buttons use the Electric Violet accent with white text. Secondary buttons use a ghost style (transparent background) with a 1px border in dark mode, and a subtle light-gray fill in light mode. Padding is tight: `8px 16px`.

### Input Fields
Inputs are minimal: 1px border, 6px radius. In focus states, the border shifts to the primary accent color with no outer glow (dark mode) or a very subtle violet ring (light mode).

### Cards
Cards are the primary container. They must always have a 1px border. In dark mode, the background is `#131316`. No shadows are used for static cards; only use elevation on hover.

### Icons
Use **Lucide** icons exclusively.
- **Stroke Weight:** 1.5px for a balanced, modern look.
- **Sizing:** Standard size is 18px within a 24px bounding box.

### Chips & Badges
Small, high-contrast labels. Use `JetBrains Mono` at 11px. Backgrounds for status badges should be 10% opacity of the semantic color (e.g., 10% Green for 'Passed') with a solid 1px border of the same color.

### Data Tables
Strictly minimalist. Horizontal lines only (#26262C). Header text should use `label-caps` for clear distinction.