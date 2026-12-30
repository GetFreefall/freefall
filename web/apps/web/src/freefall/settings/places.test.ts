import { assert, it } from "vite-plus/test";

import { SETTINGS_SECTION_LABELS } from "~/components/settings/settingsSearch";
import { placeOf, settingsPlaces } from "./places";

const everything = new Set(Object.keys(SETTINGS_SECTION_LABELS));

it("gives every settings page exactly one place", () => {
  const places = settingsPlaces(everything);
  const pages = places.flat().flatMap((place) => place.pages);
  assert.equal(new Set(pages).size, pages.length);
  for (const path of everything) assert.notEqual(placeOf(places, path), null, path);
});

it("leaves out pages that are not available, and shows a detail page in its own place", () => {
  const places = settingsPlaces(new Set(["/settings/providers", "/settings/maintenance"]));
  assert.deepEqual(
    places.flat().map(({ name, pages }) => [name, ...pages]),
    [
      ["Agents", "/settings/providers"],
      ["System", "/settings/maintenance"],
    ],
  );
  assert.equal(placeOf(places, "/settings/diagnostics")?.place.name, "System");
});
