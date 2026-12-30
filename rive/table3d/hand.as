// A mão do jogador, desenhada em 2D por cima da mesa: fica nítida mesmo com o 3D em resolução menor.
// Medidas de src/style.css (.hand, .card, .arm); desenho dos braços de src/Hands.tsx.
import { Color } from "rive/color";
import { Image, ImageSampler, TriangleBuffer, VertexBuffer } from "rive/image";
import { Mat2D } from "rive/mat2d";
import { BlendMode, Paint, PaintStyle, StrokeCap, StrokeJoin } from "rive/paint";
import { Path } from "rive/path";
import { Renderer } from "rive/renderer";
import { Vector } from "rive/vector";
import { arrange, melded } from "./cards";
import { clockOf, Match } from "./match";

const kColumns: i32 = 8;
const kRows: i32 = 7;
const kSkins: Color[] = [0xFFDC9A6C, 0xFFF0BD97, 0xFFC07F54, 0xFF9C6240, 0xFF784A30, 0xFF54321F]; // shared/look.ts
const kInk: Color = 0xFF2B1720;

/** Lê um caminho de SVG só com M, C, L e Z absolutos. */
function svg(d: string): Path {
    let path = new Path();
    let n: f32[] = [];
    let verb = 0;
    let i = 0;
    while (i < d.length) {
        let c = d.charCodeAt(i);
        if (c == 90) { // Z
            path.close();
            i++;
        } else if (c >= 65) {
            verb = c;
            i++;
        } else if (c == 32) {
            i++;
        } else {
            let from = i++;
            while (i < d.length && (d.charCodeAt(i) == 46 || (d.charCodeAt(i) >= 48 && d.charCodeAt(i) <= 57))) {
                i++;
            }
            n.push(<f32>parseFloat(d.substring(from, i)));
            if (verb == 67 && n.length == 6) { // C
                path.cubicTo(Vector.xy(n[0], n[1]), Vector.xy(n[2], n[3]), Vector.xy(n[4], n[5]));
                n = [];
            } else if (verb != 67 && n.length == 2) {
                if (verb == 77) { // M
                    path.moveTo(Vector.xy(n[0], n[1]));
                } else {
                    path.lineTo(Vector.xy(n[0], n[1]));
                }
                n = [];
            }
        }
    }
    return path;
}

function rounded(w: f32, h: f32, r: f32): Path {
    let path = new Path();
    let c = r * 0.45;
    let x = w / 2;
    let y = h / 2;
    path.moveTo(Vector.xy(r - x, -y));
    path.lineTo(Vector.xy(x - r, -y));
    path.cubicTo(Vector.xy(x - c, -y), Vector.xy(x, c - y), Vector.xy(x, r - y));
    path.lineTo(Vector.xy(x, y - r));
    path.cubicTo(Vector.xy(x, y - c), Vector.xy(x - c, y), Vector.xy(x - r, y));
    path.lineTo(Vector.xy(r - x, y));
    path.cubicTo(Vector.xy(c - x, y), Vector.xy(-x, y - c), Vector.xy(-x, y - r));
    path.lineTo(Vector.xy(-x, r - y));
    path.cubicTo(Vector.xy(-x, c - y), Vector.xy(c - x, -y), Vector.xy(r - x, -y));
    path.close();
    return path;
}

function fill(color: Color): Paint {
    let paint = new Paint();
    paint.color = color;
    return paint;
}

class Held {
    x: f32 = 0;
    y: f32 = 0;
    turn: f32 = 0;
    alpha: f32 = 0;
    fresh: bool = true;
    constructor(public card: i32) {}
}

export class Hand {
    picked: i32 = -1;
    /** Carta arrastada para cima da mesa: soltar ali é descartar. */
    pulled: bool = false;
    private cards: Held[] = [];
    private drag: Held? = null;
    private dragged: bool = false;
    private startX: f32 = 0;
    private startY: f32 = 0;
    private gripX: f32 = 0;
    private gripY: f32 = 0;
    // descartada, à espera do servidor: fica onde foi solta
    private sent: i32 = -1;
    private sentFor: f32 = 0;
    /** Onde fica a barra de jogadas: distância da esquerda e de baixo. */
    barLeft: f32 = 12;
    barBottom: f32 = 0;
    plateBottom: f32 = 14;
    // prévia da carta do lixo: em pé e legível, porque a da mesa fica deitada e pequena
    private last: Held = new Held(-1);
    private topSize: f32 = 0;
    private middle: f32 = 0;
    private line: f32 = 0;
    wide: f32 = 0;
    tall: f32 = 0;
    step: f32 = 0;
    /** Carta com o foco do teclado. */
    focused: i32 = -1;
    /** Menos movimento: tudo vai direto ao lugar. */
    calm: bool = false;

