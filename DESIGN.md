# SoleSyndicate design system

Direction: keep the existing look (black on white, one yellow accent, bold
rounded type) and write it down so every page uses the same values. This
was decided from the project's own styles, not from other websites, because
no reference library was connected.

## Color
| Token | Value | Role |
|---|---|---|
| `--ss-ink` | #111111 | Text, primary buttons, headings |
| `--ss-paper` | #ffffff | Page background, cards |
| `--ss-muted` | #52525b | Secondary text (7.7:1 on white) |
| `--ss-line` | #e4e4e7 | Borders, dividers |
| `--ss-surface` | #f4f4f5 | Quiet panels, inputs |
| `--ss-accent` | #facc15 | Sale tags and highlights only. Never text on white |
| `--ss-love` | #e11d48 | Saved/heart state, errors |
| `--ss-focus` | #146c53 | Keyboard focus ring |

No dark mode yet. Add dark values to these tokens first when it is built.

## Typography
- Family: Plus Jakarta Sans, fallback DM Sans, Arial.
- Weights in use: 500, 600, 700, 800.
- Body 16px or larger, lines 60 to 75 characters, headings 700 to 800.

## Spacing and shape
- 4px base scale; sections use 56 to 96px vertical space; page padding 5%.
- Radius: 8px inputs and chips, 16 to 24px cards, 999px pills.
- Depth: one soft shadow for cards, one larger shadow for the rising sheet.

## Components
- Buttons: primary (ink), outline, quiet. All need hover, visible focus and
  disabled states. Transition only color, background, border and shadow,
  never `all`.
- Motion: reveal on scroll once, 0.65s `--ss-ease`. Nothing blocks reading.
  `prefers-reduced-motion` turns it off.
- Hero tilt and drag are written to the DOM, not React state.

## Imagery
- Shoes on a plain or transparent background, explicit size, `alt` text.
- Hero image loads first, everything below uses `loading="lazy"`.
