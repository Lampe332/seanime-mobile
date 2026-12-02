# Checks whether an APK carries the Aniyomi extension host (docs: Aniyomi plan 10.3).
# Usage: check-aniyomi-apk.ps1 -Apk <path> -Expect absent|present [-BuildTools <build-tools dir, needed for present>]
#   absent:  no entry contains "aniyomi" or "tachiyomi" (any case; ASCII and UTF-16LE, the latter for the binary
#            manifest and resources.arsc), no assets/aniyomi-host*, no lib/*/libquickjs.so. Prints "PASS absent".
#   present: host jar + sha256 match, libquickjs.so for arm64-v8a and armeabi-v7a, the :aniyomi service in the manifest,
#            the service class in the app dex but no host or library classes there. Prints "PASS present jar=<MB> so=<KB>".
# Exit 0 on PASS, 1 on any finding.
param(
    [Parameter(Mandatory=$true)][string]$Apk,
    [Parameter(Mandatory=$true)][ValidateSet('absent','present')][string]$Expect,
    [string]$BuildTools
)
$ErrorActionPreference = 'Stop'
$Apk = (Resolve-Path -LiteralPath $Apk).Path
$latin1 = [Text.Encoding]::GetEncoding(28591)
Add-Type -AssemblyName System.IO.Compression.FileSystem

function Read-EntryBytes($entry) {
    $stream = $entry.Open()
    try {
        $buffer = New-Object IO.MemoryStream
        $stream.CopyTo($buffer)
        return ,$buffer.ToArray()
    } finally { $stream.Dispose() }
}

$failures = New-Object Collections.Generic.List[string]
$zip = [IO.Compression.ZipFile]::OpenRead($Apk)
try {
    if ($Expect -eq 'absent') {
        $words = @('aniyomi', 'tachiyomi')
        $patterns = @()
        foreach ($w in $words) {
            $patterns += @{ label = "$w (ASCII)"; text = $w }
            $patterns += @{ label = "$w (UTF-16LE)"; text = (($w.ToCharArray() | ForEach-Object { "$_`0" }) -join '') }
        }
        foreach ($entry in $zip.Entries) {
            if ($entry.FullName -like 'assets/aniyomi-host*') { $failures.Add("entry $($entry.FullName): host asset") }
            if ($entry.FullName -match '^lib/[^/]+/lib(quickjs|zstd-kmp)\.so$') { $failures.Add("entry $($entry.FullName): host native library") }
            $text = $latin1.GetString((Read-EntryBytes $entry))
            foreach ($p in $patterns) {
                $at = $text.IndexOf($p.text, [StringComparison]::OrdinalIgnoreCase)
                while ($at -ge 0) {
                    $from = [Math]::Max(0, $at - 24)
                    $context = ($text.Substring($from, [Math]::Min(64, $text.Length - $from)) -replace '[^\x20-\x7e]', '.')
                    $failures.Add("entry $($entry.FullName) offset $at $($p.label): $context")
                    $at = $text.IndexOf($p.text, $at + $p.text.Length, [StringComparison]::OrdinalIgnoreCase)
                }
            }
        }
        if ($failures.Count -eq 0) { Write-Output 'PASS absent' }
    } else {
        if (-not $BuildTools) { throw '-Expect present needs -BuildTools (for aapt2).' }
        $byName = @{}
        foreach ($entry in $zip.Entries) { $byName[$entry.FullName] = $entry }
        $jarMb = 0
        $soKb = 0
        $jar = $byName['assets/aniyomi-host.jar']
        $sha = $byName['assets/aniyomi-host.sha256']
        if (-not $jar) { $failures.Add('missing assets/aniyomi-host.jar') }
        if (-not $sha) { $failures.Add('missing assets/aniyomi-host.sha256') }
        if ($jar -and $sha) {
            $expected = $latin1.GetString((Read-EntryBytes $sha)).Trim()
            $hasher = [Security.Cryptography.SHA256]::Create()
            try { $actual = (($hasher.ComputeHash((Read-EntryBytes $jar)) | ForEach-Object { $_.ToString('x2') }) -join '') } finally { $hasher.Dispose() }
            if ($expected -ne $actual) { $failures.Add("host jar sha256 $actual does not match aniyomi-host.sha256 $expected") }
            $jarMb = [Math]::Round($jar.Length / 1MB, 1)
        }
        foreach ($abi in @('arm64-v8a', 'armeabi-v7a')) {
            $so = $byName["lib/$abi/libquickjs.so"]
            if (-not $so) { $failures.Add("missing lib/$abi/libquickjs.so") }
            elseif ($abi -eq 'arm64-v8a') { $soKb = [Math]::Round($so.Length / 1KB) }
            if (-not $byName["lib/$abi/libzstd-kmp.so"]) { $failures.Add("missing lib/$abi/libzstd-kmp.so") }
        }
        $manifest = (& (Join-Path $BuildTools 'aapt2.exe') dump xmltree --file AndroidManifest.xml $Apk) -join "`n"
        if ($LASTEXITCODE -ne 0) { $failures.Add('aapt2 dump xmltree failed') }
        if (-not $manifest.Contains(':aniyomi')) { $failures.Add('manifest has no :aniyomi process') }
        if (-not $manifest.Contains('com.seanime.coreaniyomi.AniyomiHostService')) { $failures.Add('manifest has no com.seanime.coreaniyomi.AniyomiHostService') }
        $service = $false
        foreach ($entry in ($zip.Entries | Where-Object { $_.FullName -match '^classes\d*\.dex$' })) {
            $dex = $latin1.GetString((Read-EntryBytes $entry))
            if ($dex.Contains('Lcom/seanime/coreaniyomi/AniyomiHostService;')) { $service = $true }
            if ($dex.Contains('Leu/kanade/tachiyomi/')) { $failures.Add("$($entry.FullName) contains Leu/kanade/tachiyomi/ (belongs in the host jar)") }
            if ($dex.Contains('Lcom/seanime/coreaniyomi/host/')) { $failures.Add("$($entry.FullName) contains Lcom/seanime/coreaniyomi/host/ (belongs in the host jar)") }
        }
        if (-not $service) { $failures.Add('no classes*.dex contains Lcom/seanime/coreaniyomi/AniyomiHostService;') }
        if ($failures.Count -eq 0) { Write-Output "PASS present jar=$jarMb so=$soKb" }
    }
} finally { $zip.Dispose() }

if ($failures.Count -gt 0) {
    $failures | ForEach-Object { Write-Output "FAIL $Expect`: $_" }
    exit 1
}
exit 0
