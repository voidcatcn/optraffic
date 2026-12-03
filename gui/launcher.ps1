param([switch]$SmokeTest)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class DpiHelper {
    [DllImport("user32.dll")]
    public static extern bool SetProcessDPIAware();
}
"@
[void][DpiHelper]::SetProcessDPIAware()
[System.Windows.Forms.Application]::EnableVisualStyles()
[System.Windows.Forms.Application]::SetCompatibleTextRenderingDefault($false)

$root = Split-Path -Parent $PSScriptRoot
$cliPath = Join-Path $root 'src\cli.js'
$readmePath = Join-Path $root 'README.md'
$nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
if ($null -eq $nodeCommand) {
    [System.Windows.Forms.MessageBox]::Show('没有找到 node.exe，请先安装 Node.js 22+。', 'optraffic', 'OK', 'Error') | Out-Null
    exit 1
}

function Get-Color([string]$hex) {
    return [System.Drawing.ColorTranslator]::FromHtml($hex)
}

$bg = Get-Color '#0B0F14'
$surface = Get-Color '#151B23'
$surface2 = Get-Color '#1D2631'
$surface3 = Get-Color '#252F3C'
$line = Get-Color '#2D3947'
$text = Get-Color '#EAF1F8'
$muted = Get-Color '#8FA2B5'
$accent = Get-Color '#9BE36D'
$accentDark = Get-Color '#15220E'
$warning = Get-Color '#FFC857'
$danger = Get-Color '#FF7070'
$ok = Get-Color '#65D69A'

$fontUi = New-Object System.Drawing.Font('Segoe UI', 9)
$fontSmall = New-Object System.Drawing.Font('Segoe UI', 8.5)
$fontTitle = New-Object System.Drawing.Font('Segoe UI Semibold', 25, [System.Drawing.FontStyle]::Bold)
$fontCard = New-Object System.Drawing.Font('Segoe UI Semibold', 12, [System.Drawing.FontStyle]::Bold)
$fontButton = New-Object System.Drawing.Font('Segoe UI Semibold', 9.5, [System.Drawing.FontStyle]::Bold)
$fontMono = New-Object System.Drawing.Font('Consolas', 9)

$form = New-Object System.Windows.Forms.Form
$form.Text = 'optraffic'
$form.AutoScaleMode = [System.Windows.Forms.AutoScaleMode]::None
$form.ClientSize = New-Object System.Drawing.Size(1000, 740)
$form.StartPosition = 'CenterScreen'
$form.BackColor = $bg
$form.ForeColor = $text
$form.Font = $fontUi
$form.FormBorderStyle = 'FixedSingle'
$form.MaximizeBox = $false
$form.MinimizeBox = $true

$header = New-Object System.Windows.Forms.Panel
$header.Location = New-Object System.Drawing.Point(0, 0)
$header.Size = New-Object System.Drawing.Size(1000, 112)
$header.BackColor = $bg
$form.Controls.Add($header)

$accentBar = New-Object System.Windows.Forms.Panel
$accentBar.Location = New-Object System.Drawing.Point(24, 25)
$accentBar.Size = New-Object System.Drawing.Size(6, 58)
$accentBar.BackColor = $accent
$header.Controls.Add($accentBar)

$title = New-Object System.Windows.Forms.Label
$title.Text = 'OPTRAFFIC'
$title.Font = $fontTitle
$title.ForeColor = $text
$title.AutoSize = $true
$title.Location = New-Object System.Drawing.Point(44, 14)
$header.Controls.Add($title)

$subtitle = New-Object System.Windows.Forms.Label
$subtitle.Text = 'Trafficity 运行时性能启动器'
$subtitle.Font = New-Object System.Drawing.Font('Segoe UI', 9.5)
$subtitle.ForeColor = $muted
$subtitle.AutoSize = $true
$subtitle.Location = New-Object System.Drawing.Point(47, 58)
$header.Controls.Add($subtitle)

$statusPill = New-Object System.Windows.Forms.Panel
$statusPill.Location = New-Object System.Drawing.Point(741, 35)
$statusPill.Size = New-Object System.Drawing.Size(225, 38)
$statusPill.BackColor = $surface2
$header.Controls.Add($statusPill)

$statusDot = New-Object System.Windows.Forms.Panel
$statusDot.Location = New-Object System.Drawing.Point(15, 14)
$statusDot.Size = New-Object System.Drawing.Size(10, 10)
$statusDot.BackColor = $muted
$statusPill.Controls.Add($statusDot)

