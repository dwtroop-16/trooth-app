import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Trophy, Grid3x3, Users, ClipboardList, BarChart3, Settings,
  Lock, Unlock, Shuffle, Download, Printer, Check, X, Pencil,
  Plus, Trash2, Target, AlertTriangle, CircleDollarSign, Goal
} from "lucide-react";

/* ------------------------------------------------------------------ */
/*  Winning Goal Boxes — World Cup squares pool, single-admin tool     */
/*  Design: "matchday operations console". Dark scoreboard chrome,     */
/*  light workspace, gold = money/winners, mono numerals = scoreboard. */
/* ------------------------------------------------------------------ */

const C = {
  ink: "#0C1A26", inkSoft: "#15293A", inkLine: "#23394B",
  pitch: "#157F4B", pitchBright: "#2BD46F",
  gold: "#E0A93B", goldSoft: "#F6E2AE",
  chalk: "#CBD4DA", paper: "#F3F6F2", paperAlt: "#E9EDE7",
  danger: "#C2410C", muted: "#5C6B77", line: "#E0E5DE", white: "#FFFFFF",
};

const ROUNDS = [
  { key: "R32",   name: "Round of 32",    games: 16, payout: 10  },
  { key: "R16",   name: "Round of 16",    games: 8,  payout: 20  },
  { key: "QF",    name: "Quarterfinals",  games: 4,  payout: 50  },
  { key: "SF",    name: "Semifinals",     games: 2,  payout: 100 },
  { key: "3RD",   name: "3rd Place Match",games: 1,  payout: 80  },
  { key: "FINAL", name: "Final",          games: 1,  payout: 200 },
];
const ROUND_BY_KEY = Object.fromEntries(ROUNDS.map(r => [r.key, r]));

const STORAGE_KEY = "wgb_state_v1";
const uid = () => Math.random().toString(36).slice(2, 9);
const lastDigit = (n) => (((Number(n) % 10) + 10) % 10);
const money = (n) => "$" + Number(n || 0).toLocaleString("en-US");

/* ---------- persistence (degrades gracefully outside Claude) ------- */
const hasStore = typeof window !== "undefined" && window.storage;
async function loadState() {
  if (!hasStore) return null;
  try { const r = await window.storage.get(STORAGE_KEY); return r ? JSON.parse(r.value) : null; }
  catch { return null; }
}
async function saveState(s) {
  if (!hasStore) return;
  try { await window.storage.set(STORAGE_KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

// Public board snapshot lives in SHARED storage (visible to everyone who opens
// this app), but holds only privacy-safe fields — never phone, email, payment, or owed.
const PUBLIC_KEY = "wgb_public_v1";
async function savePublicSnapshot(snap) {
  if (!hasStore) return;
  try { await window.storage.set(PUBLIC_KEY, JSON.stringify(snap), true); } catch { /* ignore */ }
}
async function loadPublicSnapshot() {
  if (!hasStore) return null;
  try { const r = await window.storage.get(PUBLIC_KEY, true); return r ? JSON.parse(r.value) : null; }
  catch { return null; }
}

/* ---------- initial / generators ---------------------------------- */
function emptyBoxes() {
  const b = {};
  for (let r = 0; r < 10; r++) for (let c = 0; c < 10; c++) b[`${r}-${c}`] = null;
  return b;
}
function generateMatches() {
  const out = [];
  ROUNDS.forEach((rd) => {
    for (let i = 1; i <= rd.games; i++) {
      out.push({
        id: uid(), round: rd.key, payout: rd.payout, gameNo: i,
        teamA: "", teamB: "", kickoff: "",
        status: "scheduled",           // scheduled | final
        scoreA: "", scoreB: "",
        isShootout: false,
        scorerName: "", jerseyNumber: "", goalMinute: "",
        penaltyTaker: "", penaltyJersey: "", penaltyRound: "",
        payoutStatus: "pending",       // pending | paid
      });
    }
  });
  return out;
}
function defaultState() {
  return {
    tournament: { name: "World Cup 2026", pricePerBox: 10 },
    players: [],
    boxes: emptyBoxes(),
    board: { rowDigits: null, colDigits: null, numbersAssigned: false, locked: false },
    matches: generateMatches(),
  };
}

/* ---------- winner derivation ------------------------------------- */
// Convention: TOP (columns) = jersey digit · SIDE (rows) = minute / penalty-round digit
function winningDigits(m) {
  if (!m || m.status !== "final") return null;
  if (m.isShootout) {
    if (m.penaltyJersey === "" || m.penaltyRound === "") return null;
    return { col: lastDigit(m.penaltyJersey), row: lastDigit(m.penaltyRound) };
  }
  if (m.jerseyNumber === "" || m.goalMinute === "") return null;
  return { col: lastDigit(m.jerseyNumber), row: lastDigit(m.goalMinute) };
}
function deriveWinner(m, board, boxes) {
  const d = winningDigits(m);
  if (!d) return null;
  if (!board.numbersAssigned || !board.colDigits) return { digits: d, boxKey: null, playerId: null };
  const c = board.colDigits.indexOf(d.col);
  const r = board.rowDigits.indexOf(d.row);
  if (c < 0 || r < 0) return { digits: d, boxKey: null, playerId: null };
  const boxKey = `${r}-${c}`;
  return { digits: d, boxKey, r, c, playerId: boxes[boxKey] ?? null };
}

// Build the privacy-safe board players are allowed to see.
function buildPublicSnapshot(state, d) {
  const { tournament, board, boxes, matches, players } = state;
  const cells = {};
  Object.entries(boxes).forEach(([k, pid]) => {
    cells[k] = pid && d.playersById[pid] ? d.playersById[pid].name : null;
  });
  const finals = [];
  ROUNDS.forEach(rd => {
    matches.filter(m => m.round === rd.key && m.status === "final").forEach(m => {
      const w = deriveWinner(m, board, boxes);
      const winnerName = w && w.playerId && d.playersById[w.playerId] ? d.playersById[w.playerId].name : null;
      finals.push({
        round: rd.key, roundName: rd.name, teamA: m.teamA, teamB: m.teamB,
        scoreA: m.scoreA, scoreB: m.scoreB, isShootout: m.isShootout,
        col: w ? w.digits.col : null, row: w ? w.digits.row : null,
        winnerName, payout: m.payout, payoutStatus: m.payoutStatus,
      });
    });
  });
  const leaderboard = players.map(p => ({
    name: p.name, boxes: d.boxesByPlayer[p.id] || 0, winnings: d.winningsByPlayer[p.id] || 0,
  })).filter(x => x.boxes > 0).sort((a, b) => b.winnings - a.winnings || b.boxes - a.boxes);
  return {
    name: tournament.name, pricePerBox: tournament.pricePerBox,
    soldCount: Object.values(boxes).filter(Boolean).length,
    prizePool: matches.reduce((a, m) => a + m.payout, 0),
    paidOut: d.finance.paidOut,
    board: { numbersAssigned: board.numbersAssigned, locked: board.locked, rowDigits: board.rowDigits, colDigits: board.colDigits },
    cells, winners: d.winnersByBox, matches: finals, leaderboard, updatedAt: Date.now(),
  };
}
const initialsOf = (name) => name ? name.split(/\s+/).map(w => w[0]).join("").slice(0, 3).toUpperCase() : "";

/* ================================================================== */
/*  Small UI primitives                                                */
/* ================================================================== */
function Btn({ children, onClick, kind = "ghost", size = "md", disabled, style, title, type }) {
  const base = {
    display: "inline-flex", alignItems: "center", gap: 7, justifyContent: "center",
    fontWeight: 600, borderRadius: 9, cursor: disabled ? "not-allowed" : "pointer",
    border: "1px solid transparent", whiteSpace: "nowrap", transition: "filter .12s",
    opacity: disabled ? 0.5 : 1,
    padding: size === "sm" ? "6px 11px" : "9px 15px",
    fontSize: size === "sm" ? 12.5 : 14,
  };
  const kinds = {
    primary: { background: C.pitch, color: "#fff" },
    gold:    { background: C.gold, color: C.ink },
    dark:    { background: C.ink, color: "#fff" },
    ghost:   { background: "#fff", color: C.ink, borderColor: C.line },
    danger:  { background: "#fff", color: C.danger, borderColor: "#EAD0C2" },
  };
  return (
    <button type={type || "button"} title={title} onClick={onClick} disabled={disabled}
      onMouseDown={(e) => e.currentTarget.style.filter = "brightness(.94)"}
      onMouseUp={(e) => e.currentTarget.style.filter = "none"}
      onMouseLeave={(e) => e.currentTarget.style.filter = "none"}
      style={{ ...base, ...kinds[kind], ...style }}>
      {children}
    </button>
  );
}

function Field({ label, children, hint }) {
  return (
    <label style={{ display: "block" }}>
      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase",
        color: C.muted, marginBottom: 5 }}>{label}</div>
      {children}
      {hint && <div style={{ fontSize: 11.5, color: C.muted, marginTop: 4 }}>{hint}</div>}
    </label>
  );
}
const inputStyle = {
  width: "100%", padding: "9px 11px", borderRadius: 8, border: `1px solid ${C.line}`,
  fontSize: 14, color: C.ink, background: "#fff", outline: "none", boxSizing: "border-box",
};
function TextInput(props) {
  return <input {...props} style={{ ...inputStyle, ...(props.style || {}) }}
    onFocus={(e) => e.target.style.borderColor = C.pitch}
    onBlur={(e) => e.target.style.borderColor = C.line} />;
}

function Modal({ open, onClose, title, children, width = 560 }) {
  if (!open) return null;
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(8,18,28,.55)",
      display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "5vh 14px", zIndex: 50, overflowY: "auto" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: width, background: C.paper,
        borderRadius: 16, boxShadow: "0 24px 70px rgba(8,18,28,.4)", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "15px 18px", background: C.ink }}>
          <div style={{ color: "#fff", fontWeight: 700, fontSize: 15 }}>{title}</div>
          <button onClick={onClose} style={{ background: "transparent", border: "none", color: "#9fb2c0", cursor: "pointer" }}>
            <X size={20} />
          </button>
        </div>
        <div style={{ padding: 18 }}>{children}</div>
      </div>
    </div>
  );
}

