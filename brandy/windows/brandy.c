// "brandy" in a terminal. The program itself is brandy-tools.exe. This small one stands alone in a
// folder, because everything in a folder on the user's PATH can be started by name. It also puts
// that folder on the PATH and takes it off again, for this user only.
//   brandy --path-add      brandy --path-remove
//   brandy --path-state    0 = here, 1 = not there, 2 = the one of another copy of the app
//   brandy --gone          for the uninstaller: takes everything out that the app put elsewhere
#include <windows.h>
#include <stdio.h>
#include <stdlib.h>
#include <wchar.h>

#define ROOM 32768
#define TAIL L"\\resources\\command"

static wchar_t folder[ROOM];

/** The program in charge decides what Ctrl+C means. Children do not inherit a handler. */
static BOOL WINAPI let_it_decide(DWORD event) {
  return event == CTRL_C_EVENT || event == CTRL_BREAK_EVENT;
}

static int run(const wchar_t *arguments) {
  static wchar_t program[ROOM], line[ROOM * 2];
  swprintf(program, ROOM, L"%ls\\..\\bin\\brandy-tools.exe", folder);
  swprintf(line, ROOM * 2, L"\"%ls\" cli %ls", program, arguments);

  HANDLE job = CreateJobObjectW(NULL, NULL);
  JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits = {0};
  // The app may be started from here, and has to stay when this ends.
  limits.BasicLimitInformation.LimitFlags =
      JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_SILENT_BREAKAWAY_OK;
  SetInformationJobObject(job, JobObjectExtendedLimitInformation, &limits, sizeof limits);
  SetConsoleCtrlHandler(let_it_decide, TRUE);

  STARTUPINFOW start = {.cb = sizeof start};
  PROCESS_INFORMATION child;
  if (!CreateProcessW(program, line, NULL, NULL, TRUE, CREATE_SUSPENDED, NULL, NULL, &start,
                      &child)) {
    fputs("Brandy Agents is not complete here. Install it again from hibrandy.com/agents\n", stderr);
    return 126;
  }
  AssignProcessToJobObject(job, child.hProcess);
  ResumeThread(child.hThread);
  DWORD code = 1;
  WaitForSingleObject(child.hProcess, INFINITE);
  GetExitCodeProcess(child.hProcess, &code);
  return (int)code;
}

/** Ours, or the folder of another copy of the app. */
static int kind_of(const wchar_t *entry) {
  size_t length = wcslen(entry), tail = wcslen(TAIL);
  while (length && entry[length - 1] == L'\\') length--;
  if (length == wcslen(folder) && _wcsnicmp(entry, folder, length) == 0) return 1;
  return length > tail && _wcsnicmp(entry + length - tail, TAIL, tail) == 0 ? 2 : 0;
}

/** Reads the PATH of the user as it is written, with names such as %USERPROFILE% left in. */
static LONG read_path(HKEY key, wchar_t **text, DWORD *type) {
  DWORD bytes = 0;
  *type = REG_EXPAND_SZ;
  LONG problem = RegQueryValueExW(key, L"Path", NULL, type, NULL, &bytes);
  if (problem == ERROR_FILE_NOT_FOUND) {
    *text = calloc(1, sizeof(wchar_t));
    *type = REG_EXPAND_SZ;
    return *text ? ERROR_SUCCESS : ERROR_OUTOFMEMORY;
  }
  if (problem) return problem;
  if (*type != REG_SZ && *type != REG_EXPAND_SZ) return ERROR_INVALID_DATATYPE;
  *text = calloc(1, bytes + 2 * sizeof(wchar_t));
  if (!*text) return ERROR_OUTOFMEMORY;
  return RegQueryValueExW(key, L"Path", NULL, type, (BYTE *)*text, &bytes);
}

static int change_path(int add, int only_look) {
  HKEY key;
  if (RegCreateKeyExW(HKEY_CURRENT_USER, L"Environment", 0, NULL, 0,
                      only_look ? KEY_READ : KEY_READ | KEY_WRITE, NULL, &key, NULL))
    return 5;
  wchar_t *before = NULL;
  DWORD type;
  if (read_path(key, &before, &type)) return 5;

  wchar_t *after = calloc(wcslen(before) + wcslen(folder) + 4, sizeof(wchar_t));
  if (!after) return 5;
  int here = 0, other = 0;
  for (const wchar_t *from = before; *from;) {
    const wchar_t *end = wcschr(from, L';');
    size_t length = end ? (size_t)(end - from) : wcslen(from);
    wchar_t *entry = calloc(length + 1, sizeof(wchar_t));
    if (!entry) return 5;
    wcsncpy(entry, from, length);
    int kind = kind_of(entry);
    if (kind == 1) here = 1;
    if (kind == 2) other = 1;
    // Everything else stays exactly as it was.
    if (!kind && length) {
      if (*after) wcscat(after, L";");
      wcscat(after, entry);
    }
    free(entry);
    from = end ? end + 1 : from + length;
  }
  if (only_look) return here ? 0 : other ? 2 : 1;
  if (add ? here && !other : !here && !other) return 0;
  if (add) {
    if (*after) wcscat(after, L";");
    wcscat(after, folder);
  }
  LONG problem = *after ? RegSetValueExW(key, L"Path", 0, type, (const BYTE *)after,
                                         (DWORD)((wcslen(after) + 1) * sizeof(wchar_t)))
                        : RegDeleteValueW(key, L"Path");
  RegCloseKey(key);
  if (problem) return 5;
  // So that a terminal that opens from now on knows it.
  DWORD_PTR said;
  SendMessageTimeoutW(HWND_BROADCAST, WM_SETTINGCHANGE, 0, (LPARAM)L"Environment",
                      SMTO_ABORTIFHUNG, 2000, &said);
  return 0;
}

/** What was typed after the name of this program, exactly as it was typed. */
static const wchar_t *typed(void) {
  const wchar_t *line = GetCommandLineW();
  if (*line == L'"') {
    line = wcschr(line + 1, L'"');
    line = line ? line + 1 : L"";
  } else {
    while (*line && *line != L' ' && *line != L'\t') line++;
  }
  while (*line == L' ' || *line == L'\t') line++;
  return line;
}

int wmain(int argc, wchar_t **argv) {
  DWORD length = GetModuleFileNameW(NULL, folder, ROOM);
  if (!length || length >= ROOM) return 126;
  *wcsrchr(folder, L'\\') = 0;
  if (argc == 2) {
    if (wcscmp(argv[1], L"--path-state") == 0) return change_path(0, 1);
    if (wcscmp(argv[1], L"--path-add") == 0) return change_path(1, 0);
    if (wcscmp(argv[1], L"--path-remove") == 0) return change_path(0, 0);
    if (wcscmp(argv[1], L"--gone") == 0) {
      int problem = change_path(0, 0);
      run(L"--gone");
      return problem;
    }
  }
  return run(typed());
}