    // fim da rodada: os jogos de quem bateu, no lugar da mão
    private melds: i32[][] = [];
    private open: f32 = 0;
    private clock: Path = rounded(160, 4, 2);
    private ember: Paint = fill(0xFFD94F30);
    private room: f32 = 0;
    private clockX: f32 = 0;
    private clockY: f32 = 0;

    private corners: VertexBuffer = new VertexBuffer();
    private halves: TriangleBuffer = new TriangleBuffer();
    private faces: Array<VertexBuffer?> = new Array<VertexBuffer?>(52);
    private card: Path = new Path();
    private ring: Path = new Path();
    private bar: Path = new Path();
    private shadow: Paint = fill(0x4D140500);
    private sun: Paint = fill(0xFFFFB734);
    private haloDark: Paint = new Paint();
    private haloSun: Paint = new Paint();
    private felt: Paint = fill(0xFF0F6B41);
    private skin: Paint = fill(kSkins[0]);
    private shade: Paint = fill(0x332B1720);
    private nail: Paint = fill(0xBFFFE3D2);
    private ink: Paint = new Paint();
    private sleeve: Path = svg("M-4 264C6 200 22 156 42 122 58 94 84 80 112 82L176 96 176 172C142 182 122 200 116 264Z");
    private sleeveShade: Path = svg("M176 140C138 146 104 172 92 264L116 264C122 200 142 182 176 172Z");
    private thumb: Path = svg("M58 168C56 140 74 122 98 100 112 87 126 70 142 73 158 77 157 96 146 111 131 131 126 150 106 172 92 187 62 188 58 168Z");
    private thumbShade: Path = svg("M154 88C154 98 150 105 146 111 131 131 126 150 106 172 100 179 90 182 82 182 108 160 126 126 154 88Z");
    private thumbInk: Path = svg("M68 134C76 121 86 111 98 100 112 87 126 70 142 73 158 77 157 96 146 111 131 131 126 150 106 172");
    private thumbNail: Path = svg("M133 82C140 76 149 80 149 88 148 95 141 101 135 100 129 98 128 88 133 82Z");

    constructor() {
        this.halves.add(0, 1, 2);
        this.halves.add(0, 2, 3);
        this.haloDark.style = this.haloSun.style = PaintStyle.stroke;
        this.haloDark.color = kInk;
        this.haloDark.thickness = 9;
        this.haloSun.color = 0xFFFFB734;
        this.haloSun.thickness = 5;
        this.ink.style = PaintStyle.stroke;
        this.ink.color = kInk;
        this.ink.thickness = 5;
        this.ink.join = StrokeJoin.round;
        this.ink.cap = StrokeCap.round;
    }

    resize(width: f32, height: f32): void {
        let w: f32 = 0;
        // celular deitado: botões numa coluna à direita, mão no espaço que sobra
        let side: f32 = height <= 500 && width > height ? 228 : 0;
        if (side > 0) {
            w = Mathf.min(84, Mathf.max(56, height * 0.19));
        } else if (width <= 720 && width <= height * 0.8) {
            w = Mathf.min(112, Mathf.max(66, width * 0.2));
        } else {
            w = Mathf.min(104, Mathf.max(58, Mathf.min(width, height) * 0.092 + 8));
        }
        this.wide = w;
        this.tall = w * 1.4;
        this.step = side > 0 ? Mathf.min(w * 0.62, (width - side - 40 - w) / 9) : Mathf.min(w * 0.74, (width - w * 1.7) / 9);
        this.middle = side > 0 ? (width - side - 20) / 2 : width / 2;
        this.barLeft = side > 0 ? width - side - 12 : 12;
        this.barBottom = side > 0 ? 12 : this.tall + 50 + (width <= 1100 ? 62 : 0);
        // em tela estreita a minha placa fica embaixo das cartas; deitado, em cima
        let below: f32 = side == 0 && width <= 1100 ? 62 : 0;
        this.line = height - 14 - below - this.tall / 2;
        this.plateBottom = side > 0 ? this.tall + 38 : 14;
        this.room = side > 0 ? width - side - 40 : width - 24;
        this.clockX = this.barLeft + (width - 12 - this.barLeft) / 2;
        this.clockY = height - this.barBottom + Mathf.min(14, this.barBottom - 5);
        this.corners.reset();
        let x = w / 2;
        let y = this.tall / 2;
        this.corners.add2(Vector.xy(-x, -y), Vector.xy(x, -y));
        this.corners.add2(Vector.xy(x, y), Vector.xy(-x, y));
        this.card = rounded(w, this.tall, w * 0.075);
        this.ring = rounded(w + 6, this.tall + 6, w * 0.075 + 3);
        this.bar = rounded(w * 0.86, 5, 2.5);
    }

