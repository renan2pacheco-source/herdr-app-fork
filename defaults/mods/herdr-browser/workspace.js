function hashLane(value, seed, prime) {
  let hash = seed;
  for (let i = 0; i < value.length; i++) {
    hash = Math.imul(hash ^ value.charCodeAt(i), prime);
  }
  hash ^= hash >>> 16;
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function profileIdForSpace(spaceId) {
  const id = String(spaceId || "local");
  return `ws-${hashLane(id, 0x811c9dc5, 0x01000193)}${hashLane(id, 0x9e3779b9, 0x85ebca6b)}${hashLane(id, 0x243f6a88, 0xc2b2ae35)}`;
}

export function isProfileForSpace(profileId, workspaceProfileId) {
  return typeof profileId === "string"
    && (profileId === workspaceProfileId || profileId.startsWith(`${workspaceProfileId}-`));
}

export function tabsForProfile(tabs, profileId) {
  return tabs.filter((tab) => tab.profile_id === profileId);
}

export function activeTabForProfile(tabs, profileId, preferredId) {
  const ownTabs = tabsForProfile(tabs, profileId);
  return ownTabs.find((tab) => tab.active)?.id
    || ownTabs.find((tab) => tab.id === preferredId)?.id
    || ownTabs[0]?.id
    || null;
}

export function workspaceResultIsCurrent(spaceId, generation, currentSpaceId, currentGeneration) {
  return spaceId === currentSpaceId && generation === currentGeneration;
}
