/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import { useMessages } from "gt-react";
import type { ReactNode } from "react";

import { ArrowLeftIcon, ChevronRightIcon } from "~/classicIcons";
import { SettingsScopeSentence } from "~/components/settings/SettingsScopeSentence";
import {
  SETTINGS_NAV_LABELS,
  settingsNavGroups,
  type SettingsPath,
} from "~/components/settings/settingsSearch";
import {
  useHasMcpGatewayEnvironment,
  useHasSecretProvidersEnvironment,
} from "~/components/settings/useAvailableSettingsSearchItems";
import { useSettingsSectionPrefetch } from "~/components/settings/useSettingsSectionPrefetch";
import { placeOf, settingsPlaces, TAB_NAMES } from "./places";
import "./settings.css";

/** `path` counts too when this computer has no use for it: an old link or the search can still open it. */
function usePlaces(path?: string) {
  const groups = settingsNavGroups(
    useHasSecretProvidersEnvironment(),
    useHasMcpGatewayEnvironment(),
  );
  return settingsPlaces(
    new Set([...groups.flatMap((group) => group.paths), ...(path ? [path] : [])]),
  );
}

/** The menu. On a phone it is a page of its own, and then says what is behind each place. */
export function SettingsPlacesMenu({
  currentPage,
  renderIcon,
  onOpen,
}: {
  readonly currentPage: string | undefined;
  readonly renderIcon: (path: SettingsPath) => ReactNode;
  readonly onOpen: (path: SettingsPath) => void;
}) {
  const places = usePlaces();
  const prefetch = useSettingsSectionPrefetch();
  const current = currentPage === undefined ? undefined : placeOf(places, currentPage)?.place;
  const nameOf = useTabName();
  return (
    <nav aria-label="Settings pages" className="flex flex-col">
      {places.map((group) =>
        group.length === 0 ? null : (
          <div key={group[0]!.name} data-settings-list-group="">
            {group.map((place) => {
              const [first] = place.pages;
              return (
                <button
                  key={place.name}
                  type="button"
                  data-settings-list-link=""
                  data-settings-return-key={first}
                  aria-current={current === place ? "page" : undefined}
                  onClick={() => onOpen(first)}
                  onPointerEnter={() => prefetch(first)}
                  onFocus={() => prefetch(first)}
                >
                  {renderIcon(first)}
                  <span data-settings-list-link-title="">
                    <span>{place.name}</span>
                    {currentPage === undefined && place.pages.length > 1 ? (
                      <small>{place.pages.map(nameOf).join(", ")}</small>
                    ) : null}
                  </span>
                  <ChevronRightIcon aria-hidden data-settings-list-link-chevron="" />
                </button>
              );
            })}
          </div>
        ),
      )}
    </nav>
  );
}

function useTabName() {
  const m = useMessages();
  return (path: SettingsPath) => TAB_NAMES[path] ?? m(SETTINGS_NAV_LABELS[path]);
}

/** Above a page: where you are, for which project it counts, and the other pages of the place. */
export function SettingsPlaceHeader({
  path,
  actions,
  onOpen,
}: {
  readonly path: string;
  readonly actions: ReactNode;
  readonly onOpen: (path: SettingsPath) => void;
}) {
  const found = placeOf(usePlaces(path), path);
  const prefetch = useSettingsSectionPrefetch();
  const nameOf = useTabName();
  if (found === null) return null;
  const { place, page } = found;
  return (
    <div
      data-freefall-settings-header=""
      className="scrollbar-gutter-both shrink-0 overflow-hidden"
    >
      <div className="mx-auto w-full px-4">
        <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="me-auto min-w-0 truncate text-xl font-semibold tracking-tight">
            {place.name}
          </h2>
          {actions}
          <SettingsScopeSentence short />
        </div>
        {place.pages.length > 1 ? (
          <nav aria-label={`Pages of ${place.name}`} data-freefall-settings-tabs="">
            {place.pages.map((entry) => (
              <button
                key={entry}
                type="button"
                aria-current={entry === page ? "page" : undefined}
                onClick={() => onOpen(entry)}
                onPointerEnter={() => prefetch(entry)}
              >
                {nameOf(entry)}
              </button>
            ))}
          </nav>
        ) : null}
      </div>
    </div>
  );
}

/** Stands where the chats stand otherwise. */
export function BackToChats({ onLeave }: { readonly onLeave: () => void }) {
  return (
    <button type="button" data-freefall-settings-leave="" onClick={onLeave}>
      <ArrowLeftIcon aria-hidden />
      Back to chats
    </button>
  );
}
