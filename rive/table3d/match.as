// A partida como o servidor manda (View em shared/protocol.ts), só com o que a cena usa.
import { Dynamic } from "rive/dynamic";
import { parseJson } from "rive/json";

function num(from: Dynamic?, key: string, or: f64): f64 {
    let box = from != null && Dynamic.has(from, key) ? Dynamic.asNumberOrNull(Dynamic.get(from, key)) : null;
    return box != null ? box.value : or;
}
function text(from: Dynamic?, key: string): string {
    let value = from != null && Dynamic.has(from, key) ? Dynamic.asStringOrNull(Dynamic.get(from, key)) : null;
    return value != null ? value : "";
}
function flag(from: Dynamic?, key: string): bool {
    return from != null && Dynamic.has(from, key) && Dynamic.asBool(Dynamic.get(from, key));
}

/** Lugar à mesa visto por mim: 0 = eu, 1 = direita, 2 = frente, 3 = esquerda. */
export function slotOf(index: i32, me: i32, players: i32): i32 {
    let turn = (index - me + players) % players;
    return players == 2 ? turn * 2 : players == 3 && turn == 2 ? 3 : turn;
}

/** Com a tela em pé, os vizinhos sentam mais para o fundo. */
export function seatAngle(slot: i32, upright: bool): f32 {
    let side: f32 = upright ? 2.34 : 1.9;
    return slot == 0 ? 0 : slot == 1 ? side : slot == 2 ? Mathf.PI : -side;
}

const kLook: string[] = ["body", "outfit", "hair", "face", "glasses", "hat", "jewel", "skin", "hairColor", "shirt"];

export class Seat {
    here: bool = false;
    name: string = "";
    status: string = "";
    dealer: bool = false;
    playing: bool = false;
    matches: i32 = 0;
    cards: i32 = 0;
    /** Índices de LOOKS em shared/look.ts, na ordem de kLook. */
    look: i32[] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    /** 0 sorri, 1 gargalha, 2 pensa, 3 estranha, 4 blefa. */
    mood: i32 = 0;
}

export class Match {
    seats: Seat[] = [new Seat(), new Seat(), new Seat(), new Seat()];
    skin: i32 = 0;
    /** Cenário escolhido na sala, como em PLACES. */
    place: string = "";
    hand: i32[] = [];
    drawn: i32 = -1;
    pot: i32 = 0;
    pile: i32 = 0;
    top: i32 = -1;
    thrown: i32 = 0;
    canDraw: bool = false;
    canTake: bool = false;
    canThrow: bool = false;
    hold: f64 = 0;
    /** Segundos que restam a quem está na vez; -1 sem prazo. */
    left: f64 = -1;
    /** Prazo cheio do momento, como TOTAL em src/App.tsx. */
    limit: f64 = 20;
    // o que a barra de jogadas precisa saber
    lobby: bool = true;
    over: bool = false;
    settled: bool = false;
    auction: bool = false;
    seated: bool = false;
    standing: string = "";
    myTurn: bool = false;
    turn: string = "";
    turnSlot: i32 = -1;
    round: i32 = 0;
    stake: i32 = 0;
    toCall: i32 = 0;
    maxBet: i32 = 0;
    openBet: bool = false;
    win: bool = false;
    rebate: bool = false;
    winner: string = "";
    reason: string = "";
    amount: i32 = 0;
    // último acontecimento
    event: string = "";
    eventSlot: i32 = 0;
    eventAmount: i32 = 0;
    fromPile: bool = true;
    /** Os jogos de quem bateu, para mostrar no fim da rodada. */
    melds: i32[][] = [];
    /** Versão da mesa: sobe a cada novidade. */
    version: i32 = 0;
    /** Quem comenta esta novidade (-1 = ninguém) e em que tom: good, bad ou hype. */
    talker: i32 = -1;
    mood: string = "";
}

/** Quanto resta do prazo, de 1 a 0; 0 também quando não há prazo. */
export function clockOf(match: Match): f32 {
    return <f32>Math.max(0, Math.min(1, match.left / match.limit));
}

/** Sorteio igual em todas as telas, como draw em src/reactions.ts. */
export function lot(seed: string): u32 {
    let h: u32 = 2166136261;
    for (let i = 0; i < seed.length; i++) {
        h = (h ^ <u32>seed.charCodeAt(i)) * 16777619;
    }
    return h >> 8;
}

/** Quem fala e em que tom, como reactionTo em src/reactions.ts. */
function react(out: Match, code: string, active: i32[]): void {
    if (out.lobby || out.event == "") {
        return;
    }
    if (out.event == "DEAL") {
        if (active.length > 0) {
            let pick = lot(code + out.version.toString());
            out.talker = active[<i32>((pick >> 1) % <u32>active.length)];
            out.mood = pick % 2 == 1 ? "good" : "bad";
        }
    } else if ((out.event == "BET" && out.eventAmount >= 5) || (out.event == "DRAW" && !out.fromPile) || (out.event == "WIN" && out.reason != "WO")) {
        out.talker = out.eventSlot;
        out.mood = "hype";
    }
}

