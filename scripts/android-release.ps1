$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
if (Test-Path '.tools/sdk') {
  $env:ANDROID_HOME="$pwd\.tools\sdk"
  $env:GRADLE_USER_HOME="$pwd\.tools\gradle"
  $env:JAVA_HOME=(Get-ChildItem .tools/jdk* -Directory | Select-Object -First 1).FullName
}
if (!$env:NUTRI_KEYSTORE -and (Test-Path .tools/signing.dpapi)) {
  $env:NUTRI_KEYSTORE="$pwd\.tools\nutriscan.p12"
  $secret = Get-Content .tools/signing.dpapi | ConvertTo-SecureString
  $env:NUTRI_PASSWORD=[Net.NetworkCredential]::new('',$secret).Password
}
if (!$env:NUTRI_KEYSTORE -or !$env:NUTRI_PASSWORD) { throw 'Set NUTRI_KEYSTORE and NUTRI_PASSWORD for alias nutriscan' }
$env:Path="$env:JAVA_HOME\bin;$env:Path"
function Invoke-BuildStep($exe, [string[]]$parameters) {
  & $exe @parameters
  if ($LASTEXITCODE -ne 0) { throw "$exe failed with $LASTEXITCODE" }
}
Invoke-BuildStep .\node_modules\.bin\vite.cmd @('build')
Invoke-BuildStep .\node_modules\.bin\cap.cmd @('sync','android')
Invoke-BuildStep .\android\gradlew.bat @('-p','android','assembleRelease','bundleRelease','--max-workers=2','--no-daemon','--no-watch-fs')
$apk="android\app\build\outputs\apk\release\app-release.apk"
$bundle="android\app\build\outputs\bundle\release\app-release.aab"
$signer=(Get-ChildItem "$env:ANDROID_HOME\build-tools\*\apksigner.bat" | Sort-Object FullName -Descending | Select-Object -First 1).FullName
Invoke-BuildStep $signer @('verify','--verbose',$apk)
Invoke-BuildStep jarsigner.exe @('-verify',$bundle)
New-Item -ItemType Directory -Force releases | Out-Null
Copy-Item $apk releases/NutriScan.apk
Copy-Item $bundle releases/NutriScan.aab
Get-FileHash releases/NutriScan.apk,releases/NutriScan.aab

& "$PSScriptRoot\check-android-assets.ps1"
