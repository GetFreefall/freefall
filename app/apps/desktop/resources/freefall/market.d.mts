export function isNewer(version: string, than: string): boolean;
export function readList(raw: unknown): {
  readonly plugins: readonly {
    readonly id: string;
    readonly name: string;
    readonly picture: string | null;
  }[];
  readonly blocked: readonly { readonly id: string; readonly reason: string }[];
};
