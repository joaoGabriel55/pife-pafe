// As placas com nome e palitos: textos de Board em src/App.tsx, posições de Rig em src/scene/Scene.tsx.
import { Color } from "rive/color";
import { PropertyList, PropertyNumber, ViewModel } from "rive/data";
import { Mat4 } from "rive/mat4";
import { Font, Text, TextRunStyle } from "rive/text";
import { Words } from "./bar";
import { clockOf, Match, seatAngle } from "./match";

const kLime: Color = 0xFFFBF5E8;
const kSun: Color = 0xFFFF9E00;
const kWood: Color = 0xFF173440;
const kGlass: Color = 0xDB173440;

export function widthOf(font: Font, line: string, size: f32): f32 {
    let style = new TextRunStyle(font);
    style.size = size;
    let text = new Text();
    text.append(line, style);
    let box = text.bounds();
    return <f32>(box.v1.x - box.v0.x);
}

/** Onde um ponto da cena aparece na tela. */
export function screenX(m: Mat4, x: f32, y: f32, z: f32, width: f32): f32 {
    return ((m[0] * x + m[4] * y + m[8] * z + m[12]) / (m[3] * x + m[7] * y + m[11] * z + m[15]) + 1) / 2 * width;
}
export function screenY(m: Mat4, x: f32, y: f32, z: f32, height: f32): f32 {
    return (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / (m[3] * x + m[7] * y + m[11] * z + m[15])) / 2 * height;
}

/** A última linha da placa: fora do jogo, ou o que a pessoa acabou de fazer. */
export function said(match: Match, slot: i32, words: Words): string {
    let status = match.seats[slot].status;
    if (status != "ACTIVE") {
        return words.maybe(status);
    }
    return match.eventSlot == slot ? words.maybe("did " + match.event).replace("%", match.eventAmount.toString()) : "";
}

export class Plate {
    view: ViewModel = ViewModel.create("Plate");
    private x: PropertyNumber;
    private y: PropertyNumber;
    clock: PropertyNumber;
    slot: i32 = 0;
    centerX: f32 = 0;
    centerY: f32 = 0;
    wide: f32 = 0;
    tall: f32 = 0;

    constructor() {
        this.x = this.view.getNumber("x")!;
        this.y = this.view.getNumber("y")!;
        this.clock = this.view.getNumber("clock")!;
    }

    /** Centro da placa; a caixa de plates.rml tem 400 × 120. */
    move(centerX: f32, centerY: f32): void {
        this.centerX = centerX;
        this.centerY = centerY;
        let x = centerX - 200;
        let y = centerY - 60;
        // parada, a câmera ainda respira: menos de um décimo de ponto não se vê
        if (Mathf.abs(<f32>this.x.value - x) > 0.1 || Mathf.abs(<f32>this.y.value - y) > 0.1) {
            this.x.value = x;
            this.y.value = y;
        }
    }
}

export class Plates {
    private list: PropertyList;
    private font: Font;
    private plates: Plate[] = [];
    private match: Match? = null;
    private words: Words? = null;
    private width: f32 = 0;

    constructor(view: ViewModel, font: Font) {
        this.list = view.getList("plates")!;
        this.font = font;
        for (let i = 0; i < 4; i++) {
            this.plates.push(new Plate());
        }
    }

    private measure(line: string, size: f32): f32 {
        return widthOf(this.font, line, size);
    }

    /** A placa de um lugar, se estiver na tela. */
    at(slot: i32): Plate? {
        for (let i = 0; i < this.list.length; i++) {
            if (this.plates[i].slot == slot) {
                return this.plates[i];
            }
        }
        return null;
    }

    /** Nome que cabe em `room` pontos, com reticências se precisar. */
    private short(name: string, room: f32): string {
        if (this.measure(name, 17) <= room) {
            return name;
        }
        let end = name.length;
        while (end > 1 && this.measure(name.substring(0, end) + "…", 17) > room) {
            end--;
            // não corta um caractere de dois códigos ao meio
            let last = name.charCodeAt(end - 1);
            if (last >= 0xD800 && last < 0xDC00) {
                end--;
            }
        }
        return name.substring(0, end).trimEnd() + "…";
    }

    tell(match: Match, words: Words, width: f32, upright: bool): void {
        if (match == this.match && words == this.words && width == this.width) {
            return;
        }
        this.match = match;
        this.words = words;
        this.width = width;
        let narrow = upright && width <= 720;
        let count = 0;
        for (let slot = 0; slot < 4 && !match.lobby; slot++) {
            let seat = match.seats[slot];
            if (!seat.here) {
                continue;
            }
            // em pé as três placas dividem a largura da tela
            let room: f32 = !narrow || slot == 0 ? 153 : slot == 2 ? Mathf.min(153, width - 250) : 95;
            this.write(this.plates[count], match, slot, words, this.short(seat.name, narrow && seat.dealer ? room - 26 : room));
            if (count >= this.list.length) {
                this.list.push(this.plates[count].view);
            }
            count++;
        }
        while (this.list.length > count) {
            this.list.pop();
        }
    }

    private write(plate: Plate, match: Match, slot: i32, words: Words, name: string): void {
        let seat = match.seats[slot];
        let view = plate.view;
        let turn = match.turnSlot == slot;
        let sticks = words.sticks(seat.matches);
        let news = said(match, slot, words);
        plate.slot = slot;
        plate.wide = 24 + Mathf.max(this.measure(name + (seat.dealer ? "   D " : ""), 17), Mathf.max(this.measure(sticks, 15), this.measure(news, 15)));
        plate.tall = 14 + this.font.lineHeight(17) + this.font.lineHeight(15) * (news == "" ? 1 : 2);
        view.getString("name")!.value = name + (seat.dealer ? "  " : "");
        view.getString("dealer")!.value = seat.dealer ? "\u00a0D\u00a0" : "";
        view.getString("sticks")!.value = "\n" + sticks;
        view.getString("said")!.value = news == "" ? "" : "\n" + news;
        view.getString("spoken")!.value = seat.name + (seat.dealer ? ", " + words.say("dealer") : "") + ", " + sticks + (news == "" ? "" : ", " + news);
        view.getColor("fill")!.value = turn ? kSun : kGlass;
        view.getColor("ink")!.value = turn ? kWood : kLime;
        view.getColor("accent")!.value = turn ? kWood : kSun;
        view.getNumber("alpha")!.value = seat.status == "ACTIVE" ? 1 : 0.72;
    }

    /** Leva cada placa ao seu lugar e acerta o relógio de quem está na vez. `bottom`: distância da minha placa até a borda de baixo. */
    place(match: Match, m: Mat4, width: f32, height: f32, tall: f32, upright: bool, bottom: f32): void {
        for (let i = 0; i < this.list.length; i++) {
            let plate = this.plates[i];
            plate.clock.value = plate.slot == match.turnSlot ? clockOf(match) : 0;
            if (plate.slot == 0) {
                plate.move(14 + plate.wide / 2, height - bottom - plate.tall / 2);
                continue;
            }
            let a = seatAngle(plate.slot, upright);
            let x = Mathf.sin(a) * 1.38;
            let z = Mathf.cos(a) * 1.38;
            let y: f32 = 1.66 + tall * <f32>(plate.slot == 2 ? 0.26 : -0.1);
            let half = plate.wide / 2 + 6;
            plate.move(Mathf.max(half, Mathf.min(width - half, screenX(m, x, y, z, width))), screenY(m, x, y, z, height));
        }
    }
}
