$ErrorActionPreference = "Stop"

$appDir   = Split-Path -Parent $MyInvocation.MyCommand.Path
$projRoot = Split-Path -Parent $appDir
$sdk      = "$env:LOCALAPPDATA\Android\Sdk"
$bt       = "$sdk\build-tools\31.0.0"
$androidJar = "$sdk\platforms\android-31\android.jar"
$jdkBin   = "C:\Program Files\Java\jdk-16.0.2\bin"

$aapt2     = "$bt\aapt2.exe"
$java      = "$jdkBin\java.exe"
$d8Jar     = "$bt\lib\d8.jar"
$signJar   = "$bt\lib\apksigner.jar"
$zipalign  = "$bt\zipalign.exe"
$javac     = "$jdkBin\javac.exe"
$keytool   = "$jdkBin\keytool.exe"

# Ensure JAVA_HOME points to JDK 16 for d8 & apksigner
$env:JAVA_HOME = "C:\Program Files\Java\jdk-16.0.2"
$env:PATH = "$jdkBin;$env:PATH"

$buildDir   = Join-Path $appDir "build"
$genDir     = Join-Path $buildDir "gen"
$objDir     = Join-Path $buildDir "obj"
$dexDir     = Join-Path $buildDir "dex"
$flatDir    = Join-Path $buildDir "flat"
$distDir    = Join-Path $appDir "dist"
$drawDir    = Join-Path $appDir "res\drawable-xhdpi"
$pubDlDir   = Join-Path $projRoot "public\downloads"

if (Test-Path $buildDir) { Remove-Item $buildDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $genDir, $objDir, $dexDir, $flatDir, $distDir, $drawDir, $pubDlDir | Out-Null

# 1. Generate crisp PNG launcher icon (192x192) & Android TV Banner (320x180)
Add-Type -AssemblyName System.Drawing

function New-RoundedRectPath($x, $y, $w, $h, $r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

# Launcher Icon 192x192
$bmp = New-Object System.Drawing.Bitmap(192, 192)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
  (New-Object System.Drawing.Point(0, 0)),
  (New-Object System.Drawing.Point(192, 192)),
  [System.Drawing.Color]::FromArgb(37, 99, 235),
  [System.Drawing.Color]::FromArgb(14, 165, 233)
)
$bgPath = New-RoundedRectPath 8 8 176 176 34
$g.FillPath($grad, $bgPath)

# Screen outline
$screenPath = New-RoundedRectPath 32 42 128 84 12
$g.FillPath((New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(15, 23, 42))), $screenPath)
$g.DrawPath((New-Object System.Drawing.Pen([System.Drawing.Color]::White, 7)), $screenPath)

# Play triangle
$tri = @(
  (New-Object System.Drawing.Point(84, 66)),
  (New-Object System.Drawing.Point(84, 102)),
  (New-Object System.Drawing.Point(116, 84))
)
$g.FillPolygon((New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(56, 189, 248))), $tri)

# TV stand
$g.FillRectangle([System.Drawing.Brushes]::White, 90, 126, 12, 16)
$g.FillRectangle([System.Drawing.Brushes]::White, 68, 140, 56, 10)
$bmp.Save((Join-Path $drawDir "ic_launcher.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()

# Android TV Leanback Banner 320x180
$banner = New-Object System.Drawing.Bitmap(320, 180)
$gb = [System.Drawing.Graphics]::FromImage($banner)
$gb.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$gb.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAlias
$bGrad = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
  (New-Object System.Drawing.Point(0, 0)),
  (New-Object System.Drawing.Point(320, 180)),
  [System.Drawing.Color]::FromArgb(15, 23, 42),
  [System.Drawing.Color]::FromArgb(29, 78, 216)
)
$gb.FillRectangle($bGrad, 0, 0, 320, 180)

$miniScr = New-RoundedRectPath 26 48 92 64 10
$gb.FillPath((New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(2, 6, 23))), $miniScr)
$gb.DrawPath((New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(56, 189, 248), 5)), $miniScr)
$tri2 = @(
  (New-Object System.Drawing.Point(62, 66)),
  (New-Object System.Drawing.Point(62, 94)),
  (New-Object System.Drawing.Point(86, 80))
)
$gb.FillPolygon((New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)), $tri2)
$gb.FillRectangle((New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(56, 189, 248))), 54, 118, 36, 6)

