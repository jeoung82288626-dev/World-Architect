# Validate the MSI without installing, uninstalling, or registering the app.
[CmdletBinding()]
param([Parameter(Mandatory)][string] $Package, [string] $Executable)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$project = Split-Path -Parent $PSScriptRoot
if (!$Executable) {
    $Executable = Join-Path $project 'bin\Release\net10.0-windows\win-x64\publish\WorldArchitect.exe'
}
$exe = Get-Item -LiteralPath $Executable
$pkg = [string](Resolve-Path -LiteralPath $Package).Path
$installer = New-Object -ComObject WindowsInstaller.Installer
[void]$installer.GetType().InvokeMember('UILevel','SetProperty',$null,$installer,@(2))
$session = $installer.GetType().InvokeMember('OpenPackage','InvokeMethod',$null,$installer,@($pkg,1))
function Read-SessionValue([string]$Field) {
    return $session.GetType().InvokeMember('Property','GetProperty',$null,$session,@($Field))
}
try {
    foreach ($action in 'CostInitialize','FileCost','CostFinalize') {
        $result = $session.GetType().InvokeMember('DoAction','InvokeMethod',$null,$session,@($action))
        if ($result -ne 1) { throw "Failed to calculate $action" }
    }
    if ((Read-SessionValue 'ProductVersion') -ne $exe.VersionInfo.ProductVersion) { throw 'Version mismatch' }
    if (Read-SessionValue 'ALLUSERS') { throw 'Not a per-user install' }
    if ((Read-SessionValue 'INSTALLDIR') -ne (Join-Path (Read-SessionValue 'LocalAppDataFolder') 'Programs\World Architect\')) {
        throw 'Unexpected installation folder'
    }
    if (!(Read-SessionValue 'ProgramMenuFolder')) { throw 'Missing Start Menu folder' }
    Write-Output "Per-user install, version $($exe.VersionInfo.ProductVersion), start menu and file costing verified."
} finally {
    [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($session)
    [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($installer)
}
$verify = Join-Path $project ('obj\verify-'+[guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($verify)
$log = Join-Path $verify 'verify.log'
Write-Output "Extraction log $log"
$msiArgs = '/a "'+$pkg+'" /qn TARGETDIR="'+$verify+'" /L*v "'+$log+'"'
$p = Start-Process -FilePath "$env:SystemRoot\System32\msiexec.exe" -WindowStyle Hidden -ArgumentList $msiArgs -PassThru -Wait
if ($p.ExitCode -ne 0) { throw "Administrative extraction failed with exit code $($p.ExitCode)" }
$program = Join-Path $verify 'Programs\World Architect\World Architect.exe'
$expected = (Get-FileHash -LiteralPath $exe.FullName).Hash
if ((Get-FileHash -LiteralPath $program).Hash -ne $expected) { throw 'Executable mismatch' }
Write-Output "MSI executable matches $expected"
