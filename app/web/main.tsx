import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Panorama, TrainMark } from "./Scenery";
import { act, connect, dismissMismatch, enter, refresh, stations, stopNow, useSession } from "./session";
import type { Room, Station } from "./session";
import "./style.css";

type Game = Exclude<Room["simulation"], undefined | { status: "unavailable" }>;
type Controls = { room: Room; blocked: boolean };
const roleName = (r: Room) => r.role === "runner" ? "逃走者" : "鬼";
const clock = (date: number | string) => new Date(date).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const phases = ["入室", "招待", "準備", "対戦", "振り返り"];

function Guide() {
  const [full, setFull] = useState(false);
  return <section className="guide" id="guide">
    <div className="tabs">
      <button aria-pressed={!full} onClick={() => setFull(false)}>今回の遊び方</button>
      <button aria-pressed={full} onClick={() => setFull(true)}>試合全体の流れ</button>
    </div>
    <ol>{full ? <>
      <li><b>チームを決める</b>2チームなら交互に逃走。3チームなら1チームずつ逃走し、残る2チームが鬼になります。</li>
      <li><b>毎回、役割を確認する</b>全員が逃走できる時間を確保し、全チームがその回の準備を確認します。</li>
      <li><b>逃げながら挑戦する</b>逃走者はメインに挑み、サブの挑戦を選べます。鬼は公開情報から経路を読みます。</li>
      <li><b>確保または上限で回を終える</b>同じ駅にいるだけでは確保になりません。判定の確定を待ってから役割を交代します。</li>
      <li><b>全員が逃げたら残り時間を確認</b>もう一巡できなければ試合終了。通常終了時に確定した成績を集計します。安全停止時は自動で再開しません。</li>
    </> : <>
      <li><b>2台で同じルームへ</b>片方が作成し、もう片方が招待コードで参加。役割は自動で決まります。</li>
      <li><b>両チームで準備</b>逃走者はS0、鬼はS2から。準備が揃ったらチームAが開始します。</li>
      <li><b>隣の駅へ移動、または待機</b>両者が送信すると時刻が1進みます。逃走者は時刻1か2でS1かS3に到着するとメイン達成です。</li>
      <li><b>公開区域から行き先を予想</b>鬼には時刻2と4に逃走者の区域が届きます。時刻4の結果通知は接続中の鬼だけが受け取れます。</li>
      <li><b>時刻6で振り返り</b>今回は1イニングの練習です。確保・交代・得点はありません。安全停止すると再開できません。</li>
    </>}</ol>
    {full && <p>この試作で遊べるのは、架空4駅・2チームの第1イニングです。</p>}
  </section>;
}

function Entry({ blocked }: { blocked: boolean }) {
  const [code, setCode] = useState("");
  return <>
    <h2>対戦ルーム</h2>
    <p>ルームを作って相手を招待するか、<br/>受け取ったコードで参加しましょう。</p>
    <div className="specs"><span>2チーム</span><span>架空4駅</span><span>1イニング</span></div>
    <button className="primary" disabled={blocked} onClick={() => enter()}>＋　ルームを作成</button>
    <div className="separator">または</div>
    <form onSubmit={e => { e.preventDefault(); if (!blocked && code.length === 8) enter(code); }}>
      <label htmlFor="code">招待コードで参加</label>
      <div className="row"><input id="code" autoComplete="off" autoCapitalize="characters" spellCheck="false"
        placeholder="8桁のコード" value={code} pattern="[A-F0-9]{8}"
        onChange={e => setCode(e.target.value.normalize("NFKC").replace(/[\s-]/g, "").toUpperCase().slice(0,8))}/>
        <button className="join" disabled={blocked || code.length !== 8}>参加する</button></div>
    </form>
  </>;
}

function Invite({ code }: { code: string }) {
  const [message, set] = useState("コピー");
  return <>
    <h2>相手を招待</h2>
    <p>別の端末でルームに参加する相手に、<br/>このコードを伝えてください。</p>
    <div className="ticket"><small>招待コード</small><strong>{code}</strong>
      <button className="link" onClick={async () => {
        try { await navigator.clipboard.writeText(code); set("コピーしました"); }
        catch { set("コードを選択してコピーしてください"); }
      }}>{message}</button>
    </div>
    <div className="waiting">参加待ち　1 / 2 チーム</div>
  </>;
}

