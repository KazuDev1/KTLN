# Admin Portal Design System

The Admin Portal uses the same visual DNA as the mobile fintech app while
keeping desktop information density and interaction patterns.

## Mobile-derived language

The source of truth is `mobile/src/theme/tokens.ts` and the recurring mobile UI
components. Light mode uses `#F8F9FF` for the app background, white surfaces,
`#0F0F0F` primary text, `#6B7280` muted text, `#E5E7EB` borders, and `#7C3AED`
as the brand purple. `#EDE9FE` is the selected/soft-purple surface and
`#A78BFA` is the focus ring. Semantic colors are success `#10B981`, warning
`#F59E0B`, danger `#EF4444`, and info `#3B82F6`.

Mobile spacing follows a 4/8/12/16/20/24/32/40 rhythm. Its radii are 10, 14,
20, and 28px. Admin uses the same ratios, with compact 36–40px controls for
mouse and keyboard use. Mobile press feedback maps to short web transitions,
visible focus rings, hover surfaces, and a small active translation.

## Tokens

Admin tokens live in `admin-portal/src/app/globals.css` and are consumed through
Tailwind semantic utilities:

- `primary`, `primary-hover`, `primary-soft`: brand and selected states.
- `background`, `card`, `surface-raised`, `popover`: page/surface hierarchy.
- `foreground`, `muted-foreground`, `border`, `border-subtle`: readable data UI.
- `success`, `warning`, `destructive`, `info`: status semantics.
- `--radius-sm/md/lg/xl`: 10/14/20/28px.
- `--shadow-xs/sm/md`: subtle cards, overlays, and modals respectively.

Use semantic classes (`bg-card`, `text-muted-foreground`, `border-border`,
`bg-primary-soft`) instead of page-specific hex colors.

## Components

Buttons, inputs, selects, date pickers, badges, cards, dialogs, empty/error
states, tables, pagination, headers, and shell navigation all consume the same
tokens. Status badges use semantic color variables; table headers use a soft
purple tint, rows remain compact, and the table viewport reserves room for the
seven-record page size without creating fake rows.

## Usage rules

Do:

- Keep purple for actions, selected navigation, focus, and meaningful accents.
- Keep neutral surfaces for data-heavy content and use semantic status colors.
- Preserve keyboard focus, Radix keyboard behavior, reduced-motion behavior,
  and internal modal/dropdown layering.
- Reuse the shared components before adding a page-level style.

Don't:

- Add hard-coded business data, analytics, or alternate palettes.
- Replace desktop sidebar/tables with mobile layouts.
- Use native select/date controls where the shared Radix components exist.
- Add large decorative shadows or motion to non-interactive cards.
