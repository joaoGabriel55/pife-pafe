import { parseJson } from "rive/json";
import { Expect, Tests } from "rive/test";
import { Choice, offer, Words } from "./bar";
import { arrange, isMeld, melded } from "./cards";
import { said } from "./plates";
import { clockOf, Match, readMatch, slotOf } from "./match";
import { Hand } from "./hand";

const kWords: string = '{"rebateReady":"r","rebate":"R","youFolded":"y","watching":"w","deciding":"%?","turnOf":"%.","hold":"h","yourTurn":"t","fromPile":"p","fromDiscard":"d","win":"W","chooseDiscard":"c","discard":"D","bet":"b%","setBet":"s","place":"P%","fold":"F","call":"C%","less":"-","more":"+","champion":"%!","finishedWith":"f%","collected":"c%","newGame":"N","nextRound":"n","sort":"S","stick":"% um","sticks":"% s","BATIDA":"% bateu","cards":["A"]}';

/** Os botões oferecidos, um por letra de ação, com ! nos apagados. */
function shown(match: Match, picked: i32 = -1, drawing: bool = false, amount: i32 = 1): string {
    let out: Choice[] = [];
    let line = offer(match, new Words(parseJson(kWords).value!), picked, drawing, amount, out);
    for (let i = 0; i < out.length; i++) {
        line += " " + out[i].label + (out[i].enabled ? "" : "!");
    }
    return line;
}

function playing(): Match {
    let match = new Match();
    match.lobby = false;
    match.seated = true;
    match.standing = "ACTIVE";
    match.myTurn = true;
    return match;
}

