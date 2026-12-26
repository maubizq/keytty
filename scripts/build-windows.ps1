[CmdletBinding()]
param(
    [string]$Version = "",
    [switch]$Installer
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$AppDir = Join-Path $RepoRoot "ssh-gui"
$FrontendDir = Join-Path $AppDir "frontend"
$FrontendDistDir = Join-Path $FrontendDir "dist"
$BuildConfigPath = Join-Path $AppDir "backend\buildconfig\build.config.yaml"
$BuildConfigExample = Join-Path $AppDir "backend\buildconfig\build.config.example.yaml"
$OutDir = Join-Path $RepoRoot "dist\windows"
$OutExe = Join-Path $OutDir "keytty.exe"

function Invoke-Checked {
    param(
        [string]$Label,
        [scriptblock]$Action
    )
    Write-Host "==> $Label"
    & $Action
    if ($LASTEXITCODE -ne 0) {
        throw "Step failed ($LASTEXITCODE): $Label"
    }
}

if ([string]::IsNullOrWhiteSpace($Version)) {
    $InfoJsonPath = Join-Path $AppDir "build\windows\info.json"
    if (Test-Path $InfoJsonPath) {
        try {
            $infoJson = Get-Content -Path $InfoJsonPath -Raw | ConvertFrom-Json
            $productVersion = $infoJson.info.'0000'.ProductVersion
            if (-not [string]::IsNullOrWhiteSpace($productVersion)) {
                $Version = $productVersion.Trim()
            }
        } catch {}
    }
    if ([string]::IsNullOrWhiteSpace($Version)) {
        $Version = "0.1.0-dev"
    }
}

Write-Host "Building keytty ($Version) for Windows..."

if (-not (Test-Path $BuildConfigPath)) {
    if (-not (Test-Path $BuildConfigExample)) {
        throw "Missing build config template: $BuildConfigExample"
    }
    Copy-Item -Path $BuildConfigExample -Destination $BuildConfigPath -Force
    Write-Host "Created build.config.yaml from template."
}

# `main.go` embeds `all:frontend/dist` at load time, so ensure a non-empty directory exists
# before generating Wails bindings on clean checkouts where neither dist/ nor bindings/ exists yet.
if (-not (Test-Path (Join-Path $FrontendDistDir "index.html"))) {
    New-Item -ItemType Directory -Force -Path $FrontendDistDir | Out-Null
    Set-Content -Path (Join-Path $FrontendDistDir "index.html") -Value "<!doctype html><html></html>" -Encoding UTF8
}

Push-Location $AppDir
try {
    Invoke-Checked "Generate Wails v3 TypeScript bindings" {
        $wails3Cmd = Get-Command "wails3" -ErrorAction SilentlyContinue
        if ($wails3Cmd) {
            & $wails3Cmd.Source generate bindings -clean=true -ts
        } else {
            & go run github.com/wailsapp/wails/v3/cmd/wails3@v3.0.0-beta.4 generate bindings -clean=true -ts
        }
    }

    Push-Location $FrontendDir
    try {
        if (-not (Test-Path (Join-Path $FrontendDir "node_modules"))) {
            Invoke-Checked "Install frontend dependencies" {
                if (Test-Path (Join-Path $FrontendDir "package-lock.json")) {
                    & npm ci
                } else {
                    & npm install
                }
            }
        }

        Invoke-Checked "Build frontend production bundle" {
            & npm run build
        }
    }
    finally {
        Pop-Location
    }

    Invoke-Checked "Run Go test suite" {
        & go test ./...
    }

    Invoke-Checked "Generate Windows icon and resource metadata (.syso)" {
        $wails3Cmd = Get-Command "wails3" -ErrorAction SilentlyContinue
        if ($wails3Cmd) {
            & $wails3Cmd.Source generate icons -input build/appicon.png -windowsfilename build/windows/icon.ico
            & $wails3Cmd.Source generate syso -arch amd64 -icon build/windows/icon.ico -manifest build/windows/wails.exe.manifest -info build/windows/info.json -out wails_windows_amd64.syso
        } else {
            & go run github.com/wailsapp/wails/v3/cmd/wails3@v3.0.0-beta.4 generate icons -input build/appicon.png -windowsfilename build/windows/icon.ico
            & go run github.com/wailsapp/wails/v3/cmd/wails3@v3.0.0-beta.4 generate syso -arch amd64 -icon build/windows/icon.ico -manifest build/windows/wails.exe.manifest -info build/windows/info.json -out wails_windows_amd64.syso
        }
    }

    New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

    $prevCgo = $env:CGO_ENABLED
    $prevGoos = $env:GOOS
    try {
        $env:CGO_ENABLED = "0"
        $env:GOOS = "windows"

        Invoke-Checked "Build Windows production binary ($OutExe)" {
            & go build -tags production -trimpath -buildvcs=false -ldflags="-w -s -H windowsgui -X main.currentVersion=$Version" -o $OutExe .
        }
    }
    finally {
        $env:CGO_ENABLED = $prevCgo
        $env:GOOS = $prevGoos
    }
}
finally {
    Pop-Location
}

$exeInfo = Get-Item $OutExe
$sizeMB = [math]::Round($exeInfo.Length / 1MB, 2)
Write-Host "Done: $($exeInfo.FullName) ($sizeMB MB)"

if ($Installer) {
    $cleanVersion = ($Version -replace '^v', '') -replace '-.*$', ''
    if ($cleanVersion -notmatch '^\d+\.\d+\.\d+$') {
        $cleanVersion = "0.1.0"
    }
    $ReleaseDir = Join-Path $RepoRoot ("release\" + $cleanVersion)
    New-Item -ItemType Directory -Force -Path $ReleaseDir | Out-Null

    $PortableOut = Join-Path $ReleaseDir "keytty-$cleanVersion-windows-amd64.exe"
    Copy-Item -Path $OutExe -Destination $PortableOut -Force

    $NsisDir = Join-Path $AppDir "build\windows\nsis"
    Push-Location $AppDir
    try {
        Invoke-Checked "Generate WebView2 bootstrapper" {
            $wails3Cmd = Get-Command "wails3" -ErrorAction SilentlyContinue
            if ($wails3Cmd) {
                & $wails3Cmd.Source generate webview2bootstrapper -dir $NsisDir
            } else {
                & go run github.com/wailsapp/wails/v3/cmd/wails3@v3.0.0-beta.4 generate webview2bootstrapper -dir $NsisDir
            }
        }
    }
    finally {
        Pop-Location
    }

    $makensisCmd = Get-Command "makensis" -ErrorAction SilentlyContinue
    $makensisPath = if ($makensisCmd) { $makensisCmd.Source } else {
        @(
            (Join-Path $env:LOCALAPPDATA "Programs\NSIS\nsis-3.11\makensis.exe"),
            "C:\Program Files (x86)\NSIS\makensis.exe",
            "C:\Program Files\NSIS\makensis.exe"
        ) | Where-Object { Test-Path $_ } | Select-Object -First 1
    }
    if (-not $makensisPath) {
        throw "makensis.exe not found. Install NSIS or place portable NSIS under $env:LOCALAPPDATA\Programs\NSIS."
    }

    $InstallerOut = Join-Path $ReleaseDir "keytty-$cleanVersion-windows-amd64-installer.exe"
    Push-Location $NsisDir
    try {
        Invoke-Checked "Build NSIS installer ($InstallerOut)" {
            & $makensisPath `
                "-DWAILS_INSTALL_SCOPE=machine" `
                "-DREQUEST_EXECUTION_LEVEL=admin" `
                "-DINFO_PRODUCTVERSION=$cleanVersion" `
                "-DARG_WAILS_AMD64_BINARY=$OutExe" `
                "-DARG_OUTFILE=$InstallerOut" `
                "project.nsi"
        }
    }
    finally {
        Pop-Location
    }

    $instInfo = Get-Item $InstallerOut
    $instMB = [math]::Round($instInfo.Length / 1MB, 2)
    Write-Host "Installer: $($instInfo.FullName) ($instMB MB)"
}
