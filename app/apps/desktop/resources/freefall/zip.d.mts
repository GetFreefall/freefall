export interface ZipFile {
  readonly name: string;
  readonly mode: number;
  readonly data: Uint8Array;
}
export const MOST_FILES: number;
export function readZip(bytes: Uint8Array): readonly ZipFile[];
export function makeZip(files: readonly ZipFile[], now?: Date): Promise<Uint8Array<ArrayBuffer>>;
