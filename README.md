# SoleSyndicate — organized project

This is a folder-organization pass over the uploaded React/Vite project. Existing storefront behavior and styling were kept in place; the catalog data and supporting files were moved into clearer locations.

## Project structure

```text
SoleSyndicate/
├── frontend/                    # The website (React + Vite)
│   ├── public/                  # Static files, icons, security headers (_headers)
│   ├── src/
│   │   ├── assets/              # Images and 3D models
│   │   ├── components/          # Admin dashboard, AI scanner, checkout, orders, modals
│   │   ├── data/storeData.js    # Built-in shoes, categories, brands
│   │   ├── middleware/          # Layer between the React app and Supabase
│   │   ├── portale/             # Animated intro and hero
│   │   ├── services/            # Backend API client, Cloudinary, AI helpers
│   │   ├── styles/              # App.css and index.css
│   │   ├── App.jsx              # Main store
│   │   └── main.jsx             # Entry point (store, or /admin)
│   ├── .env.example             # Public settings (no secrets)
│   ├── DESIGN.md                # Design rules
│   └── vercel.json              # Security headers for Vercel
├── backend/                     # Express server that holds the secret API keys
│   ├── src/                     # routes, services, validation middleware
│   ├── tests/                   # unit and integration tests
│   └── .env.example             # Server settings and key names (no secrets)
├── supabase/
│   ├── migrations/              # SQL, run in order in the Supabase SQL Editor
│   └── security-check.sql       # Read-only security report
├── docs/                        # Performance analysis, SECURITY.md
├── tests/performance/           # k6 script, test plan and results
├── performance-testing/         # Performance test plan, report and evidence
└── README.md
```

## Run the frontend

1. Open a terminal in `frontend`.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env` and enter your own project values. For the backend, do the same inside `backend/` (see `backend/README.md`).
4. Start the app with `npm run dev`.

## Environment variables

The current Supabase client reads `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
The scanner talks to the backend in `backend/` (set `VITE_API_URL`; the Gemini, Roboflow, RapidAPI and Apify keys go in `backend/.env`, see `backend/README.md`).
Google sign-in reads `VITE_GOOGLE_CLIENT_ID`.

Do not commit your real `.env` file or share API keys publicly. Vite variables prefixed with `VITE_` are exposed to browser code; for production, protect sensitive API usage behind a server-side endpoint.

## Notes

- `App.jsx` remains the main application component because many storefront interactions currently share state there. It imports the catalog from `data/storeData.js`, the scanner from `components/scanner/`, and Supabase functions from `middleware/`.
- Product catalog entries can now be edited in `src/data/storeData.js`.
- Scanner UI and scanner-specific CSS can be edited in `src/components/scanner/`.
- Supabase connection and database functions can be edited in `src/middleware/supabaseClient.js`.
- The uploaded `.env` file was intentionally not copied into this organized archive, to avoid redistributing private keys. Keep your original local `.env` safe and copy its values into the new `frontend/.env` if needed.

## Design

Tokens and rules live in `frontend/DESIGN.md`. CSS variables are defined at the top of
`frontend/src/styles/App.css`.

## Security note
Variables starting with `VITE_` are bundled into the browser. The Gemini, Roboflow,
RapidAPI and Apify keys now live only in `backend/.env`. Never commit any `.env` file.

## Performance testing

Grafana k6 tests for the catalog workflow are in [`tests/performance/`](./tests/performance/)
(script, runner, test plan, raw results, graphs). The analysis and answers are in
[`docs/performance-analysis.md`](./docs/performance-analysis.md).
