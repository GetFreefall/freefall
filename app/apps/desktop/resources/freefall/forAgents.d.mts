export function agentsText(
  plugins: readonly {
    readonly id: string;
    readonly name: string;
    readonly description: string;
    readonly agents: string;
    readonly folder: string;
    readonly linked: boolean;
  }[],
  root: string,
): string;
