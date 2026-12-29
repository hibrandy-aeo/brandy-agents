// The engine starts every hook with `sh -c "<command>"`, and Windows has no sh. This one runs the
// guardrail check that ships beside it and hands everything else to a real sh, if there is one.
#include <windows.h>
#include <stdio.h>
#include <wchar.h>

#define GUARD L"brandy-tools.exe"

static int run(const wchar_t *program, wchar_t *command_line) {
  HANDLE job = CreateJobObjectW(NULL, NULL);
  JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits = {0};
  limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
  SetInformationJobObject(job, JobObjectExtendedLimitInformation, &limits, sizeof limits);

  STARTUPINFOW start = {.cb = sizeof start};
  PROCESS_INFORMATION child;
  if (!CreateProcessW(program, command_line, NULL, NULL, TRUE, CREATE_SUSPENDED, NULL, NULL,
                      &start, &child))
    return 126;
  AssignProcessToJobObject(job, child.hProcess);
  ResumeThread(child.hThread);

  DWORD code = 1;
  WaitForSingleObject(child.hProcess, INFINITE);
  GetExitCodeProcess(child.hProcess, &code);
  return (int)code;
}

static int same_folder_guard(const wchar_t *command, const wchar_t *folder, wchar_t *program) {
  const wchar_t *end = command[0] == L'"' ? wcschr(command + 1, L'"') : NULL;
  if (!end || end - command - 1 >= MAX_PATH) return 0;
  wcsncpy(program, command + 1, end - command - 1);
  program[end - command - 1] = 0;
  size_t length = wcslen(folder);
  return _wcsnicmp(program, folder, length) == 0 && _wcsicmp(program + length, GUARD) == 0;
}

static int find_real_sh(const wchar_t *folder, wchar_t *found) {
  static wchar_t path[32768];
  if (!GetEnvironmentVariableW(L"PATH", path, 32768)) return 0;
  for (wchar_t *dir = wcstok(path, L";"); dir; dir = wcstok(NULL, L";")) {
    size_t length = wcslen(dir);
    if (length >= MAX_PATH - 10) continue;
    swprintf(found, MAX_PATH, L"%ls%lssh.exe", dir, dir[length - 1] == L'\\' ? L"" : L"\\");
    if (_wcsnicmp(found, folder, wcslen(folder)) == 0) continue;
    if (GetFileAttributesW(found) != INVALID_FILE_ATTRIBUTES) return 1;
  }
  return 0;
}

int wmain(int argc, wchar_t **argv) {
  wchar_t folder[MAX_PATH], program[MAX_PATH];
  DWORD length = GetModuleFileNameW(NULL, folder, MAX_PATH);
  if (!length || length >= MAX_PATH) return 126;
  *(wcsrchr(folder, L'\\') + 1) = 0;

  if (argc == 3 && wcscmp(argv[1], L"-c") == 0 && same_folder_guard(argv[2], folder, program))
    return run(program, argv[2]);
  if (find_real_sh(folder, program)) return run(program, GetCommandLineW());
  fputs("sh: this computer has no sh\n", stderr);
  return 127;
}