$fontTitle = New-Object System.Drawing.Font("Segoe UI", 22, [System.Drawing.FontStyle]::Bold)
$fontSub   = New-Object System.Drawing.Font("Segoe UI", 11, [System.Drawing.FontStyle]::Regular)
$gb.DrawString("AdScreen", $fontTitle, [System.Drawing.Brushes]::White, 134, 52)
$gb.DrawString("TV Signage Player", $fontSub, (New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(186, 230, 253))), 136, 94)
$banner.Save((Join-Path $drawDir "tv_banner.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$gb.Dispose(); $banner.Dispose()
Write-Output "[1/6] Generated ic_launcher.png & tv_banner.png"

# 2. Compile resources with aapt2
$resZip = Join-Path $flatDir "resources.zip"
& $aapt2 compile --dir (Join-Path $appDir "res") -o $resZip
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile failed" }

$unalignedApk = Join-Path $buildDir "unaligned.apk"
& $aapt2 link -o $unalignedApk -I $androidJar --manifest (Join-Path $appDir "AndroidManifest.xml") --java $genDir --auto-add-overlay $resZip
if ($LASTEXITCODE -ne 0) { throw "aapt2 link failed" }
Write-Output "[2/6] Linked resources and generated R.java"

# 3. Compile Java sources (targeting Java 8 for Android API 21+)
$javaFiles = @(
  (Get-ChildItem $genDir -Recurse -Filter "*.java" | Select-Object -ExpandProperty FullName),
  (Get-ChildItem (Join-Path $appDir "src") -Recurse -Filter "*.java" | Select-Object -ExpandProperty FullName)
) | Where-Object { $_ }

& $javac -encoding UTF-8 -source 8 -target 8 -bootclasspath $androidJar -classpath $androidJar -d $objDir @javaFiles
if ($LASTEXITCODE -ne 0) { throw "javac compilation failed" }
Write-Output "[3/6] Compiled Java classes"

# 4. Convert .class to classes.dex with d8.jar directly (works on JDK 11/16/17/21+)
$classFiles = Get-ChildItem $objDir -Recurse -Filter "*.class" | Select-Object -ExpandProperty FullName
& $java -cp $d8Jar com.android.tools.r8.D8 --min-api 21 --lib $androidJar --output $dexDir @classFiles
if ($LASTEXITCODE -ne 0) { throw "d8 dexing failed" }
Write-Output "[4/6] Built classes.dex"

# 5. Add classes.dex into APK archive and zipalign
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($unalignedApk, [System.IO.Compression.ZipArchiveMode]::Update)
try {
  $dexPath = Join-Path $dexDir "classes.dex"
  [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $dexPath, "classes.dex", [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
} finally {
  $zip.Dispose()
}

$alignedApk = Join-Path $buildDir "aligned.apk"
& $zipalign -f -p 4 $unalignedApk $alignedApk
if ($LASTEXITCODE -ne 0) { throw "zipalign failed" }
Write-Output "[5/6] Packed and zipaligned APK"

# 6. Create release keystore if missing & sign APK
$keystore = Join-Path $appDir "adscreen-release.jks"
$ksPass = "adscreen2026"
$ksAlias = "adscreen"

if (-not (Test-Path $keystore)) {
  & $keytool -genkeypair -v -keystore $keystore -storepass $ksPass -keypass $ksPass -alias $ksAlias -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=AdScreen TV, OU=Signage, O=AdScreen, L=Bangkok, S=Bangkok, C=TH"
  if ($LASTEXITCODE -ne 0) { throw "keytool failed" }
}

$finalApk = Join-Path $distDir "AdScreen-TV.apk"
& $java -jar $signJar sign --ks $keystore --ks-pass "pass:$ksPass" --ks-key-alias $ksAlias --key-pass "pass:$ksPass" --out $finalApk $alignedApk
if ($LASTEXITCODE -ne 0) { throw "apksigner sign failed" }

& $java -jar $signJar verify --verbose $finalApk
if ($LASTEXITCODE -ne 0) { throw "apksigner verify failed" }

# Also copy into server public/downloads so Android TV boxes can download directly over Wi-Fi
Copy-Item $finalApk (Join-Path $pubDlDir "AdScreen-TV.apk") -Force

$sizeKb = [Math]::Round((Get-Item $finalApk).Length / 1024, 1)
Write-Output "[6/6] SUCCESS! Signed APK ready: $finalApk ($sizeKb KB)"
