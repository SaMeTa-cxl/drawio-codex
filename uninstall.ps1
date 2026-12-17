$ErrorActionPreference='Stop'
$setup=Join-Path $PSScriptRoot 'dist\DrawioCodex-Setup.exe'
if(!(Test-Path -LiteralPath $setup)){& (Join-Path $PSScriptRoot 'build.ps1')}
$p=Start-Process -FilePath $setup -ArgumentList '--source','--uninstall' -WindowStyle Hidden -Wait -PassThru
if($p.ExitCode){throw 'Setup failed. Close open diagram tabs, then open dist\DrawioCodex-Setup.exe for details.'}
Write-Host 'Local component uninstalled.'
