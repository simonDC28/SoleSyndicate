$ErrorActionPreference = 'Stop'

$scriptDirectory = Split-Path -Parent $MyInvocation.MyCommand.Path
$projectDirectory = Split-Path -Parent (Split-Path -Parent $scriptDirectory)
$envFile = Join-Path $projectDirectory 'frontend\.env'

function Read-EnvValue {
  param([string]$Name)

  if (-not (Test-Path $envFile)) {
    throw "Missing $envFile. Copy your project values to frontend/.env before testing."
  }

  foreach ($line in Get-Content $envFile) {
    if ($line -match "^${Name}=(.*)$") {
      return $Matches[1].Trim()
    }
  }

  throw "Missing $Name in $envFile."
}

$supabaseUrl = Read-EnvValue 'VITE_SUPABASE_URL'
$supabaseKey = Read-EnvValue 'VITE_SUPABASE_ANON_KEY'
$evidenceDirectory = Join-Path $scriptDirectory '..\evidence'
New-Item -ItemType Directory -Force -Path $evidenceDirectory | Out-Null

$testCases = @(
  @{ Name = 'baseline'; Vus = 1; Duration = '60s' },
  @{ Name = 'load'; Vus = 5; Duration = '60s' },
  @{ Name = 'stress'; Vus = 10; Duration = '60s' }
)

foreach ($testCase in $testCases) {
  Write-Host "Running $($testCase.Name): $($testCase.Vus) VUs for $($testCase.Duration)"
  k6 run `
    -e "SUPABASE_URL=$supabaseUrl" `
    -e "SUPABASE_ANON_KEY=$supabaseKey" `
    -e "VUS=$($testCase.Vus)" `
    -e "DURATION=$($testCase.Duration)" `
    -e "THINK_TIME=1" `
    --summary-export (Join-Path $evidenceDirectory "$($testCase.Name)-summary.json") `
    (Join-Path $scriptDirectory 'performance-test.js') |
    Tee-Object (Join-Path $evidenceDirectory "$($testCase.Name)-console.txt")

  if ($testCase.Name -ne 'stress') {
    Write-Host 'Allowing 30 seconds for system recovery before the next test.'
    Start-Sleep -Seconds 30
  }
}
