# Per-user only: force the current-user mode so the wizard never offers a per-machine install.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

# The setup file keeps a copy of itself for updates that only fetch what changed. This app does not
# use those, and the copy takes 230 MB on the system drive.
!macro customInstall
  Delete "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    RMDir /r "$LOCALAPPDATA\brandy-agents-updater"
    RMDir /r "$LOCALAPPDATA\BrandyAgents"
    DeleteRegKey HKCU "Software\Google\Chrome\NativeMessagingHosts\com.hibrandy.agents"
    DeleteRegKey HKCU "Software\Microsoft\Edge\NativeMessagingHosts\com.hibrandy.agents"
    DeleteRegKey HKCU "Software\Chromium\NativeMessagingHosts\com.hibrandy.agents"
  ${endIf}
!macroend

# An update shows its progress and then opens the app, without a last page to click away.
!macro customFinishPage
  Function StartApp
    ${if} ${isUpdated}
      StrCpy $1 "--updated"
    ${else}
      StrCpy $1 ""
    ${endif}
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
  FunctionEnd

  Function openAfterUpdate
    ${if} ${isUpdated}
      HideWindow
      Call StartApp
      Quit
    ${endif}
  FunctionEnd

  !define MUI_PAGE_CUSTOMFUNCTION_PRE openAfterUpdate
  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
  !insertmacro MUI_PAGE_FINISH
!macroend