$statusLabel = New-Object System.Windows.Forms.Label
$statusLabel.Text = '就绪'
$statusLabel.Font = New-Object System.Drawing.Font('Segoe UI Semibold', 9)
$statusLabel.ForeColor = $text
$statusLabel.AutoSize = $false
$statusLabel.TextAlign = 'MiddleLeft'
$statusLabel.Location = New-Object System.Drawing.Point(34, 3)
$statusLabel.Size = New-Object System.Drawing.Size(180, 32)
$statusPill.Controls.Add($statusLabel)

$leftCard = New-Object System.Windows.Forms.Panel
$leftCard.Location = New-Object System.Drawing.Point(24, 132)
$leftCard.Size = New-Object System.Drawing.Size(590, 558)
$leftCard.BackColor = $surface
$form.Controls.Add($leftCard)

$rightCard = New-Object System.Windows.Forms.Panel
$rightCard.Location = New-Object System.Drawing.Point(630, 132)
$rightCard.Size = New-Object System.Drawing.Size(346, 558)
$rightCard.BackColor = $surface
$form.Controls.Add($rightCard)

$leftTitle = New-Object System.Windows.Forms.Label
$leftTitle.Text = '启动配置'
$leftTitle.Font = $fontCard
$leftTitle.ForeColor = $text
$leftTitle.AutoSize = $true
$leftTitle.Location = New-Object System.Drawing.Point(22, 18)
$leftCard.Controls.Add($leftTitle)

$rightTitle = New-Object System.Windows.Forms.Label
$rightTitle.Text = '运行控制'
$rightTitle.Font = $fontCard
$rightTitle.ForeColor = $text
$rightTitle.AutoSize = $true
$rightTitle.Location = New-Object System.Drawing.Point(22, 18)
$rightCard.Controls.Add($rightTitle)

function New-FieldLabel([string]$caption, [int]$x, [int]$y) {
    $label = New-Object System.Windows.Forms.Label
    $label.Text = $caption
    $label.ForeColor = $muted
    $label.Font = $fontSmall
    $label.AutoSize = $true
    $label.Location = New-Object System.Drawing.Point($x, $y)
    return $label
}

function New-DarkTextBox([int]$x, [int]$y, [int]$width) {
    $box = New-Object System.Windows.Forms.TextBox
    $box.Location = New-Object System.Drawing.Point($x, $y)
    $box.Size = New-Object System.Drawing.Size($width, 29)
    $box.BackColor = $surface2
    $box.ForeColor = $text
    $box.BorderStyle = 'FixedSingle'
    $box.Font = $fontUi
    return $box
}

function New-Button([string]$caption, [string]$kind, [int]$width, [int]$height) {
    $button = New-Object System.Windows.Forms.Button
    $button.Text = $caption
    $button.Size = New-Object System.Drawing.Size($width, $height)
    $button.FlatStyle = 'Flat'
    $button.FlatAppearance.BorderSize = 1
    $button.Font = $fontButton
    $button.Cursor = [System.Windows.Forms.Cursors]::Hand
    if ($kind -eq 'primary') {
        $button.BackColor = $accent
        $button.ForeColor = $accentDark
        $button.FlatAppearance.BorderColor = $accent
        $button.FlatAppearance.MouseOverBackColor = (Get-Color '#B3F18B')
        $button.FlatAppearance.MouseDownBackColor = (Get-Color '#86CB5D')
    } else {
        $button.BackColor = $surface2
        $button.ForeColor = $text
        $button.FlatAppearance.BorderColor = $line
        $button.FlatAppearance.MouseOverBackColor = $surface3
        $button.FlatAppearance.MouseDownBackColor = (Get-Color '#121820')
    }
    return $button
}

function New-DarkCheckBox([string]$caption, [int]$x, [int]$y) {
    $box = New-Object System.Windows.Forms.CheckBox
    $box.Text = $caption
    $box.Location = New-Object System.Drawing.Point($x, $y)
    $box.AutoSize = $true
    $box.ForeColor = $text
    $box.Font = $fontUi
    $box.Cursor = [System.Windows.Forms.Cursors]::Hand
    return $box
}