function Stat({ label, value, accent = C.gold, sub }) {
  return (
    <div style={{ flex: "1 1 120px", minWidth: 120 }}>
      <div style={{ fontSize: 10.5, letterSpacing: ".08em", textTransform: "uppercase", color: "#8aa0b0", fontWeight: 700 }}>{label}</div>
      <div className="font-mono" style={{ fontSize: 22, fontWeight: 700, color: accent, lineHeight: 1.15, marginTop: 2 }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: "#7f95a5" }}>{sub}</div>}
    </div>
  );
}

function Card({ children, style }) {
  return <div style={{ background: "#fff", border: `1px solid ${C.line}`, borderRadius: 14, ...style }}>{children}</div>;
}
function SectionTitle({ icon, children, right }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14, gap: 10, flexWrap: "wrap" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
        <span style={{ color: C.pitch }}>{icon}</span>
        <h2 style={{ fontSize: 19, fontWeight: 800, color: C.ink, letterSpacing: "-.01em", margin: 0 }}>{children}</h2>
      </div>
      {right}
    </div>
  );
}

/* ================================================================== */
/*  BOARD                                                              */
/* ================================================================== */
function BoardView({ state, setState, winnersByBox, playersById }) {
  const { boxes, board, players, tournament } = state;
  const [selPlayer, setSelPlayer] = useState(players[0]?.id || "");
  const sold = Object.values(boxes).filter(Boolean).length;
  const canEdit = !board.locked;
  const cellRef = useRef(null);

  useEffect(() => { if (!players.find(p => p.id === selPlayer)) setSelPlayer(players[0]?.id || ""); }, [players]);

  function clickBox(key) {
    if (!canEdit) return;
    setState(s => {
      const nb = { ...s.boxes };
      nb[key] = nb[key] === selPlayer ? null : (selPlayer || null);
      return { ...s, boxes: nb };
    });
  }
  function assignNumbers() {
    const shuffle = () => [0,1,2,3,4,5,6,7,8,9].sort(() => Math.random() - 0.5);
    setState(s => ({ ...s, board: { ...s.board, rowDigits: shuffle(), colDigits: shuffle(), numbersAssigned: true } }));
  }
  function toggleLock() { setState(s => ({ ...s, board: { ...s.board, locked: !s.board.locked } })); }

  const initials = (p) => p ? p.name.split(/\s+/).map(w => w[0]).join("").slice(0, 3).toUpperCase() : "";

  return (
    <div>
      <SectionTitle icon={<Grid3x3 size={20} />} children="Box Board"
        right={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Btn size="sm" kind="ghost" onClick={() => exportBoardPNG(state, winnersByBox, playersById)}><Download size={15}/> PNG</Btn>
            <Btn size="sm" kind="ghost" onClick={() => window.print()}><Printer size={15}/> Print / PDF</Btn>
          </div>
        }
      />

      {/* control strip */}
      <Card style={{ padding: 14, marginBottom: 16 }}>
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div style={{ flex: "1 1 220px" }}>
            <Field label="Paint boxes for player">
              {players.length === 0 ? (
                <div style={{ fontSize: 13, color: C.muted }}>Add players first, then tap boxes to assign them.</div>
              ) : (
                <select value={selPlayer} onChange={(e) => setSelPlayer(e.target.value)} disabled={!canEdit} style={inputStyle}>
                  {players.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              )}
            </Field>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Btn kind="dark" onClick={assignNumbers} disabled={board.locked}>
              <Shuffle size={16}/> {board.numbersAssigned ? "Re-roll numbers" : "Assign numbers"}
            </Btn>
            <Btn kind={board.locked ? "gold" : "primary"} onClick={toggleLock} disabled={!board.numbersAssigned}>
              {board.locked ? <><Unlock size={16}/> Unlock</> : <><Lock size={16}/> Lock board</>}
            </Btn>
          </div>
        </div>
        <div style={{ marginTop: 10, fontSize: 12.5, color: C.muted, display: "flex", gap: 16, flexWrap: "wrap" }}>
          <span><b className="font-mono" style={{ color: C.ink }}>{sold}/100</b> boxes sold</span>
          <span><b className="font-mono" style={{ color: C.ink }}>{money(sold * tournament.pricePerBox)}</b> if all paid</span>
          <span>{board.locked ? "Board locked — results will resolve to owners."
            : board.numbersAssigned ? "Numbers rolled. Lock the board to freeze it."
            : "Sell boxes, then assign the side & top numbers."}</span>
        </div>
      </Card>

      {/* the grid — the signature element */}
      <div style={{ overflowX: "auto", paddingBottom: 8 }}>
        <div id="board-print" style={{ display: "inline-block", background: C.ink, padding: 16, borderRadius: 14 }}>
          <div style={{ color: C.goldSoft, fontWeight: 800, letterSpacing: ".02em", marginBottom: 4 }}>{tournament.name}</div>
          <div style={{ color: "#8aa0b0", fontSize: 11, marginBottom: 12, letterSpacing: ".04em" }}>
            TOP = scorer jersey digit · SIDE = goal-minute / penalty-round digit
          </div>
          <div style={{ display: "grid", gridTemplateColumns: `40px repeat(10, 56px)` }}>
            {/* corner */}
            <div />
            {/* top header */}
            {Array.from({ length: 10 }).map((_, c) => (
              <div key={"top" + c} className="font-mono" style={{ height: 34, display: "flex", alignItems: "center",
                justifyContent: "center", color: C.goldSoft, fontWeight: 700, fontSize: 16 }}>
                {board.numbersAssigned ? board.colDigits[c] : "·"}
              </div>
            ))}
            {/* rows */}
            {Array.from({ length: 10 }).map((_, r) => (
              <React.Fragment key={"row" + r}>
                <div className="font-mono" style={{ width: 40, display: "flex", alignItems: "center",
                  justifyContent: "center", color: C.goldSoft, fontWeight: 700, fontSize: 16 }}>
                  {board.numbersAssigned ? board.rowDigits[r] : "·"}
                </div>
                {Array.from({ length: 10 }).map((_, c) => {
                  const key = `${r}-${c}`;
                  const owner = playersById[boxes[key]];
                  const win = winnersByBox[key];
                  return (
                    <button key={key} ref={cellRef} onClick={() => clickBox(key)}
                      style={{
                        width: 56, height: 56, border: `1px solid ${C.inkLine}`,
                        background: win ? C.gold : (owner ? C.inkSoft : "transparent"),
                        color: win ? C.ink : (owner ? "#dfe8ee" : "#3a4f60"),
                        cursor: canEdit ? "pointer" : "default", padding: 2,
                        display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
                        position: "relative",
                      }}>
                      <span className="font-mono" style={{ fontSize: 12.5, fontWeight: 700, lineHeight: 1 }}>
                        {win ? initials(owner) || "—" : initials(owner)}
                      </span>
                      {win && <span style={{ fontSize: 8, fontWeight: 800, marginTop: 2, letterSpacing: ".04em" }}>{win.join(" ")}</span>}
                    </button>
                  );
                })}
              </React.Fragment>
            ))}
          </div>
        </div>
      </div>

      {/* legend */}
      <div style={{ display: "flex", gap: 18, marginTop: 12, fontSize: 12, color: C.muted, flexWrap: "wrap" }}>
        <Legend color={C.inkSoft} label="Owned box" />
        <Legend color={C.gold} label="Winning box (with round)" />
        <Legend color="transparent" label="Open box" border />
      </div>
    </div>
  );
}
function Legend({ color, label, border }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
      <span style={{ width: 16, height: 16, borderRadius: 4, background: color, border: border ? `1px solid ${C.chalk}` : "none" }} />
      {label}
    </span>
  );
}

