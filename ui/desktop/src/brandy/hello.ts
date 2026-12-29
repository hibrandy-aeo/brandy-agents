/** Asks Windows Hello whether the user is there: face, finger or PIN, all handled by Windows. */
import { execFile } from 'node:child_process';

export type HelloAnswer = 'yes' | 'no' | 'missing';

/** The window has to be named, or the question opens behind it. */
const SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$verifier = [Windows.Security.Credentials.UI.UserConsentVerifier, Windows.Security.Credentials.UI, ContentType = WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' } | Select-Object -First 1
function Wait-For($operation, $kind) { $task = $asTask.MakeGenericMethod($kind).Invoke($null, @($operation)); $task.Wait(); $task.Result }
$there = Wait-For ($verifier::CheckAvailabilityAsync()) ([Windows.Security.Credentials.UI.UserConsentVerifierAvailability, Windows.Security.Credentials.UI, ContentType = WindowsRuntime])
if ("$there" -ne 'Available' -or -not $env:BRANDY_WINDOW) { "$there"; exit }
$answer = [Windows.Security.Credentials.UI.UserConsentVerificationResult, Windows.Security.Credentials.UI, ContentType = WindowsRuntime]
try {
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
[ComImport, Guid("39E050C3-4E74-441A-8DC0-B81104DF949C"), InterfaceType(ComInterfaceType.InterfaceIsIInspectable)]
public interface IVerifyForWindow {
  [return: MarshalAs(UnmanagedType.IInspectable)]
  object RequestVerificationForWindowAsync(IntPtr window, [MarshalAs(UnmanagedType.HString)] string message, [In] ref Guid kind);
}
public static class Verify {
  public static object Ask(Type verifier, IntPtr window, string message, Guid kind) {
    return ((IVerifyForWindow)WindowsRuntimeMarshal.GetActivationFactory(verifier)).RequestVerificationForWindowAsync(window, message, ref kind);
  }
}
'@
  $kind = [Guid]'fd596ffd-2318-558f-9dbe-d21df43764a5'
  $operation = [Verify]::Ask($verifier, [IntPtr][long]$env:BRANDY_WINDOW, $env:BRANDY_MESSAGE, $kind)
} catch { $operation = $verifier::RequestVerificationAsync($env:BRANDY_MESSAGE) }
"$(Wait-For $operation $answer)"
`;

const MISSING = /DeviceNotPresent|NotConfiguredForUser|DisabledByPolicy/;

const run = (env: Record<string, string>): Promise<string> =>
  new Promise((resolve, reject) =>
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', SCRIPT],
      { env: { ...process.env, ...env }, windowsHide: true, timeout: 3 * 60_000 },
      (error, said) => (error ? reject(error) : resolve(said.trim()))
    )
  );

export interface Hello {
  isThere(): Promise<boolean>;
  ask(window: bigint, message: string): Promise<HelloAnswer>;
}

export const windowsHello: Hello = {
  async isThere() {
    if (process.platform !== 'win32') return false;
    return (await run({}).catch(() => '')) === 'Available';
  },
  async ask(window, message) {
    const said = await run({ BRANDY_WINDOW: String(window), BRANDY_MESSAGE: message }).catch(
      () => 'DeviceNotPresent'
    );
    if (said === 'Verified') return 'yes';
    return MISSING.test(said) ? 'missing' : 'no';
  },
};
