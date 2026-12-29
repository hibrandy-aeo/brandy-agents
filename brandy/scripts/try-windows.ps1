<#
Installs the app on a clean Windows, starts it, checks its window and its engine, takes a picture and
removes it again. Only for a computer that is thrown away afterwards, like the one of GitHub Actions:
for the Store package it trusts a certificate made on the spot.
Use: try-windows.ps1 setup <Brandy-Agents-x.y.z-windows-setup.exe> <folder for the results>
     try-windows.ps1 store <file.msix> <folder for the results>, with STORE_NAME, STORE_PUBLISHER and SIGNTOOL
#>
param(
  [Parameter(Mandatory)] [ValidateSet('setup', 'store')] [string] $Kind,
  [Parameter(Mandatory)] [string] $File,
  [Parameter(Mandatory)] [string] $Results
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
if (-not $env:GITHUB_ACTIONS) { throw 'This changes the computer, see the first lines of this file.' }
$programs = 'Brandy Agents', 'goose', 'brandy-tools'

function Assert($Is, $Text) {
  if (-not $Is) { throw $Text }
  Write-Host "OK: $Text"
}

function Watch-App($Start) {
  Start-Process $Start
  $end = (Get-Date).AddMinutes(2)
  do {
    Start-Sleep 2
    $window = Get-Process 'Brandy Agents' -ErrorAction Ignore | Where-Object MainWindowHandle -NE 0
    $engine = Get-Process goose -ErrorAction Ignore
  } until (($window -and $engine) -or (Get-Date) -gt $end)
  Start-Sleep 20 # The first screen, or a crash, takes a moment.

  Add-Type -AssemblyName System.Drawing, System.Windows.Forms
  $screen = [Windows.Forms.Screen]::PrimaryScreen.Bounds
  $picture = [Drawing.Bitmap]::new($screen.Width, $screen.Height)
  [Drawing.Graphics]::FromImage($picture).CopyFromScreen($screen.Location, [Drawing.Point]::Empty, $screen.Size)
  $picture.Save((Join-Path $Results "$Kind.png"))
  Get-Process $programs -ErrorAction Ignore | Format-Table Name, Id, MainWindowTitle, Path | Out-Host

  Assert (Get-Process 'Brandy Agents' -ErrorAction Ignore | Where-Object MainWindowHandle -NE 0) 'the window is open'
  Assert (Get-Process goose -ErrorAction Ignore) 'the engine runs'
}

function Close-App {
  Get-Process $programs -ErrorAction Ignore | Stop-Process -Force
  Start-Sleep 3
}

$Results = (Resolve-Path $Results).Path
if ($Kind -eq 'setup') {
  Start-Process $File '/S' -Wait
  $app = Get-ChildItem "$env:LOCALAPPDATA\Programs" -Recurse -Filter 'Brandy Agents.exe'
  Assert $app 'the setup installed the app'
  Watch-App $app.FullName
  Close-App
  Start-Process (Join-Path $app.DirectoryName 'Uninstall Brandy Agents.exe') '/S' -Wait
  $end = (Get-Date).AddMinutes(2)
  while ((Test-Path $app.FullName) -and (Get-Date) -lt $end) { Start-Sleep 2 }
  Assert (-not (Test-Path $app.FullName)) 'the app is gone after removing it'
  return
}

# Windows only installs signed packages. The Store signs the real one.
$certificate = New-SelfSignedCertificate -Type Custom -KeyUsage DigitalSignature -Subject $env:STORE_PUBLISHER `
  -CertStoreLocation Cert:\CurrentUser\My -FriendlyName 'Brandy Agents test' `
  -TextExtension '2.5.29.37={text}1.3.6.1.5.5.7.3.3', '2.5.29.19={text}'
$public = Join-Path $env:RUNNER_TEMP 'test.cer'
Export-Certificate -Cert $certificate -FilePath $public | Out-Null
Import-Certificate $public -CertStoreLocation Cert:\LocalMachine\TrustedPeople | Out-Null
$signed = Join-Path $Results 'test.msix'
Copy-Item $File $signed
& $env:SIGNTOOL sign /fd SHA256 /sha1 $certificate.Thumbprint $signed

Add-AppxPackage $signed
$package = Get-AppxPackage $env:STORE_NAME
Assert $package 'Windows installed the package'
Watch-App "shell:AppsFolder\$($package.PackageFamilyName)!BrandyAgents"
$running = Get-Process 'Brandy Agents' | Select-Object -First 1 -ExpandProperty Path
Assert ($running -like "$($package.InstallLocation)\*") 'it is the packaged app that runs'

# Chrome starts this program by its lasting address.
$tools = "$env:LOCALAPPDATA\Microsoft\WindowsApps\brandy-tools.exe"
$answer = '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | & $tools
Assert ("$answer" -match '"tools"') 'brandy-tools answers at its lasting address'

Close-App
Remove-AppxPackage $package.PackageFullName
Assert (-not (Get-AppxPackage $env:STORE_NAME)) 'the app is gone after removing it'
Assert (-not (Test-Path $tools)) 'the lasting address is gone too'
