# Icon

The nine lucide icons the product uses, at `icon-size` (16px) and `icon-stroke` (1.75): Camera, Volume2, VolumeX, Upload, SlidersHorizontal, RotateCcw, Check, AlertTriangle, X.

In the app, import them from `lucide-react` with `className="w-4 h-4" strokeWidth={1.75}`. This component carries the same lucide path data so previews and prototypes match without the package.

**Consumer provides:** `name`, optional `label` (makes it an image with that name; otherwise it is hidden from assistive tech), `size`. It draws in `currentColor`: set the color on the parent (`text-secondary` in bars, the banner cue color in FaultBanner).

No other icon family, no filled icons, no emoji.