$leftCard.Controls.Add((New-FieldLabel '游戏可执行文件' 22 55))
$script:pathBox = New-DarkTextBox 22 76 424
if ($env:TRAFFICITY_EXE -and (Test-Path -LiteralPath $env:TRAFFICITY_EXE)) {
    $script:pathBox.Text = $env:TRAFFICITY_EXE
} elseif (Test-Path -LiteralPath 'D:\Games\Trafficity\Trafficity.exe') {
    $script:pathBox.Text = 'D:\Games\Trafficity\Trafficity.exe'
} else {
    $script:pathBox.Text = ''
}
$leftCard.Controls.Add($script:pathBox)

$browseButton = New-Button '浏览' 'secondary' 106 31
$browseButton.Location = New-Object System.Drawing.Point(456, 74)
$leftCard.Controls.Add($browseButton)

$leftCard.Controls.Add((New-FieldLabel '调试端口' 22 119))
$portBox = New-Object System.Windows.Forms.NumericUpDown
$portBox.Location = New-Object System.Drawing.Point(22, 140)
$portBox.Size = New-Object System.Drawing.Size(116, 28)
$portBox.Minimum = 1024
$portBox.Maximum = 65535
$portBox.Value = 9223
$portBox.BackColor = $surface2
$portBox.ForeColor = $text
$portBox.BorderStyle = 'FixedSingle'
$leftCard.Controls.Add($portBox)

$leftCard.Controls.Add((New-FieldLabel '预设' 165 119))
$presetBox = New-Object System.Windows.Forms.ComboBox
$presetBox.Location = New-Object System.Drawing.Point(165, 140)
$presetBox.Size = New-Object System.Drawing.Size(160, 28)
$presetBox.DropDownStyle = 'DropDownList'
$presetBox.BackColor = $surface2
$presetBox.ForeColor = $text
$presetBox.FlatStyle = 'Flat'
[void]$presetBox.Items.AddRange(@('balanced', 'performance', 'extreme', 'quality'))
$presetBox.SelectedIndex = 0
$leftCard.Controls.Add($presetBox)

$script:presetHint = New-Object System.Windows.Forms.Label
$script:presetHint.Text = '日常模式'
$script:presetHint.ForeColor = $muted
$script:presetHint.Font = $fontSmall
$script:presetHint.AutoSize = $false
$script:presetHint.Location = New-Object System.Drawing.Point(342, 143)
$script:presetHint.Size = New-Object System.Drawing.Size(220, 28)
$leftCard.Controls.Add($script:presetHint)

$leftCard.Controls.Add((New-FieldLabel '性能策略' 22 190))
$script:adaptiveBox = New-DarkCheckBox '自适应交通抽帧' 22 214
$script:freezeBox = New-DarkCheckBox '后台冻结' 210 214
$script:autoSpeedBox = New-DarkCheckBox '低帧自动 1×' 22 244
$script:lowDetailBox = New-DarkCheckBox '低细节渲染' 210 244
$script:hideCarsBox = New-DarkCheckBox '隐藏车辆' 22 274
$script:lowResBox = New-DarkCheckBox '低分辨率' 210 274
$leftCard.Controls.AddRange(@($script:adaptiveBox, $script:freezeBox, $script:autoSpeedBox, $script:lowDetailBox, $script:hideCarsBox, $script:lowResBox))

$leftCard.Controls.Add((New-FieldLabel '帧率与步长' 22 320))
$fpsLabel = New-FieldLabel 'FPS' 22 344
$pausedLabel = New-FieldLabel '暂停 FPS' 154 344
$hiddenLabel = New-FieldLabel '后台 FPS' 286 344
$strideLabel = New-FieldLabel 'worker 步长' 418 344
$leftCard.Controls.AddRange(@($fpsLabel, $pausedLabel, $hiddenLabel, $strideLabel))

function New-NumberBox([int]$x, [int]$y, [decimal]$value, [decimal]$min, [decimal]$max) {
    $box = New-Object System.Windows.Forms.NumericUpDown
    $box.Location = New-Object System.Drawing.Point($x, $y)
    $box.Size = New-Object System.Drawing.Size(104, 28)
    $box.Minimum = $min
    $box.Maximum = $max
    $box.Value = $value
    $box.BackColor = $surface2
    $box.ForeColor = $text
    $box.BorderStyle = 'FixedSingle'
    return $box
}

$script:fpsBox = New-NumberBox 22 366 60 24 240
$script:pausedFpsBox = New-NumberBox 154 366 15 1 120
$script:hiddenFpsBox = New-NumberBox 286 366 5 1 30
$script:strideBox = New-NumberBox 418 366 1 1 8
$leftCard.Controls.AddRange(@($script:fpsBox, $script:pausedFpsBox, $script:hiddenFpsBox, $script:strideBox))

