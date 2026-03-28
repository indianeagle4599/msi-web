# Steel Price Estimates

A minimal, responsive calculator for estimating steel weights and prices with quick customer snapshots.

## Features
- Dual input (rods and bundles) per thickness with instant totals.
- Quick Save chips plus an auto-draft stored locally for context switching.
- Keyboard shortcuts for power users (`Ctrl/⌘ + S` to save, number keys to focus inputs, etc.).
- No backend dependencies — works as a fully static page.

## Data & Privacy Disclaimer
- Quick saves and drafts are stored in browser cookies/localStorage for up to 30 days.
- The data is not encrypted, synced, or backed up; clearing cookies or switching devices erases it.
- Do **not** rely on this tool as a CRM or long-term customer system — always copy results into your official records.

## Development
- `index.html` is the landing page.
- Styles live in `styles.css`; behavior lives in `scripts/script.js`.
- No build step is required, but you can add one later for bundling or optimization.
