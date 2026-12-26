; HASKA Agent Custom Windows NSIS Hooks
; - Supports safe default data preservation on uninstall (%USERPROFILE%\.haska-agent)
; - Allows explicit complete data removal via interactive confirmation OR silent /PURGEDATA flag

!include "FileFunc.nsh"

!macro customInstall
  ; Register friendly application metadata in Uninstall key
  WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" "Publisher" "HASKA Company"
  WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" "URLInfoAbout" "https://github.com/HASKA-Company/haska-agent"
  WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" "HelpLink" "https://github.com/HASKA-Company/haska-agent/blob/main/docs/windows-installation.md"
!macroend

!macro customUnInstall
  StrCpy $R9 "$PROFILE\.haska-agent"
  IfFileExists "$R9\*.*" 0 done_data_check

  ; Check silent command-line parameter /PURGEDATA
  ${GetParameters} $R0
  ${GetOptions} "$R0" "/PURGEDATA" $R1
  IfErrors check_interactive_purge
    RMDir /r "$R9"
    Goto done_data_check

  check_interactive_purge:
    ; Silent uninstall without /PURGEDATA always preserves user data safely
    IfSilent done_data_check
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 \
      "Do you also want to delete all local HASKA Agent data (sessions, configuration, and encrypted API key vault in $R9)?$\r$\n$\r$\nChoose 'No' to keep your data for future installations." \
      IDYES do_purge_data IDNO done_data_check
    do_purge_data:
      RMDir /r "$R9"

  done_data_check:
!macroend
