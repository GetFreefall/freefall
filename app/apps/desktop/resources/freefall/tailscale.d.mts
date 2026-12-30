export function choosePort(
  config: unknown,
  target: string,
  before?: string,
): { readonly port: number; readonly there: boolean } | undefined;
export function aboutNetwork(status: unknown): {
  readonly account: string;
  readonly mayAllow: boolean;
  readonly names: boolean;
  readonly phone: boolean;
};
export function makeSafeAddress(
  onChange: (state: { readonly kind: string }) => void,
  lookMs?: number,
): {
  readonly open: (localPort: number, before?: string) => Promise<void>;
  readonly stop: () => void;
};