$safety = New-Object System.Windows.Forms.Label
$safety.Text = '安全边界：启动器只会在游戏未运行时启动游戏；不会关闭、重启或覆盖正在运行的存档。'
$safety.ForeColor = $warning
$safety.Font = $fontSmall
$safety.AutoSize = $false
$safety.Location = New-Object System.Drawing.Point(22, 421)
$safety.Size = New-Object System.Drawing.Size(540, 62)
$leftCard.Controls.Add($safety)

$modeNote = New-Object System.Windows.Forms.Label
$modeNote.Text = '加载期禁用抽帧；性能预设默认不碰阴影、LOD 和分辨率。'
$modeNote.ForeColor = $muted
$modeNote.Font = $fontSmall
$modeNote.AutoSize = $false
$modeNote.Location = New-Object System.Drawing.Point(22, 492)
$modeNote.Size = New-Object System.Drawing.Size(540, 42)
$leftCard.Controls.Add($modeNote)

$startButton = New-Button '启动并注入' 'primary' 300 46
$startButton.Location = New-Object System.Drawing.Point(22, 57)
$rightCard.Controls.Add($startButton)

$refreshButton = New-Button '刷新状态' 'secondary' 142 36
$refreshButton.Location = New-Object System.Drawing.Point(22, 121)
$rightCard.Controls.Add($refreshButton)

$disableButton = New-Button '仅禁用注入' 'secondary' 142 36
$disableButton.Location = New-Object System.Drawing.Point(180, 121)
$rightCard.Controls.Add($disableButton)

$restoreButton = New-Button '完整恢复' 'secondary' 142 36
$restoreButton.Location = New-Object System.Drawing.Point(22, 165)
$rightCard.Controls.Add($restoreButton)

$readmeButton = New-Button '打开说明' 'secondary' 142 36
$readmeButton.Location = New-Object System.Drawing.Point(180, 165)
$rightCard.Controls.Add($readmeButton)

$logLabel = New-Object System.Windows.Forms.Label
$logLabel.Text = '运行日志'
$logLabel.ForeColor = $muted
$logLabel.Font = $fontSmall
$logLabel.AutoSize = $true
$logLabel.Location = New-Object System.Drawing.Point(22, 220)
$rightCard.Controls.Add($logLabel)

$script:logBox = New-Object System.Windows.Forms.RichTextBox
$script:logBox.Location = New-Object System.Drawing.Point(22, 242)
$script:logBox.Size = New-Object System.Drawing.Size(302, 286)
$script:logBox.BackColor = Get-Color '#0A0D11'
$script:logBox.ForeColor = Get-Color '#C9D6E2'
$script:logBox.BorderStyle = 'None'
$script:logBox.Font = $fontMono
$script:logBox.ReadOnly = $true
$script:logBox.DetectUrls = $false
$rightCard.Controls.Add($script:logBox)

$footer = New-Object System.Windows.Forms.Label
$footer.Text = 'optraffic 0.3.1  ·  CDP runtime injection  ·  no app.asar modification'
$footer.ForeColor = $muted
$footer.Font = $fontSmall
$footer.AutoSize = $false
$footer.TextAlign = 'MiddleLeft'
$footer.Location = New-Object System.Drawing.Point(24, 704)
$footer.Size = New-Object System.Drawing.Size(950, 24)
$form.Controls.Add($footer)

function Set-Status([string]$message, [string]$tone) {
    $script:statusLabel.Text = $message
    switch ($tone) {
        'ok' { $script:statusDot.BackColor = $ok }
        'warn' { $script:statusDot.BackColor = $warning }
        'error' { $script:statusDot.BackColor = $danger }
        default { $script:statusDot.BackColor = $muted }
    }
}

function Append-Log([string]$message) {
    if ([string]::IsNullOrWhiteSpace($message)) { return }
    $stamp = Get-Date -Format 'HH:mm:ss'
    $script:logBox.AppendText("[$stamp] $message`r`n")
    $script:logBox.SelectionStart = $script:logBox.TextLength
    $script:logBox.ScrollToCaret()
    [System.Windows.Forms.Application]::DoEvents()
}

function Quote-Argument([string]$value) {
    return '"' + $value.Replace('"', '\"') + '"'
}

