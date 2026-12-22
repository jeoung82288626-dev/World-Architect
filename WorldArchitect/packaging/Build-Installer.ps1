# Build with PowerShell 7 on Windows using Windows Installer and makecab.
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
if ($version -notmatch '^\d{1,3}\.\d{1,3}\.\d{1,5}$' -or $exe.VersionInfo.ProductName -ne 'World Architect') {
    throw "Expected a World Architect release build. Found $version"
}
$parts = [version]$version
if ($parts.Major -gt 255 -or $parts.Minor -gt 255 -or $parts.Build -gt 65535) { throw 'Invalid MSI version' }
if (!$OutputDirectory) { $OutputDirectory = Join-Path (Split-Path -Parent $project) "release\$version" }
$out = [IO.Directory]::CreateDirectory($OutputDirectory).FullName
$target = Join-Path $out "World Architect $version x64.msi"
if (Test-Path -LiteralPath $target) { throw "Output already exists. Set a new OutputDirectory or increment the version." }
$work = [IO.Directory]::CreateDirectory((Join-Path $project ('obj\msi-'+[guid]::NewGuid().ToString('N')))).FullName
$path = Join-Path $work 'setup.msi'
Write-Output "Work folder $work"
# Keep component and upgrade IDs stable. A new three-part version gets a new ProductCode.
$upgradeCode = '{E0A4EB65-9E2A-496F-BAEE-A8EC89D86B44}'
$code = '{1998AD15-712D-4A4C-9BBE-' + ('{0:000}{1:000}{2:000000}' -f $parts.Major,$parts.Minor,$parts.Build) + '}'
$componentCode = '{5D789B4F-401F-4E53-922F-E0EEAA057F54}'
$packageCode = [guid]::NewGuid().ToString('B').ToUpperInvariant()
$installer = New-Object -ComObject WindowsInstaller.Installer
function Invoke-InstallerMember($Object,[string]$Member,[object[]]$Values=@(),[string]$Action='InvokeMethod') {
    for ($k=0;$k -lt $Values.Count;$k++) {
        if ($null -ne $Values[$k]) { $Values[$k]=$Values[$k].PSObject.BaseObject }
    }
    try { $Object.GetType().InvokeMember($Member,$Action,$null,$Object,$Values) }
    catch {
        $record = $installer.GetType().InvokeMember('LastErrorRecord','GetProperty',$null,$installer,$null)
        if ($null -ne $record) {
            $info = $record.GetType().InvokeMember('FormatText','InvokeMethod',$null,$record,$null)
            Write-Warning "$Member failed. $info"
        }
        throw
    }
}
function Import-InstallerTable([string]$Name,[string]$Schema,[string]$Keys,[string[]]$Rows) {
    $cols = $Schema.Split(' ')
    $fields = @($cols | ForEach-Object { $_.Split('/')[0] })
    $types = @($cols | ForEach-Object { $_.Split('/')[1] })
    foreach ($row in $Rows) {
        if ($row.Split('~').Length -ne $fields.Length) { throw "Column count in $Name ($row)" }
    }
    $content = (@(($fields -join '~'),($types -join '~'),"$Name~$Keys") + $Rows) -join "`r`n"
    [IO.File]::WriteAllText((Join-Path $work "$Name.idt"),$content.Replace('~',"`t")+"`r`n",[Text.Encoding]::ASCII)
    Invoke-InstallerMember $db Import @($work,"$Name.idt")
}
[IO.File]::Copy($exe.FullName,(Join-Path $work 'WAEXE'))
Push-Location -LiteralPath $work
try {
    & "$env:SystemRoot\System32\makecab.exe" /D CompressionType=MSZIP WAEXE app.cab | Out-Null
    if ($LASTEXITCODE) { throw "makecab failed with $LASTEXITCODE" }
} finally { Pop-Location }
$db = Invoke-InstallerMember $installer OpenDatabase @($path,3)
$summary = Invoke-InstallerMember $db SummaryInformation @(20) GetProperty
$meta = @{2='Installation Database';3="World Architect $version";4='World Architect';5='Installer';7='x64;1033';9=$packageCode;14=500;15=10;18='World Architect packaging';19=2}
foreach ($i in $meta.Keys) { Invoke-InstallerMember $summary Property @([int]$i,$meta[$i]) SetProperty }
Invoke-InstallerMember $summary Persist
Import-InstallerTable Property 'Property/s72 Value/l0' Property @(
    'ProductName~World Architect', 'Manufacturer~World Architect', 'ProductLanguage~1033',
    "ProductCode~$code", "UpgradeCode~$upgradeCode", "ProductVersion~$version",
    'SecureCustomProperties~WAOLD;WANEWER','ARPNOMODIFY~1','INSTALLLEVEL~1'
)
Import-InstallerTable Directory 'Directory/s72 Directory_Parent/S72 DefaultDir/l255' Directory @(
    'TARGETDIR~~SourceDir','LocalAppDataFolder~TARGETDIR~.','Programs~LocalAppDataFolder~Programs',
    'INSTALLDIR~Programs~WORLDARC|World Architect','ProgramMenuFolder~TARGETDIR~.'
)
Import-InstallerTable Feature 'Feature/s38 Feature_Parent/S38 Title/L64 Description/L255 Display/I2 Level/i2 Directory_/S72 Attributes/i2' Feature @(
    'Editor~~World Architect~Map and world editor~1~1~INSTALLDIR~0'
)
Import-InstallerTable Component 'Component/s72 ComponentId/S38 Directory_/s72 Attributes/i2 Condition/S255 KeyPath/S72' Component @(
    "WorldApp~$componentCode~INSTALLDIR~260~~UserRegistration"
)
Import-InstallerTable FeatureComponents 'Feature_/s38 Component_/s72' 'Feature_~Component_' @('Editor~WorldApp')
Import-InstallerTable Registry 'Registry/s72 Root/i2 Key/l255 Name/L255 Value/L0 Component_/s72' Registry @(
    'UserRegistration~1~Software\World Architect\Installation~Version~[ProductVersion]~WorldApp'
)
Import-InstallerTable File 'File/s72 Component_/s72 FileName/l255 FileSize/i4 Version/S72 Language/S20 Attributes/I2 Sequence/i2' File @(
    "WAEXE~WorldApp~WORLDARC.EXE|World Architect.exe~$($exe.Length)~$version.0~~16384~1"
)
Import-InstallerTable Media 'DiskId/i2 LastSequence/i2 DiskPrompt/L64 Cabinet/S255 VolumeLabel/S32 Source/S72' DiskId @(
    '1~1~~#app.cab~~'
)
Import-InstallerTable Shortcut 'Shortcut/s72 Directory_/s72 Name/l128 Component_/s72 Target/s72 Arguments/S255 Description/L255 Hotkey/I2 Icon_/S72 IconIndex/I2 ShowCmd/I2 WkDir/S72' Shortcut @(
    'StartMenu~ProgramMenuFolder~WORLDARC|World Architect~WorldApp~[#WAEXE]~~World Architect~~~~1~INSTALLDIR'
)
Import-InstallerTable Upgrade 'UpgradeCode/s38 VersionMin/S20 VersionMax/S20 Language/S255 Attributes/i4 Remove/S255 ActionProperty/s72' 'UpgradeCode~VersionMin~VersionMax~Language~Attributes' @(
    "$upgradeCode~~$version~~0~~WAOLD","$upgradeCode~$version~~~2~~WANEWER"
)
Import-InstallerTable LaunchCondition 'Condition/s255 Description/l255' Condition @(
    'Installed OR VersionNT64~World Architect requires 64-bit Windows.',
    'Installed OR NOT WANEWER~A newer version of World Architect is already installed.'
)
$seq = 'Action/s72 Condition/S255 Sequence/I2'
$cost = @('CostInitialize~~800','FileCost~~900','CostFinalize~~1000')
Import-InstallerTable InstallExecuteSequence $seq Action (@('FindRelatedProducts~~25','LaunchConditions~~100') + $cost + @(
    'InstallValidate~~1400','InstallInitialize~~1500','RemoveExistingProducts~WAOLD~1501',
    'ProcessComponents~~1600','UnpublishFeatures~~1800','RemoveShortcuts~~3200','RemoveRegistryValues~~3300',
    'RemoveFiles~~3500','InstallFiles~~4000','CreateShortcuts~~4500','WriteRegistryValues~~5000',
    'RegisterUser~~6000','RegisterProduct~~6100','PublishFeatures~~6300','PublishProduct~~6400','InstallFinalize~~6600'
))
Import-InstallerTable InstallUISequence $seq Action (@('FindRelatedProducts~~25','LaunchConditions~~100') + $cost + @('ExecuteAction~~1300'))
Import-InstallerTable AdminExecuteSequence $seq Action ($cost + @(
    'InstallValidate~~1400','InstallInitialize~~1500','InstallAdminPackage~~3900',
    'InstallFiles~~4000','InstallFinalize~~6600'
))
$view = Invoke-InstallerMember $db OpenView @('INSERT INTO `_Streams` (`Name`, `Data`) VALUES (?, ?)')
$record = Invoke-InstallerMember $installer CreateRecord @(2)
Invoke-InstallerMember $record StringData @(1,'app.cab') SetProperty
Invoke-InstallerMember $record SetStream @(2,(Join-Path $work 'app.cab'))
Invoke-InstallerMember $view Execute @($record)
Invoke-InstallerMember $view Close
Invoke-InstallerMember $db Commit
foreach ($com in @($view,$record,$summary,$db,$installer)) { [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($com) }
[IO.File]::Copy($path,$target)
Write-Output "Created $target"
Write-Output "ProductCode $code"
Get-FileHash -LiteralPath $target -Algorithm SHA256 | Format-List
