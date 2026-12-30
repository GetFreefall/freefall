export interface Subscription {
  readonly endpoint: string;
  readonly keys: { readonly p256dh: string; readonly auth: string };
}
export interface Message {
  readonly title: string;
  readonly body: string;
  readonly url: string;
  readonly tag?: string;
}
export interface Overview {
  readonly publicKey: string;
  readonly phones: readonly { readonly id: string; readonly name: string }[];
  readonly address: { readonly kind: string; readonly address?: string; readonly url?: string };
}
export function makeAlerts(options: {
  readonly home: string;
  readonly write: (file: string, text: string) => void;
  readonly wants: () => { readonly on: boolean; readonly always: boolean };
  readonly refuse: (message: string) => Error;
  readonly send?: (phone: Subscription, message: Message) => Promise<string>;
}): {
  readonly overview: () => Overview;
  readonly run: (name: string, body?: unknown) => Promise<Overview>;
  readonly start: () => void;
  readonly stop: () => void;
};
