# ActionButton

The one button of the system: `primary` is the action the screen exists for, `secondary` sits beside it, `ghost` is for tools in bars.

- **primary**: `cta-primary-bg` fill, `cta-primary-text` bold mono label. Start Set, End Set, Next Set, Save Set when it is the only action. One per screen. Solid, no neon, no glow.
- **secondary**: `bg-surface` with a 1px `border-strong` border. Save Set beside Next Set.
- **ghost**: `border-hairline` outline, `text-secondary` label. Close (✕ via `icon="X"` + `iconOnly`), the TTS toggle (`size="compact"`), Upload Video in a bar.
- `fullWidth` for End Set at the bottom of the HUD; `size="sm"` in the app bar.

**Consumer provides:** `children` (label), `onClick` or `href`, optional `variant`, `fullWidth`, `size` (`sm`, `compact`), `icon` (a lucide name from Icon), `iconOnly` + `label` (accessible name). Other props, `aria-pressed` and `disabled` included, pass through.

Labels are verbs and read uppercase: START SET, SAVE SET, NEXT SET →, ■ END SET. Never paint a button with a state color.
