<#
SoleSyndicate performance test runner (Windows PowerShell 5.1 / PowerShell 7)

Runs: smoke -> baseline -> expected load -> controlled stress -> recovery
Saves k6 console output (UTF-8), k6 JSON summaries and CPU/memory samples to results\.

Examples (run from tests\performance):
  .\run-performance-tests.ps1                         # full sequence 1 / 10 / 20 VUs
  .\run-performance-tests.ps1 -Phases smoke           # smoke test only
  .\run-performance-tests.ps1 -OutDir results\retest -Phases baseline,load,stress   # comparable retest
#>
param(
  [string[]]$Phases = @('smoke', 'baseline', 'load', 'stress', 'recovery'),
  [int]$LoadVus = 10,
  [int]$StressVus = 20,
  [string]$Duration = '60s',
  [int]$ThinkTime = 1,
  [ValidateSet('app', 'limited')][string]$Query = 'app',
  [string]$OutDir = 'results',
  [int]$CooldownSeconds = 60
)

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$repo = Resolve-Path (Join-Path $here '..\..')
$envFile = Join-Path $repo 'frontend\.env'
$script = Join-Path $here 'performance-test.js'
$out = Join-Path $here $OutDir
$jsonDir = Join-Path $out 'json'
New-Item -ItemType Directory -Force -Path $out, $jsonDir | Out-Null

function Read-EnvValue([string]$Name) {
  if (-not (Test-Path $envFile)) { throw "Missing $envFile" }
  foreach ($line in Get-Content $envFile) {
    if ($line -match "^\s*$Name\s*=\s*(.*)\s*$") { return $Matches[1].Trim().Trim('"') }
  }
  throw "Missing $Name in frontend\.env"
}

$supabaseUrl = Read-EnvValue 'VITE_SUPABASE_URL'
$supabaseKey = Read-EnvValue 'VITE_SUPABASE_ANON_KEY'

$plan = @{
  smoke    = @{ Vus = 1;          Duration = '10s' }
  baseline = @{ Vus = 1;          Duration = $Duration }
  load     = @{ Vus = $LoadVus;   Duration = $Duration }
  stress   = @{ Vus = $StressVus; Duration = $Duration }
  recovery = @{ Vus = 1;          Duration = '30s' }
}

# ---- environment snapshot (Task 1.2) ----
$envOut = Join-Path $out 'environment.txt'
$os  = (Get-CimInstance Win32_OperatingSystem).Caption
$cpu = (Get-CimInstance Win32_Processor | Select-Object -First 1).Name
$ram = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB, 1)
$commit = (git -C $repo rev-parse --short HEAD) 2>$null
$k6v = (k6 version) 2>$null
@(
  "Application: SoleSyndicate",
  "Git commit: $commit",
  "Operating system: $os",
  "Processor: $cpu",
  "RAM: $ram GB",
  "Testing tool: $k6v",
  "Target: Supabase REST /rest/v1/listings (query mode: $Query)",
  "Load generator: this PC ($env:COMPUTERNAME)",
  "Workloads: baseline 1 VU, load $LoadVus VUs, stress $StressVus VUs, $Duration each, think time ${ThinkTime}s",
  "Started: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss zzz')"
) | Set-Content -Encoding UTF8 $envOut

# ---- CPU / memory sampler (Task 7.1 resource observations) ----
function Start-ResourceSampler([string]$file) {
  Start-Job -ArgumentList $file -ScriptBlock {
    param($file)
    'timestamp,cpu_percent,available_memory_mb' | Set-Content -Encoding UTF8 $file
    while ($true) {
      try {
        $c = Get-Counter '\Processor(_Total)\% Processor Time', '\Memory\Available MBytes' -ErrorAction Stop
        $v = $c.CounterSamples
        "{0},{1:N1},{2:N0}" -f (Get-Date -Format 'HH:mm:ss'), $v[0].CookedValue, $v[1].CookedValue |
          Add-Content -Encoding UTF8 $file
      } catch { Start-Sleep -Seconds 2 }
    }
  }
}

foreach ($phase in $Phases) {
  $p = $plan[$phase]
  if (-not $p) { throw "Unknown phase '$phase'" }
  Write-Host "`n=== $phase : $($p.Vus) VU(s) for $($p.Duration) ===" -ForegroundColor Cyan
  "${phase}_start: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')" | Add-Content -Encoding UTF8 $envOut

  $sampler = Start-ResourceSampler (Join-Path $out "resources-$phase.csv")
  $ErrorActionPreference = 'Continue'   # k6 writes progress to stderr
  & k6 run `
      -e "SUPABASE_URL=$supabaseUrl" -e "SUPABASE_ANON_KEY=$supabaseKey" `
      -e "VUS=$($p.Vus)" -e "DURATION=$($p.Duration)" -e "THINK_TIME=$ThinkTime" -e "QUERY=$Query" `
      --summary-export (Join-Path $jsonDir "$phase-summary.json") `
      $script 2>&1 | ForEach-Object { "$_" } | Tee-Object -Variable captured
  $exit = $LASTEXITCODE
  $ErrorActionPreference = 'Stop'
  Stop-Job $sampler; Remove-Job $sampler -Force
  $captured | Set-Content -Encoding UTF8 (Join-Path $out "$phase-results.txt")
  "${phase}_end: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') exit=$exit" | Add-Content -Encoding UTF8 $envOut

  if ($phase -eq 'smoke' -and $exit -ne 0) {
    throw 'Smoke test failed. Fix the problem before running measured tests (Task 5.1).'
  }
  if ($exit -eq 99) { Write-Warning "$phase finished but one or more thresholds failed (recorded, not hidden)." }
  elseif ($exit -ne 0) { Write-Warning "$phase ended with k6 exit code $exit - check $phase-results.txt" }

  if ($phase -ne $Phases[-1] -and $phase -ne 'smoke') {
    Write-Host "Cooling down $CooldownSeconds s so the system can recover..."
    Start-Sleep -Seconds $CooldownSeconds
  }
}

Write-Host "`nDone. Now run:  python generate-report.py $OutDir" -ForegroundColor Green
