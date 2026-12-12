# SoleSyndicate — organized project

This is a folder-organization pass over the uploaded React/Vite project. Existing storefront behavior and styling were kept in place; the catalog data and supporting files were moved into clearer locations.

## Project structure

```text
SoleSyndicate/
├── frontend/
│   ├── public/                  # Static public files and icons
│   ├── src/
│   │   ├── assets/              # Images and imported assets
│   │   ├── components/
│   │   │   └── scanner/         # AI sneaker scanner component + styles
│   │   ├── data/
│   │   │   └── storeData.js     # Hero slides, shoe catalog, collections,
│   │   │                        # reviews, categories, and size options
│   │   ├── middleware/          # Layer between the React app and Supabase
│   │   │   ├── supabaseClient.js# Supabase authentication, listings,
│   │   │   │                    # messaging, and account data functions
│   │   │   └── transactionService.js # Orders and payment status changes
│   │   ├── services/            # External APIs and helpers (Cloudinary, AI scan, ...)
│   │   ├── styles/
│   │   │   ├── App.css          # Main storefront styles
│   │   │   └── index.css        # Global styles
│   │   ├── App.jsx              # Main app state and page composition
│   │   └── main.jsx             # React entry point
│   ├── .env.example             # Environment variable names (no secrets)
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── supabase/
│   └── migrations/              # Supabase SQL migrations
└── README.md
```

## Run the frontend

1. Open a terminal in `frontend`.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env` and enter your own project keys.
4. Start the app with `npm run dev`.

## Environment variables

The current Supabase client reads `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
The scanner reads `VITE_GEMINI_API_KEY`.
Google sign-in reads `VITE_GOOGLE_CLIENT_ID`.

Do not commit your real `.env` file or share API keys publicly. Vite variables prefixed with `VITE_` are exposed to browser code; for production, protect sensitive API usage behind a server-side endpoint.

## Notes

- `App.jsx` remains the main application component because many storefront interactions currently share state there. It imports the catalog from `data/storeData.js`, the scanner from `components/scanner/`, and Supabase functions from `services/`.
- Product catalog entries can now be edited in `src/data/storeData.js`.
- Scanner UI and scanner-specific CSS can be edited in `src/components/scanner/`.
- Supabase connection and database functions can be edited in `src/middleware/supabaseClient.js`.
- The uploaded `.env` file was intentionally not copied into this organized archive, to avoid redistributing private keys. Keep your original local `.env` safe and copy its values into the new `frontend/.env` if needed.

## Design

Tokens and rules live in `DESIGN.md`. CSS variables are defined at the top of
`frontend/src/styles/App.css`.

## Security note
Variables starting with `VITE_` are bundled into the browser. Keep the Gemini
and Roboflow keys out of the frontend before launch, and never commit `.env`.

## Performance testing

Grafana k6 tests for the catalog workflow are in [`tests/performance/`](./tests/performance/)
(script, runner, test plan, raw results, graphs). The analysis and answers are in
[`docs/performance-analysis.md`](./docs/performance-analysis.md).
