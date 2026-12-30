// A barra de jogadas: mesma ordem e mesmos textos de Actions, Auction e Settlement em src/App.tsx.
import { Color } from "rive/color";
import { PropertyList, PropertyString, ViewModel } from "rive/data";
import { Dynamic } from "rive/dynamic";
import { parseJson } from "rive/json";
import { Match } from "./match";

const kLime: Color = 0xFFFBF5E8;
const kSun: Color = 0xFFFF9E00;
const kWood: Color = 0xFF173440;

export class Choice {
    constructor(public label: string, public action: string, public fill: Color = kLime, public enabled: bool = true, public spoken: string = "", public shout: bool = false) {}
}

/** Textos de um idioma (words.json, gerado de src/i18n.ts). */
export class Words {
    constructor(private from: Dynamic) {}
    say(key: string): string {
        return Dynamic.asString(Dynamic.get(this.from, key));
    }
    /** Vazio se o texto não existir. */
    maybe(key: string): string {
        return Dynamic.has(this.from, key) ? this.say(key) : "";
    }
    fill(key: string, value: string): string {
        return this.say(key).replace("%", value);
    }
    sticks(n: i32): string {
        return this.fill(n == 1 ? "stick" : "sticks", n.toString());
    }
    card(card: i32): string {
        return Dynamic.asString(Dynamic.asArray(Dynamic.get(this.from, "cards"))[card % 52]);
    }
    /** Só o número ou a letra da carta. */
    short(card: i32): string {
        return Dynamic.asString(Dynamic.asArray(Dynamic.get(this.from, "ranks"))[card % 13]);
    }
    /** A versão da mesa escolhe a frase, para todos lerem a mesma. */
    line(mood: string, version: i32): string {
        let lines = Dynamic.asArray(Dynamic.get(this.from, mood));
        return Dynamic.asString(lines[version % lines.length]);
    }
}

/** O que a barra diz e oferece agora. `drawing`: a compra está liberada. `amount`: aposta escolhida. */
export function offer(match: Match, words: Words, picked: i32, drawing: bool, amount: i32, out: Choice[]): string {
    let sorting = match.hand.length > 0;
    let prompt = "";
    if (match.lobby) {
        return "";
    }
    if (match.over) {
        prompt = words.fill("champion", match.winner) + "\n" + words.fill("finishedWith", words.sticks(match.amount));
        if (match.seated) {
            out.push(new Choice(words.say("newGame"), '{"type":"START"}', kSun));
        }
        return prompt;
    }
    if (match.settled) {
        return match.winner == "" ? words.say("nextRound") : words.fill(match.reason, match.winner) + "\n" + words.fill("collected", words.sticks(match.amount)) + "\n" + words.say("nextRound");
    }
    if (match.rebate) {
        prompt = words.say("rebateReady");
        out.push(new Choice(words.say("rebate"), '{"type":"REBATE"}', kSun, true, "", true));
    } else if (!match.seated || match.standing != "ACTIVE") {
        prompt = words.say(match.seated && match.standing == "FOLDED" ? "youFolded" : "watching");
    } else if (!match.myTurn) {
        prompt = words.fill(match.auction ? "deciding" : "turnOf", match.turn);
    } else if (match.auction && !match.openBet) {
        prompt = words.fill("bet", match.stake.toString());
        out.push(new Choice(words.say("fold"), '{"type":"FOLD"}'));
        out.push(new Choice(words.fill("call", match.toCall.toString()), '{"type":"CALL"}', kSun));
    } else if (match.auction) {
        prompt = words.say("setBet");
        out.push(new Choice("−", "less", kLime, amount > 1, words.say("less")));
        out.push(new Choice(words.fill("place", amount.toString()), '{"type":"BET","amount":' + amount.toString() + '}', kSun));
        out.push(new Choice("+", "more", kLime, amount < match.maxBet, words.say("more")));
    } else if (match.canDraw) {
        prompt = words.say(match.hold > 0 ? "hold" : "yourTurn");
        if (match.hold <= 0) {
            let top = match.top >= 0 ? " (" + words.card(match.top) + ")" : "";
            out.push(new Choice(words.say("fromPile"), '{"type":"DRAW","from":"pile"}', kSun, drawing));
            out.push(new Choice(words.say("fromDiscard"), '{"type":"DRAW","from":"discard"}', kLime, drawing && match.canTake, words.say("fromDiscard") + top));
        }
    } else {
        prompt = picked >= 0 ? words.card(picked) : words.say("chooseDiscard");
        if (match.win) {
            out.push(new Choice(words.say("win"), '{"type":"WIN"}', kSun, true, "", true));
        }
        out.push(new Choice(words.say("discard"), '{"type":"DISCARD","card":' + picked.toString() + '}', match.win ? kLime : kSun, picked >= 0));
    }
    if (sorting) {
        out.push(new Choice(words.say("sort"), "sort", kWood));
    }
    return prompt;
}