    /** A ordem é do jogador: o servidor só diz quais cartas entram e saem. */
    tell(match: Match): void {
        let next: Held[] = [];
        let known: i32[] = [];
        for (let i = 0; i < this.cards.length; i++) {
            if (match.hand.includes(this.cards[i].card)) {
                next.push(this.cards[i]);
                known.push(this.cards[i].card);
            }
        }
        for (let i = 0; i < match.hand.length; i++) {
            if (!known.includes(match.hand[i])) {
                next.push(new Held(match.hand[i]));
            }
        }
        this.cards = next;
        this.melds = match.melds;
        if (match.melds.length == 0) {
            this.open = 0;
        }
        this.sent = -1;
        if (!match.hand.includes(this.picked)) {
            this.picked = -1;
        }
        let drag = this.drag;
        if (drag != null && !match.hand.includes(drag.card)) {
            this.drag = null;
            this.pulled = false;
        }
        this.skin.color = kSkins[match.skin >= 0 && match.skin < kSkins.length ? match.skin : 0];
    }

    sort(): void {
        let ids = arrange(this.ids());
        let next: Held[] = [];
        for (let i = 0; i < ids.length; i++) {
            for (let j = 0; j < this.cards.length; j++) {
                if (this.cards[j].card == ids[i]) {
                    next.push(this.cards[j]);
                }
            }
        }
        this.cards = next;
    }

    /** Escolhe a carta, ou desiste dela. */
    pick(card: i32): void {
        this.picked = this.picked == card ? -1 : card;
    }

    /** Leva a carta `by` lugares para o lado. */
    shift(card: i32, by: i32): void {
        let at = this.ids().indexOf(card);
        if (at < 0) {
            return;
        }
        this.put(this.cards[at], at, <i32>Math.max(0, Math.min(this.cards.length - 1, at + by)));
    }

    private put(c: Held, at: i32, to: i32): void {
        if (at != to) {
            this.cards.splice(at, 1);
            let rest = this.cards.splice(to);
            this.cards.push(c);
            this.cards = this.cards.concat(rest);
        }
    }

    /** Lado esquerdo e topo das cartas em repouso. */
    leftOf(index: i32): f32 {
        return this.middle + (<f32>index - <f32>(this.cards.length - 1) / 2) * this.step - this.wide / 2;
    }
    get top(): f32 {
        return this.line - this.tall / 2;
    }

    inMelds(): bool[] {
        return melded(this.ids());
    }

    ids(): i32[] {
        let out: i32[] = [];
        for (let i = 0; i < this.cards.length; i++) {
            out.push(this.cards[i].card);
        }
        return out;
    }

    /** Verdadeiro se o toque pegou uma carta. */
    down(x: f32, y: f32): bool {
        // a da direita está por cima
        for (let i = this.cards.length - 1; i >= 0; i--) {
            let c = this.cards[i];
            let dx = x - c.x;
            let dy = y - c.y;
            let u = dx * Mathf.cos(c.turn) + dy * Mathf.sin(c.turn);
            let v = dy * Mathf.cos(c.turn) - dx * Mathf.sin(c.turn);
            if (Mathf.abs(u) <= this.wide / 2 && Mathf.abs(v) <= this.tall / 2) {
                this.drag = c;
                this.dragged = false;
                this.startX = x;
                this.startY = y;
                this.gripX = dx;
                this.gripY = dy;
                return true;
            }
        }
        return false;
    }

