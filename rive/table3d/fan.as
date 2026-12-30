// A mão para quem joga pelo teclado ou ouve a tela: um botão invisível (fan.rml) sobre cada carta de hand.as.
import { PropertyList, PropertyString, ViewModel } from "rive/data";
import { Words } from "./bar";
import { Hand } from "./hand";

/** O botão do lugar, não o da carta: o leitor de tela lê na ordem em que os botões nasceram, então eles ficam parados e só trocam de nome. */
class Place {
    view: ViewModel = ViewModel.create("Card");
    card: i32 = -1;
    pressed: bool = false;
    shift: i32 = 0;

    constructor() {
        this.view.getTrigger("press")!.addListener((): void => { this.pressed = true; });
        this.view.getTrigger("left")!.addListener((): void => { this.shift--; });
        this.view.getTrigger("right")!.addListener((): void => { this.shift++; });
    }
}

export class Fan {
    private list: PropertyList;
    private title: PropertyString;
    private places: Place[] = [];
    // o lugar com o foco, e a carta que o foco segue quando ela muda de lugar
    private at: i32 = -1;
    private held: i32 = -1;

    constructor(view: ViewModel) {
        this.list = view.getList("cards")!;
        this.title = view.getString("handTitle")!;
    }

    advance(hand: Hand, words: Words, drawn: i32): void {
        let at = -1;
        for (let i = 0; i < this.places.length; i++) {
            if (this.places[i].view.getBoolean("focused")!.value) {
                at = i;
            }
        }
        if (at != this.at) {
            this.at = at;
            this.held = at < 0 ? -1 : this.places[at].card;
        }
        for (let i = 0; i < this.places.length; i++) {
            let place = this.places[i];
            if (place.pressed) {
                hand.pick(place.card);
            }
            if (place.shift != 0) {
                hand.shift(this.held, place.shift);
            }
            place.pressed = false;
            place.shift = 0;
        }
        let cards = hand.ids();
        let melds = hand.inMelds();
        while (this.places.length > cards.length) {
            this.places.pop();
            this.list.pop();
        }
        for (let i = 0; i < cards.length; i++) {
            if (i == this.places.length) {
                this.places.push(new Place());
                this.list.push(this.places[i].view);
            }
            let card = cards[i];
            let view = this.places[i].view;
            this.places[i].card = card;
            view.getString("spoken")!.value = words.card(card) + (melds[i] ? ", " + words.say("inMeld") : "") + (card == drawn ? ", " + words.say("justDrawn") : "");
            view.getBoolean("picked")!.value = card == hand.picked;
            // só a parte à mostra: a caixa de uma carta não cobre a da vizinha
            view.getNumber("x")!.value = hand.leftOf(i);
            view.getNumber("y")!.value = hand.top;
            view.getNumber("wide")!.value = i == cards.length - 1 ? hand.wide : hand.step;
            view.getNumber("tall")!.value = hand.tall;
        }
        let to = cards.indexOf(this.held);
        if (to >= 0 && to != at) {
            this.places[to].view.getTrigger("take")!.fire();
        }
        hand.focused = to < 0 ? -1 : this.held;
        this.title.value = cards.length > 0 ? words.say("yourHand") : "";
    }
}
