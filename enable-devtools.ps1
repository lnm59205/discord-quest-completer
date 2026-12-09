<#
.SYNOPSIS
    Tat hoan toan Discord, bat tinh nang DevTools (Ctrl+Shift+I) trong settings.json,
    va tu dong khoi dong lai Discord.
#>

$procNames = @("Discord", "DiscordPTB", "DiscordCanary", "DiscordSystemHelper")
$running = Get-Process -Name $procNames -ErrorAction SilentlyContinue
if ($running) {
    Write-Host "[*] Dang dong Discord de tranh ghi de settings.json..." -ForegroundColor Yellow
    $running | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
}

$variants = @("discord", "discordptb", "discordcanary")
$updated = 0

foreach ($variant in $variants) {
    $dir = Join-Path $env:APPDATA $variant
    $settingsPath = Join-Path $dir "settings.json"

    if (Test-Path $dir) {
        if (Test-Path $settingsPath) {
            Copy-Item $settingsPath "$settingsPath.bak" -Force
            try {
                $json = Get-Content $settingsPath -Raw -Encoding UTF8 | ConvertFrom-Json
            } catch {
                Write-Warning "Khong the doc $settingsPath (JSON loi). Bo qua."
                continue
            }
        } else {
            $json = [PSCustomObject]@{}
        }

        $key = "DANGEROUS_ENABLE_DEVTOOLS_ONLY_ENABLE_IF_YOU_KNOW_WHAT_YOURE_DOING"
        $json | Add-Member -NotePropertyName $key -NotePropertyValue $true -Force
        $jsonText = $json | ConvertTo-Json -Depth 10
        [System.IO.File]::WriteAllText($settingsPath, $jsonText, [System.Text.UTF8Encoding]::new($false))

        Write-Host "[OK] Da bat DevTools cho $variant tai: $settingsPath" -ForegroundColor Green
        $updated++
    }
}

if ($updated -eq 0) {
    Write-Warning "Khong tim thay thu muc cai dat Discord trong %APPDATA%."
} else {
    $updater = Join-Path $env:LOCALAPPDATA "Discord\Update.exe"
    if (Test-Path $updater) {
        Write-Host "[*] Dang mo lai Discord..." -ForegroundColor Cyan
        Start-Process -FilePath $updater -ArgumentList "--processStart", "Discord.exe"
    } else {
        Write-Host "`nHay mo lai Discord va bam Ctrl + Shift + I." -ForegroundColor Cyan
    }
}