function Invoke-OptrafficCli([string[]]$cliArgs) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $nodeCommand.Source
    $allArgs = @($cliPath) + $cliArgs
    $psi.Arguments = (($allArgs | ForEach-Object { Quote-Argument ([string]$_) }) -join ' ')
    $psi.WorkingDirectory = $root
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8
    $psi.StandardErrorEncoding = [System.Text.Encoding]::UTF8
    $process = New-Object System.Diagnostics.Process
    $process.StartInfo = $psi
    [void]$process.Start()
    $stdout = $process.StandardOutput.ReadToEnd()
    $stderr = $process.StandardError.ReadToEnd()
    $process.WaitForExit()
    return [pscustomobject]@{
        ExitCode = $process.ExitCode
        Output = $stdout.Trim()
        Error = $stderr.Trim()
    }
}

function Apply-PresetDefaults([string]$preset) {
    if ($preset -eq 'extreme') {
        $script:fpsBox.Value = 30
        $script:pausedFpsBox.Value = 12
        $script:hiddenFpsBox.Value = 5
        $script:strideBox.Value = 3
        $script:adaptiveBox.Checked = $true
        $script:freezeBox.Checked = $true
        $script:autoSpeedBox.Checked = $true
        $script:lowDetailBox.Checked = $false
        $script:hideCarsBox.Checked = $false
        $script:lowResBox.Checked = $false
        $script:presetHint.Text = '极限性能'
    } elseif ($preset -eq 'performance') {
        $script:fpsBox.Value = 45
        $script:pausedFpsBox.Value = 15
        $script:hiddenFpsBox.Value = 5
        $script:strideBox.Value = 2
        $script:adaptiveBox.Checked = $true
        $script:freezeBox.Checked = $true
        $script:autoSpeedBox.Checked = $true
        $script:lowDetailBox.Checked = $false
        $script:hideCarsBox.Checked = $false
        $script:lowResBox.Checked = $false
        $script:presetHint.Text = '性能优先'
    } elseif ($preset -eq 'quality') {
        $script:fpsBox.Value = 120
        $script:pausedFpsBox.Value = 15
        $script:hiddenFpsBox.Value = 5
        $script:strideBox.Value = 1
        $script:adaptiveBox.Checked = $false
        $script:freezeBox.Checked = $true
        $script:autoSpeedBox.Checked = $false
        $script:lowDetailBox.Checked = $false
        $script:hideCarsBox.Checked = $false
        $script:lowResBox.Checked = $false
        $script:presetHint.Text = '画质优先'
    } else {
        $script:fpsBox.Value = 60
        $script:pausedFpsBox.Value = 15
        $script:hiddenFpsBox.Value = 5
        $script:strideBox.Value = 1
        $script:adaptiveBox.Checked = $true
        $script:freezeBox.Checked = $true
        $script:autoSpeedBox.Checked = $false
        $script:lowDetailBox.Checked = $false
        $script:hideCarsBox.Checked = $false
        $script:lowResBox.Checked = $false
        $script:presetHint.Text = '日常模式'
    }
}

$browseButton.Add_Click({
    $dialog = New-Object System.Windows.Forms.OpenFileDialog
    $dialog.Title = '选择 Trafficity.exe'
    $dialog.Filter = 'Trafficity.exe|Trafficity.exe|可执行文件|*.exe'
    if ($dialog.ShowDialog() -eq 'OK') {
        $script:pathBox.Text = $dialog.FileName
    }
})

$presetBox.Add_SelectedIndexChanged({
    Apply-PresetDefaults ([string]$presetBox.SelectedItem)
})

