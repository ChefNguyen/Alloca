<#
.SYNOPSIS
  Render the Alloca PlantUML diagrams into the LaTeX report.

.DESCRIPTION
  Sources:  docs/diagrams/plantuml/*.puml
  Output:   docs/report/Images/diagrams/<name>.png   (@startuml diagrams rendered at 300 DPI PNG
                                                      so Windows TTF Times New Roman renders
                                                      all Vietnamese diacritics cleanly)
            docs/report/Images/diagrams/<name>.pdf   (@startdot Chen ERD diagrams rendered via
                                                      Graphviz dot -Tpdf as crisp vector PDF)

  Every .puml file is self-contained and can also be pasted directly into
  https://www.plantuml.com/plantuml to preview or export online.

.EXAMPLE
  powershell -File docs/tools/render_plantuml.ps1
  powershell -File docs/tools/render_plantuml.ps1 -Name erd,use-case,class-diagram
#>
param(
  [string[]] $Name = @(),
  [string] $Version = '1.2026.10',
  [int] $Dpi = 300
)

$ErrorActionPreference = 'Stop'
$root   = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$srcDir = Join-Path $root 'docs\diagrams\plantuml'
$outDir = Join-Path $root 'docs\report\Images\diagrams'
$binDir = Join-Path $PSScriptRoot '.plantuml'
$jar    = Join-Path $binDir 'plantuml.jar'

if (-not (Test-Path $jar)) {
  New-Item -ItemType Directory -Force $binDir | Out-Null
  Write-Host "Downloading PlantUML $Version ..."
  $url = "https://github.com/plantuml/plantuml/releases/download/v$Version/plantuml-$Version.jar"
  curl.exe -sL --fail -o $jar $url
  if ($LASTEXITCODE -ne 0) { throw "Cannot download $url" }
}

if (-not $env:GRAPHVIZ_DOT) {
  $dot = Get-Command dot -ErrorAction SilentlyContinue
  if ($dot) { $env:GRAPHVIZ_DOT = $dot.Source }
  else {
    $found = Get-ChildItem 'C:\Program Files\Graphviz*\bin\dot.exe', "$env:LOCALAPPDATA\Programs\Graphviz*\bin\dot.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $found) { throw 'Graphviz not found. Install it with: winget install Graphviz.Graphviz' }
    $env:GRAPHVIZ_DOT = $found.FullName
  }
}

New-Item -ItemType Directory -Force $outDir | Out-Null
$filterNames = @($Name | ForEach-Object { $_ -split ',' } | Where-Object { $_ })
$files = Get-ChildItem $srcDir -Filter *.puml | Where-Object { $filterNames.Count -eq 0 -or $filterNames -contains $_.BaseName }
if (-not $files) { throw "No matching .puml in $srcDir" }

$failed = @()
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

foreach ($f in $files) {
  $content = [IO.File]::ReadAllText($f.FullName, $utf8NoBom)
  $isDot   = $content -match '^\s*@startdot'

  if ($isDot) {
    Write-Host ("{0,-40} -> pdf (graphviz)" -f $f.Name)
    $dotBody = ($content -replace '^\s*@startdot[^\r\n]*\r?\n', '') -replace '\r?\n\s*@enddot\s*$', ''
    $tmpDot  = Join-Path ([IO.Path]::GetTempPath()) ($f.BaseName + '.dot')
    [IO.File]::WriteAllText($tmpDot, $dotBody, $utf8NoBom)
    $target  = Join-Path $outDir ($f.BaseName + '.pdf')
    $log     = & $env:GRAPHVIZ_DOT -Tpdf $tmpDot -o $target 2>&1
    Remove-Item $tmpDot -Force -ErrorAction SilentlyContinue
    if (($LASTEXITCODE -ne 0) -or -not (Test-Path $target)) {
      $failed += $f.Name
      $log | ForEach-Object { Write-Host "   $_" }
    }
  } else {
    Write-Host ("{0,-40} -> png ({1} dpi)" -f $f.Name, $Dpi)
    $log = & java '-Dfile.encoding=UTF-8' '-DPLANTUML_LIMIT_SIZE=20000' -jar $jar -charset UTF-8 -tpng "-Sdpi=$Dpi" -o $outDir $f.FullName 2>&1
    $target = Join-Path $outDir ($f.BaseName + '.png')
    $bad = ($LASTEXITCODE -ne 0) -or ($log -match 'Error') -or -not (Test-Path $target)
    if ($bad) {
      $failed += $f.Name
      $log | ForEach-Object { Write-Host "   $_" }
    }
  }
}

if ($failed) { throw ("Render failed for: " + ($failed -join ', ')) }
Write-Host "Done: $($files.Count) diagram(s) in $outDir"
