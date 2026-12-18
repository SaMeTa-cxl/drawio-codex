param([switch]$Test)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$csc=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if(!(Test-Path -LiteralPath $csc)){$csc=Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe'}
foreach($dir in @('dist','build')){if(!(Test-Path -LiteralPath $dir)){New-Item -ItemType Directory -Path $dir | Out-Null}}
$common=@('/nologo','/optimize+','/target:winexe','/platform:anycpu','/codepage:65001','/r:System.Web.Extensions.dll')
& $csc @common '/out:build\DrawioCodexHost.exe' 'windows\Cli.cs' 'windows\Host.cs'
if($LASTEXITCODE){throw 'Host compilation failed.'}
$assets=@('build\DrawioCodexHost.exe','host\schema.json','host\instructions.txt','extension\manifest.json','extension\menu.js','extension\worker.js','extension\view.js','extension\panel.js','extension\marked.umd.js','extension\markdown.js')
$resources=foreach($file in $assets){"/resource:$file,$([IO.Path]::GetFileName($file))"}
& $csc @common '/out:dist\DrawioCodex-Setup.exe' '/r:System.Drawing.dll' '/r:System.Windows.Forms.dll' @resources 'windows\Cli.cs' 'windows\Install.cs' 'windows\Setup.cs'
if($LASTEXITCODE){throw 'Setup compilation failed.'}
Get-Item -LiteralPath 'dist\DrawioCodex-Setup.exe' | Select-Object FullName,Length

if($Test){
    & $csc '/nologo' '/target:exe' '/codepage:65001' '/r:System.Web.Extensions.dll' '/out:build\InstallTests.exe' @resources 'windows\Cli.cs' 'windows\Install.cs' 'tests\InstallTests.cs'
    if($LASTEXITCODE){throw 'Test compilation failed.'}
    & .\build\InstallTests.exe
    if($LASTEXITCODE){throw 'Installer tests failed.'}
}