function Ready({ room: r, blocked }: Controls) {
  const both = r.ready && r.otherReady;
  return <>
    <h2>あなたは{roleName(r)}</h2>
    <p>{r.role === "runner" ? "S0から出発。時刻3になる前にS1かS3に到着しよう。" :
      "S2から出発。公開区域を手がかりに逃走者の経路を読もう。"}</p>
    <div className="roster" aria-live="polite">
      {[true,false].map(self => {
        const done = self ? r.ready : r.otherReady;
        return <div key={String(self)}><b>{self ? r.team : r.team === "A" ? "B" : "A"}</b>
          <strong>{self ? roleName(r) : r.role === "runner" ? "鬼" : "逃走者"}{self && "（あなた）"}</strong>
          <span className={done ? "done" : ""}>{done ? "✓ 準備完了" : "準備中"}</span></div>;
      })}
    </div>
    {both && r.team === "A" && <button className="primary" disabled={blocked} onClick={() => act(r, "start")}>模擬対戦を開始 →</button>}
    {r.ready && (!both || r.team === "B") && <p className="waiting">{both ? "チームAの開始を待っています" : "相手の準備を待っています"}</p>}
    <button className={r.ready ? "secondary" : "primary"} disabled={blocked}
      onClick={() => act(r, "ready")}>{r.ready ? "準備を取り消す" : "準備完了"}</button>
  </>;
}

function MapBoard({ game }: { game: Game }) {
  return <aside className="board">
    <div className="boardTitle"><b>環状線</b><small>架空の4駅</small></div>
    <div className="map" aria-label="北はS0とS1、南はS2とS3。S3とS0も隣接します">
      <div className="rail"/>
      {stations.map(s => <span key={s} className={s + (game.station === s ? " here" : "")}>{s}
        {game.station === s && <em>現在駅</em>}</span>)}
      <strong>北</strong><strong>南</strong>
    </div>
    <div className="time"><b>時刻 {game.tick} / {game.cap}</b><span>残り {game.cap-game.tick} 手</span></div>
    <progress aria-label="模擬対戦の進み具合" max={game.cap} value={game.tick}/>
  </aside>;
}

function Mission({ room, game }: { room: Room; game: Game }) {
  const { result } = useSession();
  const { mission, tick, observation } = game;
  const runner = room.role === "runner";
  const status = runner ? game.outcome : result;
  const text = status === "success" ? "達成" : status === "failure" ? "失敗" : status === "pending" ? "保留" :
    runner ? "挑戦中" : tick < mission.publication ? "時刻" + mission.publication + "に通知予定" : "通知を確認できません";
  return <div className="mission">
    <small>メイン　／　逃走者の課題</small>
    <strong>時刻{mission.deadline}になる前に {mission.destinations.join(" か ")} に到着</strong>
    <p>{runner ? "あなたの進捗" : "結果通知"}　<b>{text}</b></p>
    {!runner && <p>逃走者の公開区域　<b>{observation ?
      (observation.zone === "north" ? "北" : "南") + "（時刻" + observation.observedAt + "）" : "公開前"}</b></p>}
  </div>;
}

function Play({ room, blocked, game }: Controls & { game: Game }) {
  const [choice, select] = useState<Station>();
  const i = stations.indexOf(game.station);
  const ended = game.status === "ended";
  return <>
    <h2>{ended ? "模擬対戦が終了しました" : roleName(room) + "　" + game.station + "駅"}</h2>
    {ended && <p>{roleName(room)}として時刻{game.cap}まで進みました。最終駅は{game.station}です。</p>}
    <Mission room={room} game={game}/>
    {ended ? <p>今回の練習はここまでです。通常の試合では判定が確定した後、役割を交代して次の回の準備に進みます。今回は採点しません。</p> :
      game.submitted ? <div className="waiting" role="status">送信済み。次の時刻を待っています。</div> : <>
        <fieldset disabled={blocked}>
          <legend>次の行動</legend>
          <div className="choices">{[-1,0,1].map(offset => {
            const s = stations[(i + offset + 4) % 4];
            return <button key={s} aria-pressed={choice === s} onClick={() => select(s)}>
              {offset === 0 ? "待機" : s + "へ"}</button>;
          })}</div>
        </fieldset>
        <button className="primary" disabled={blocked || !choice} onClick={() => act(room, "move", choice)}>
          {!choice ? "行動を選んでください" : choice === game.station ? "待機を送信" : choice + " への移動を送信"}</button>
        <p className="hint">両チームが送信すると、時刻が1進みます。</p>
      </>}
  </>;
}