/* ================================================================== */
/*  PLAYERS                                                            */
/* ================================================================== */
function PlayersView({ state, setState, boxesByPlayer, winningsByPlayer }) {
  const { players, tournament } = state;
  const [edit, setEdit] = useState(null); // player or {} for new

  function save(p) {
    setState(s => {
      const exists = s.players.find(x => x.id === p.id);
      const players = exists ? s.players.map(x => x.id === p.id ? p : x) : [...s.players, p];
      return { ...s, players };
    });
    setEdit(null);
  }
  function remove(id) {
    setState(s => {
      const boxes = { ...s.boxes };
      Object.keys(boxes).forEach(k => { if (boxes[k] === id) boxes[k] = null; });
      return { ...s, boxes, players: s.players.filter(p => p.id !== id) };
    });
  }
  function togglePaid(id) {
    setState(s => ({ ...s, players: s.players.map(p => p.id === id ? { ...p, paid: !p.paid } : p) }));
  }

  return (
    <div>
      <SectionTitle icon={<Users size={20} />} children="Players"
        right={<Btn kind="primary" onClick={() => setEdit({ id: uid(), name: "", phone: "", email: "", paid: false })}><Plus size={16}/> Add player</Btn>}
      />
      {players.length === 0 ? (
        <Card style={{ padding: 28, textAlign: "center", color: C.muted }}>
          <Users size={26} style={{ color: C.chalk }} />
          <div style={{ marginTop: 8, fontWeight: 600, color: C.ink }}>No players yet</div>
          <div style={{ fontSize: 13.5 }}>Add the people buying boxes. You can assign their boxes on the Board tab.</div>
        </Card>
      ) : (
        <Card style={{ overflow: "hidden" }}>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5, minWidth: 640 }}>
              <thead>
                <tr style={{ background: C.paperAlt, textAlign: "left", color: C.muted }}>
                  {["Player", "Contact", "Boxes", "Owed", "Won", "Payment", ""].map((h, i) =>
                    <th key={i} style={{ padding: "10px 12px", fontWeight: 700, fontSize: 11.5, letterSpacing: ".04em", textTransform: "uppercase" }}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {players.map(p => {
                  const nBox = boxesByPlayer[p.id] || 0;
                  const owed = nBox * tournament.pricePerBox;
                  const won = winningsByPlayer[p.id] || 0;
                  return (
                    <tr key={p.id} style={{ borderTop: `1px solid ${C.line}` }}>
                      <td style={{ padding: "11px 12px", fontWeight: 600, color: C.ink }}>{p.name || "—"}</td>
                      <td style={{ padding: "11px 12px", color: C.muted }}>
                        <div>{p.phone}</div><div style={{ fontSize: 12 }}>{p.email}</div>
                      </td>
                      <td className="font-mono" style={{ padding: "11px 12px" }}>{nBox}</td>
                      <td className="font-mono" style={{ padding: "11px 12px" }}>{money(owed)}</td>
                      <td className="font-mono" style={{ padding: "11px 12px", color: won ? C.pitch : C.muted, fontWeight: won ? 700 : 400 }}>{money(won)}</td>
                      <td style={{ padding: "11px 12px" }}>
                        <button onClick={() => togglePaid(p.id)} style={{
                          border: "none", cursor: "pointer", borderRadius: 20, padding: "4px 11px", fontSize: 12, fontWeight: 700,
                          background: p.paid ? "#e3f3ea" : "#fbe9df", color: p.paid ? C.pitch : C.danger }}>
                          {p.paid ? "Paid" : "Unpaid"}
                        </button>
                      </td>
                      <td style={{ padding: "11px 12px", textAlign: "right", whiteSpace: "nowrap" }}>
                        <button onClick={() => setEdit(p)} style={iconBtn}><Pencil size={15} /></button>
                        <button onClick={() => remove(p.id)} style={{ ...iconBtn, color: C.danger }}><Trash2 size={15} /></button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit && state.players.find(p => p.id === edit.id) ? "Edit player" : "Add player"}>
        {edit && <PlayerForm player={edit} onSave={save} onCancel={() => setEdit(null)} />}
      </Modal>
    </div>
  );
}
const iconBtn = { background: "transparent", border: "none", cursor: "pointer", color: C.muted, padding: 6 };

function PlayerForm({ player, onSave, onCancel }) {
  const [f, setF] = useState(player);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <div style={{ display: "grid", gap: 13 }}>
      <Field label="Name"><TextInput value={f.name} onChange={set("name")} placeholder="Jordan Reyes" /></Field>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 13 }}>
        <Field label="Phone"><TextInput value={f.phone} onChange={set("phone")} placeholder="(555) 010-2233" /></Field>
        <Field label="Email"><TextInput value={f.email} onChange={set("email")} placeholder="jordan@email.com" /></Field>
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 14, color: C.ink, cursor: "pointer" }}>
        <input type="checkbox" checked={!!f.paid} onChange={(e) => setF({ ...f, paid: e.target.checked })} style={{ width: 17, height: 17 }} />
        Marked as paid
      </label>
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 4 }}>
        <Btn kind="ghost" onClick={onCancel}>Cancel</Btn>
        <Btn kind="primary" onClick={() => f.name.trim() && onSave(f)}><Check size={16}/> Save player</Btn>
      </div>
    </div>
  );
}

