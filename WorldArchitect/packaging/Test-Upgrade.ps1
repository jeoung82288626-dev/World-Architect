# Inspect both MSI databases in read-only mode. No product is registered.
[CmdletBinding()]
param([Parameter(Mandatory)][string] $Previous,[Parameter(Mandatory)][string] $Candidate)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$installer=New-Object -ComObject WindowsInstaller.Installer
function Read-MsiString($database,[string]$sql) {
    $view=$database.GetType().InvokeMember('OpenView','InvokeMethod',$null,$database,@([string]$sql))
    try {
        [void]$view.GetType().InvokeMember('Execute','InvokeMethod',$null,$view,$null)
        $record=$view.GetType().InvokeMember('Fetch','InvokeMethod',$null,$view,$null)
        if (!$record) {throw "Missing MSI row in $sql"}
        try {return $record.GetType().InvokeMember('StringData','GetProperty',$null,$record,@(1))}
        finally {[void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($record)}
    } finally {
        [void]$view.GetType().InvokeMember('Close','InvokeMethod',$null,$view,$null)
        [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($view)
    }
}
function Read-UpgradeData([string]$file) {
    $path=[string](Resolve-Path -LiteralPath $file).Path
    $db=$installer.GetType().InvokeMember('OpenDatabase','InvokeMethod',$null,$installer,@($path,0))
    try {
        $result=@{}
        foreach ($field in 'ProductCode','UpgradeCode','ProductVersion') {
            $result[$field]=Read-MsiString $db ('SELECT `Value` FROM `Property` WHERE `Property` = '''+$field+'''')
        }
        $result['Component']=Read-MsiString $db 'SELECT `ComponentId` FROM `Component` WHERE `Component` = ''WorldApp'''
        $result['OldMax']=Read-MsiString $db 'SELECT `VersionMax` FROM `Upgrade` WHERE `ActionProperty` = ''WAOLD'''
        $result['NewMin']=Read-MsiString $db 'SELECT `VersionMin` FROM `Upgrade` WHERE `ActionProperty` = ''WANEWER'''
        $result['NewDetection']=Read-MsiString $db 'SELECT `Attributes` FROM `Upgrade` WHERE `ActionProperty` = ''WANEWER'''
        $result['OlderGroup']=Read-MsiString $db 'SELECT `UpgradeCode` FROM `Upgrade` WHERE `ActionProperty` = ''WAOLD'''
        $result['Downgrade']=Read-MsiString $db 'SELECT `Condition` FROM `LaunchCondition` WHERE `Condition` = ''Installed OR NOT WANEWER'''
        $result['Remove']=Read-MsiString $db 'SELECT `Condition` FROM `InstallExecuteSequence` WHERE `Action` = ''RemoveExistingProducts'''
        return $result
    } finally { [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($db) }
}
try {
    $old=Read-UpgradeData $Previous
    $new=Read-UpgradeData $Candidate
    if ([version]$old.ProductVersion -ge [version]$new.ProductVersion) {throw 'Version must increase'}
    if ($old.ProductCode -eq $new.ProductCode) {throw 'ProductCode must change'}
    if ($old.UpgradeCode -ne $new.UpgradeCode -or $old.Component -ne $new.Component) {throw 'Changed component or upgrade family'}
    foreach($pkg in $old,$new) {
        if ($pkg.OlderGroup -ne $pkg.UpgradeCode -or $pkg.OldMax -ne $pkg.ProductVersion -or $pkg.NewMin -ne $pkg.ProductVersion -or
            $pkg.NewDetection -ne '2' -or $pkg.Remove -ne 'WAOLD' -or !$pkg.Downgrade) {throw 'Upgrade rules inconsistent'}
    }
    Write-Output "PASS MSI upgrade table $($old.ProductVersion) -> $($new.ProductVersion), IDs and downgrade detection"
} finally { [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($installer) }
