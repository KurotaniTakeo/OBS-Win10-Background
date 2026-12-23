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
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.IInputStream, Windows.Storage.Streams, ContentType=WindowsRuntime]

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq "AsTask" -and
    $_.IsGenericMethodDefinition -and
    $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq "IAsyncOperation``1"
})[0]
$asStreamForReadMethod = [System.IO.WindowsRuntimeStreamExtensions].GetMethod(
    "AsStreamForRead",
    [type[]]@([Windows.Storage.Streams.IInputStream])
)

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

function Get-WinRtProperty {
    param(
        $Target,
        [Type]$InterfaceType,
        [string]$PropertyName
    )
    $property = $InterfaceType.GetProperty($PropertyName)
    if ($null -eq $property) {
        throw "WinRT property not found: $($InterfaceType.Name).$PropertyName"
    }
    return $property.GetValue($Target)
}

function Invoke-WinRtMethod {
    param(
        $Target,
        [Type]$InterfaceType,
        [string]$MethodName,
        [object[]]$Arguments = @()
    )
    $method = $InterfaceType.GetMethod($MethodName)
    if ($null -eq $method) {
        throw "WinRT method not found: $($InterfaceType.Name).$MethodName"
    }
    return $method.Invoke($Target, $Arguments)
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

    $stream = $null
    $netStream = $null
    $memory = $null
    try {
        $stream = Await-Operation ($Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
        if ($null -eq $stream) {
            throw "thumbnail stream is unavailable"
        }

        # PowerShell 5.1 exposes WinRT interface results as System.__ComObject,
        # so members must be accessed through the interface metadata.
        $size = [int64](Get-WinRtProperty $stream ([Windows.Storage.Streams.IRandomAccessStream]) "Size")
        if ($size -le 0 -or $size -gt 8388608) {
            throw "unexpected thumbnail size: $size"
        }

        $inputStream = Invoke-WinRtMethod $stream ([Windows.Storage.Streams.IRandomAccessStream]) "GetInputStreamAt" @([uint64]0)
        if ($null -eq $inputStream) {
            throw "thumbnail input stream is unavailable"
        }
        if ($null -eq $asStreamForReadMethod) {
            throw "AsStreamForRead(IInputStream) method not found"
        }

        $netStream = $asStreamForReadMethod.Invoke($null, @($inputStream))
        if ($null -eq $netStream) {
            throw "failed to open thumbnail stream"
        }

        $memory = New-Object System.IO.MemoryStream
        $netStream.CopyTo($memory)
        if ($memory.Length -gt 8388608) {
            throw "thumbnail exceeds size limit"
        }
        $bytes = $memory.ToArray()
        if ($bytes.Length -le 0) {
            throw "thumbnail is empty"
        }

        $mime = ""
        try {
            $contentType = [string](Get-WinRtProperty $stream ([Windows.Storage.Streams.IRandomAccessStreamWithContentType]) "ContentType")
            if ($contentType -match "^image/") {
                $mime = $contentType.ToLowerInvariant()
            }
        } catch {
            # Let the Node side sniff the MIME type from the image bytes.
            $mime = ""
        }

        $sha1 = [System.Security.Cryptography.SHA1]::Create()
        try {
            $hash = $sha1.ComputeHash($bytes)
        } finally {
            $sha1.Dispose()
        }
        $hashId = ([BitConverter]::ToString($hash) -replace "-", "").ToLowerInvariant()

        return @{
            id = $hashId
            mime = $mime
            bytes = $bytes
        }
    } finally {
        if ($null -ne $memory) {
            try { $memory.Dispose() } catch { }
        }
        if ($null -ne $netStream) {
            try { $netStream.Dispose() } catch { }
        }
        if ($null -ne $stream) {
            try {
                $closeMethod = [Windows.Storage.Streams.IRandomAccessStream].GetMethod("Close")
                if ($null -ne $closeMethod) {
                    $closeMethod.Invoke($stream, @()) | Out-Null
                }
            } catch { }
        }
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
$lastTrackKey = $null
$lastArtworkId = $null
$lastArtworkMime = ""
$lastArtworkErrorMessage = $null
$lastArtworkReadAt = $null
$trackChangedAt = $null
$lastError = $null
$loopCount = 0
$artworkSettleWindowMs = 6000
$artworkSettleIntervalMs = 700
$artworkSteadyIntervalMs = 2800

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

        $trackKey = $appId + [char]1 + $title + [char]1 + $artist + [char]1 + $album
        $now = Get-Date
        if ($trackKey -ne $lastTrackKey) {
            $lastTrackKey = $trackKey
            $lastArtworkId = $null
            $lastArtworkMime = ""
            $lastArtworkErrorMessage = $null
            $lastArtworkReadAt = $null
            $trackChangedAt = $now
        }

        $artworkId = $lastArtworkId
        $artworkMime = $lastArtworkMime
        $artworkData = $null
        if ($null -ne $thumbnail) {
            # Re-read the thumbnail after the first success so late or stale
            # artwork settles while the same track is playing. Encode base64
            # only when the content hash actually changes.
            $readIntervalMs = 0
            if (-not [string]::IsNullOrEmpty($lastArtworkId)) {
                $trackAgeMs = ($now - $trackChangedAt).TotalMilliseconds
                if ($trackAgeMs -lt $artworkSettleWindowMs) {
                    $readIntervalMs = $artworkSettleIntervalMs
                } else {
                    $readIntervalMs = $artworkSteadyIntervalMs
                }
            }
            $shouldRead = ($null -eq $lastArtworkReadAt) -or
                (($now - $lastArtworkReadAt).TotalMilliseconds -ge $readIntervalMs)
            if ($shouldRead) {
                $lastArtworkReadAt = $now
                try {
                    $art = Read-Thumbnail $thumbnail
                    if ($null -ne $art) {
                        $currentArtworkId = [string]$art.id
                        $currentArtworkMime = [string]$art.mime
                        if ($currentArtworkId -ne $lastArtworkId) {
                            $artworkData = [Convert]::ToBase64String([byte[]]$art.bytes)
                            $lastArtworkId = $currentArtworkId
                        }
                        $lastArtworkMime = $currentArtworkMime
                        $lastArtworkErrorMessage = $null
                    }
                } catch {
                    $artworkError = [string]$_.Exception.Message
                    if ($artworkError -ne $lastArtworkErrorMessage) {
                        Write-JsonLine @{ type = "diagnostic"; message = "artwork: " + $artworkError }
                        $lastArtworkErrorMessage = $artworkError
                    }
                }
                $artworkId = $lastArtworkId
                $artworkMime = $lastArtworkMime
            }
        } else {
            # Keep the last valid artwork on transient nulls during the same
            # track, but retry immediately once a thumbnail reappears.
            $lastArtworkReadAt = $null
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