function Start-Optraffic {
    $exe = [string]$script:pathBox.Text
    if ([string]::IsNullOrWhiteSpace($exe) -or -not (Test-Path -LiteralPath $exe)) {
        Set-Status '路径无效' 'error'
        Append-Log 'Trafficity.exe 路径无效。'
        return
    }

    $cliArgs = @(
        'launch',
        '--exe', $exe,
        '--port', [string]$portBox.Value,
        '--preset', [string]$presetBox.SelectedItem,
        '--fps', [string]$script:fpsBox.Value,
        '--paused-fps', [string]$script:pausedFpsBox.Value,
        '--hidden-fps', [string]$script:hiddenFpsBox.Value,
        '--stride', [string]$script:strideBox.Value
    )
    if ($script:adaptiveBox.Checked) { $cliArgs += '--adaptive' } else { $cliArgs += '--no-adaptive' }
    if ($script:freezeBox.Checked) { $cliArgs += '--background-freeze' } else { $cliArgs += '--no-background-freeze' }
    if ($script:autoSpeedBox.Checked) { $cliArgs += '--auto-normal-speed' } else { $cliArgs += '--no-auto-normal-speed' }
    if ($script:lowDetailBox.Checked) { $cliArgs += '--low-detail' } else { $cliArgs += '--no-low-detail' }
    if ($script:hideCarsBox.Checked) { $cliArgs += '--hide-cars' } else { $cliArgs += '--no-hide-cars' }
    if ($script:lowResBox.Checked) { $cliArgs += '--low-res' } else { $cliArgs += '--no-low-res' }

    $form.Cursor = [System.Windows.Forms.Cursors]::WaitCursor
    $startButton.Enabled = $false
    Set-Status '正在启动…' 'warn'
    Append-Log '执行 launch：不会关闭当前游戏，检测到运行实例时会拒绝。'
    try {
        $result = Invoke-OptrafficCli $cliArgs
        if (-not [string]::IsNullOrWhiteSpace($result.Output)) { Append-Log $result.Output }
        if (-not [string]::IsNullOrWhiteSpace($result.Error)) { Append-Log ('错误：' + $result.Error) }
        if ($result.ExitCode -eq 0) {
            Set-Status '注入完成' 'ok'
        } else {
            Set-Status '启动失败' 'error'
        }
    } catch {
        Set-Status '启动异常' 'error'
        Append-Log ('异常：' + $_.Exception.Message)
    } finally {
        $startButton.Enabled = $true
        $form.Cursor = [System.Windows.Forms.Cursors]::Default
    }
}

function Refresh-OptrafficStatus {
    Set-Status '正在读取…' 'warn'
    try {
        $result = Invoke-OptrafficCli @('status', '--json', '--port', [string]$portBox.Value)
        if ($result.ExitCode -ne 0) {
            Set-Status '未连接' 'error'
            Append-Log ('状态：' + $result.Error)
            return
        }
        $data = $result.Output | ConvertFrom-Json
        $workers = 0
        if ($null -ne $data.workers) {
            foreach ($property in $data.workers.PSObject.Properties) { $workers += [int]$property.Value }
        }
        Set-Status ("FPS {0} · stride {1} · workers {2}" -f $data.fps, $data.carFrameStride, $workers) 'ok'
        Append-Log ("状态：FPS={0} frame={1}ms stride={2} workers={3} lowDetail={4}" -f $data.fps, $data.frameGapMs, $data.carFrameStride, $workers, $data.lowDetail)
    } catch {
        Set-Status '状态读取失败' 'error'
        Append-Log ('状态异常：' + $_.Exception.Message)
    }
}

$startButton.Add_Click({ Start-Optraffic })
$refreshButton.Add_Click({ Refresh-OptrafficStatus })
$disableButton.Add_Click({
    $result = Invoke-OptrafficCli @('disable', '--port', [string]$portBox.Value)
    if ($result.Output) { Append-Log $result.Output }
    if ($result.Error) { Append-Log $result.Error }
    if ($result.ExitCode -eq 0) { Set-Status '注入已禁用' 'warn' } else { Set-Status '禁用失败' 'error' }
})
$restoreButton.Add_Click({
    $result = Invoke-OptrafficCli @('restore', '--port', [string]$portBox.Value)
    if ($result.Output) { Append-Log $result.Output }
    if ($result.Error) { Append-Log $result.Error }
    if ($result.ExitCode -eq 0) { Set-Status '已恢复' 'ok' } else { Set-Status '恢复失败' 'error' }
})
$readmeButton.Add_Click({
    Start-Process -FilePath $readmePath
})

Apply-PresetDefaults 'balanced'
Append-Log '就绪。请先保存并退出 Trafficity，再点击“启动并注入”。'
Set-Status '就绪' 'neutral'

if ($SmokeTest) {
    $smokeCli = Invoke-OptrafficCli @('doctor')
    if ($smokeCli.ExitCode -ne 0) {
        [Console]::Error.WriteLine($smokeCli.Error)
        exit 1
    }

    $smokeTimer = New-Object System.Windows.Forms.Timer
    $smokeTimer.Interval = 700
    $smokeTimer.Add_Tick({
        $smokeTimer.Stop()
        $form.Close()
    })
    $smokeTimer.Start()
}

[void]$form.ShowDialog()
$form.Dispose()