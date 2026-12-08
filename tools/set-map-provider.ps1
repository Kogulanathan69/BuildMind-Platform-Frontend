# Writes local map settings into the git-ignored public/config.local.json.
# The Google key is typed at a hidden prompt: it is never a command argument and is never printed.
# The Mapbox token already in the file is kept, so switching back is one command.
#
#   Google Maps:  powershell -ExecutionPolicy Bypass -File tools\set-map-provider.ps1 -Provider google
#   Mapbox:       powershell -ExecutionPolicy Bypass -File tools\set-map-provider.ps1 -Provider mapbox
param(
    [Parameter(Mandatory = $true)][ValidateSet('google', 'mapbox')][string]$Provider,
    [string]$ConfigPath = (Join-Path $PSScriptRoot '..\public\config.local.json')
)
$ErrorActionPreference = 'Stop'
$path = [IO.Path]::GetFullPath($ConfigPath)

if (Test-Path $path) { $config = [IO.File]::ReadAllText($path) | ConvertFrom-Json }
else { $config = New-Object psobject }
if (-not $config.PSObject.Properties['map']) {
    $config | Add-Member -NotePropertyName map -NotePropertyValue (New-Object psobject)
}
$map = $config.map

function Set-MapValue([string]$Name, [string]$Value) {
    $map | Add-Member -NotePropertyName $Name -NotePropertyValue $Value -Force
}

if ($Provider -eq 'google') {
    $hasKey = [bool]$map.PSObject.Properties['googleApiKey'] -and $map.googleApiKey
    $hint = if ($hasKey) { ' (press Enter to keep the saved one)' } else { '' }
    $secure = Read-Host "Paste the Google Maps API key$hint. Input is hidden" -AsSecureString
    $plain = (New-Object System.Net.NetworkCredential('', $secure)).Password.Trim()
    if ($plain) {
        if ($plain -notmatch '^AIza[0-9A-Za-z_\-]{30,}$') { throw 'That does not look like a Google browser key. Nothing was saved.' }
        Set-MapValue googleApiKey $plain
    }
    elseif (-not $hasKey) { throw 'No key entered. Nothing was saved.' }
    $plain = $null

    $hasId = [bool]$map.PSObject.Properties['googleMapId'] -and $map.googleMapId
    $hint = if ($hasId) { ' (press Enter to keep the saved one)' } else { '' }
    $mapId = (Read-Host "Google Map ID (JavaScript map)$hint").Trim()
    if ($mapId) {
        if ($mapId -notmatch '^[0-9A-Za-z_\-]{4,64}$') { throw 'That does not look like a Map ID. Nothing was saved.' }
        Set-MapValue googleMapId $mapId
    }
    elseif (-not $hasId) { throw 'No Map ID entered. Nothing was saved.' }
}

Set-MapValue provider $Provider
[IO.File]::WriteAllText($path, ($config | ConvertTo-Json -Depth 8), (New-Object Text.UTF8Encoding $false))
Write-Host "Saved. Map provider is now '$Provider'. Reload the BuildMind page."
