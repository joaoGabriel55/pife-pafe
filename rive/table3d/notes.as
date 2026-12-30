// Etiquetas do pote, do monte e do lixo, e o balão de fala. Posições de Rig em src/scene/Scene.tsx; balão de .bubble em src/style.css.
import { Color } from "rive/color";
import { PropertyList, PropertyNumber, PropertyString, ViewModel } from "rive/data";
import { Mat4 } from "rive/mat4";
import { Font } from "rive/text";
import { Words } from "./bar";
import { Match } from "./match";
import { Plates, screenX, screenY, widthOf } from "./plates";

const kLime: Color = 0xFFFBF5E8;
const kWood: Color = 0xFF173440;
const kGlass: Color = 0xD1173440;
const kFelt: f32 = 0.79;
/** Segundos que uma fala fica na tela, como SHOWN_MS em src/reactions.ts. */
const kShown: f64 = 4;

class Tag {
    view: ViewModel = ViewModel.create("Tag");
    wide: f32 = 0;

    write(font: Font, label: string, spoken: string, main: bool): void {
        this.wide = widthOf(font, label, 15) + 16;
        this.view.getString("label")!.value = label;
        this.view.getString("spoken")!.value = spoken;
        this.view.getColor("fill")!.value = main ? kLime : kGlass;
        this.view.getColor("ink")!.value = main ? kWood : kLime;
    }
}

export class Notes {
    /** Meio da base da prévia da carta do lixo, na tela. */
    discardX: f32 = 0;
    discardY: f32 = 0;
    /** Menos movimento: o balão já nasce inteiro. */
    calm: bool = false;
    private font: Font;
    private list: PropertyList;
    private bubble: PropertyString;
    private mine: PropertyString;
    private x: PropertyNumber;
    private y: PropertyNumber;
    private size: PropertyNumber;
    private tail: PropertyNumber;
    // pote, monte e lixo, nesta ordem
    private tags: Tag[] = [new Tag(), new Tag(), new Tag()];
    private match: Match? = null;
    private words: Words? = null;
    private speech: string = "";
    private talker: i32 = -1;
    private version: i32 = -1;
    private age: f64 = kShown;

    constructor(view: ViewModel, font: Font) {
        this.font = font;
        this.list = view.getList("tags")!;
        this.bubble = view.getString("bubble")!;
        this.mine = view.getString("mine")!;
        this.x = view.getNumber("bubbleX")!;
        this.y = view.getNumber("bubbleY")!;
        this.size = view.getNumber("bubbleSize")!;
        this.tail = view.getNumber("tailX")!;
    }

    tell(match: Match, words: Words): void {
        if (match == this.match && words == this.words) {
            return;
        }
        this.match = match;
        this.words = words;
        let count = match.lobby || match.over || match.settled ? 0 : match.auction ? 1 : 3;
        while (this.list.length > count) {
            this.list.pop();
        }
        let pot = words.say("pot") + " " + match.pot.toString();
        let pile = words.say("pile") + " " + match.pile.toString();
        let discard = words.say("discardPile");
        this.tags[0].write(this.font, pot, pot, true);
        this.tags[1].write(this.font, pile, pile, false);
        this.tags[2].write(this.font, match.top >= 0 ? words.card(match.top) : discard, discard + (match.top >= 0 ? ", " + words.card(match.top) : ""), false);
        for (let i = this.list.length; i < count; i++) {
            this.list.push(this.tags[i].view);
        }
        if (match.talker >= 0 && match.version != this.version) {
            this.version = match.version;
            this.talker = match.talker;
            this.speech = words.line(match.mood, match.version);
            this.age = 0;
        }
    }

    place(match: Match, plates: Plates, m: Mat4, width: f32, height: f32, tall: f32, seconds: f64): void {
        for (let i = 0; i < this.list.length; i++) {
            // em pé o rótulo ocupa mais mesa
            let px = <f32>(i == 0 ? -0.33 : i == 1 ? -0.41 : 0.41) * (1 + tall * 0.45);
            let pz = i == 0 ? <f32>-0.46 - tall * 0.06 : <f32>-0.02 + tall * 0.2;
            let half = this.tags[i].wide / 2 + 6;
            let view = this.tags[i].view;
            // em pé, o nome da carta cresce para a direita, longe da prévia
            let grow: f32 = i == 2 ? tall * Mathf.max(0, half - 29) : 0;
            let x = Mathf.max(half, Mathf.min(width - half, screenX(m, px, kFelt, pz, width) + grow));
            let y = screenY(m, px, kFelt, pz, height);
            view.getNumber("x")!.value = x - 120;
            view.getNumber("y")!.value = y - 20;
            if (i == 2) {
                // em pé, acima da etiqueta ficam as cartas do vizinho: a prévia vai para o lado dela
                this.discardX = x - tall * (this.tags[2].wide / 2 + 29);
                this.discardY = y - 13 + tall * 24;
            }
        }
        this.age += seconds;
        let plate = plates.at(this.talker);
        let talking = this.age < kShown && !match.lobby;
        // a minha fala sai em cima do aviso, para não cobrir as cartas
        let above = this.talker == 0;
        this.set(this.mine, talking && above ? this.speech : "");
        this.set(this.bubble, talking && !above && plate != null ? this.speech : "");
        if (!talking || above || plate == null) {
            this.size.value = 0;
            return;
        }
        let half = widthOf(this.font, this.speech, 18) / 2 + 14;
        // nas laterais o balão cresce para dentro da tela
        let side: f32 = this.talker == 1 ? 1 : this.talker == 2 ? 0 : -1;
        let x = Mathf.max(half + 6, Mathf.min(width - half - 6, plate.centerX + side * (plate.wide / 2 - half)));
        let tail = Mathf.max(24 - half, Mathf.min(half - 24, plate.centerX + side * (plate.wide / 2 - 24) - x));
        let bottom = Mathf.max(50, plate.centerY - plate.tall / 2 - 3);
        // nasce da ponta em um quarto de segundo
        let left: f32 = this.calm ? 0 : Mathf.max(0, 1 - <f32>this.age / 0.25);
        let size: f32 = 1 - 0.4 * left * left;
        this.size.value = size;
        this.tail.value = 191 + tail;
        this.x.value = x + tail - (200 + tail) * size;
        this.y.value = bottom - 60 * size;
    }

    private set(to: PropertyString, value: string): void {
        if (to.value != value) {
            to.value = value;
        }
    }
}
