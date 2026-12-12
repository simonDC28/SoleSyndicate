# Test Execution and Evidence

## Run the test

From the repository root:

```powershell
Set-Location frontend
npm install
npm run dev
```

Open a second PowerShell window:

```powershell
Set-Location performance-testing/k6
k6 run -e SUPABASE_URL="<your-supabase-url>" -e SUPABASE_ANON_KEY="<your-anon-key>" -e VUS=1 -e DURATION=10s performance-test.js
```

For the complete approved three-condition sequence:

```powershell
Set-Location performance-testing/k6
.\run-performance-tests.ps1
```

The runner reads `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from `frontend/.env`. It never prints or copies the key into the evidence files.

## Evidence to retain

Place all actual outputs in `performance-testing/evidence/`:

- `smoke-console.txt`
- `baseline-console.txt`
- `load-console.txt`
- `stress-console.txt`
- `recovery-console.txt`
- corresponding `*-summary.json` files
- `environment.txt`
- optional screenshots of k6 output and Task Manager

Do not substitute example or guessed values for actual k6 output.

## System observations

Before testing, run:

```powershell
Get-CimInstance Win32_OperatingSystem | Select Caption
Get-CimInstance Win32_Processor | Select Name
Get-CimInstance Win32_ComputerSystem | Select TotalPhysicalMemory
git rev-parse --short HEAD
```

During each test, Task Manager or PowerShell `Get-Counter` may be used to monitor CPU and memory. Database observations should come from Supabase logs or database monitoring if enabled. If they are unavailable, state that explicitly.
