import { assert, it } from "vite-plus/test";

import { blanksOf, fillIn, readPrompts, titleFor } from "./shelf";

it("finds blanks, and leaves code alone", () => {
  const text = "Test {name} on {My phone}, then {name} again: `${home}` { a: 1 } {} {1}";
  assert.deepEqual(blanksOf(text), ["name", "My phone"]);
  assert.equal(
    fillIn(text, { name: "$& Ada ", "My phone": " " }),
    "Test $& Ada on {My phone}, then $& Ada again: `${home}` { a: 1 } {} {1}",
  );
});

it("reads only prompts from a file somebody can edit", () => {
  const prompt = { id: "a", title: "A", text: "Text" };
  assert.deepEqual(readPrompts([prompt, null, 2, { id: "b" }]), [prompt]);
  assert.deepEqual(readPrompts([]), []);
  assert.isAbove(readPrompts(undefined).length, 0);
});

it("names a message by its first words", () => {
  assert.equal(titleFor("  Fix the\tdoor\nand more"), "Fix the door");
  assert.equal(titleFor("word ".repeat(20)), `${"word ".repeat(8).trim()}…`);
});
