$ErrorActionPreference='Stop'
$setup=Join-Path $PSScriptRoot 'dist\DrawioCodex-Setup.exe'
if(!(Test-Path -LiteralPath $setup)){& (Join-Path $PSScriptRoot 'build.ps1')}
$p=Start-Process -FilePath $setup -ArgumentList '--source','--install' -WindowStyle Hidden -Wait -PassThru
if($p.ExitCode){throw 'Setup failed. Close open diagram tabs, then open dist\DrawioCodex-Setup.exe for details.'}
Write-Host 'Local component installed.'
Write-Host (Join-Path $PSScriptRoot 'extension')
