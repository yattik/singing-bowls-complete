# shared — Memory (reusable components)

**Responsibility:** Presentational, reusable standalone components used across features.
No business logic / API calls — they take inputs and emit outputs.

**Components:**
- `product-card/` — catalogue product tile (image/title/price/CTA); used on listing pages.
- `featured-product-card/` — homepage featured-product tile variant.
- `toast/` (`toast.ts`) — renders the global notification stack by subscribing to
  `ToastService.toasts$`. Mounted once in the root `App` shell, not per-feature.
- `confirmation-dialog/` — generic confirm/cancel modal (e.g. delete confirmations).

**Conventions & gotchas:**
- Keep these **dumb/presentational**: pass data via `@Input()`, surface actions via
  `@Output()`. State and HTTP belong in `services/`.
- They're standalone — import the specific component into a feature's `imports: []`.
- The `toast` **component** (rendering) is separate from the `ToastService` (state in
  `../services/`). Trigger toasts via the service; the component just displays them.
- User-facing text should use i18n keys, not hard-coded strings.

**Depends on:** Angular common/forms, i18n, `ToastService` (toast component only).
**Used by:** storefront + admin feature components.

**Related:** `../services/MEMORY.md` (`ToastService`), `../MEMORY.md`, steering `frontend.md`.
