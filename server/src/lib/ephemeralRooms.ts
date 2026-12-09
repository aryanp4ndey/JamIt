export interface EphemeralRoom {
  id: string;
  code: string;
  name: string;
  hostId: string;
  hostName: string;
  isActive: boolean;
  isEphemeral: true;
  createdAt: string;
  lastActiveAt: number;
}

const EPHEMERAL_TTL_MS = 12 * 60 * 60 * 1000;
const ephemeralRooms = new Map<string, EphemeralRoom>();

setInterval(() => {
  const cutoff = Date.now() - EPHEMERAL_TTL_MS;
  for (const [code, room] of ephemeralRooms) {
    if (room.lastActiveAt < cutoff) {
      ephemeralRooms.delete(code);
    }
  }
}, 15 * 60 * 1000);

export function createEphemeralRoom(params: {
  code: string;
  name: string;
  hostId: string;
  hostName: string;
}): EphemeralRoom {
  const now = Date.now();
  const room: EphemeralRoom = {
    id: `ephemeral_${params.code}`,
    code: params.code,
    name: params.name,
    hostId: params.hostId,
    hostName: params.hostName,
    isActive: true,
    isEphemeral: true,
    createdAt: new Date(now).toISOString(),
    lastActiveAt: now,
  };
  ephemeralRooms.set(params.code, room);
  return room;
}

export function getEphemeralRoom(code: string): EphemeralRoom | undefined {
  const room = ephemeralRooms.get(code.toUpperCase());
  if (!room) return undefined;
  if (Date.now() - room.lastActiveAt > EPHEMERAL_TTL_MS) {
    ephemeralRooms.delete(code.toUpperCase());
    return undefined;
  }
  return room;
}

export function touchEphemeralRoom(code: string): void {
  const room = ephemeralRooms.get(code.toUpperCase());
  if (room) room.lastActiveAt = Date.now();
}

export function deleteEphemeralRoom(code: string): boolean {
  return ephemeralRooms.delete(code.toUpperCase());
}

export function hasEphemeralRoom(code: string): boolean {
  return Boolean(getEphemeralRoom(code));
}
