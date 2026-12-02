$ErrorActionPreference = "Stop"

$repoRoot = Split-Path $PSScriptRoot -Parent
Set-Location $repoRoot

$names = New-Object 'System.Collections.Generic.HashSet[string]'

$files = @(
    Get-ChildItem "src" -Recurse -File |
    Where-Object {
        $_.Extension -in ".ts", ".tsx", ".js", ".mjs"
    }
)

$files += @(
    Get-ChildItem "." -File |
    Where-Object {
        $_.Name -match '^next\.config\.'
    }
)

foreach ($file in $files) {

    $content = [System.IO.File]::ReadAllText(
        $file.FullName
    )

    foreach ($pattern in @(
        'process\.env\.([A-Z][A-Z0-9_]*)',
        'process\.env\[\s*["'']([A-Z][A-Z0-9_]*)["'']\s*\]'
    )) {
        foreach ($match in [regex]::Matches($content, $pattern)) {
            [void]$names.Add($match.Groups[1].Value)
        }
    }
}

Write-Host "Environment variable names only."
Write-Host "No secret values are displayed."

$names | Sort-Object

Write-Host "`nDetected variables: $($names.Count)"
Write-Host "This inventory does not establish deployment readiness."