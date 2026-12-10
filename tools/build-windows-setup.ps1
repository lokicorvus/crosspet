param(
    [string]$DotNet = 'dotnet',
    [string]$Iscc = 'ISCC.exe',
    [string]$NuGetSource,
    [string]$Output = (Join-Path $PSScriptRoot '..\build\windows-setup')
)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$dotnetExe = (Get-Command $DotNet -CommandType Application -ErrorAction Stop).Source
$isccExe = (Get-Command $Iscc -CommandType Application -ErrorAction Stop).Source
$version = [IO.File]::ReadAllText((Join-Path $repo 'VERSION')).Trim()
if ($version -notmatch '^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$') { throw 'Unexpected VERSION format' }
$numeric = $version.Split('-')[0]
$project = Join-Path $repo 'app\windows\CrossPet.csproj'
$work = Join-Path ([IO.Path]::GetTempPath()) ('crosspet-build-' + [Guid]::NewGuid().ToString('N'))
$payload = Join-Path $work 'CrossPet'
$bin = Join-Path $work 'bin'
$outputDir = [IO.Path]::GetFullPath($Output)
try {
    New-Item -ItemType Directory -Path $payload,$outputDir -Force | Out-Null
    $restoreArgs = if ($NuGetSource) { @('--source', $NuGetSource) } else { @() }
    & $dotnetExe build $project -c Release -o $bin -nologo -p:Version=$numeric -p:InformationalVersion=$version @restoreArgs
    if ($LASTEXITCODE -ne 0) { throw 'CrossPet build failed' }
    foreach ($name in 'CrossPet.exe','CrossPet.exe.config','Microsoft.Web.WebView2.*.dll','runtimes') {
        Copy-Item -Path (Join-Path $bin $name) -Destination $payload -Recurse
    }
    foreach ($name in 'VERSION','LICENSE','integrations','app\web','app\windows\apps.json','app\icon\AppIcon.ico') {
        Copy-Item -LiteralPath (Join-Path $repo $name) -Destination $payload -Recurse
    }
    New-Item -ItemType Directory -Path (Join-Path $payload 'tools') | Out-Null
    Copy-Item -LiteralPath (Join-Path $repo 'tools\integrate.py') -Destination (Join-Path $payload 'tools')
    $uninstall = [IO.File]::ReadAllText((Join-Path $repo 'app\windows\uninstall.ps1'))
    [IO.File]::WriteAllText((Join-Path $payload 'uninstall.ps1'), $uninstall, [Text.UTF8Encoding]::new($true))
    & robocopy.exe (Join-Path $repo 'characters') (Join-Path $payload 'characters') /E /XD raw /XF .DS_Store /NFL /NDL /NJH /NJS /NP
    if ($LASTEXITCODE -ge 8) { throw 'Could not stage character resources' }

    $zip = Join-Path $work 'python.zip'
    $python = Join-Path $payload 'python'
    Invoke-WebRequest -UseBasicParsing 'https://www.python.org/ftp/python/3.13.13/python-3.13.13-embed-amd64.zip' -OutFile $zip
    if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne '8766a8775746235e23cf5aee5027ab1060bb981d93110577adcf3508aa0cbd55') {
        throw 'Embedded Python checksum mismatch'
    }
    Expand-Archive -LiteralPath $zip -DestinationPath $python
    & $isccExe "/DPayload=$payload" "/DOutputFolder=$outputDir" "/DAppVersion=$version" (Join-Path $repo 'app\windows\setup.iss')
    if ($LASTEXITCODE -ne 0) { throw 'Setup compilation failed' }
    Get-Item -LiteralPath (Join-Path $outputDir 'CrossPet-Windows-Setup.exe')
} finally {
    if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
}
