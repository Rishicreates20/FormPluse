# AppBar

The top bar of app views (Home, History, Settings): the mark and FORMPULSE wordmark, primary navigation, the ON-DEVICE pill and Start Set.

**Consumer provides:** `active` (current link label), optional `links` (`[{ label, href }]`), `homeHref`, `fps`, `onStart`, `ctaLabel`. The current link gets `aria-current="page"` and a 1px `text-primary` underline. Navigation collapses below 720px.
