Add-Type -AssemblyName System.IO.Compression.FileSystem
function Get-StreamDigest($stream){
  $hash=[System.Security.Cryptography.SHA256]::Create()
  try {return [Convert]::ToBase64String($hash.ComputeHash($stream))}
  finally {$stream.Dispose();$hash.Dispose()}
}
$src=[IO.File]::OpenRead("$pwd\public\tesseract\eng.traineddata.gz")
$ocr=Get-StreamDigest ([IO.Compression.GzipStream]::new($src,[IO.Compression.CompressionMode]::Decompress))
foreach($name in 'NutriScan.apk','NutriScan.aab'){
  $zip=[IO.Compression.ZipFile]::OpenRead("$pwd\releases\$name")
  $prefix=if($name.EndsWith('.apk')){'assets/'}else{'base/assets/'}
  $entry=$zip.GetEntry($prefix+'public/tesseract/eng.traineddata')
  if(!$entry -or (Get-StreamDigest $entry.Open()) -ne $ocr){throw 'Missing or altered Tesseract data'}
  $files=Get-ChildItem dist -Recurse -File
  $count=0
  foreach($f in $files) {
    if ($f.Name.EndsWith('.gz')){continue}
    $rel=$f.FullName.Substring("$pwd\dist\".Length).Replace('\','/')
    $entry=$zip.GetEntry($prefix+'public/'+$rel)
    if(!$entry -or ((Get-StreamDigest $entry.Open()) -ne (Get-StreamDigest $f.OpenRead()))){throw "Asset mismatch $rel"}
    $count++
  }
  $entry=$zip.GetEntry($prefix+'products.db')
  if(!$entry -or (Get-StreamDigest $entry.Open()) -ne (Get-StreamDigest ([IO.File]::OpenRead("$pwd\android\app\src\main\assets\products.db")))){throw "Database mismatch"}
  $zip.Dispose()
  Write-Output "$name matched $count web assets, decompressed OCR, and the SQLite database"
}
