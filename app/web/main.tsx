import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Panorama, TrainMark } from "./Scenery";
import "./style.css";

type Room = {
  id: string; plan: string; inning: number; expiresAt: string; invitation: string | null;
  team: "A" | "B"; role: "runner" | "hunter" | null; paired: boolean;
  revision: number; ready: boolean; otherReady: boolean;
};

function Lobby() {
  const [room, setRoom] = useState<Room | null>(null);
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [notice, setNotice] = useState("");
  const [confirmExit, setConfirmExit] = useState(false);
  const [copied, setCopied] = useState(false);
  const serial = useRef(0);
  const refreshing = useRef(false);
  const sending = useRef(false);
  const active = useRef<string | null>(null);

  async function request(path = "session", body?: object) {
    if (sending.current || (!body && refreshing.current)) return;
    refreshing.current = !body;
    const ticket = ++serial.current;
    if (body) {
      sending.current = true;
      setBusy(true);
      setNotice("");
    }
    try {
      const res = await fetch("/api/" + path, {
        method: body ? "POST" : "GET",
        headers: body ? { "Content-Type": "application/json", "X-Lab-Request": "1" } : {},
        body: body && JSON.stringify(body), signal: AbortSignal.timeout(6000)
      });
      const data = await res.json();
      if (serial.current !== ticket) return;
      if (res.status >= 500) throw new Error();
      setOffline(false);
      if (!res.ok) {
        setNotice(res.status === 429 ? "試行回数が上限に達しました。1分後にお試しください。" :
          path === "join" ? "コードが無効か、すでに満員です。コードを確認してください。" :
          "ルームの状態が変わりました。最新の状態を確認してください。");
        return;
      }
      const next: Room | null = data.room;
      if (active.current !== (next?.id ?? null)) {
        setConfirmExit(false);
        setCopied(false);
        setCode("");
        setNotice(!next && !body ? "ルームが終了したか、有効期限が切れました。" : "");
      }
      active.current = next?.id ?? null;
      setRoom(next);
    } catch {
      if (serial.current === ticket) setOffline(true);
    } finally {
      if (serial.current === ticket) {
        setLoading(false);
        refreshing.current = false;
      }
      if (body) {
        sending.current = false;
        setBusy(false);
        void request();
      }
    }
  }

  useEffect(() => {
    void request();
    const refresh = () => { if (!document.hidden) void request(); };
    const timer = window.setInterval(refresh, 2500);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const blocked = busy || offline;
  const ready = room?.ready && room.otherReady;
  const role = room?.role === "runner" ? "逃走者" : "鬼";
  const opposite = room?.role === "runner" ? "鬼" : "逃走者";
  const roomPath = "rooms/" + room?.id;
  return <>
    <header><div className="brand"><TrainMark/> 京阪 鬼ごっこ</div><span className="badge">模擬対戦</span></header>
    <main>
      <aside>
        <div className="eyebrow"><i/> KEIHAN TAG LAB</div>
        <h1>電車でめぐる、<br/>京阪の鬼ごっこ<span>。</span></h1>
        <Panorama/>
      </aside>
      <section aria-label="ルーム">
        {offline && <div className="warning" role="alert">通信できません。状態を再確認してください。
          <button className="link" onClick={() => request()}>再接続</button></div>}
        {loading ? <p>接続中…</p> : !room ? <>
          <div className="step">01　/　ROOM</div>
          <h2>対戦ルーム</h2>
          <p>2チームで遊ぶ模擬対戦です。<br/>どちらか一方がルームを作成してください。</p>
          <button className="primary" disabled={blocked} onClick={() => request("rooms", {})}>
            <b>＋</b> ルームを作成する</button>
          <div className="separator">または</div>
          <form onSubmit={event => { event.preventDefault(); if (!blocked && code.length === 8) void request("join",{code}); }}>
            <label htmlFor="code">招待コードで参加</label>
            <div className="inputRow">
              <input id="code" autoComplete="off" autoCapitalize="characters" spellCheck="false"
                placeholder="8桁のコード" value={code} pattern="[A-F0-9]{8}"
                onChange={e => setCode(e.target.value.normalize("NFKC").replace(/[\s-]/g,"").toUpperCase().slice(0,8))}/>
              <button className="join" disabled={blocked || code.length !== 8}>参加する</button>
            </div>
          </form>
        </> : <>
          <div className="step">02　/　LOBBY</div>
          <h2>{!room.paired ? "相手を招待" : ready ? "両チーム準備完了" : "対戦の準備"}</h2>
          {!room.paired ? <>
            <p>相手のチームにこのコードを伝えてください。<br/>参加すると役割が表示されます。</p>
            <div className="ticket"><strong>{room.invitation}</strong>
              <button className="link" onClick={async () => {
                try {
                  await navigator.clipboard.writeText(room.invitation!);
                  setCopied(true);
                } catch { setNotice("コードを選択してコピーしてください。"); }
              }}>{copied ? "コピーしました" : "コピー"}</button>
            </div>
            <div className="waiting"><i/> 参加を待っています　1 / 2</div>
          </> : <>
            <p>第{room.inning}イニング　·　あなたは<strong> {role} </strong>です。</p>
            <div className="roster" aria-live="polite">
              {[true,false].map(self => {
                const done = self ? room.ready : room.otherReady;
                return <div key={String(self)} className="team">
                  <b>{self ? room.team : room.team === "A" ? "B" : "A"}</b>
                  <strong>{self ? role : opposite}</strong>{self && <small>あなた</small>}
                  <span className={done ? "done" : ""}>{done ? "✓ 準備完了" : "準備中"}</span>
                </div>;
              })}
            </div>
            <button className={room.ready ? "secondary" : "primary"} disabled={blocked || confirmExit}
              onClick={() => request(roomPath + "/ready", {
                plan: room.plan, inning: room.inning, revision: room.revision, ready: !room.ready
              })}>{room.ready ? "準備を取り消す" : "準備完了"}</button>
            {ready && <p className="hint">試作は準備確認までです。対戦は開始しません。</p>}
          </>}
          <div className="roomFooter">
            {confirmExit ? <><span>両チームとも退出します。</span>
              <button className="link" onClick={() => setConfirmExit(false)}>戻る</button>
              <button className="link exit" disabled={blocked} onClick={() => request(roomPath+"/leave",{})}>終了する</button></> :
              <><span>有効期限　{new Date(room.expiresAt).toLocaleTimeString("ja-JP",{hour:"2-digit",minute:"2-digit"})}</span>
              <button className="link exit" disabled={blocked} onClick={() => setConfirmExit(true)}>ルームを終了</button></>}
          </div>
        </>}
        {notice && <div className="notice" role="status">{notice}</div>}
      </section>
    </main>
    <footer><span>KEIHAN TAG LAB</span><div className="track"/><span>ローカル試作版　/　位置情報は使用しません</span></footer>
  </>;
}
createRoot(document.getElementById("root")!).render(<Lobby/>);