function Exit({ room, blocked }: Controls) {
  const [confirm, set] = useState(false);
  return <div className="exit">
    {confirm ? <><span>両チームとも退出します。</span>
      <button className="link" onClick={() => set(false)}>戻る</button>
      <button className="link red" disabled={blocked} onClick={() => act(room,"leave")}>終了する</button></> :
      <><span>有効期限　{clock(room.expiresAt)}</span>
        <button className="link" disabled={blocked} onClick={() => set(true)}>ルームを終了</button></>}
  </div>;
}

function App() {
  const { room: r, stop, mismatch, storageError, busy, connection, notice, updated } = useSession();
  const [help, show] = useState(false);
  const online = connection === "online";
  const blocked = !online || busy;
  const stopped = !!stop || r?.safetyStopped;
  const game = !stopped && r?.simulation && r.simulation.status !== "unavailable" ? r.simulation : null;
  const unsupported = r && (r.match || r.rail || r.simulation?.status === "unavailable");
  const phase = !r ? 0 : !r.paired ? 1 : !r.simulation ? 2 : game?.status === "ended" ? 4 : 3;
  const safety = r?.paired && !stopped && game?.status !== "ended";
  useEffect(() => { show(false); window.scrollTo(0, 0); }, [phase, stopped]);
  return <div className={safety ? "layout playing" : "layout"}>
    <header>
      <div className="brand"><TrainMark/>京阪 鬼ごっこ</div>
      <button className="guideToggle" aria-expanded={help} aria-controls="guide" onClick={() => show(!help)}>
        {help ? "閉じる ×" : "遊び方・試合の流れ"}</button>
    </header>
    {help && <Guide/>}
    <main>
      {game ? <MapBoard game={game}/> : <aside className="poster">
        <div className="eyebrow">KEIHAN TAG LAB</div>
        <h1>電車で逃げる。<br/>手がかりで追う<span>。</span></h1>
        <Panorama/>
      </aside>}
      <section className="panel" aria-label="模擬対戦">
        <div className="topline"><b>{r?.paired ? "チーム" + r.team + "　／　第" + r.inning + "イニング" : "ローカル模擬対戦"}</b>
          <span className={online ? "online" : ""}>{online ? "接続中" : connection === "loading" ? "確認中" : "通信断"}</span></div>
        {!stopped && !unsupported && <ol className="steps">{phases.map((name,i) =>
          <li key={name} aria-current={phase === i ? "step" : undefined} className={phase > i ? "past" : ""}>{name}</li>)}</ol>}
        {connection === "offline" && <div className="alert" role="alert">通信が切れました。{updated ? "最終更新 " + clock(updated) : ""}
          <button className="link" onClick={() => void refresh()}>再接続</button></div>}
        {storageError && <p className="alert">停止の記録を端末に保存・確認できません。ページを閉じずに通信を確認してください。</p>}
        {stop ? <div role="alert"><h2>この端末では停止中</h2>
          <p>{mismatch ? "対象のルームまたは参加権限を確認できません。別の対戦には送信しません。" :
            stop.sent ? "安全停止の反映を確認中です。" : "サーバーには未送信です。復帰後に参加情報を確認します。"}</p>
          {mismatch && <button className="secondary" onClick={dismissMismatch}>未確認の停止記録を破棄</button>}</div>
        : connection === "loading" ? <p>参加状況を確認中…</p>
        : !r ? <Entry blocked={blocked}/>
        : r.safetyStopped ? <div role="alert"><h2>安全停止中</h2><p>サーバーで停止を確認しました。この対戦は再開できません。</p></div>
        : unsupported ? <><h2>対戦を表示できません</h2><p>対戦の形式または記録を確認してください。</p></>
        : game ? <Play key={r.id + game.tick} room={r} game={game} blocked={blocked}/>
        : r.paired ? <Ready room={r} blocked={blocked}/>
        : <Invite key={r.id} code={r.invitation!}/>}
        {notice && !stop && <p className="notice" role="status">{notice}</p>}
        {r && !stop && (!game || game.status === "ended") && <Exit key={r.id + phase} room={r} blocked={blocked}/>}
      </section>
    </main>
    <footer><span>KEIHAN TAG LAB</span><div/>模擬対戦　／　実際の位置情報は使いません</footer>
    {safety && <div className="safety"><span>一度停止すると再開できません</span>
      <button onClick={stopNow}><b aria-hidden="true">■</b> 安全停止</button></div>}
  </div>;
}
connect();
createRoot(document.getElementById("root")!).render(<App/>);
