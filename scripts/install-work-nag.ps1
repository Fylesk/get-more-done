# First install. The manifest URL is three lines: build id, sha256, https zip address.
param(
  [Parameter(Mandatory = $true)][string]$ManifestUrl
)
$ErrorActionPreference = 'Stop'
if ($ManifestUrl -notmatch '^https://') { throw 'The update address must be https.' }

$manifest = (Invoke-WebRequest -Uri $ManifestUrl -UseBasicParsing).Content
$lines = @($manifest -split "`r?`n" | ForEach-Object { $_.Trim() } | Where-Object { $_ })
if ($lines.Count -lt 3) { throw 'The update file is not ready.' }
$id = $lines[0]
$sha = $lines[1].ToLower()
$zipUrl = $lines[2]
if ($sha -notmatch '^[0-9a-f]{64}$') { throw 'The update file has no sha256.' }
if ($zipUrl -notmatch '^https://') { throw 'The zip address must be https.' }

$dest = Join-Path $env:LOCALAPPDATA 'WorkNag'
$zip = Join-Path $env:TEMP 'WorkNag-install.zip'
Invoke-WebRequest -Uri $zipUrl -UseBasicParsing -OutFile $zip
$actual = (Get-FileHash -Algorithm SHA256 -LiteralPath $zip).Hash.ToLower()
if ($actual -ne $sha) { throw "The zip does not match. Have $actual want $sha." }

if (Test-Path -LiteralPath $dest) { Remove-Item -LiteralPath $dest -Recurse -Force }
New-Item -ItemType Directory -Force -Path $dest | Out-Null
Expand-Archive -LiteralPath $zip -DestinationPath $dest -Force
$exe = Join-Path $dest 'Work Nag.exe'
if (-not (Test-Path -LiteralPath $exe)) { throw 'The zip has no Work Nag.exe.' }
Start-Process -FilePath $exe
Write-Output "Installed $id"
