# Windows SMTC bridge for the Now Playing widget.
# Emits one JSON object per line to stdout. ASCII only for Windows PowerShell 5.1.
param(
    [int]$IntervalMs = 700,
    [int]$ParentPid = 0
)

$ErrorActionPreference = "Stop"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = $utf8NoBom

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime]
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType=WindowsRuntime]

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq "AsTask" -and
    $_.IsGenericMethodDefinition -and
    $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq "IAsyncOperation``1"
})[0]

function Await-Operation {
    param(
        $Operation,
        [Type]$ResultType
    )
    $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($Operation))
    $netTask.Wait(-1) | Out-Null
    return $netTask.Result
}

function Write-JsonLine {
    param($Payload)
    $json = $Payload | ConvertTo-Json -Compress -Depth 4
    [Console]::Out.WriteLine($json)
    [Console]::Out.Flush()
}

function Read-Thumbnail {
    param($Thumbnail)

    if ($null -eq $Thumbnail) { return $null }

    $stream = Await-Operation ($Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
    if ($null -eq $stream) { return $null }

    try {
        $size = [int64]$stream.Size
        if ($size -le 0 -or $size -gt 8388608) { return $null }
        $contentType = [string]$stream.ContentType

        # Convert the WinRT stream into a .NET stream and read the complete image.
        $netStream = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream)
        $memory = New-Object System.IO.MemoryStream
        try {
            $netStream.CopyTo($memory)
            $bytes = $memory.ToArray()
        } finally {
            $memory.Dispose()
            # WinRT stream wrapper is a COM object without a public Dispose method;
            # the underlying WinRT stream is disposed in the outer finally block.
        }

        if ($bytes.Length -le 0) { return $null }

        $sha1 = [System.Security.Cryptography.SHA1]::Create()
        try {
            $hash = $sha1.ComputeHash($bytes)
        } finally {
            $sha1.Dispose()
        }
        $hashId = ([BitConverter]::ToString($hash) -replace "-", "").ToLowerInvariant()
        $mime = $contentType
        if (-not $mime) { $mime = "image/jpeg" }

        return @{
            id = $hashId
            mime = $mime
            data = [Convert]::ToBase64String($bytes)
        }
    } catch {
        throw
    }
}

function Get-ActiveSession {
    param($Manager)

    $sessions = @()
    try {
        $sessions = @($Manager.GetSessions())
    } catch {
        $sessions = @()
    }

    $fallback = $null
    try {
        $fallback = $Manager.GetCurrentSession()
    } catch {
        $fallback = $null
    }

    foreach ($candidate in $sessions) {
        try {
            $status = $candidate.GetPlaybackInfo().PlaybackStatus.ToString()
            if ($status -eq "Playing") { return $candidate }
        } catch {
            # Session may have expired while enumerating.
        }
    }

    return $fallback
}

$manager = $null
$lastArtworkId = $null
$lastArtworkError = $null
$lastError = $null
$loopCount = 0

while ($true) {
    $loopCount += 1
    if ($ParentPid -gt 0 -and ($loopCount % 10) -eq 1) {
        if ($null -eq (Get-Process -Id $ParentPid -ErrorAction SilentlyContinue)) {
            break
        }
    }

    try {
        if ($null -eq $manager) {
            $manager = Await-Operation ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
        }

        $session = Get-ActiveSession $manager
        if ($null -eq $session) {
            Write-JsonLine @{ type = "state"; available = $false; reason = "no-session" }
            Start-Sleep -Milliseconds $IntervalMs
            continue
        }

        $playbackInfo = $session.GetPlaybackInfo()
        $status = [string]$playbackInfo.PlaybackStatus
        $appId = [string]$session.SourceAppUserModelId
        $media = Await-Operation ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])

        $title = ""
        $artist = ""
        $album = ""
        $thumbnail = $null
        if ($null -ne $media) {
            $title = [string]$media.Title
            $artist = [string]$media.Artist
            $album = [string]$media.AlbumTitle
            $thumbnail = $media.Thumbnail
        }

        $artworkId = $null
        $artworkMime = $null
        $artworkData = $null
        if ($null -ne $thumbnail) {
            try {
                $art = Read-Thumbnail $thumbnail
                if ($null -ne $art) {
                    $artworkId = [string]$art.id
                    $artworkMime = [string]$art.mime
                    if ($artworkId -ne $lastArtworkId) {
                        $artworkData = [string]$art.data
                        $lastArtworkId = $artworkId
                    }
                    $lastArtworkError = $null
                }
            } catch {
                $artworkError = [string]$_.Exception.Message
                if ($artworkError -ne $lastArtworkError) {
                    Write-JsonLine @{ type = "diagnostic"; message = "artwork: " + $artworkError }
                    $lastArtworkError = $artworkError
                }
            }
        } else {
            $lastArtworkId = $null
        }

        Write-JsonLine @{
            type = "state"
            available = $true
            appId = $appId
            title = $title
            artist = $artist
            album = $album
            playbackStatus = $status
            artworkId = $artworkId
            artworkMime = $artworkMime
            artworkData = $artworkData
        }
        $lastError = $null
    } catch {
        $message = [string]$_.Exception.Message
        if ($message -ne $lastError) {
            Write-JsonLine @{ type = "error"; message = $message }
            $lastError = $message
        }
        $manager = $null
    }

    Start-Sleep -Milliseconds $IntervalMs
}