/** Um lugar na lista, reaproveitado de uma jogada para outra. */
class Slot {
    view: ViewModel = ViewModel.create("Button");
    pressed: bool = false;
    action: string = "";
    enabled: bool = false;

    constructor() {
        this.view.getTrigger("press")!.addListener((): void => { this.pressed = true; });
    }

    show(choice: Choice, busy: bool): void {
        let view = this.view;
        this.action = choice.action;
        // esperando o servidor, só o que não é jogada continua valendo
        this.enabled = choice.enabled && !(busy && choice.action.startsWith("{"));
        view.getString("label")!.value = choice.shout ? "" : choice.label;
        view.getString("shout")!.value = choice.shout ? choice.label : "";
        view.getString("spoken")!.value = choice.spoken == "" ? choice.label : choice.spoken;
        view.getColor("fill")!.value = choice.fill;
        view.getColor("ink")!.value = choice.fill == kWood ? kLime : kWood;
        view.getBoolean("disabled")!.value = !this.enabled;
        view.getNumber("alpha")!.value = this.enabled ? 1 : 0.45;
    }
}

export class Bar {
    private all: Dynamic?;
    private locale: PropertyString;
    private prompt: PropertyString;
    private heard: PropertyString;
    private list: PropertyList;
    private slots: Slot[] = [];
    words: Words? = null;
    private spoken: string = "";
    private wanted: i32 = 1;
    private round: i32 = -1;
    private match: Match? = null;
    // o que está na tela; só remonta quando muda
    private shown: string = "";

    constructor(view: ViewModel, json: ArrayBuffer) {
        this.all = parseJson(String.UTF8.decode(json)).value;
        this.locale = view.getString("locale")!;
        this.prompt = view.getString("prompt")!;
        this.heard = view.getString("heard")!;
        this.list = view.getList("buttons")!;
        for (let i = 0; i < 4; i++) {
            this.slots.push(new Slot());
        }
    }

    advance(match: Match, picked: i32, drawing: bool, busy: bool): void {
        let state = this.locale.value + " " + picked.toString() + " " + drawing.toString() + " " + busy.toString() + " " + (match.hold > 0).toString() + " " + this.wanted.toString();
        if (match == this.match && state == this.shown) {
            return;
        }
        this.match = match;
        this.shown = state;
        if (match.round != this.round) {
            this.round = match.round;
            this.wanted = 1;
        }
        let words = this.words;
        if (words == null || this.spoken != this.locale.value) {
            this.spoken = this.locale.value;
            words = new Words(Dynamic.get(this.all, Dynamic.has(this.all, this.spoken) ? this.spoken : "en")!);
            this.words = words;
        }
        let choices: Choice[] = [];
        // durante a espera os botões continuam no lugar, apagados
        this.prompt.value = offer(match, words, picked, drawing || busy, this.amount(), choices);
        let heard = this.prompt.value;
        for (let i = 0; i < match.melds.length; i++) {
            for (let j = 0; j < match.melds[i].length; j++) {
                heard += (j == 0 ? "\n" : ", ") + words.card(match.melds[i][j]);
            }
        }
        this.heard.value = heard;
        while (this.list.length > choices.length) {
            this.list.pop();
        }
        for (let i = 0; i < choices.length; i++) {
            this.slots[i].show(choices[i], busy);
            if (i >= this.list.length) {
                this.list.push(this.slots[i].view);
            }
        }
    }

    private amount(): i32 {
        let match = this.match;
        return match == null ? 1 : <i32>Math.max(1, Math.min(match.maxBet, this.wanted));
    }

    /** O botão apertado desde a última vez: uma jogada em JSON, "sort" ou nada. */
    take(): string {
        let action = "";
        for (let i = 0; i < this.slots.length; i++) {
            let slot = this.slots[i];
            if (slot.pressed && slot.enabled && i < this.list.length) {
                action = slot.action;
            }
            slot.pressed = false;
        }
        if (action == "less" || action == "more") {
            this.wanted = this.amount() + (action == "more" ? 1 : -1);
            return "";
        }
        return action;
    }
}
