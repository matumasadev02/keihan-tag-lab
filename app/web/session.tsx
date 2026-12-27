import { useSyncExternalStore } from "react";

export const stations = ["S0", "S1", "S2", "S3"] as const;
export type Station = typeof stations[number];
type Outcome = "success" | "failure";
type Game = {
  status: "running" | "ended" | "stopped";
  station: Station; tick: number; cap: number; submitted: boolean;
  mission: { destinations: Station[]; deadline: number; publication: number };
  observation?: { zone: "north" | "south"; observedAt: number } | null;
  outcome?: Outcome | null;
};
type Target = { id: string; plan: string; inning: number; team: "A" | "B" };
export type Room = Target & {
  expiresAt: string; invitation: string | null; role: "runner" | "hunter" | null;
  revision: number; stateRevision: number; paired: boolean; ready: boolean; otherReady: boolean;
  safetyStopped: boolean; simulation?: Game | { status: "unavailable" }; rail?: unknown; match?: unknown;
};
type Stop = Target & { sent: boolean };
type View = {
  room: Room | null; busy: boolean; connection: "loading" | "online" | "offline";
  updated: number; notice: string; result?: Outcome | "pending";
  stop: Stop | null; storageError: boolean; damaged: boolean; mismatch: boolean;
};

const key = "keihan.pending-stop.v1";
function readStop(): Stop | null {
  let item: string | null;
  try { item = localStorage.getItem(key); }
  catch { update({ storageError: true }); return null; }
  if (item === null) return null;
  const s = JSON.parse(item);
  if (typeof s.id !== "string" || typeof s.plan !== "string" || !Number.isInteger(s.inning) ||
      !["A", "B"].includes(s.team) || typeof s.sent !== "boolean") throw Error();
  return s;
}
const matches = (a: Target, b: Target) =>
  a.id === b.id && a.plan === b.plan && a.inning === b.inning && a.team === b.team;
const route = (room: Target, action: string) => "rooms/" + room.id + "/" + action;
async function api(path: string, body?: object) {
  return fetch("/api/" + path, {
    method: body ? "POST" : "GET", cache: "no-store", redirect: "error",
    headers: body ? { "Content-Type": "application/json", "X-Lab-Request": "1" } : {},
    body: body && JSON.stringify(body), signal: AbortSignal.timeout(6000)
  });
}

// One owner for the session, stream and pending stop, independent of screen changes.
let view: View = { room: null, busy: false, connection: "loading", notice: "", updated: 0,
  stop: null, storageError: false, damaged: false, mismatch: false };
const listeners = new Set<() => void>();
export const useSession = () => useSyncExternalStore(fn => {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}, () => view);
function update(change: Partial<View>) {
  view = { ...view, ...change };
  listeners.forEach(fn => fn());
}

let stream: EventSource | undefined;
let requestId = 0;
let stopping = false;
function disconnect() {
  stream?.close();
  stream = undefined;
}
function offline() {
  requestId++;
  disconnect();
  update({ connection: "offline", mismatch: false });
}
function remember(stop: Stop | null) {
  update({ stop, mismatch: false });
  try {
    if (stop) localStorage.setItem(key, JSON.stringify(stop));
    else localStorage.removeItem(key);
    update({ storageError: false });
  } catch { update({ storageError: true }); }
}
function receive(room: Room | null) {
  const old = view.room;
  const same = old && room && matches(old, room);
  if (room && old && room.id === old.id && room.team === old.team &&
      (room.stateRevision < old.stateRevision || (same && old.safetyStopped && !room.safetyStopped))) return;
  const changedRoom = room?.id !== old?.id;
  if (changedRoom || (old && room && !same)) disconnect();
  const stop = view.stop;
  const mismatch = !!stop && (!room?.paired || !matches(stop, room));
  update({
    room, updated: Date.now(), connection: "online", mismatch,
    result: same && !room.safetyStopped ? view.result : undefined,
    notice: changedRoom ? (room ? "" : "ルームが終了したか、有効期限が切れました。") : view.notice
  });
  if (stop && !mismatch && room?.safetyStopped) remember(null);
  if (room && !stream && !mismatch) listen(room);
}
function listen(target: Room) {
  const source = new EventSource("/api/" + route(target, "events"));
  stream = source;
  source.addEventListener("state", event => {
    if (source !== stream) return;
    const { room } = JSON.parse(event.data);
    if (room?.id !== target.id || room.team !== target.team) return offline();
    receive(room);
  });
  source.addEventListener("result", event => {
    const r = view.room;
    const game = r?.simulation;
    if (source !== stream || !r || !matches(target, r) || r.role !== "hunter" || r.safetyStopped ||
        view.stop || game?.status !== "running" || game.tick !== game.mission.publication) return;
    const { status } = JSON.parse(event.data);
    if (["success", "failure", "pending"].includes(status)) update({ result: status });
  });
  source.addEventListener("closed", () => {
    if (source !== stream) return;
    requestId++;
    receive(null);
    void refresh();
  });
  source.onerror = () => { if (source === stream) offline(); };
}

