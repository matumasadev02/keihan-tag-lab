import type { ServerResponse } from "node:http";

// Only invalidations cross connections. Each subscriber builds its own authorized
// snapshot. There is no history queue and no use of a client's Last-Event-ID.
type Snapshot = { expiresAt: Date; stateRevision: number; simulation?: { status: string; tick?: number }; match?: { status: string; at?: number } };
type Frame = { room: Snapshot; result?: { status: string } | null };
type Subscriber = { refresh: () => void; close: () => void; key: string };

export class RoomStreams {
  private readonly rooms = new Map<string, Set<Subscriber>>();
  private closing = false;

  changed(id: string) {
    for (const peer of this.rooms.get(id) ?? []) peer.refresh();
  }

  shutdown() {
    this.closing = true;
    for (const peers of this.rooms.values()) {
      for (const peer of peers) peer.close();
    }
  }

  subscribe(id: string, key: string, response: ServerResponse, load: (previousTick?: number) => Promise<Frame | null>) {
    if (response.destroyed || this.closing) {
      response.destroy();
      return;
    }
    const peers = this.rooms.get(id) ?? new Set<Subscriber>();
    if ([...peers].filter(peer => peer.key === key).length >= 4) {
      response.writeHead(429, { "Cache-Control": "no-store" }).end();
      return;
    }
    this.rooms.set(id, peers);
    let closed = false;
    let reading = false;
    let dirty = false;
    let last = "";
    let previousTick: number | undefined;
    let heartbeat = false;

    const close = () => {
      if (closed) return;
      closed = true;
      clearInterval(timer);
      peers.delete(peer);
      if (!peers.size) this.rooms.delete(id);
      if (!response.destroyed) response.end();
    };
    const refresh = () => {
      dirty = true;
      if (!reading && !closed) void flush();
    };
    const flush = async () => {
      reading = true;
      try {
        while (dirty && !closed) {
          dirty = false;
          const frame = await load(previousTick);
          if (closed) return;
          // A concurrent change supersedes the read, including during initial setup.
          if (dirty) continue;
          if (!frame || frame.room.expiresAt.getTime() <= Date.now()) {
            response.write("event: closed\ndata: {}\n\n");
            close();
            return;
          }
          const body = JSON.stringify({ room: frame.room });
          if (body !== last) {
            last = body;
            previousTick = frame.room.match?.at ?? frame.room.simulation?.tick;
            const result = frame.result ? `event: result\ndata: ${JSON.stringify(frame.result)}\n\n` : "";
            if (!response.write(`event: state\ndata: ${body}\n\n` + result)) close();
          } else if (heartbeat && !response.write(": keepalive\n\n")) {
            close();
          }
          heartbeat = false;
        }
      } catch {
        // Never reuse the previous authorization after a failed database read.
        close();
      } finally {
        reading = false;
      }
    };

    const peer = { key, refresh, close };
    const timer = setInterval(() => {
      heartbeat = true;
      refresh();
    }, 5000);
    timer.unref();
    peers.add(peer);
    response.on("close", close);
    response.on("error", close);
    response.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "private, no-store, no-transform",
      "X-Accel-Buffering": "no",
    });
    refresh();
  }
}
