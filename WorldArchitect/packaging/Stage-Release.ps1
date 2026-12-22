# Assemble a local, self-contained folder from an already built EXE and MSI.
[CmdletBinding()]
param([string] $Executable, [string] $OutputDirectory)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$project = Split-Path -Parent $PSScriptRoot
if (!$Executable) {
    $Executable = Join-Path $project 'bin\Release\net10.0-windows\win-x64\publish\WorldArchitect.exe'
}
$exe = Get-Item -LiteralPath $Executable
$version = $exe.VersionInfo.ProductVersion
if ($version -notmatch '^\d+\.\d+\.\d+$' -or $exe.VersionInfo.ProductName -ne 'World Architect') {
    throw 'Expected a versioned World Architect executable.'
}
if (!$OutputDirectory) { $OutputDirectory = Join-Path (Split-Path -Parent $project) "release\$version" }
$target = (Resolve-Path -LiteralPath $OutputDirectory).Path
$msi = "World Architect $version x64.msi"
$files = @($msi,'World Architect.exe','처음 읽기.txt','THIRD-PARTY-NOTICES.txt')
if (!(Test-Path -LiteralPath (Join-Path $target $msi) -PathType Leaf)) { throw 'Missing MSI' }
$existing = @(Get-ChildItem -LiteralPath $target -Force | Where-Object Name -ne $msi)
if ($existing.Count) { throw 'Select a fresh release folder containing only the MSI.' }
$notices = @(
    'Pretendard','lucide','DotNet','WindowsDesktop','WebView2','WebView2-Notices','DotNet-Notices'
)
$sections = foreach ($name in $notices) {
    $source = Join-Path $project "Web\assets\$name-LICENSE.txt"
    $notice = [IO.File]::ReadAllText($source)
    if ($notice.Length -lt 100) { throw "Missing license text for $name" }
    "==================== $name ====================`r`n`r`n$notice"
}
$targetExe = Join-Path $target 'World Architect.exe'
[IO.File]::Copy($exe.FullName,$targetExe,$false)
if ((Get-FileHash -LiteralPath $exe.FullName).Hash -ne (Get-FileHash -LiteralPath $targetExe).Hash) {
    throw 'The staged EXE differs from its source.'
}
$encoding = [Text.UTF8Encoding]::new($true)
$guide = [IO.File]::ReadAllText((Join-Path $PSScriptRoot '처음 읽기.txt'))
[IO.File]::WriteAllText((Join-Path $target '처음 읽기.txt'),$guide.Replace('World Architect     |',"World Architect $version     |"),$encoding)
[IO.File]::WriteAllText((Join-Path $target 'THIRD-PARTY-NOTICES.txt'),($sections -join "`r`n`r`n"),$encoding)
$lines = foreach ($name in $files) {
    $hash = (Get-FileHash -LiteralPath (Join-Path $target $name) -Algorithm SHA256).Hash.ToLowerInvariant()
    "$hash  $name"
}
[IO.File]::WriteAllLines((Join-Path $target 'SHA256SUMS.txt'),[string[]]$lines,[Text.UTF8Encoding]::new($false))
Get-ChildItem -LiteralPath $target -File | Select-Object Name,Length
