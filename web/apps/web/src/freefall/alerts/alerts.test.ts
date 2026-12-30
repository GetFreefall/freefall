import { expect, it } from "vite-plus/test";

import { phoneName } from "./alerts";

it("names a phone after what it is", () => {
  expect(phoneName("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)")).toBe("iPhone");
  expect(phoneName("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")).toBe("iPad");
  expect(phoneName("Mozilla/5.0 (Linux; Android 16; K)")).toBe("Android phone");
});
