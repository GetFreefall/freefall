import { assert, it } from "vite-plus/test";

import { blanksOf, fillIn, readPrompts, titleFor } from "./shelf";

it("finds blanks, and leaves code alone", () => {
  const text = "Test {game} on {My phone}, then {game} again: `${home}` { a: 1 } {} {1}";
  assert.deepEqual(blanksOf(text), ["game", "My phone"]);
  assert.equal(
    fillIn(text, { game: "$& Zeus ", "My phone": " " }),
    "Test $& Zeus on {My phone}, then $& Zeus again: `${home}` { a: 1 } {} {1}",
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
