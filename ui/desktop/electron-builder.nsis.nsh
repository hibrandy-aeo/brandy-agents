# Per-user only: force the current-user mode so the wizard never offers a per-machine install.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

# Chrome runs a program of the app for the extension and starts it again within half a minute, also
# while the app is closed. It would block its own file halfway through, and the check for running
# programs overlooks it, because Windows PowerShell counts a single process as none.
# The app writes the keys again at every start. An open "brandy" in a terminal is in the way as well.
!macro letGoOfChrome
  DeleteRegKey HKCU "Software\Google\Chrome\NativeMessagingHosts\com.hibrandy.agents"
  DeleteRegKey HKCU "Software\Microsoft\Edge\NativeMessagingHosts\com.hibrandy.agents"
  DeleteRegKey HKCU "Software\Chromium\NativeMessagingHosts\com.hibrandy.agents"
  nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -C "Get-CimInstance -ClassName Win32_Process | ? {$$_.Name -eq 'brandy-tools.exe' -and ($$_.CommandLine -like '*chrome-extension:*' -or $$_.CommandLine -like '*brandy-tools.exe? cli*')} | % { Stop-Process -Id $$_.ProcessId -Force }"`
  Pop $0
!macroend

!macro customInit
  !insertmacro letGoOfChrome
!macroend

!macro customUnInit
  !insertmacro letGoOfChrome
!macroend

# The setup file keeps a copy of itself for updates that only fetch what changed. This app does not
# use those, and the copy takes 230 MB on the system drive.
!macro customInstall
  Delete "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
!macroend

# What the app put outside its own folder, while its programs are still here: the terminal command
# from the user's PATH and the extension from VS Code. An update keeps both.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    ${if} ${FileExists} "$INSTDIR\resources\command\brandy.exe"
      nsExec::Exec /TIMEOUT=40000 `"$INSTDIR\resources\command\brandy.exe" --gone`
      Pop $0
    ${endIf}
    RMDir /r "$LOCALAPPDATA\brandy-agents-updater"
    RMDir /r "$LOCALAPPDATA\BrandyAgents"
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