/* ================================================================== */
/*  MATCHES + RESULTS                                                  */
/* ================================================================== */
function MatchesView({ state, setState, playersById }) {
  const { matches, board, boxes } = state;
  const [edit, setEdit] = useState(null);

  function updateMatch(id, patch) {
    setState(s => ({ ...s, matches: s.matches.map(m => m.id === id ? { ...m, ...patch } : m) }));
  }
  function saveResult(m) { updateMatch(m.id, m); setEdit(null); }

  const grouped = ROUNDS.map(rd => ({ rd, list: matches.filter(m => m.round === rd.key) }));

  return (
    <div>
      <SectionTitle icon={<ClipboardList size={20} />} children="Matches & Results" />
      <div style={{ display: "grid", gap: 18 }}>
        {grouped.map(({ rd, list }) => (
          <div key={rd.key}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 8 }}>
              <h3 style={{ margin: 0, fontSize: 14.5, fontWeight: 800, color: C.ink }}>{rd.name}</h3>
              <span className="font-mono" style={{ fontSize: 12, color: C.gold, fontWeight: 700 }}>{money(rd.payout)}/game</span>
              <span style={{ fontSize: 12, color: C.muted }}>· {list.filter(m => m.status === "final").length}/{list.length} final</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(280px,1fr))", gap: 10 }}>
              {list.map(m => (
                <MatchCard key={m.id} m={m} board={board} boxes={boxes} playersById={playersById}
                  onEdit={() => setEdit(m)} onTogglePayout={() => updateMatch(m.id, { payoutStatus: m.payoutStatus === "paid" ? "pending" : "paid" })} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title="Enter match result" width={620}>
        {edit && <ResultForm match={edit} onSave={saveResult} onCancel={() => setEdit(null)}
          board={board} boxes={boxes} playersById={playersById} />}
      </Modal>
    </div>
  );
}

function MatchCard({ m, board, boxes, playersById, onEdit, onTogglePayout }) {
  const w = m.status === "final" ? deriveWinner(m, board, boxes) : null;
  const owner = w && w.playerId ? playersById[w.playerId] : null;
  const final = m.status === "final";
  return (
    <Card style={{ padding: 13, borderColor: final ? C.line : C.line, opacity: 1 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: C.muted }}>Game {m.gameNo}</span>
        <span className="font-mono" style={{ fontSize: 12, fontWeight: 700, color: C.gold }}>{money(m.payout)}</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span style={{ fontWeight: 700, color: C.ink, fontSize: 14 }}>{m.teamA || "Team A"}</span>
        <span className="font-mono" style={{ fontSize: 16, fontWeight: 800, color: final ? C.ink : C.chalk }}>
          {final ? `${m.scoreA}–${m.scoreB}` : "vs"}
        </span>
        <span style={{ fontWeight: 700, color: C.ink, fontSize: 14, textAlign: "right" }}>{m.teamB || "Team B"}</span>
      </div>
      {m.kickoff && <div style={{ fontSize: 11.5, color: C.muted, marginTop: 4 }}>{m.kickoff}</div>}

      {final && w && (
        <div style={{ marginTop: 9, padding: "8px 10px", borderRadius: 9, background: C.paperAlt }}>
          <div style={{ fontSize: 11, color: C.muted, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".05em" }}>
            Winning square {m.isShootout ? "(shootout)" : ""}
          </div>
          <div className="font-mono" style={{ fontSize: 15, fontWeight: 800, color: C.ink }}>
            jersey {w.digits.col} · {m.isShootout ? "round" : "minute"} {w.digits.row}
          </div>
          <div style={{ fontSize: 13, marginTop: 2, color: owner ? C.pitch : C.muted, fontWeight: owner ? 700 : 400 }}>
            {board.numbersAssigned
              ? (owner ? <><Trophy size={13} style={{ verticalAlign: -2 }} /> {owner.name}</> : "Open box — no owner")
              : "Lock the board to resolve the owner"}
          </div>
        </div>
      )}

      <div style={{ display: "flex", gap: 7, marginTop: 10, flexWrap: "wrap" }}>
        <Btn size="sm" kind={final ? "ghost" : "primary"} onClick={onEdit}>
          <Pencil size={14}/> {final ? "Edit result" : "Enter result"}
        </Btn>
        {final && owner && (
          <button onClick={onTogglePayout} style={{
            border: "none", cursor: "pointer", borderRadius: 8, padding: "6px 11px", fontSize: 12.5, fontWeight: 700,
            background: m.payoutStatus === "paid" ? "#e3f3ea" : "#fff4e0", color: m.payoutStatus === "paid" ? C.pitch : C.gold }}>
            {m.payoutStatus === "paid" ? "Payout paid" : "Mark paid"}
          </button>
        )}
      </div>
    </Card>
  );
}

function ResultForm({ match, onSave, onCancel, board, boxes, playersById }) {
  const [f, setF] = useState({ ...match, status: "final" });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const preview = deriveWinner({ ...f, status: "final" }, board, boxes);
  const owner = preview && preview.playerId ? playersById[preview.playerId] : null;

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Team A"><TextInput value={f.teamA} onChange={set("teamA")} placeholder="Brazil" /></Field>
        <Field label="Team B"><TextInput value={f.teamB} onChange={set("teamB")} placeholder="Argentina" /></Field>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
        <Field label="Score A"><TextInput type="number" value={f.scoreA} onChange={set("scoreA")} /></Field>
        <Field label="Score B"><TextInput type="number" value={f.scoreB} onChange={set("scoreB")} /></Field>
        <Field label="Kickoff (text)"><TextInput value={f.kickoff} onChange={set("kickoff")} placeholder="Jun 28, 8pm" /></Field>
      </div>

      <label style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 14, color: C.ink, cursor: "pointer" }}>
        <input type="checkbox" checked={f.isShootout} onChange={(e) => setF({ ...f, isShootout: e.target.checked })} style={{ width: 17, height: 17 }} />
        Decided by penalty shootout
      </label>

      {!f.isShootout ? (
        <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr 1fr", gap: 12 }}>
          <Field label="Winning-goal scorer"><TextInput value={f.scorerName} onChange={set("scorerName")} placeholder="Vinícius" /></Field>
          <Field label="Jersey #" hint="Top axis"><TextInput type="number" value={f.jerseyNumber} onChange={set("jerseyNumber")} /></Field>
          <Field label="Goal minute" hint="Side axis"><TextInput type="number" value={f.goalMinute} onChange={set("goalMinute")} /></Field>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr 1fr", gap: 12 }}>
          <Field label="Decisive penalty taker"><TextInput value={f.penaltyTaker} onChange={set("penaltyTaker")} placeholder="Messi" /></Field>
          <Field label="Jersey #" hint="Top axis"><TextInput type="number" value={f.penaltyJersey} onChange={set("penaltyJersey")} /></Field>
          <Field label="Penalty round" hint="Side axis"><TextInput type="number" value={f.penaltyRound} onChange={set("penaltyRound")} /></Field>
        </div>
      )}

      {/* live winning-square preview */}
      <div style={{ background: C.ink, borderRadius: 11, padding: "13px 15px", color: "#fff" }}>
        <div style={{ fontSize: 11, letterSpacing: ".07em", textTransform: "uppercase", color: "#8aa0b0", fontWeight: 700 }}>Auto-calculated winning square</div>
        {preview ? (
          <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 4, flexWrap: "wrap" }}>
            <span className="font-mono" style={{ fontSize: 24, fontWeight: 800, color: C.goldSoft }}>
              {preview.digits.col} · {preview.digits.row}
            </span>
            <span style={{ fontSize: 13, color: "#aebecb" }}>
              jersey digit <b className="font-mono" style={{ color: "#fff" }}>{preview.digits.col}</b> (top),
              {" "}{f.isShootout ? "round" : "minute"} digit <b className="font-mono" style={{ color: "#fff" }}>{preview.digits.row}</b> (side)
            </span>
            <span style={{ fontSize: 13, fontWeight: 700, color: owner ? C.pitchBright : "#8aa0b0" }}>
              {board.numbersAssigned ? (owner ? `→ ${owner.name}` : "→ open box") : "→ lock board to resolve"}
            </span>
          </div>
        ) : (
          <div style={{ marginTop: 4, fontSize: 13, color: "#8aa0b0" }}>Enter a jersey number and minute/round to calculate.</div>
        )}
      </div>

      <div style={{ display: "flex", gap: 8, justifyContent: "space-between" }}>
        <Btn kind="ghost" onClick={() => onSave({ ...match, status: "scheduled" })}>Reset to scheduled</Btn>
        <div style={{ display: "flex", gap: 8 }}>
          <Btn kind="ghost" onClick={onCancel}>Cancel</Btn>
          <Btn kind="primary" onClick={() => onSave(f)}><Check size={16}/> Save result</Btn>
        </div>
      </div>
    </div>
  );
}

