@echo off
setlocal
set "UT07_LAUNCHER=%~f0"
powershell.exe -NoLogo -NoProfile -Command "$ErrorActionPreference='Stop'; try { $source=[IO.File]::ReadAllText($env:UT07_LAUNCHER); $body=($source -split '(?m)^# UT07 POWERSHELL\r?$',2)[1]; & ([scriptblock]::Create($body)) } catch { Write-Host $_.Exception.Message -ForegroundColor Red; exit 1 }"
set "UT07_RESULT=%errorlevel%"
echo.
if not defined UT07_NO_PAUSE pause
exit /b %UT07_RESULT%
# UT07 POWERSHELL
$launcherDir = Split-Path -Parent $env:UT07_LAUNCHER
$downloads = Join-Path $env:USERPROFILE 'Downloads'
$entryName = 'word/embeddings/Nhom7_TinScope_Unit_Test.zip'
Add-Type -AssemblyName System.IO.Compression.FileSystem

$node = Get-Command node.exe -ErrorAction Stop
$npm = Get-Command npm.cmd -ErrorAction Stop
Write-Host "Node $(& $node.Source --version)"

$extracted = @(
    (Join-Path $downloads 'Nhom7_TinScope_Unit_Test')
    (Join-Path $launcherDir 'Nhom7_TinScope_Unit_Test')
)
$test = Get-ChildItem -LiteralPath $extracted -Recurse -File -Filter 'radar.test.mjs' -ErrorAction SilentlyContinue |
    Where-Object {
        $_.Directory.Name -eq 'tests' -and
        (Test-Path -LiteralPath (Join-Path $_.Directory.Parent.FullName 'package-lock.json')) -and
        (Test-Path -LiteralPath (Join-Path $_.Directory.Parent.FullName 'supabase\radar.sql'))
    } | Select-Object -First 1

if (-not $test) {
$dest = Join-Path $launcherDir ('UT07-radar-' + [guid]::NewGuid().ToString('N').Substring(0,8))
$zip = Join-Path $dest 'Nhom7_TinScope_Unit_Test.zip'
$candidates = foreach ($dir in @($launcherDir, $downloads) | Select-Object -Unique) {
    Get-ChildItem -LiteralPath $dir -File -Filter '07-UT-RadarTracNghiem*.docx' -ErrorAction SilentlyContinue
}
$doc = $null
foreach ($candidate in ($candidates | Sort-Object LastWriteTime -Descending)) {
    $archive = [IO.Compression.ZipFile]::OpenRead($candidate.FullName)
    try {
        $entry = $archive.GetEntry($entryName)
        if ($entry) {
            New-Item -ItemType Directory -Path $dest | Out-Null
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $zip)
            $doc = $candidate.FullName
            break
        }
    } finally {
        $archive.Dispose()
    }
}

if (-not $doc) {
    throw 'Khong tim thay goi UT07 trong file Word. Hay dat 07-UT-RadarTracNghiem(2).docx canh file CMD hoac trong Downloads.'
}
Write-Host "Word: $doc"
Expand-Archive -LiteralPath $zip -DestinationPath $dest
$test = Get-ChildItem -LiteralPath $dest -Recurse -File -Filter 'radar.test.mjs' |
    Where-Object {
        $_.Directory.Name -eq 'tests' -and
        (Test-Path -LiteralPath (Join-Path $_.Directory.Parent.FullName 'package-lock.json')) -and
        (Test-Path -LiteralPath (Join-Path $_.Directory.Parent.FullName 'supabase\radar.sql'))
    } | Select-Object -First 1
if (-not $test) { throw "Goi UT07 thieu radar.test.mjs, package-lock.json hoac radar.sql: $dest" }
}

$project = $test.Directory.Parent.FullName
Write-Host "Thu muc mo trong VS Code: $project"
Push-Location -LiteralPath $project
try {
    & $npm.Source ci
    if ($LASTEXITCODE -ne 0) { throw "npm ci that bai (ma $LASTEXITCODE)." }
    & $node.Source --test ./tests/radar.test.mjs
    exit $LASTEXITCODE
} finally {
    Pop-Location
}
