; quicknotes:// links (account confirmation and password reset) must open the
; installed application. electron-builder's `protocols` option only applies to
; macOS and Linux, so the Windows installer registers the scheme itself and the
; uninstaller removes it again. Per-user installation: HKCU only.

!macro customInstall
  WriteRegStr HKCU "Software\Classes\quicknotes" "" "URL:QuickNotes link"
  WriteRegStr HKCU "Software\Classes\quicknotes" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\quicknotes\DefaultIcon" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME},0"
  WriteRegStr HKCU "Software\Classes\quicknotes\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
!macroend

!macro customUnInstall
  ; An update reinstalls over the old version; only a real uninstall removes
  ; the scheme.
  ${ifNot} ${isUpdated}
    DeleteRegKey HKCU "Software\Classes\quicknotes"
  ${endIf}
!macroend

; "Restart to update" closes QuickNotes, and copying the new version takes a
; while. The updater asks for a silent installation, which would leave nothing
; on the screen, so the installer shows its progress window instead. It decides
; this itself because the updater that starts it belongs to the old version.
; An update that installs after quitting stays silent.
!macro customInit
  ${if} ${isUpdated}
  ${andIf} ${isForceRun}
    SetSilent normal
  ${endIf}
!macroend

!include "getProcessInfo.nsh"
Var pid

; The default check starts PowerShell up to eight times per update to look for
; running processes, seconds each on a busy computer. Windows does not open a
; running program for writing, which answers the question at once. Only when
; QuickNotes stays open does the default check follow, which asks and closes it.
!macro customCheckAppRunning
  !ifndef BUILD_UNINSTALLER
    ${if} ${isUpdated}
    ${andIfNot} ${Silent}
      StrCpy $1 ""
      ${if} $LANGUAGE == 1033
        StrCpy $1 "Updating. QuickNotes reopens by itself."
      ${elseIf} $LANGUAGE == 1031
        StrCpy $1 "Update läuft. QuickNotes öffnet sich danach von selbst."
      ${endIf}
      ${if} $1 != ""
        FindWindow $0 "#32770" "" $HWNDPARENT
        FindWindow $0 "#32770" "" $HWNDPARENT $0
        GetDlgItem $0 $0 1000
        SendMessage $0 ${WM_SETTEXT} 0 "STR:$1"
      ${endIf}
    ${endIf}
  !endif

  StrCpy $R1 0
  ${do}
    StrCpy $R0 0
    ${if} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      ClearErrors
      FileOpen $0 "$INSTDIR\${APP_EXECUTABLE_FILENAME}" a
      ${if} ${Errors}
        StrCpy $R0 1
      ${else}
        FileClose $0
      ${endIf}
      ClearErrors
    ${endIf}
    ${if} $R0 == 0
    ${orIfNot} ${isUpdated}
    ${orIf} $R1 >= 50
      ${exitDo}
    ${endIf}
    ; After "Restart to update" QuickNotes may still be closing.
    Sleep 200
    IntOp $R1 $R1 + 1
  ${loop}

  ${if} $R0 != 0
    !insertmacro IS_POWERSHELL_AVAILABLE
    !insertmacro _CHECK_APP_RUNNING
  ${endIf}
!macroend
