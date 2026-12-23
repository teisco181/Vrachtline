export interface FriendLabelSettings {
  ships: boolean;
  ports: boolean;
  rigs: boolean;
  fuelStations: boolean;
}

export interface MapLabelSettings {
  publicPorts: boolean;
  publicRigs: boolean;
  publicFuelStations: boolean;
  ownPorts: boolean;
  ownRigs: boolean;
  ownFuelStations: boolean;
  ownShips: boolean;
  friends: Record<string, FriendLabelSettings>;
}

export const MAP_LABEL_SETTINGS_KEY = 'vrachtline_map_label_settings';

export const DEFAULT_FRIEND_LABEL_SETTINGS: FriendLabelSettings = {
  ships: true,
  ports: true,
  rigs: true,
  fuelStations: true,
};

export const DEFAULT_MAP_LABEL_SETTINGS: MapLabelSettings = {
  publicPorts: true,
  publicRigs: true,
  publicFuelStations: true,
  ownPorts: true,
  ownRigs: true,
  ownFuelStations: true,
  ownShips: true,
  friends: {},
};

export function getFriendLabelSettings(
  settings: MapLabelSettings,
  userId: string
): FriendLabelSettings {
  const entry = settings.friends?.[userId];
  if (!entry) return DEFAULT_FRIEND_LABEL_SETTINGS;
  return {
    ships: entry.ships !== false,
    ports: entry.ports !== false,
    rigs: entry.rigs !== false,
    fuelStations: entry.fuelStations !== false,
  };
}

export function loadMapLabelSettings(): MapLabelSettings {
  try {
    const raw = localStorage.getItem(MAP_LABEL_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_MAP_LABEL_SETTINGS, friends: {} };
    const parsed = JSON.parse(raw) as Partial<MapLabelSettings>;
    const friends: Record<string, FriendLabelSettings> = {};
    if (parsed.friends && typeof parsed.friends === 'object') {
      for (const [uid, val] of Object.entries(parsed.friends)) {
        if (val && typeof val === 'object') {
          friends[uid] = {
            ships: val.ships !== false,
            ports: val.ports !== false,
            rigs: val.rigs !== false,
            fuelStations: val.fuelStations !== false,
          };
        }
      }
    }
    return {
      publicPorts: parsed.publicPorts !== false,
      publicRigs: parsed.publicRigs !== false,
      publicFuelStations: parsed.publicFuelStations !== false,
      ownPorts: parsed.ownPorts !== false,
      ownRigs: parsed.ownRigs !== false,
      ownFuelStations: parsed.ownFuelStations !== false,
      ownShips: parsed.ownShips !== false,
      friends,
    };
  } catch {
    return { ...DEFAULT_MAP_LABEL_SETTINGS, friends: {} };
  }
}

export function saveMapLabelSettings(settings: MapLabelSettings): void {
  try {
    localStorage.setItem(MAP_LABEL_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}