/* ================================================================== */
/*  REPORTS                                                            */
/* ================================================================== */
function ReportsView({ state, money: m, boxesByPlayer, winningsByPlayer, finance, playersById }) {
  const { players, matches, board, boxes, tournament } = state;

  function exportLedger() {
    const rows = [["Name","Phone","Email","Boxes","Owed","Paid","Winnings","Net"]];
    players.forEach(p => {
      const nBox = boxesByPlayer[p.id] || 0;
      const owed = nBox * tournament.pricePerBox;
      const won = winningsByPlayer[p.id] || 0;
      rows.push([p.name, p.phone, p.email, nBox, owed, p.paid ? "Yes" : "No", won, won - owed]);
    });
    downloadCSV("player-ledger.csv", rows);
  }
  function exportWinners() {
    const rows = [["Round","Game","Team A","Team B","Score","Shootout","WinSquare","Owner","Payout","Status"]];
    matches.filter(x => x.status === "final").forEach(x => {
      const w = deriveWinner(x, board, boxes);
      const owner = w && w.playerId ? playersById[w.playerId] : null;
      rows.push([ROUND_BY_KEY[x.round].name, x.gameNo, x.teamA, x.teamB, `${x.scoreA}-${x.scoreB}`,
        x.isShootout ? "Yes" : "No", w ? `${w.digits.col}/${w.digits.row}` : "",
        owner ? owner.name : "(open)", x.payout, x.payoutStatus]);
    });
    downloadCSV("match-winners.csv", rows);
  }

  return (
    <div>
      <SectionTitle icon={<BarChart3 size={20} />} children="Reports" />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12, marginBottom: 18 }}>
        <MoneyCard label="Collected" value={m(finance.collected)} note="from paid players" color={C.pitch} />
        <MoneyCard label="Outstanding in" value={m(finance.outstandingIn)} note="unpaid box money" color={C.danger} />
        <MoneyCard label="Paid out" value={m(finance.paidOut)} note="winners settled" color={C.ink} />
        <MoneyCard label="Pending out" value={m(finance.pendingOut)} note="owed to winners" color={C.gold} />
      </div>

      <Card style={{ overflow: "hidden", marginBottom: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 14px", borderBottom: `1px solid ${C.line}` }}>
          <b style={{ color: C.ink }}>Player ledger</b>
          <Btn size="sm" kind="ghost" onClick={exportLedger}><Download size={14}/> CSV</Btn>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 560 }}>
            <thead><tr style={{ background: C.paperAlt, color: C.muted, textAlign: "left" }}>
              {["Player","Boxes","Owed","Status","Winnings","Net"].map((h,i)=><th key={i} style={{ padding: "9px 12px", fontSize: 11, textTransform: "uppercase", letterSpacing: ".04em" }}>{h}</th>)}
            </tr></thead>
            <tbody>
              {players.length === 0 && <tr><td colSpan={6} style={{ padding: 16, color: C.muted }}>No players yet.</td></tr>}
              {players.map(p => {
                const nBox = boxesByPlayer[p.id] || 0, owed = nBox * tournament.pricePerBox, won = winningsByPlayer[p.id] || 0;
                return (
                  <tr key={p.id} style={{ borderTop: `1px solid ${C.line}` }}>
                    <td style={{ padding: "9px 12px", fontWeight: 600, color: C.ink }}>{p.name}</td>
                    <td className="font-mono" style={{ padding: "9px 12px" }}>{nBox}</td>
                    <td className="font-mono" style={{ padding: "9px 12px" }}>{m(owed)}</td>
                    <td style={{ padding: "9px 12px", color: p.paid ? C.pitch : C.danger, fontWeight: 700 }}>{p.paid ? "Paid" : "Unpaid"}</td>
                    <td className="font-mono" style={{ padding: "9px 12px", color: won ? C.pitch : C.muted }}>{m(won)}</td>
                    <td className="font-mono" style={{ padding: "9px 12px", fontWeight: 700, color: (won - owed) >= 0 ? C.pitch : C.ink }}>{m(won - owed)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card style={{ overflow: "hidden" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 14px", borderBottom: `1px solid ${C.line}` }}>
          <b style={{ color: C.ink }}>Match-by-match winners</b>
          <Btn size="sm" kind="ghost" onClick={exportWinners}><Download size={14}/> CSV</Btn>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 620 }}>
            <thead><tr style={{ background: C.paperAlt, color: C.muted, textAlign: "left" }}>
              {["Round","Match","Score","Square","Winner","Payout","Status"].map((h,i)=><th key={i} style={{ padding: "9px 12px", fontSize: 11, textTransform: "uppercase", letterSpacing: ".04em" }}>{h}</th>)}
            </tr></thead>
            <tbody>
              {matches.filter(x => x.status === "final").length === 0 &&
                <tr><td colSpan={7} style={{ padding: 16, color: C.muted }}>No results entered yet.</td></tr>}
              {matches.filter(x => x.status === "final").map(x => {
                const w = deriveWinner(x, board, boxes);
                const owner = w && w.playerId ? playersById[w.playerId] : null;
                return (
                  <tr key={x.id} style={{ borderTop: `1px solid ${C.line}` }}>
                    <td style={{ padding: "9px 12px", color: C.muted }}>{ROUND_BY_KEY[x.round].name}</td>
                    <td style={{ padding: "9px 12px", color: C.ink }}>{x.teamA} v {x.teamB}{x.isShootout ? " (pens)" : ""}</td>
                    <td className="font-mono" style={{ padding: "9px 12px" }}>{x.scoreA}–{x.scoreB}</td>
                    <td className="font-mono" style={{ padding: "9px 12px" }}>{w ? `${w.digits.col}/${w.digits.row}` : "—"}</td>
                    <td style={{ padding: "9px 12px", fontWeight: 700, color: owner ? C.pitch : C.muted }}>{owner ? owner.name : "(open box)"}</td>
                    <td className="font-mono" style={{ padding: "9px 12px", color: C.gold, fontWeight: 700 }}>{m(x.payout)}</td>
                    <td style={{ padding: "9px 12px", color: x.payoutStatus === "paid" ? C.pitch : C.gold, fontWeight: 700 }}>{x.payoutStatus}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
function MoneyCard({ label, value, note, color }) {
  return (
    <Card style={{ padding: 14 }}>
      <div style={{ fontSize: 11, letterSpacing: ".06em", textTransform: "uppercase", color: C.muted, fontWeight: 700 }}>{label}</div>
      <div className="font-mono" style={{ fontSize: 24, fontWeight: 800, color, marginTop: 3 }}>{value}</div>
      <div style={{ fontSize: 11.5, color: C.muted }}>{note}</div>
    </Card>
  );
}

/* ================================================================== */
/*  SETUP                                                              */
/* ================================================================== */
function SetupView({ state, setState }) {
  const { tournament, matches, board } = state;
  const totalScheduled = matches.reduce((a, m) => a + m.payout, 0);

  return (
    <div>
      <SectionTitle icon={<Settings size={20} />} children="Setup" />
      <Card style={{ padding: 16, marginBottom: 16 }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
          <Field label="Tournament name">
            <TextInput value={tournament.name} onChange={(e) => setState(s => ({ ...s, tournament: { ...s.tournament, name: e.target.value } }))} />
          </Field>
          <Field label="Price per box ($)">
            <TextInput type="number" value={tournament.pricePerBox}
              onChange={(e) => setState(s => ({ ...s, tournament: { ...s.tournament, pricePerBox: Number(e.target.value) || 0 } }))} />
          </Field>
        </div>
      </Card>

      <Card style={{ padding: 16, marginBottom: 16 }}>
        <b style={{ color: C.ink }}>Payout structure</b>
        <div style={{ marginTop: 10, display: "grid", gap: 6 }}>
          {ROUNDS.map(r => (
            <div key={r.key} style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5, padding: "4px 0", borderBottom: `1px solid ${C.line}` }}>
              <span style={{ color: C.ink }}>{r.name} <span style={{ color: C.muted }}>· {r.games} game{r.games > 1 ? "s" : ""}</span></span>
              <span className="font-mono" style={{ color: C.ink }}>{r.games} × {money(r.payout)} = <b style={{ color: C.gold }}>{money(r.games * r.payout)}</b></span>
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, fontWeight: 800, paddingTop: 6 }}>
            <span style={{ color: C.ink }}>Total prize pool</span>
            <span className="font-mono" style={{ color: C.pitch }}>{money(totalScheduled)}</span>
          </div>
        </div>
      </Card>

      <Card style={{ padding: 16, borderColor: "#EAD0C2" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, color: C.danger, marginBottom: 8 }}>
          <AlertTriangle size={17} /><b>Danger zone</b>
        </div>
        <div style={{ fontSize: 13, color: C.muted, marginBottom: 12 }}>
          Regenerating matches clears all entered results. Resetting wipes everything (players, boxes, board, results).
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Btn kind="danger" onClick={() => { if (confirm("Regenerate the 32-game bracket? Results will be cleared.")) setState(s => ({ ...s, matches: generateMatches() })); }}>
            Regenerate bracket
          </Btn>
          <Btn kind="danger" onClick={() => { if (confirm("Reset numbers & unlock the board?")) setState(s => ({ ...s, board: { rowDigits: null, colDigits: null, numbersAssigned: false, locked: false } })); }}>
            Reset board numbers
          </Btn>
          <Btn kind="danger" onClick={() => { if (confirm("Erase ALL data? This cannot be undone.")) setState(defaultState()); }}>
            Reset everything
          </Btn>
        </div>
      </Card>
    </div>
  );
}

/* ================================================================== */
/*  Helpers: CSV + PNG export                                          */
/* ================================================================== */
function downloadCSV(filename, rows) {
  const esc = (v) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = rows.map(r => r.map(esc).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function exportBoardPNG(state, winnersByBox, playersById) {
  const { boxes, board, tournament } = state;
  const cell = 64, head = 48, pad = 26, top = 70;
  const W = pad * 2 + head + cell * 10;
  const H = pad * 2 + top + head + cell * 10;
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = C.ink; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = C.goldSoft; ctx.font = "700 24px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(tournament.name + " — Winning Goal Boxes", pad, pad + 24);
  ctx.fillStyle = "#8aa0b0"; ctx.font = "13px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("TOP = jersey digit · SIDE = minute / penalty-round digit", pad, pad + 46);

  const ox = pad + head, oy = pad + top + head;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  // headers
  ctx.fillStyle = C.goldSoft; ctx.font = "700 22px ui-monospace, monospace";
  for (let c = 0; c < 10; c++) ctx.fillText(board.numbersAssigned ? board.colDigits[c] : "·", ox + c * cell + cell / 2, pad + top + head / 2 + 4);
  for (let r = 0; r < 10; r++) ctx.fillText(board.numbersAssigned ? board.rowDigits[r] : "·", pad + head / 2, oy + r * cell + cell / 2);
  // cells
  for (let r = 0; r < 10; r++) for (let c = 0; c < 10; c++) {
    const key = `${r}-${c}`, owner = playersById[boxes[key]], win = winnersByBox[key];
    const x = ox + c * cell, y = oy + r * cell;
    ctx.fillStyle = win ? C.gold : (owner ? C.inkSoft : "#0f2231");
    ctx.fillRect(x, y, cell - 2, cell - 2);
    ctx.strokeStyle = C.inkLine; ctx.strokeRect(x, y, cell - 2, cell - 2);
    if (owner) {
      ctx.fillStyle = win ? C.ink : "#dfe8ee";
      ctx.font = "700 13px ui-monospace, monospace";
      const ini = owner.name.split(/\s+/).map(w => w[0]).join("").slice(0, 3).toUpperCase();
      ctx.fillText(ini, x + cell / 2, y + cell / 2 - (win ? 6 : 0));
    }
    if (win) { ctx.fillStyle = C.ink; ctx.font = "800 9px ui-sans-serif, sans-serif"; ctx.fillText(win.join(" "), x + cell / 2, y + cell / 2 + 12); }
  }
  const a = document.createElement("a");
  a.href = cv.toDataURL("image/png"); a.download = "boxes-board.png"; a.click();
}

/* ================================================================== */
/*  PUBLIC / PLAYER BOARD (read-only)                                  */
/* ================================================================== */
function PublicBoardView({ liveSnap, onExit }) {
  const [snap, setSnap] = useState(liveSnap);
  useEffect(() => {
    let on = true;
    loadPublicSnapshot().then(s => { if (on && s) setSnap(s); });
    return () => { on = false; };
  }, []);

  const s = snap || liveSnap;
  const empty = !s || s.soldCount === 0;

  return (
    <div style={{ minHeight: "100vh", background: C.paper, fontFamily: "ui-sans-serif, system-ui, -apple-system, sans-serif", color: C.ink }}>
      <header style={{ background: C.ink, color: "#fff", padding: "16px 18px" }}>
        <div style={{ maxWidth: 760, margin: "0 auto" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 11, marginBottom: 12, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
              <div style={{ width: 38, height: 38, borderRadius: 10, background: C.pitch, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Goal size={22} color="#fff" />
              </div>
              <div>
                <div style={{ fontSize: 17, fontWeight: 800 }}>{s?.name || "Winning Goal Boxes"}</div>
                <div style={{ fontSize: 12, color: "#8aa0b0" }}>Player board · live results</div>
              </div>
            </div>
            {onExit && (
              <button onClick={onExit} style={{ display: "flex", alignItems: "center", gap: 6, background: "transparent",
                border: `1px solid ${C.inkLine}`, color: "#aebecb", borderRadius: 9, padding: "8px 12px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                <Lock size={14} /> Admin
              </button>
            )}
          </div>
          {!empty && (
            <div style={{ display: "flex", gap: 22, flexWrap: "wrap" }}>
              <Stat label="Boxes sold" value={`${s.soldCount}/100`} accent="#fff" />
              <Stat label="Prize pool" value={money(s.prizePool)} accent={C.gold} />
              <Stat label="Paid out" value={money(s.paidOut)} accent={C.pitchBright} />
            </div>
          )}
        </div>
      </header>

      <main style={{ maxWidth: 760, margin: "0 auto", padding: "20px 16px 60px" }}>
        {empty ? (
          <Card style={{ padding: 30, textAlign: "center", color: C.muted }}>
            <Grid3x3 size={26} style={{ color: C.chalk }} />
            <div style={{ marginTop: 8, fontWeight: 700, color: C.ink }}>The board isn't ready yet</div>
            <div style={{ fontSize: 13.5 }}>Once the admin sells boxes and locks the board, results will show up here.</div>
          </Card>
        ) : (
          <>
            {/* read-only grid */}
            <div style={{ overflowX: "auto", paddingBottom: 8 }}>
              <div style={{ display: "inline-block", background: C.ink, padding: 16, borderRadius: 14 }}>
                <div style={{ color: "#8aa0b0", fontSize: 11, marginBottom: 12, letterSpacing: ".04em" }}>
                  TOP = scorer jersey digit · SIDE = goal-minute / penalty-round digit
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "32px repeat(10, 50px)" }}>
                  <div />
                  {Array.from({ length: 10 }).map((_, c) => (
                    <div key={"t" + c} className="font-mono" style={{ height: 30, display: "flex", alignItems: "center", justifyContent: "center", color: C.goldSoft, fontWeight: 700, fontSize: 15 }}>
                      {s.board.numbersAssigned ? s.board.colDigits[c] : "·"}
                    </div>
                  ))}
                  {Array.from({ length: 10 }).map((_, r) => (
                    <React.Fragment key={"r" + r}>
                      <div className="font-mono" style={{ width: 32, display: "flex", alignItems: "center", justifyContent: "center", color: C.goldSoft, fontWeight: 700, fontSize: 15 }}>
                        {s.board.numbersAssigned ? s.board.rowDigits[r] : "·"}
                      </div>
                      {Array.from({ length: 10 }).map((_, c) => {
                        const key = `${r}-${c}`;
                        const name = s.cells[key];
                        const win = s.winners[key];
                        return (
                          <div key={key} style={{ width: 50, height: 50, border: `1px solid ${C.inkLine}`,
                            background: win ? C.gold : (name ? C.inkSoft : "transparent"),
                            color: win ? C.ink : (name ? "#dfe8ee" : "#3a4f60"),
                            display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
                            <span className="font-mono" style={{ fontSize: 11, fontWeight: 700, lineHeight: 1 }}>{initialsOf(name)}</span>
                            {win && <span style={{ fontSize: 7.5, fontWeight: 800, marginTop: 2 }}>{win.join(" ")}</span>}
                          </div>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </div>
              </div>
            </div>
            <div style={{ display: "flex", gap: 18, marginTop: 10, marginBottom: 22, fontSize: 12, color: C.muted, flexWrap: "wrap" }}>
              <Legend color={C.inkSoft} label="Taken" />
              <Legend color={C.gold} label="Winning box" />
              <Legend color="transparent" label="Open" border />
            </div>

            {/* leaderboard */}
            <Card style={{ overflow: "hidden", marginBottom: 18 }}>
              <div style={{ padding: "12px 14px", borderBottom: `1px solid ${C.line}`, fontWeight: 800, color: C.ink }}>Leaderboard</div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
                  <thead><tr style={{ background: C.paperAlt, color: C.muted, textAlign: "left" }}>
                    {["#", "Player", "Boxes", "Winnings"].map((h, i) => <th key={i} style={{ padding: "9px 12px", fontSize: 11, textTransform: "uppercase", letterSpacing: ".04em" }}>{h}</th>)}
                  </tr></thead>
                  <tbody>
                    {s.leaderboard.map((p, i) => (
                      <tr key={i} style={{ borderTop: `1px solid ${C.line}` }}>
                        <td className="font-mono" style={{ padding: "9px 12px", color: C.muted }}>{i + 1}</td>
                        <td style={{ padding: "9px 12px", fontWeight: 600, color: C.ink }}>{p.name}</td>
                        <td className="font-mono" style={{ padding: "9px 12px" }}>{p.boxes}</td>
                        <td className="font-mono" style={{ padding: "9px 12px", fontWeight: 700, color: p.winnings ? C.pitch : C.muted }}>{money(p.winnings)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            {/* results */}
            <Card style={{ overflow: "hidden" }}>
              <div style={{ padding: "12px 14px", borderBottom: `1px solid ${C.line}`, fontWeight: 800, color: C.ink }}>Results</div>
              {s.matches.length === 0 ? (
                <div style={{ padding: 16, color: C.muted, fontSize: 13.5 }}>No matches have finished yet.</div>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 520 }}>
                    <thead><tr style={{ background: C.paperAlt, color: C.muted, textAlign: "left" }}>
                      {["Round", "Match", "Score", "Square", "Winner", "Prize"].map((h, i) => <th key={i} style={{ padding: "9px 12px", fontSize: 11, textTransform: "uppercase", letterSpacing: ".04em" }}>{h}</th>)}
                    </tr></thead>
                    <tbody>
                      {s.matches.map((m, i) => (
                        <tr key={i} style={{ borderTop: `1px solid ${C.line}` }}>
                          <td style={{ padding: "9px 12px", color: C.muted }}>{m.roundName}</td>
                          <td style={{ padding: "9px 12px", color: C.ink }}>{m.teamA} v {m.teamB}{m.isShootout ? " (pens)" : ""}</td>
                          <td className="font-mono" style={{ padding: "9px 12px" }}>{m.scoreA}–{m.scoreB}</td>
                          <td className="font-mono" style={{ padding: "9px 12px" }}>{m.col != null ? `${m.col}/${m.row}` : "—"}</td>
                          <td style={{ padding: "9px 12px", fontWeight: 700, color: m.winnerName ? C.pitch : C.muted }}>{m.winnerName || "(open box)"}</td>
                          <td className="font-mono" style={{ padding: "9px 12px", color: C.gold, fontWeight: 700 }}>{money(m.payout)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
            <div style={{ textAlign: "center", fontSize: 11.5, color: C.muted, marginTop: 16 }}>
              Read-only · contact details and payment status stay private to the admin.
            </div>
          </>
        )}
      </main>
    </div>
  );
}

/* ================================================================== */
/*  APP SHELL                                                          */
/* ================================================================== */
const NAV = [
  { key: "board",   label: "Board",   icon: Grid3x3 },
  { key: "players", label: "Players", icon: Users },
  { key: "matches", label: "Matches", icon: ClipboardList },
  { key: "reports", label: "Reports", icon: BarChart3 },
  { key: "setup",   label: "Setup",   icon: Settings },
];

export default function App() {
  const [state, setState] = useState(null);
  const [tab, setTab] = useState("board");
  const [ready, setReady] = useState(false);
  const [viewMode, setViewMode] = useState(() =>
    (typeof window !== "undefined" && /#(player|board)/i.test(window.location.hash)) ? "player" : "admin");

  // hydrate
  useEffect(() => {
    let on = true;
    loadState().then(s => { if (on) { setState(s || defaultState()); setReady(true); } });
    return () => { on = false; };
  }, []);
  // persist
  useEffect(() => { if (ready && state) saveState(state); }, [state, ready]);

  const playersById = useMemo(() => {
    const o = {}; (state?.players || []).forEach(p => o[p.id] = p); return o;
  }, [state?.players]);

  const boxesByPlayer = useMemo(() => {
    const o = {}; Object.values(state?.boxes || {}).forEach(pid => { if (pid) o[pid] = (o[pid] || 0) + 1; }); return o;
  }, [state?.boxes]);

  // winners
  const { winnersByBox, winningsByPlayer } = useMemo(() => {
    const wbb = {}, wbp = {};
    if (state) state.matches.forEach(m => {
      if (m.status !== "final") return;
      const w = deriveWinner(m, state.board, state.boxes);
      if (!w || !w.boxKey) return;
      wbb[w.boxKey] = [...(wbb[w.boxKey] || []), ROUND_BY_KEY[m.round].key];
      if (w.playerId) wbp[w.playerId] = (wbp[w.playerId] || 0) + m.payout;
    });
    return { winnersByBox: wbb, winningsByPlayer: wbp };
  }, [state?.matches, state?.board, state?.boxes]);

  const finance = useMemo(() => {
    if (!state) return { collected: 0, outstandingIn: 0, paidOut: 0, pendingOut: 0 };
    const price = state.tournament.pricePerBox;
    let collected = 0, outstandingIn = 0;
    state.players.forEach(p => {
      const v = (boxesByPlayer[p.id] || 0) * price;
      if (p.paid) collected += v; else outstandingIn += v;
    });
    let paidOut = 0, pendingOut = 0;
    state.matches.forEach(m => {
      if (m.status !== "final") return;
      const w = deriveWinner(m, state.board, state.boxes);
      if (!w || !w.playerId) return;
      if (m.payoutStatus === "paid") paidOut += m.payout; else pendingOut += m.payout;
    });
    return { collected, outstandingIn, paidOut, pendingOut };
  }, [state, boxesByPlayer]);

  // Keep the privacy-safe public board in sync for anyone who opens this app.
  const publicSnap = useMemo(() => {
    if (!state) return null;
    return buildPublicSnapshot(state, { playersById, winnersByBox, winningsByPlayer, boxesByPlayer, finance });
  }, [state, playersById, winnersByBox, winningsByPlayer, boxesByPlayer, finance]);
  useEffect(() => { if (ready && publicSnap) savePublicSnapshot(publicSnap); }, [publicSnap, ready]);

  if (!ready || !state) {
    return <div style={{ minHeight: "100vh", background: C.paper, display: "flex", alignItems: "center", justifyContent: "center", color: C.muted }}>Loading…</div>;
  }

  if (viewMode === "player") return <PublicBoardView liveSnap={publicSnap} onExit={() => setViewMode("admin")} />;

  const soldCount = Object.values(state.boxes).filter(Boolean).length;

  return (
    <div style={{ minHeight: "100vh", background: C.paper, fontFamily: "ui-sans-serif, system-ui, -apple-system, sans-serif", color: C.ink }}>
      {/* scoreboard header */}
      <header style={{ background: C.ink, color: "#fff", padding: "14px 18px" }}>
        <div style={{ maxWidth: 1080, margin: "0 auto" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 11, marginBottom: 12, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
              <div style={{ width: 38, height: 38, borderRadius: 10, background: C.pitch, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Goal size={22} color="#fff" />
              </div>
              <div>
                <div style={{ fontSize: 17, fontWeight: 800, letterSpacing: "-.01em" }}>Winning Goal Boxes</div>
                <div style={{ fontSize: 12, color: "#8aa0b0" }}>{state.tournament.name} · {money(state.tournament.pricePerBox)}/box</div>
              </div>
            </div>
            <button onClick={() => setViewMode("player")} title="Open the read-only board players see"
              style={{ display: "flex", alignItems: "center", gap: 7, background: C.pitch, border: "none",
                color: "#fff", borderRadius: 9, padding: "9px 13px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              <Users size={15} /> Player view
            </button>
          </div>
          <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
            <Stat label="Boxes sold" value={`${soldCount}/100`} accent="#fff" />
            <Stat label="Collected" value={money(finance.collected)} accent={C.pitchBright} />
            <Stat label="Outstanding" value={money(finance.outstandingIn)} accent="#F0A878" />
            <Stat label="Paid out" value={money(finance.paidOut)} accent="#fff" />
            <Stat label="Prize pool" value={money(1000)} accent={C.gold} sub="full board" />
          </div>
        </div>
      </header>

      {/* nav */}
      <nav style={{ background: C.inkSoft, borderBottom: `1px solid ${C.inkLine}`, position: "sticky", top: 0, zIndex: 20 }}>
        <div style={{ maxWidth: 1080, margin: "0 auto", display: "flex", gap: 2, overflowX: "auto", padding: "0 10px" }}>
          {NAV.map(({ key, label, icon: Icon }) => {
            const active = tab === key;
            return (
              <button key={key} onClick={() => setTab(key)} style={{
                display: "flex", alignItems: "center", gap: 7, padding: "12px 15px", border: "none", cursor: "pointer",
                background: "transparent", color: active ? "#fff" : "#7f95a5", fontWeight: 700, fontSize: 13.5,
                borderBottom: active ? `3px solid ${C.pitchBright}` : "3px solid transparent", whiteSpace: "nowrap" }}>
                <Icon size={16} /> {label}
              </button>
            );
          })}
        </div>
      </nav>

      <main style={{ maxWidth: 1080, margin: "0 auto", padding: "20px 16px 60px" }}>
        {tab === "board"   && <BoardView state={state} setState={setState} winnersByBox={winnersByBox} playersById={playersById} />}
        {tab === "players" && <PlayersView state={state} setState={setState} boxesByPlayer={boxesByPlayer} winningsByPlayer={winningsByPlayer} />}
        {tab === "matches" && <MatchesView state={state} setState={setState} playersById={playersById} />}
        {tab === "reports" && <ReportsView state={state} money={money} boxesByPlayer={boxesByPlayer} winningsByPlayer={winningsByPlayer} finance={finance} playersById={playersById} />}
        {tab === "setup"   && <SetupView state={state} setState={setState} />}
      </main>

      <footer style={{ textAlign: "center", padding: "16px", fontSize: 12, color: C.muted }}>
        Winning Goal Boxes · single-admin pool manager · data saved on this device
      </footer>
    </div>
  );
}