export class CardsTest extends Tests {
    override run(): void {
        this.test("jogos", (expect: Expect): void => {
            expect.that(isMeld(0, 13, 26)).is(true);   // A♥ A♦ A♣
            expect.that(isMeld(0, 52, 13)).is(false);  // dois A♥
            expect.that(isMeld(4, 2, 3)).is(true);     // 3-4-5 fora de ordem
            expect.that(isMeld(11, 12, 0)).is(true);   // Q-K-A
            expect.that(isMeld(12, 0, 1)).is(false);   // K-A-2
            expect.that(isMeld(2, 3, 17)).is(false);   // naipes misturados
        });
        this.test("ordena com os jogos na frente", (expect: Expect): void => {
            let hand = arrange([30, 4, 13, 2, 0, 3, 26, 51, 8]);
            expect.that(hand.length).is(9);
            let groups = melded(hand);
            expect.that(groups[0] && groups[5]).is(true);
            expect.that(groups[6]).is(false);
        });
        this.test("lugares", (expect: Expect): void => {
            expect.that(slotOf(1, 1, 4)).is(0);
            expect.that(slotOf(0, 1, 4)).is(3);
            expect.that(slotOf(1, 0, 2)).is(2);
            expect.that(slotOf(2, 0, 3)).is(3);
        });
        this.test("mão pelo teclado", (expect: Expect): void => {
            let hand = new Hand();
            hand.resize(412, 915);
            let match = new Match();
            match.hand = [5, 6, 7, 20];
            hand.tell(match);
            hand.shift(20, -1);
            expect.that(hand.ids().join()).is("5,6,20,7");
            hand.shift(5, -1);
            hand.shift(7, 1);
            expect.that(hand.ids().join()).is("5,6,20,7");
            hand.shift(5, 9);
            expect.that(hand.ids().join()).is("6,20,7,5");
            hand.shift(99, 1);
            hand.pick(7);
            expect.that(hand.picked).is(7);
            hand.pick(7);
            expect.that(hand.picked).is(-1);
        });
        this.test("toque na prévia do lixo", (expect: Expect): void => {
            let hand = new Hand();
            hand.resize(412, 915);
            expect.that(hand.onTop(280, 420)).is(false);
            hand.show(35, 280, 450, 52);
            expect.that(hand.onTop(280, 420)).is(true);
            expect.that(hand.onTop(280, 452)).is(false);
            expect.that(hand.onTop(310, 420)).is(false);
            hand.show(-1, 280, 450, 52);
            expect.that(hand.onTop(280, 420)).is(false);
        });
        this.test("texto que não é partida", (expect: Expect): void => {
            expect.that(readMatch("") == null).is(true);
            expect.that(readMatch("{}") == null).is(true);
        });
        this.test("última linha da placa", (expect: Expect): void => {
            let words = new Words(parseJson('{"FOLDED":"não joga","did BET":"apostou %"}').value!);
            let match = readMatch('{"you":"b","turnId":"a","dealerId":"b","hand":[],"players":[{"id":"a","name":"Zé","status":"ACTIVE"},{"id":"b","name":"Eu","status":"FOLDED"}],"event":{"kind":"BET","playerId":"a","amount":3}}')!;
            expect.that(match.seats[2].name).is("Zé");
            expect.that(match.turnSlot).is(2);
            expect.that(match.seats[0].dealer && !match.seats[2].dealer).is(true);
            expect.that(said(match, 2, words)).is("apostou 3");
            expect.that(said(match, 0, words)).is("não joga");
            match.event = "DEAL";
            expect.that(said(match, 2, words)).is("");
        });
        this.test("relógio da vez", (expect: Expect): void => {
            let base = '{"hand":[],"players":[],"phase":"AUCTION","remainingMs":';
            expect.that(clockOf(readMatch(base + "7500}")!)).is(0.5);
            expect.that(clockOf(readMatch(base + "99000}")!)).is(1);
            expect.that(clockOf(readMatch(base + "null}")!)).is(0);
        });
        this.test("quem comenta a novidade", (expect: Expect): void => {
            // valores de reactionTo, em src/reactions.ts, para a mesma mesa
            let players = '"hand":[],"you":"a","status":"IN_PROGRESS","code":"KXQZA","players":[{"id":"a","status":"ACTIVE"},{"id":"b","status":"ACTIVE"},{"id":"c","status":"FOLDED"},{"id":"d","status":"ACTIVE"}],';
            let deal = '"event":{"kind":"DEAL","playerId":"a"}}';
            let seven = readMatch('{"v":7,' + players + deal)!;
            expect.that(seven.talker).is(3);
            expect.that(seven.place).is("");
            expect.that(readMatch('{"place":"hillside",' + players + deal)!.place).is("hillside");
            expect.that(seven.mood).is("good");
            let twelve = readMatch('{"v":12,' + players + deal)!;
            expect.that(twelve.talker).is(0);
            expect.that(twelve.mood).is("bad");
            expect.that(readMatch('{"v":9,' + players + '"event":{"kind":"DRAW","from":"discard","playerId":"b"}}')!.talker).is(1);
            expect.that(readMatch('{"v":9,' + players + '"event":{"kind":"DRAW","from":"pile","playerId":"b"}}')!.talker).is(-1);
            expect.that(readMatch('{"v":9,' + players + '"result":{"winnerId":"b","reason":"BATIDA","amount":4,"melds":[[1,2,3],[7,8,9]]}}')!.melds[1][2]).is(9);
        });
        this.test("aparência e expressão", (expect: Expect): void => {
            let base = '{"hand":[],"you":"a","turnId":"b","players":[{"id":"a","status":"ACTIVE"},{"id":"b","status":"ACTIVE","look":{"body":1,"outfit":3,"hair":4,"skin":5,"shirt":2}},{"id":"c","status":"FOLDED"},{"id":"d","status":"ACTIVE"}]';
            let match = readMatch(base + ',"event":{"kind":"BET","playerId":"d","amount":1}}')!;
            expect.that(match.seats[1].look.join()).is("1,3,4,0,0,0,0,5,0,2");
            expect.that(match.seats[1].mood).is(2);
            expect.that(match.seats[2].mood).is(3);
            expect.that(match.seats[3].mood).is(4);
            let end = readMatch(base + ',"result":{"winnerId":"b","reason":"WO","amount":4,"melds":[]}}')!;
            expect.that(end.seats[1].mood).is(1);
            expect.that(end.seats[3].mood).is(3);
        });
        this.test("botões de cada momento", (expect: Expect): void => {
            expect.that(shown(new Match())).is("");
            let bet = playing();
            bet.auction = true;
            bet.openBet = true;
            bet.maxBet = 2;
            expect.that(shown(bet)).is("s −! P1 +");
            expect.that(shown(bet, -1, false, 2)).is("s − P2 +!");
            bet.openBet = false;
            bet.stake = bet.toCall = 2;
            expect.that(shown(bet)).is("b2 F C2");
            let draw = playing();
            draw.canDraw = true;
            expect.that(shown(draw, -1, true)).is("t p d!");
            draw.canTake = true;
            expect.that(shown(draw, -1, true)).is("t p d");
            draw.hold = 1;
            expect.that(shown(draw)).is("h");
            let discard = playing();
            expect.that(shown(discard)).is("c D!");
            discard.win = true;
            expect.that(shown(discard, 0)).is("A W D");
            let other = playing();
            other.myTurn = false;
            other.turn = "Zé";
            other.hand = [1];
            expect.that(shown(other)).is("Zé. S");
            other.rebate = true;
            expect.that(shown(other)).is("r R S");
            other.rebate = false;
            other.standing = "FOLDED";
            expect.that(shown(other)).is("y S");
            let end = playing();
            end.settled = true;
            end.reason = "BATIDA";
            end.winner = "Zé";
            end.amount = 1;
            expect.that(shown(end)).is("Zé bateu\nc1 um\nn");
            end.over = true;
            expect.that(shown(end)).is("Zé!\nf1 um N");
        });
    }
}
