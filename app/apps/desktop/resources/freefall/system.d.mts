type Platform = "darwin" | "win32" | "linux";
interface Place {
  readonly cwd: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly platform?: Platform;
  readonly exists?: (file: string) => boolean;
}
export function findProgram(name: string, place: Place): string | null;
export function startOf(
  command: readonly string[],
  place: Place & { readonly keep?: boolean; readonly node?: string },
): {
  readonly file: string;
  readonly args: readonly string[];
  readonly options: {
    readonly cwd: string;
    readonly env: Readonly<Record<string, string | undefined>>;
    readonly detached: boolean;
    readonly windowsHide: boolean;
    readonly windowsVerbatimArguments?: boolean;
  };
};
type LoadOf = (pid: number) => { readonly megabytes: number; readonly cpu: number } | null;
export function loadOfGroups(text: string): LoadOf;
export function loadOfTrees(text: string): LoadOf;
export function typedFolder(text: string): string;
