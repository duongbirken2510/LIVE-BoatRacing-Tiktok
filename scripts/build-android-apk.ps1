$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$tc = 'D:\ANTIGRAVITY PROJECT\.android-toolchain'
$jdkDir = Join-Path $tc 'jdk-21'
$sdkDir = Join-Path $tc 'android-sdk'

if (-not (Test-Path (Join-Path $jdkDir 'bin\java.exe'))) {
  throw "Chưa tìm thấy JDK 21 tại $jdkDir"
}
if (-not (Test-Path $sdkDir)) {
  throw "Chưa tìm thấy Android SDK tại $sdkDir"
}

$env:JAVA_HOME = $jdkDir
$env:ANDROID_HOME = $sdkDir
$env:ANDROID_SDK_ROOT = $sdkDir
$env:PATH = "$jdkDir\bin;$sdkDir\platform-tools;$env:PATH"

Write-Host "1/5 Build gói Web Production (Vite)..." -ForegroundColor Cyan
npm run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "2/5 Đồng bộ tài nguyên sang Capacitor Android..." -ForegroundColor Cyan
npx cap copy android
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "3/5 Cập nhật bộ Icon 3D Thuyền Rồng Vàng cho Launcher Android..." -ForegroundColor Cyan
Add-Type -AssemblyName System.Drawing
$iconSrcPath = Join-Path $root 'public\assets\app-icon-512.png'
if (-not (Test-Path $iconSrcPath)) {
  $iconSrcPath = Join-Path $root 'public\assets\app-icon.png'
}
if (Test-Path $iconSrcPath) {
  $srcImg = [System.Drawing.Bitmap]::new($iconSrcPath)
  $mipmaps = @{
    'mipmap-mdpi'    = @{ launcher = 48;  fg = 108 }
    'mipmap-hdpi'    = @{ launcher = 72;  fg = 162 }
    'mipmap-xhdpi'   = @{ launcher = 96;  fg = 216 }
    'mipmap-xxhdpi'  = @{ launcher = 144; fg = 324 }
    'mipmap-xxxhdpi' = @{ launcher = 192; fg = 432 }
  }
  foreach ($folder in $mipmaps.Keys) {
    $resDir = Join-Path $root "android\app\src\main\res\$folder"
    if (-not (Test-Path $resDir)) { continue }
    $sz = $mipmaps[$folder].launcher
    $fgSz = $mipmaps[$folder].fg

    foreach ($name in @('ic_launcher.png', 'ic_launcher_round.png')) {
      $bmp = New-Object System.Drawing.Bitmap($sz, $sz)
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
      $g.Clear([System.Drawing.Color]::Transparent)
      $g.DrawImage($srcImg, 0, 0, $sz, $sz)
      $g.Dispose()
      $bmp.Save((Join-Path $resDir $name), [System.Drawing.Imaging.ImageFormat]::Png)
      $bmp.Dispose()
    }

    $fgBmp = New-Object System.Drawing.Bitmap($fgSz, $fgSz)
    $gFg = [System.Drawing.Graphics]::FromImage($fgBmp)
    $gFg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $gFg.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $gFg.Clear([System.Drawing.Color]::FromArgb(255, 7, 26, 34))
    $pad = [int][Math]::Round($fgSz * 0.17)
    $innerSz = $fgSz - ($pad * 2)
    $gFg.DrawImage($srcImg, $pad, $pad, $innerSz, $innerSz)
    $gFg.Dispose()
    $fgBmp.Save((Join-Path $resDir 'ic_launcher_foreground.png'), [System.Drawing.Imaging.ImageFormat]::Png)
    $fgBmp.Dispose()
  }
  $srcImg.Dispose()
}

$escapedSdk = $sdkDir.Replace('\', '\\').Replace(':', '\:')
Set-Content -Path (Join-Path $root 'android\local.properties') -Value "sdk.dir=$escapedSdk" -Encoding ASCII

$ksPath = Join-Path $tc 'birken-master-release.jks'
$backupKsPath = Join-Path $env:USERPROFILE '.gemini\config\keystore-backup\birken-master-release.jks'
if ((-not (Test-Path $ksPath)) -and (Test-Path $backupKsPath)) {
  Write-Host "4/5 Khôi phục Master Keystore từ bản sao lưu an toàn..." -ForegroundColor Yellow
  Copy-Item -Path $backupKsPath -Destination $ksPath -Force
}

Write-Host "5/5 Biên dịch và ký số Release APK bằng Gradle..." -ForegroundColor Cyan
Push-Location (Join-Path $root 'android')
try {
  & .\gradlew.bat assembleRelease --no-daemon
  if ($LASTEXITCODE -ne 0) { throw "Gradle assembleRelease thất bại (Exit $LASTEXITCODE)" }
} finally {
  Pop-Location
}

$builtApk = Join-Path $root 'android\app\build\outputs\apk\release\app-release.apk'
if (-not (Test-Path $builtApk)) {
  throw "Không tìm thấy file APK sau khi biên dịch tại $builtApk"
}

$pkg = Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json
$ver = $pkg.version
$releaseDir = Join-Path $root 'Release_Windows'
New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null
$outApk = Join-Path $releaseDir "LIVE-BoatRacing-Tiktok-Android-v$ver.apk"
Copy-Item -Path $builtApk -Destination $outApk -Force

$sizeMb = [Math]::Round((Get-Item $outApk).Length / 1MB, 2)
Write-Host "✅ ĐÃ XUẤT THÀNH CÔNG FILE APK ANDROID: $outApk ($sizeMb MB)" -ForegroundColor Green
