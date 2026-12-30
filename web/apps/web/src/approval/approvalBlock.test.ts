import { assert, it } from "vite-plus/test";

import { answerText, cardKey, readCard } from "./approvalBlock";

const block = (value: object) => readCard(JSON.stringify(value));

it("reads files by what they are, and choices without a file", () => {
  const card = block({
    what: "New logo",
    items: [
      { file: "/art/a.PNG", label: "Golden", before: "/art/old.png" },
      { file: "/art/b.mp3" },
      { file: "/art/c.webm" },
      "Keep the old one",
    ],
  });
  assert.deepEqual(
    card?.items.map(({ key, label, media, before }) => [key, label, media?.kind, before]),
    [
      ["1", "Golden", "image", "/art/old.png"],
      ["2", "b.mp3", "audio", undefined],
      ["3", "c.webm", "video", undefined],
      ["4", "Keep the old one", undefined, undefined],
    ],
  );
});

it("leaves an id to a plugin and says what is wrong with a card", () => {
  assert.isNull(readCard("a-project/2026-12-25-logo"));
  assert.throws(() => block({ what: "Nothing" }), /items/);
  assert.throws(() => block({ items: [{ file: "/a.txt" }] }), /no picture/);
  assert.throws(() => block({ items: [{}] }), /item 1/);
});

it("writes an answer an agent can follow", () => {
  const card = block({ what: "Logo", items: ["Golden", "Dark", "Red"] })!;
  const answer = answerText(card, [
    { key: "1", verdict: "yes", comment: "" },
    { key: "2", verdict: "no", comment: " too heavy " },
    { key: "3", verdict: null, comment: "" },
  ]);
  assert.equal(
    answer,
    'My answer on the card "Logo":\n- 1. Golden: yes\n- 2. Dark: no. too heavy\n- 3. Red: not decided',
  );
});

it("tells cards apart by chat and by what is on them", () => {
  assert.equal(cardKey("t", "a"), cardKey("t", " a\n"));
  assert.notEqual(cardKey("t", "a"), cardKey("t", "b"));
  assert.notEqual(cardKey("t", "a"), cardKey("u", "a"));
});
