$ErrorActionPreference = 'Stop'

$source = $env:EDUCATION_PREVIEW_SOURCE
$destination = $env:EDUCATION_PREVIEW_DESTINATION
$kind = $env:EDUCATION_PREVIEW_KIND
$word = $kind -eq 'word'
$processName = if ($word) { 'WINWORD' } else { 'POWERPNT' }
$wasRunning = [bool](Get-Process -Name $processName -ErrorAction SilentlyContinue | Select-Object -First 1)
$office = $null
$document = $null
$collection = $null
$options = $null
$previousSecurity = $null
$previousAlerts = $null
$previousLinks = $null

try {
    $progId = if ($word) { 'Word.Application' } else { 'PowerPoint.Application' }
    $office = New-Object -ComObject $progId
    $previousSecurity = $office.AutomationSecurity
    $office.AutomationSecurity = 3 # msoAutomationSecurityForceDisable

    if (-not $wasRunning) {
        $previousAlerts = $office.DisplayAlerts
        $office.DisplayAlerts = if ($word) { 0 } else { 1 }
    }

    if ($word) {
        $options = $office.Options
        $previousLinks = $options.UpdateLinksAtOpen
        $options.UpdateLinksAtOpen = $false
        $collection = $office.Documents
        $document = $collection.Open($source, $false, $true, $false)
        $document.ExportAsFixedFormat($destination, 17, $false) # wdExportFormatPDF
    } else {
        $collection = $office.Presentations
        $document = $collection.Open($source, -1, 0, 0) # ReadOnly, Untitled, WithWindow
        $document.SaveCopyAs($destination, 32) # ppSaveAsPDF
    }
} finally {
    if ($null -ne $document) {
        try { if ($word) { $document.Close(0) } else { $document.Close() } } catch { }
        [void][Runtime.InteropServices.Marshal]::ReleaseComObject($document)
    }
    if ($null -ne $options) {
        try { if ($null -ne $previousLinks) { $options.UpdateLinksAtOpen = $previousLinks } } catch { }
        [void][Runtime.InteropServices.Marshal]::ReleaseComObject($options)
    }
    if ($null -ne $office) {
        try {
            if ($null -ne $previousSecurity) { $office.AutomationSecurity = $previousSecurity }
            if ($null -ne $previousAlerts) { $office.DisplayAlerts = $previousAlerts }
            if (-not $wasRunning -and $null -ne $collection -and $collection.Count -eq 0) { $office.Quit() }
        } catch { }
        if ($null -ne $collection) { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($collection) }
        [void][Runtime.InteropServices.Marshal]::ReleaseComObject($office)
    }
}
