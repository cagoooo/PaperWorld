# 升版腳本：一次同步 sw.js、version.json、index.html 的版本號與 ?v= 查詢字串
# 用法：powershell -ExecutionPolicy Bypass -File scripts/bump-version.ps1 -Version 1.2.0 -Notes "這次改了什麼"
param([Parameter(Mandatory = $true)][string]$Version, [string]$Notes = "")
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$utf8 = New-Object System.Text.UTF8Encoding($false)
function Update-File($rel, $pattern, $replacement) {
  $p = Join-Path $root $rel
  $t = [IO.File]::ReadAllText($p, $utf8)
  $n = [regex]::Replace($t, $pattern, $replacement)
  [IO.File]::WriteAllText($p, $n, $utf8)
}
Update-File 'sw.js' 'const BUILD_VERSION = "[^"]*";' ('const BUILD_VERSION = "' + $Version + '";')
Update-File 'index.html' '\?v=[0-9][0-9A-Za-z.\-]*' ('?v=' + $Version)
Update-File 'index.html' '<meta name="app-version" content="[^"]*">' ('<meta name="app-version" content="' + $Version + '">')
Update-File 'index.html' '<p class="version-tag">v[^<]*</p>' ('<p class="version-tag">v' + $Version + '</p>')
$json = '{ "version": "' + $Version + '", "notes": "' + ($Notes -replace '"', "'") + '" }'
[IO.File]::WriteAllText((Join-Path $root 'version.json'), $json + "`n", $utf8)
Write-Host "已升版為 $Version"