    move(x: f32, y: f32): void {
        let c = this.drag;
        if (c == null) {
            return;
        }
        if (!this.dragged && Mathf.abs(x - this.startX) < 10 && Mathf.abs(y - this.startY) < 10) {
            return;
        }
        this.dragged = true;
        c.x = x - this.gripX;
        c.y = y - this.gripY;
        c.turn = 0;
        this.pulled = c.y < this.line - this.tall * 0.8;
        if (this.pulled) {
            return;
        }
        let n = this.cards.length;
        let to = <i32>Mathf.floor((x - this.middle) / this.step + <f32>n / 2);
        to = <i32>Math.max(0, Math.min(n - 1, to));
        this.put(c, this.cards.indexOf(c), to);
    }

    /** Solta a carta. Devolve a que deve ser descartada, ou -1. */
    up(canThrow: bool): i32 {
        let c = this.drag;
        this.drag = null;
        let pulled = this.pulled;
        this.pulled = false;
        if (c == null) {
            return -1;
        }
        if (!this.dragged) {
            this.pick(c.card);
        } else if (pulled && canThrow) {
            this.sent = c.card;
            this.sentFor = 0;
            return c.card;
        }
        return -1;
    }

    advance(seconds: f32): void {
        let k: f32 = this.calm ? 1 : 1 - Mathf.exp(-seconds * 16);
        this.sentFor += seconds;
        if (this.melds.length > 0) {
            this.open += (1 - this.open) * (this.calm ? 1 : 1 - Mathf.exp(-seconds * 6));
        }
        if (this.sentFor > 1.5) {
            this.sent = -1; // o servidor recusou: a carta volta para a mão
        }
        for (let i = 0; i < this.cards.length; i++) {
            let c = this.cards[i];
            let off = <f32>i - <f32>(this.cards.length - 1) / 2;
            let up = c.card == this.picked;
            let x = this.middle + off * this.step;
            let y = this.line + (up ? -24 : off * off * 0.7);
            if (c.fresh) {
                c.fresh = false;
                c.x = x;
                c.y = y - 70;
            }
            c.alpha += (1 - c.alpha) * k;
            if ((c == this.drag && this.dragged) || c.card == this.sent) {
                continue;
            }
            c.x += (x - c.x) * k;
            c.y += (y - c.y) * k;
            c.turn += ((up ? 0 : off * 1.5 * Mathf.PI / 180) - c.turn) * k;
        }
    }

    /** Mostra a carta em pé, com a base em (x, bottom); -1 esconde. */
    show(card: i32, x: f32, bottom: f32, wide: f32): void {
        this.last.card = card;
        this.last.x = x;
        this.topSize = wide / this.wide;
        this.last.y = bottom - this.tall * this.topSize / 2;
    }

    /** O toque caiu na prévia? */
    onTop(x: f32, y: f32): bool {
        return this.last.card >= 0 && Mathf.abs(x - this.last.x) <= this.wide * this.topSize / 2 && Mathf.abs(y - this.last.y) <= this.tall * this.topSize / 2;
    }

    /** `glow`: a carta pode ser comprada. */
    drawTop(renderer: Renderer, sheet: Image, glow: bool): void {
        if (this.last.card < 0) {
            return;
        }
        let k = this.topSize;
        renderer.save();
        renderer.transform(Mat2D(k, 0, 0, k, this.last.x, this.last.y));
        let card = new Held(this.last.card);
        card.alpha = 1;
        this.one(renderer, sheet, card, glow, false);
        renderer.restore();
    }

    draw(renderer: Renderer, sheet: Image, match: Match): void {
        let drawn = match.drawn;
        if (this.cards.length == 0) {
            this.spread(renderer, sheet);
            let left = match.settled && !match.over ? clockOf(match) : 0;
            if (left > 0) {
                renderer.save();
                renderer.transform(Mat2D(left, 0, 0, 1, this.clockX - 80 * (1 - left), this.clockY));
                renderer.drawPath(this.clock, this.ember);
                renderer.restore();
            }
            return;
        }
        this.arms(renderer, false);
        let groups = this.inMelds();
        for (let i = 0; i < this.cards.length; i++) {
            if (!(this.cards[i] == this.drag && this.dragged)) {
                this.one(renderer, sheet, this.cards[i], this.cards[i].card == drawn, groups[i]);
            }
        }
        this.arms(renderer, true);
        this.halo(renderer);
        let drag = this.drag;
        if (drag != null && this.dragged) {
            this.one(renderer, sheet, drag, drag.card == drawn, false);
        }
    }

