# Compile a disposable WPF host from the real window sources. Only the file picker
# is replaced so the test cannot take control of a user's keyboard or desktop.
[CmdletBinding()]
param([string] $WebRoot)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$project=Split-Path -Parent $PSScriptRoot
if (!$WebRoot) { $WebRoot=Join-Path $project 'Web' }
$version=([xml](Get-Content -LiteralPath (Join-Path $project 'WorldArchitect.csproj') -Raw)).Project.ItemGroup.PackageReference.Version
$root=Join-Path $project ('obj\wpf-check-'+[guid]::NewGuid().ToString('N'))
if(Test-Path -LiteralPath $root){throw 'Expected a new test folder'}
[void][IO.Directory]::CreateDirectory($root)
Write-Output "Work folder $root"
foreach($file in 'MainWindow.xaml','MainWindow.xaml.cs','AtomicExport.cs') {
    [IO.File]::Copy((Join-Path $project $file),(Join-Path $root $file),$false)
}
Copy-Item -LiteralPath $WebRoot -Destination (Join-Path $root 'Web') -Recurse
[IO.File]::Copy((Join-Path $PSScriptRoot 'WebViewExport.cs.txt'),(Join-Path $root 'Runner.cs'),$false)
$proj=Join-Path $root 'Check.csproj'
[IO.File]::WriteAllText($proj,@"
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>WinExe</OutputType>
    <TargetFramework>net10.0-windows</TargetFramework>
    <Nullable>enable</Nullable>
    <ImplicitUsings>enable</ImplicitUsings>
    <UseWPF>true</UseWPF>
  </PropertyGroup>
  <ItemGroup>
    <PackageReference Include="Microsoft.Web.WebView2" Version="$version" />
    <Content Include="Web\**\*" CopyToOutputDirectory="PreserveNewest" />
  </ItemGroup>
</Project>
"@)
dotnet build $proj --configuration Release --source (Join-Path $env:USERPROFILE '.nuget\packages') --warnaserror
if ($LASTEXITCODE) {throw 'Test host build failed'}
$bin=Join-Path $root 'bin\Release\net10.0-windows'
$profile=Join-Path $root 'isolated'
$child=Start-Process -FilePath (Join-Path $bin 'Check.exe') -WorkingDirectory $root -WindowStyle Hidden -Environment @{WEBVIEW2_USER_DATA_FOLDER=$profile} -PassThru -Wait
Get-Content -LiteralPath (Join-Path $root 'result.txt') -Encoding utf8
if ($child.ExitCode) { throw "WebView test failed $($child.ExitCode)" }