// A stop never waits behind a move. Only a fresh authenticated read can trigger its retry.
async function sendStop(room: Room) {
  const stop = view.stop;
  if (stopping || !stop || !room.paired || !matches(stop, room) || room.safetyStopped) return;
  stopping = true;
  const { plan, inning, team } = stop;
  remember({ id: room.id, plan, inning, team, sent: true });
  try {
    const response = await api(route(room, "stop"), { plan, inning, team });
    if (!response.ok) throw Error();
    const data = await response.json();
    if (!data.room?.safetyStopped || !matches(data.room, room)) throw Error();
    if (view.room && matches(view.room, room)) receive(data.room);
  } catch { if (view.stop) offline(); }
  finally { stopping = false; }
}
export function stopNow() {
  const r = view.room;
  if (!r?.paired || r.safetyStopped || view.stop) return;
  const { id, plan, inning, team } = r;
  remember({ id, plan, inning, team, sent: false });
  if (view.connection === "online") void refresh();
}
export function dismissMismatch() {
  if (view.damaged) {
    try { localStorage.removeItem(key); }
    catch { update({ storageError: true }); return; }
    update({ damaged: false, storageError: false });
    void refresh();
    return;
  }
  if (view.mismatch && view.connection === "online") {
    remember(null);
    void refresh();
  }
}

let reading = false;
export async function refresh() {
  if (reading) return;
  reading = true;
  const ticket = requestId;
  try {
    if (!navigator.onLine) throw Error();
    const res = await api("session");
    if (!res.ok) throw Error();
    const { room } = await res.json();
    if (ticket !== requestId) return;
    receive(room);
    if (room && view.stop) void sendStop(room);
  } catch { if (ticket === requestId) offline(); }
  finally {
    reading = false;
    if (ticket !== requestId && navigator.onLine && view.connection !== "offline") void refresh();
  }
}

async function submit(path: string, body: object) {
  if (view.busy || view.damaged || view.stop || view.connection !== "online" || !navigator.onLine) return;
  requestId++;
  update({ busy: true, notice: "" });
  try {
    const res = await api(path, body);
    if (!res.ok) {
      update({ notice: res.status === 429 ? "しばらく待ってからお試しください。" :
        path === "join" ? "コードが無効か、すでに満員です。" : "操作できませんでした。現在の状態を確認してください。" });
    }
  } catch {
    offline();
    update({ notice: "応答を確認できませんでした。再接続後に受付状況を確認してください。" });
  } finally {
    requestId++;
    update({ busy: false });
    void refresh();
  }
}
export const enter = (code?: string) => !view.room && void submit(code ? "join" : "rooms", code ? { code } : {});
export function act(room: Room, action: "ready" | "start" | "leave" | "move", to?: Station) {
  if (view.room !== room || view.stop) return;
  const { plan, inning, revision, stateRevision, simulation: game } = room;
  if (action === "leave") return void submit(route(room, "leave"), {});
  if (room.safetyStopped || !room.paired || room.rail || room.match) return;
  if (action === "ready" && !game)
    void submit(route(room, "ready"), { plan, inning, revision, ready: !room.ready });
  if (action === "start" && !game && room.team === "A" && room.ready && room.otherReady)
    void submit(route(room, "simulation/start"), { plan, inning, stateRevision });
  if (action === "move" && to && game?.status === "running" && !game.submitted) {
    void submit(route(room, "simulation/moves"), { plan, inning, from: game.station, to,
      actionId: crypto.randomUUID(), tick: game.tick });
  }
}
export function connect() {
  try { update({ stop: readStop() }); } catch { update({ damaged: true }); }
  window.addEventListener("storage", event => {
    if (event.key !== key || event.newValue === null) return;
    try {
      const saved = readStop();
      if (saved) update({ stop: saved, mismatch: false, damaged: false });
    } catch { update({ damaged: true }); }
    void refresh();
  });
  window.addEventListener("offline", offline);
  window.addEventListener("online", refresh);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) { offline(); void refresh(); }
  });
  window.addEventListener("pagehide", offline);
  window.addEventListener("pageshow", refresh);
  setInterval(() => { if (!document.hidden && (view.room || view.connection !== "online")) void refresh(); }, 5000);
  void refresh();
}