    /** Anel do foco, por cima de tudo: as vizinhas e o polegar não o escondem. */
    private halo(renderer: Renderer): void {
        for (let i = 0; i < this.cards.length; i++) {
            let c = this.cards[i];
            if (c.card == this.focused) {
                let cos = Mathf.cos(c.turn);
                let sin = Mathf.sin(c.turn);
                renderer.save();
                renderer.transform(Mat2D(cos, sin, -sin, cos, c.x, c.y));
                renderer.drawPath(this.ring, this.haloDark);
                renderer.drawPath(this.ring, this.haloSun);
                renderer.restore();
            }
        }
    }

    /** Os jogos lado a lado, no tamanho em que cabem na tela. */
    private spread(renderer: Renderer, sheet: Image): void {
        let groups = this.melds.length;
        if (groups == 0) {
            return;
        }
        // em larguras de carta: meia carta à mostra em cada jogo e um quarto entre eles
        let span: f32 = <f32>groups * 0.75 - 0.25;
        for (let i = 0; i < groups; i++) {
            span += <f32>this.melds[i].length * 0.5;
        }
        let k = Mathf.min(1, this.room / (span * this.wide));
        let x = this.wide * (1 - span) / 2;
        renderer.save();
        renderer.transform(Mat2D(k, 0, 0, k, this.middle, this.line - 40 * (1 - this.open)));
        for (let i = 0; i < groups; i++) {
            for (let j = 0; j < this.melds[i].length; j++) {
                let card = new Held(this.melds[i][j]);
                card.x = x;
                card.alpha = this.open;
                this.one(renderer, sheet, card, false, false);
                x += this.wide * 0.5;
            }
            x += this.wide * 0.75;
        }
        renderer.restore();
    }

    private one(renderer: Renderer, sheet: Image, c: Held, drawn: bool, meld: bool): void {
        let cos = Mathf.cos(c.turn);
        let sin = Mathf.sin(c.turn);
        renderer.save();
        renderer.transform(Mat2D(cos, sin, -sin, cos, c.x - 2, c.y + 3));
        if (c.alpha > 0.9) {
            renderer.drawPath(this.card, this.shadow);
        }
        renderer.transform(Mat2D.withTranslation(2, -3));
        if (drawn && c.alpha > 0.9) {
            renderer.drawPath(this.ring, this.sun);
        }
        renderer.drawImageMesh(sheet, ImageSampler(), this.corners, this.face(c.card % 52), this.halves, BlendMode.srcOver, c.alpha);
        if (meld) {
            renderer.transform(Mat2D.withTranslation(0, this.tall / 2 - 5));
            renderer.drawPath(this.bar, this.felt);
        }
        renderer.restore();
    }

    private face(tile: i32): VertexBuffer {
        let known = this.faces[tile];
        if (known != null) {
            return known;
        }
        let u = <f32>(tile % kColumns) / <f32>kColumns;
        let v = <f32><i32>(tile / kColumns) / <f32>kRows;
        let w: f32 = 1 / <f32>kColumns;
        let h: f32 = 1 / <f32>kRows;
        let made = new VertexBuffer();
        made.add2(Vector.xy(u, v), Vector.xy(u + w, v));
        made.add2(Vector.xy(u + w, v + h), Vector.xy(u, v + h));
        this.faces[tile] = made;
        return made;
    }

    // o braço fica atrás do leque e o polegar por cima
    private arms(renderer: Renderer, front: bool): void {
        let k = this.wide * 1.6 / 200;
        let reach = <f32>this.cards.length * this.step / 2 + this.wide * 0.98;
        let top = this.line + this.tall / 2 + 4 + this.wide - 260 * k;
        for (let side: f32 = -1; side <= 1; side += 2) {
            renderer.save();
            renderer.transform(Mat2D(-side * k, 0, 0, k, this.middle + side * reach, top));
            if (front) {
                renderer.drawPath(this.thumb, this.skin);
                renderer.drawPath(this.thumbShade, this.shade);
                renderer.drawPath(this.thumbInk, this.ink);
                renderer.drawPath(this.thumbNail, this.nail);
            } else {
                renderer.drawPath(this.sleeve, this.skin);
                renderer.drawPath(this.sleeve, this.ink);
                renderer.drawPath(this.sleeveShade, this.shade);
            }
            renderer.restore();
        }
    }
}