/** Null se o texto não for uma partida: a cena fica como estava. */
export function readMatch(json: string): Match? {
    let parsed = parseJson(json);
    let view = parsed.value;
    if (!parsed.ok || view == null || !Dynamic.has(view, "players") || !Dynamic.has(view, "hand")) {
        return null;
    }
    let out = new Match();
    let you = text(view, "you");
    let players = Dynamic.asArray(Dynamic.get(view, "players"));
    let me = 0;
    for (let i = 0; i < players.length; i++) {
        if (you != "" && text(players[i], "id") == you) {
            me = i;
        }
    }
    let active: i32[] = [];
    let event = Dynamic.get(view, "event");
    if (event != null) {
        out.event = text(event, "kind");
        out.eventAmount = <i32>num(event, "amount", 0);
        out.fromPile = text(event, "from") != "discard";
    }
    for (let i = 0; i < players.length && i < 4; i++) {
        let slot = slotOf(i, me, players.length);
        let seat = out.seats[slot];
        seat.here = true;
        seat.name = text(players[i], "name");
        seat.status = text(players[i], "status");
        seat.dealer = text(players[i], "id") == text(view, "dealerId");
        seat.playing = seat.status != "ELIMINATED";
        let look = Dynamic.get(players[i], "look");
        for (let k = 0; k < kLook.length; k++) {
            seat.look[k] = <i32>num(look, kLook[k], 0);
        }
        if (seat.status == "ACTIVE") {
            active.push(slot);
        }
        seat.matches = <i32>num(players[i], "matches", 0);
        seat.cards = <i32>num(players[i], "handCount", 0);
        if (i == me) {
            out.standing = text(players[i], "status");
            out.skin = seat.look[7];
        }
        if (event != null && text(event, "playerId") == text(players[i], "id")) {
            out.eventSlot = slot;
        }
    }
    let phase = text(view, "phase");
    let live = text(view, "status") == "IN_PROGRESS" && phase != "SETTLEMENT";
    if (live) {
        let hand = Dynamic.asArray(Dynamic.get(view, "hand"));
        for (let i = 0; i < hand.length; i++) {
            out.hand.push(<i32>Dynamic.asNumber(hand[i]));
        }
    }
    let can = Dynamic.get(view, "can");
    let result = Dynamic.get(view, "result");
    out.lobby = text(view, "status") == "LOBBY";
    out.over = text(view, "status") == "GAME_OVER";
    out.settled = phase == "SETTLEMENT";
    out.auction = phase == "AUCTION";
    out.seated = you != "";
    out.left = num(view, "remainingMs", -1000) / 1000;
    out.limit = out.auction ? 15 : out.settled ? 10 : 20;
    out.myTurn = out.seated && text(view, "turnId") == you;
    out.round = <i32>num(view, "round", 0);
    out.stake = <i32>num(view, "stake", 0);
    out.toCall = <i32>num(can, "toCall", 0);
    out.maxBet = <i32>num(can, "maxBet", 0);
    out.openBet = flag(can, "openBet");
    out.win = flag(can, "win");
    out.rebate = flag(can, "rebate");
    if (result != null) {
        out.reason = text(result, "reason");
        out.amount = <i32>num(result, "amount", 0);
        let melds = Dynamic.asArray(Dynamic.get(result, "melds"));
        for (let i = 0; i < melds.length; i++) {
            let from = Dynamic.asArray(melds[i]);
            let meld: i32[] = [];
            for (let j = 0; j < from.length; j++) {
                meld.push(<i32>Dynamic.asNumber(from[j]));
            }
            out.melds.push(meld);
        }
    }
    let most = -1;
    for (let i = 0; i < players.length; i++) {
        // a expressão sai do que todos na mesa já sabem, como moodOf em src/scene/Table.tsx
        let id = text(players[i], "id");
        let seat = out.seats[slotOf(i, me, players.length)];
        seat.mood = result != null ? (text(result, "winnerId") == id ? 1 : 3)
            : seat.status == "FOLDED" ? 3
            : out.event == "BET" && text(event, "playerId") == id ? 4
            : text(view, "turnId") == id ? 2 : 0;
        let sticks = <i32>num(players[i], "matches", 0);
        if (text(players[i], "id") == text(view, "turnId")) {
            out.turn = text(players[i], "name");
            out.turnSlot = slotOf(i, me, players.length);
        }
        // no fim da partida quem conta é o campeão, não quem levou a última rodada
        if (out.over ? sticks > most : result != null && text(players[i], "id") == text(result, "winnerId")) {
            out.winner = text(players[i], "name");
            if (out.over) {
                most = sticks;
                out.amount = sticks;
            }
        }
    }
    let mine = live && phase == "PLAYER_TURN" && you != "" && text(view, "turnId") == you;
    out.canDraw = mine && text(view, "step") == "DRAW";
    out.canThrow = mine && text(view, "step") == "DISCARD";
    out.canTake = flag(can, "takeDiscard");
    out.drawn = <i32>num(view, "drawn", -1);
    out.place = text(view, "place");
    out.pot = <i32>num(view, "pot", 0);
    out.pile = <i32>num(view, "drawCount", 0);
    out.top = <i32>num(view, "discardTop", -1);
    out.thrown = <i32>num(view, "discardCount", 0);
    out.hold = num(view, "holdMs", 0) / 1000;
    out.version = <i32>num(view, "v", 0);
    react(out, text(view, "code"), active);
    return out;
}
