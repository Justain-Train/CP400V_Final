# Creates random values for the three Compose secrets in ..\secrets\.
# Existing files are kept unless -Force is given. Values are never printed.
param([switch]$Force)
$ErrorActionPreference = 'Stop'

$dir = Join-Path (Split-Path -Parent $PSScriptRoot) 'secrets'
New-Item -ItemType Directory -Force -Path $dir | Out-Null

function New-Secret {
    $chars = [char[]]'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
    $bytes = New-Object byte[] 40
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
}

foreach ($name in 'postgres_password', 'app_db_password', 'jwt_secret') {
    $file = Join-Path $dir "$name.txt"
    if ((Test-Path $file) -and ((Get-Item $file).Length -gt 0) -and -not $Force) {
        Write-Host "kept     secrets/$name.txt (use -Force to replace)"
    } else {
        # No BOM, no trailing newline
        [System.IO.File]::WriteAllText($file, (New-Secret), (New-Object System.Text.UTF8Encoding($false)))
        Write-Host "created  secrets/$name.txt"
    }
}
