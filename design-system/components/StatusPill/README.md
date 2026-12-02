# StatusPill

A compact 24px pill of one status: a dot, an uppercase label and an optional mono value, such as ON-DEVICE · 60 FPS, CONFIDENCE · 96%, 3D WORLD.

ON-DEVICE · 60 FPS is the product's only privacy statement. It sits once in the session bar and the app bar and replaces every privacy paragraph on Home, Camera Setup, Upload, Settings and Login.

**Consumer provides:** `label`, optional `monoValue` (shown after a ·, in `text-primary`), `dotColor` (`valid` default, `warn`, `fault`, `neutral`, or a token color such as `var(--state-valid)`). Set in `micro-pill` on `bg-sunken` with a `border-hairline` border. It hides below 640px inside the session bar.
