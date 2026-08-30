---
name: InterviewPrepAI
colors:
  surface: '#14121b'
  surface-dim: '#14121b'
  surface-bright: '#3a3842'
  surface-container-lowest: '#0f0d16'
  surface-container-low: '#1c1a24'
  surface-container: '#211e28'
  surface-container-high: '#2b2932'
  surface-container-highest: '#36333d'
  on-surface: '#e6e0ed'
  on-surface-variant: '#c9c4d8'
  inverse-surface: '#e6e0ed'
  inverse-on-surface: '#322f39'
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
  tertiary: '#4edea3'
  on-tertiary: '#003824'
  tertiary-container: '#00a572'
  on-tertiary-container: '#00311f'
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
  tertiary-fixed: '#6ffbbe'
  tertiary-fixed-dim: '#4edea3'
  on-tertiary-fixed: '#002113'
  on-tertiary-fixed-variant: '#005236'
  background: '#14121b'
  on-background: '#e6e0ed'
  surface-variant: '#36333d'
typography:
  display-lg:
    fontFamily: Inter
    fontSize: 60px
    fontWeight: '700'
    lineHeight: '1.1'
    letterSpacing: -0.02em
  display-md:
    fontFamily: Inter
    fontSize: 48px
    fontWeight: '700'
    lineHeight: '1.1'
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Inter
    fontSize: 36px
    fontWeight: '600'
    lineHeight: '1.3'
    letterSpacing: -0.01em
  headline-md:
    fontFamily: Inter
    fontSize: 30px
    fontWeight: '600'
    lineHeight: '1.3'
  headline-sm:
    fontFamily: Inter
    fontSize: 24px
    fontWeight: '600'
    lineHeight: '1.3'
  title-lg:
    fontFamily: Inter
    fontSize: 20px
    fontWeight: '500'
    lineHeight: '1.5'
  title-md:
    fontFamily: Inter
    fontSize: 18px
    fontWeight: '500'
    lineHeight: '1.5'
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: '1.5'
  body-md:
    fontFamily: Inter
    fontSize: 15px
    fontWeight: '400'
    lineHeight: '1.5'
  body-sm:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: '1.5'
  label-md:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: '500'
    lineHeight: '1.5'
  label-sm:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '500'
    lineHeight: '1.5'
  label-caps:
    fontFamily: JetBrains Mono
    fontSize: 11px
    fontWeight: '600'
    lineHeight: '1.5'
    letterSpacing: 0.06em
  code-md:
    fontFamily: JetBrains Mono
    fontSize: 14px
    fontWeight: '400'
    lineHeight: '1.5'
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  base: 4px
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 20px
  2xl: 24px
  3xl: 32px
  4xl: 40px
  5xl: 48px
  6xl: 64px
---

## Brand & Style
The design system for this product is rooted in a **Modern Developer** aesthetic—a fusion of systematic precision and energetic focus. It is designed for high-performance learning and high-stakes preparation, demanding a UI that feels reliable, sharp, and technically sophisticated.

The style leans into **Minimalism with Technical Accents**, utilizing a dark-first color strategy that reduces eye strain during long practice sessions. It employs crisp borders and subtle depth to define an organized workspace. The emotional response should be one of "preparedness and clarity"—moving away from overwhelming clutter and toward a focused, modular environment that mirrors modern IDEs and professional developer tools.

## Colors
This design system utilizes a high-functionality color palette centered around a vibrant violet primary and a cyan secondary for technical highlights. 

**Color Strategy:**
- **Primary Violet:** Reserved for main actions, active states, and brand presence.
- **Secondary Cyan:** Used for emphasis, success-adjacent feedback, and the focus ring to ensure clear accessibility.
- **Semantic Colors:** Success, Warning, and Danger are mapped directly to Difficulty tiers (Easy, Medium, Hard) to create immediate cognitive association during technical assessments.
- **Focus States:** Always use the `#22D3EE` focus ring with a 2px outline and 2px offset for high visibility against dark backgrounds.

## Typography
The typography system uses **Inter** for its neutral, highly legible qualities across all UI and prose elements, ensuring the interface remains professional and unobtrusive. 

**JetBrains Mono** is introduced for technical labels and code snippets to ground the product in a developer context. The `label-caps` token is specifically designed for section headers and "eyebrow" text to create clear hierarchy without increasing font size. For mobile, headline sizes should scale down by one tier (e.g., `headline-lg` on mobile uses `headline-md` values).

## Layout & Spacing
This design system is built on a **4px baseline grid**. All spatial relationships must be multiples of 4 to maintain mathematical harmony and visual alignment.

**Grid Philosophy:**
- **Fluid within Bounds:** The layout uses a fluid grid that expands up to a `1440px` max-width. Beyond this, the container centers itself with auto-margins.
- **Standard Padding:** Use `24px` (2xl) for primary container padding and `12px` (md) for internal element spacing.
- **Sidebar:** The navigation sidebar is fixed-width (260px) on desktop to provide a persistent anchor for the workspace.

## Elevation & Depth
Depth is expressed differently based on the active color mode to ensure optimal contrast and structural clarity.

**Dark Mode Elevation:**
- **Level 0 (Background):** Base layer (`#14121B`).
- **Level 1 (Card/Surface):** Uses `surface-container` with a 1px `outline-subtle` border. No shadow is used here to maintain a flat, technical feel.
- **Level 2 (Modals/Overlays):** Uses `surface-container-high` with a 1px `outline` and a deep, diffused shadow (0px 8px 24px rgba(0,0,0,0.4)).

**Light Mode Elevation:**
- **Level 1:** White surface with `outline-subtle` and a very soft ambient shadow (0px 2px 4px rgba(0,0,0,0.05)).
- **Level 2:** White surface with `outline` and a structured shadow (0px 10px 20px rgba(0,0,0,0.1)) for floating elements.

## Shapes
The shape language is "Softly Geometric." It avoids the aggressive sharp corners of traditional IDEs but stops short of being overly bubbly. 

- **Radius SM (6px):** Used for small interactive components like checkboxes, tags, and tight nested elements.
- **Radius MD (10px):** The standard for buttons and input fields.
- **Radius LG (14px):** The default for cards, containers, and larger layout blocks.
- **Full (9999px):** Reserved exclusively for pills (difficulty badges) and round icon buttons.

## Components
Consistent component behavior across the workspace:

**Buttons:**
- **Primary:** Violet background, white text. Transitions to `primary-hover` over 150ms.
- **Secondary:** Ghost style with `outline` and `secondary` (Cyan) text.
- **States:** All buttons use a 100ms "squish" effect (scale 0.98) on `primary-pressed`.

**Input Fields:**
- Use `surface-container-low` background with `outline-subtle`. On focus, the border changes to `secondary` with the defined 2px offset focus ring.

**Cards:**
- Card headers should use `label-caps` for titles.
- Difficulty levels must use the semantic background tokens (e.g., `difficulty-easy-bg`) with 10% opacity for the container and full opacity for the text.

**Sidebar & Dashboard:**
- **StreakFlame Widget:** Located in the sidebar; a high-visibility indicator of daily consistency using the `warning` (Orange) color palette.
- **Sidebar Branding:** The logo is "InterviewPrepAI" in `headline-sm` Inter Bold.
- **Activity:** Focus on preparation metrics; do not include GitHub sync activity in the primary dashboard view.

**Motion:**
- Respect `prefers-reduced-motion` by disabling scale and slide transitions, opting for simple opactiy fades if necessary.