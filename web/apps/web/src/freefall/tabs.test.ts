import { assert, it } from "vite-plus/test";

import { inTab, readTabs } from "./tabs";

const thread = (id: string, projectId = "p", rootThreadId = id) => ({
  environmentId: "e",
  projectId,
  id,
  lineage: { rootThreadId },
});
const tab = { id: "1", name: "Team", projects: ["e:studio"], threads: ["e:a"] };

it("shows chats of its projects, chats put in it, and what those started", () => {
  const shows = inTab(tab);
  assert.isTrue(shows(thread("x", "studio")));
  assert.isTrue(shows(thread("a")));
  assert.isTrue(shows(thread("child", "p", "a")));
  assert.isFalse(shows(thread("b")));
  assert.isFalse(shows({ ...thread("a"), environmentId: "other" }));
});

it("reads only what is a tab from a file somebody can edit", () => {
  assert.deepEqual(readTabs([tab, null, 3, { id: "2" }, { id: "3", name: "New" }]), [
    tab,
    { id: "3", name: "New", projects: [], threads: [] },
  ]);
  assert.deepEqual(readTabs("x"), []);
});
