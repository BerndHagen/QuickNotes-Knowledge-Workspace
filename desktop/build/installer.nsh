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
