#Requires -Version 5.1
$ErrorActionPreference = "Stop"

function Test-NodeOnPath {
    try {
        $cmd = Get-Command node -ErrorAction Stop
        return $cmd.Source
    } catch {
        return $null
    }
}

$existing = Test-NodeOnPath
if ($existing) {
    $ver = (& node --version 2>&1 | Out-String).Trim()
    Write-Host "Node.js is already installed."
    Write-Host "  Version: $ver"
    Write-Host "  Path:    $existing"
    if (Get-Command npm -ErrorAction SilentlyContinue) {
        $npmVer = (& npm --version 2>&1 | Out-String).Trim()
        Write-Host "  npm:     $npmVer"
    }
    exit 0
}

Write-Host "Node.js was not found on PATH."
Write-Host ""

if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
    Write-Host "ERROR: winget is not available (Windows Package Manager)."
    Write-Host "Install 'App Installer' from the Microsoft Store, or install Node manually:"
    Write-Host "  https://nodejs.org/"
    exit 1
}

Write-Host "Installing Node.js LTS using winget (OpenJS.NodeJS.LTS)..."
Write-Host ""

$wingetArgs = @(
    "install",
    "--id", "OpenJS.NodeJS.LTS",
    "-e",
    "--source", "winget",
    "--accept-package-agreements",
    "--accept-source-agreements"
)

& winget @wingetArgs
if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "winget exited with code $LASTEXITCODE. Try running install-nodejs.bat as Administrator,"
    Write-Host "or install Node.js manually from https://nodejs.org/"
    exit $LASTEXITCODE
}

Write-Host ""
Write-Host "Install finished. Refreshing PATH for this session..."
$machine = [System.Environment]::GetEnvironmentVariable("Path", "Machine")
$user = [System.Environment]::GetEnvironmentVariable("Path", "User")
$env:Path = "$machine;$user"

$after = Test-NodeOnPath
if ($after) {
    Write-Host "Node.js is now on PATH in this window:"
    & node --version
} else {
    Write-Host "Close this window, open a new terminal, then run: node --version"
}

exit 0
