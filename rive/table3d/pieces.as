// O que muda de lugar na mesa: cartas, monte, lixo e palitos. Medidas de src/scene/Table.tsx e Fan.tsx.
import { GPUBuffer, GPURenderPass } from "rive/gpu";
import { BufferUsage, IndexFormat } from "rive/gpu_enums";
import { Mat4 } from "rive/mat4";
import { Match, seatAngle } from "./match";

export const kPieceStride: u32 = 44;
export const kPlaceStride: u32 = 64;
const kWide: f32 = 0.2;
const kTall: f32 = 0.28;
const kFelt: f32 = 0.79;
const kPile: f32 = -0.14;
const kDiscard: f32 = 0.14;
const kRow: f32 = -0.02;
const kBack: i32 = 52;
const kSticks: i32 = 120;
const kUp: f32 = -Mathf.PI / 2;

/** Um número entre 0 e 1, sempre o mesmo para a mesma semente. */
function chance(seed: i32): f32 {
    let t = <u32>(seed * 1831565813 + 1013904223);
    t = (t ^ (t >> 15)) * 2246822519;
    t = (t ^ (t >> 13)) * 3266489917;
    return <f32>((t ^ (t >> 16)) & 0xffff) / 65535;
}

/** Cópias de uma forma só, desenhadas numa chamada. */
class Batch {
    first: u32;
    size: u32;
    count: i32 = 0;
    private max: i32;
    private bytes: ArrayBuffer;
    private buffer: GPUBuffer;

    constructor(first: u32, size: u32, max: i32) {
        this.first = first;
        this.size = size;
        this.max = max;
        this.bytes = new ArrayBuffer(max * <i32>kPlaceStride);
        this.buffer = new GPUBuffer(BufferUsage.vertex, <u32>max * kPlaceStride);
    }

    // `mode`: 0 cor da peça, 1 carta, 2 brilho
    add(m: Mat4, mode: f32, tile: i32): void {
        if (this.count == this.max) {
            return;
        }
        let p = changetype<usize>(this.bytes) + <usize>this.count * <usize>kPlaceStride;
        for (let row = 0; row < 3; row++) {
            for (let column = 0; column < 4; column++) {
                store<f32>(p + <usize>(row * 16 + column * 4), m[column * 4 + row]);
            }
        }
        store<f32>(p + 48, mode);
        store<f32>(p + 52, <f32>tile);
        this.count++;
    }

    send(): void {
        if (this.count > 0) {
            this.buffer.update(0, this.bytes);
        }
    }

    draw(pass: GPURenderPass): void {
        if (this.count > 0) {
            pass.setVertexBuffer(1, this.buffer);
            pass.drawIndexed(this.size, <u32>this.count, this.first);
        }
    }
}

class Thrown {
    constructor(public card: i32, public fromX: f32, public fromZ: f32) {}
    t: f32 = 0;
}

class Stick {
    x: f32 = 0;
    y: f32 = 0;
    z: f32 = 0;
    yaw: f32 = 0;
    toX: f32 = 0;
    toY: f32 = 0;
    toZ: f32 = 0;
    toYaw: f32 = 0;
    constructor(public owner: i32) {}
}

export class Pieces {
    private shape: f32[] = [];
    private order: u32[] = [];
    private vertices: GPUBuffer;
    private indices: GPUBuffer;
    private cards: Batch;
    private boxes: Batch;
    private pins: Batch;
    private thrown: Thrown[] = [];
    private sticks: Stick[] = [];
    // palito parado não precisa ser remontado a cada quadro
    private moving: bool = true;
    private settled: bool = false;
    // carta comprada, a caminho de quem comprou
    private drawnT: f32 = 1;
    private drawnFrom: f32 = 0;
    private drawnX: f32 = 0;
    private drawnZ: f32 = 0;

    constructor() {
        let card = this.card();
        let boxAt = <u32>this.order.length;
        this.box(0, 1, 1, 1, 0.914, 0.878, 0.812);
        let pinAt = <u32>this.order.length;
        this.box(0, 0.11, 0.007, 0.007, 0.910, 0.741, 0.471);
        this.ball(0.055, 0.0085, 0.784, 0.125, 0.110);
        let end = <u32>this.order.length;
        let v = new ArrayBuffer(this.shape.length * 4);
        for (let i = 0; i < this.shape.length; i++) {
            store<f32>(changetype<usize>(v) + <usize>i * 4, this.shape[i]);
        }
        let o = new ArrayBuffer(this.order.length * 4);
        for (let i = 0; i < this.order.length; i++) {
            store<u32>(changetype<usize>(o) + <usize>i * 4, this.order[i]);
        }
        this.vertices = new GPUBuffer(BufferUsage.vertex, <u32>v.byteLength, v);
        this.indices = new GPUBuffer(BufferUsage.index, <u32>o.byteLength, o);
        this.cards = new Batch(0, card, 80);
        this.boxes = new Batch(boxAt, pinAt - boxAt, 1);
        this.pins = new Batch(pinAt, end - pinAt, kSticks);
    }

    private point(x: f32, y: f32, z: f32, nx: f32, ny: f32, nz: f32, r: f32, g: f32, b: f32, u: f32, v: f32): u32 {
        let at = <u32>(this.shape.length / 11);
        let all = [x, y, z, nx, ny, nz, r, g, b, u, v];
        for (let i = 0; i < 11; i++) {
            this.shape.push(all[i]);
        }
        return at;
    }

    // carta com cantos arredondados de verdade: o sombreador não descarta pixels
    private card(): u32 {
        let r: f32 = 0.014;
        let middle = this.point(0, 0, 0, 0, 0, 1, 1, 1, 1, 0.5, 0.5);
        for (let i = 0; i < 20; i++) {
            let corner = i / 5;
            let a = (<f32>corner + <f32>(i % 5) / 4) * Mathf.PI / 2;
            let x = (corner == 0 || corner == 3 ? 1 : -1) * (kWide / 2 - r) + Mathf.cos(a) * r;
            let y = (corner < 2 ? 1 : -1) * (kTall / 2 - r) + Mathf.sin(a) * r;
            this.point(<f32>x, <f32>y, 0, 0, 0, 1, 1, 1, 1, <f32>x / kWide + 0.5, 0.5 - <f32>y / kTall);
            this.order.push(middle);
            this.order.push(middle + 1 + <u32>i);
            this.order.push(middle + 1 + <u32>((i + 1) % 20));
        }
        return <u32>this.order.length;
    }

    private box(x: f32, w: f32, h: f32, d: f32, r: f32, g: f32, b: f32): void {
        for (let face = 0; face < 6; face++) {
            let axis = face / 2;
            let s: f32 = face % 2 == 0 ? 1 : -1;
            let n: f32[] = [0, 0, 0];
            n[axis] = s;
            let first: u32 = 0;
            for (let k = 0; k < 4; k++) {
                let p: f32[] = [0, 0, 0];
                p[axis] = s / 2;
                p[(axis + 1) % 3] = k == 0 || k == 3 ? -0.5 : 0.5;
                p[(axis + 2) % 3] = k < 2 ? -0.5 : 0.5;
                let at = this.point(x + p[0] * w, p[1] * h, p[2] * d, n[0], n[1], n[2], r, g, b, 0, 0);
                if (k == 0) {
                    first = at;
                }
            }
            let tris: u32[] = [0, 1, 2, 0, 2, 3];
            for (let k = 0; k < 6; k++) {
                this.order.push(first + tris[k]);
            }
        }
    }

    private ball(x: f32, r: f32, cr: f32, cg: f32, cb: f32): void {
        let first = <u32>(this.shape.length / 11);
        for (let i = 0; i <= 4; i++) {
            for (let j = 0; j < 8; j++) {
                let a = <f32>i * Mathf.PI / 4;
                let b = <f32>j * Mathf.PI / 4;
                let nx = Mathf.sin(a) * Mathf.cos(b);
                let ny = Mathf.cos(a);
                let nz = Mathf.sin(a) * Mathf.sin(b);
                this.point(x + nx * r, ny * r, nz * r, nx, ny, nz, cr, cg, cb, 0, 0);
                if (i < 4) {
                    let p = first + <u32>(i * 8 + j);
                    let q = first + <u32>(i * 8 + (j + 1) % 8);
                    let tris: u32[] = [p, q, p + 8, q, q + 8, p + 8];
                    for (let k = 0; k < 6; k++) {
                        this.order.push(tris[k]);
                    }
                }
            }
        }
    }

    /** Uma novidade do servidor: escolhe o que viaja e para onde. */
    tell(match: Match, upright: bool): void {
        let a = seatAngle(match.eventSlot, upright);
        let x = Mathf.sin(a) * 0.95;
        let z = Mathf.cos(a) * 0.95;
        // o servidor só mostra o topo do lixo; as de baixo são as que vimos passar
        let at = -1;
        for (let i = 0; i < this.thrown.length; i++) {
            if (this.thrown[i].card == match.top) {
                at = i;
            }
        }
        if (match.top < 0) {
            this.thrown = [];
        } else if (at >= 0) {
            this.thrown = this.thrown.slice(0, at + 1);
        } else {
            this.thrown.push(new Thrown(match.top, x, z));
        }
        let keep = <i32>Math.min(6, Math.max(1, match.thrown));
        if (this.thrown.length > keep) {
            this.thrown = this.thrown.slice(this.thrown.length - keep);
        }
        if (match.event == "DRAW") {
            this.drawnT = 0;
            this.drawnFrom = match.fromPile ? kPile : kDiscard;
            this.drawnX = x;
            this.drawnZ = z;
        }
        this.share(match, upright);
    }

    /** Cada palito é um objeto só: quando a conta muda, ele viaja de um monte para o outro. */
    private share(match: Match, upright: bool): void {
        let wanted: i32[] = [];
        for (let i = 0; i < 4; i++) {
            wanted.push(match.seats[i].here ? match.seats[i].matches : 0);
        }
        wanted.push(match.pot); // dono 4 = o bolo
        let count: i32[] = [0, 0, 0, 0, 0];
        let loose: Stick[] = [];
        for (let i = 0; i < this.sticks.length; i++) {
            let stick = this.sticks[i];
            if (count[stick.owner] < wanted[stick.owner]) {
                count[stick.owner]++;
            } else {
                loose.push(stick);
            }
        }
        for (let owner = 0; owner < 5; owner++) {
            for (; count[owner] < wanted[owner]; count[owner]++) {
                if (loose.length > 0) {
                    loose.pop().owner = owner;
                } else if (this.sticks.length < kSticks) {
                    let stick = new Stick(owner);
                    this.sticks.push(stick);
                    this.aim(stick, this.sticks.length, upright);
                    stick.x = stick.toX;
                    stick.y = stick.toY;
                    stick.z = stick.toZ;
                    stick.yaw = stick.toYaw;
                }
            }
        }
        // sobrou palito: alguém saiu ou a mesa recomeçou
        for (let i = 0; i < loose.length; i++) {
            this.sticks.splice(this.sticks.indexOf(loose[i]), 1);
        }
        this.settle(upright);
    }

    /** Para onde vai cada palito; também quando a tela gira e os vizinhos mudam de lugar. */
    settle(upright: bool): void {
        this.moving = true;
        for (let i = 0; i < this.sticks.length; i++) {
            this.aim(this.sticks[i], i + 1, upright);
        }
    }

    private aim(stick: Stick, id: i32, upright: bool): void {
        let pot = stick.owner == 4;
        let x: f32 = 0;
        let z: f32 = -0.4;
        if (!pot) {
            let a = seatAngle(stick.owner, upright);
            let r: f32 = stick.owner == 0 ? 0.52 : 0.68;
            x = Mathf.sin(a) * r + <f32>(stick.owner == 0 ? 0.42 : stick.owner == 2 && !upright ? 0.3 : 0);
            z = Mathf.cos(a) * r;
        }
        let seed = id * 31 + (pot ? 7 : 1);
        let a = chance(seed) * 6.28;
        let r = Mathf.sqrt(chance(seed + 1000)) * (pot ? 0.15 : 0.075);
        stick.toX = x + Mathf.cos(a) * r;
        stick.toY = kFelt + 0.005 + chance(seed + 2000) * (pot ? 0.012 : 0.03);
        stick.toZ = z + Mathf.sin(a) * r * 0.8;
        stick.toYaw = chance(seed + 3000) * 6.28;
    }

    advance(seconds: f32): void {
        for (let i = 0; i < this.thrown.length; i++) {
            this.thrown[i].t = Mathf.min(1, this.thrown[i].t + seconds / 0.5);
        }
        this.drawnT = Mathf.min(1, this.drawnT + seconds / 0.5);
        if (!this.moving) {
            return;
        }
        let k: f32 = 1 - Mathf.exp(-seconds * 6);
        let far: f32 = 0;
        for (let i = 0; i < this.sticks.length; i++) {
            let s = this.sticks[i];
            s.x += (s.toX - s.x) * k;
            s.y += (s.toY - s.y) * k;
            s.z += (s.toZ - s.z) * k;
            s.yaw += (s.toYaw - s.yaw) * k;
            far = Mathf.max(far, Mathf.abs(s.toX - s.x) + Mathf.abs(s.toY - s.y) + Mathf.abs(s.toZ - s.z) + Mathf.abs(s.toYaw - s.yaw));
        }
        this.settled = far < 0.0005;
    }

    // desliza num arco baixo, girando até assentar
    /** A última carta do lixo já pousou? */
    landed(): bool {
        return this.thrown.length > 0 && this.thrown[this.thrown.length - 1].t >= 1;
    }

    private fly(t: f32, x0: f32, y0: f32, z0: f32, x1: f32, y1: f32, z1: f32, spin: f32, tile: i32): void {
        let k: f32 = 1 - (1 - t) * (1 - t) * (1 - t);
        let y = y0 + (y1 - y0) * k + Mathf.sin(k * Mathf.PI) * 0.16;
        this.cards.add(Mat4.fromTranslation(x0 + (x1 - x0) * k, y, z0 + (z1 - z0) * k) * Mat4.fromRotationX(kUp) * Mat4.fromRotationZ(spin + (1 - k) * 2.4), 1, tile);
    }

    private glow(x: f32, time: f32): void {
        let s: f32 = 1 + Mathf.sin(time * 4) * 0.04;
        this.cards.add(Mat4.fromTranslation(x, kFelt + 0.002, kRow) * Mat4.fromRotationX(kUp) * Mat4.fromScale(s * 1.225, s * 1.16, 1), 2, 0);
    }

    /** Monta o quadro. `bodies` são os troncos dos três vizinhos, que seguram os leques. */
    place(match: Match, bodies: Mat4[], drawGlow: bool, discardGlow: bool, time: f32): void {
        this.cards.count = this.boxes.count = 0;
        if (drawGlow) {
            this.glow(kPile, time);
        }
        if (discardGlow) {
            this.glow(kDiscard, time);
        }
        if (match.pile > 0) {
            let h = Mathf.max(0.002, <f32>match.pile * 0.0011);
            this.boxes.add(Mat4.fromTranslation(kPile, kFelt + h / 2, kRow) * Mat4.fromScale(kWide * 0.97, h, kTall * 0.97), 0, 0);
            this.cards.add(Mat4.fromTranslation(kPile, kFelt + h + 0.002, kRow) * Mat4.fromRotationX(kUp), 1, kBack);
        }
        for (let i = 0; i < this.thrown.length; i++) {
            let one = this.thrown[i];
            let tilt = (chance(one.card * 97) - 0.5) * 0.5;
            this.fly(one.t, one.fromX, 1, one.fromZ, kDiscard + tilt * 0.05, kFelt + 0.004 + <f32>i * 0.0015, kRow + tilt * 0.04, tilt, one.card % 52);
        }
        if (this.drawnT < 1) {
            this.fly(this.drawnT, this.drawnFrom, 0.88, kRow, this.drawnX, 1, this.drawnZ, 0, kBack);
        }
        for (let s = 1; s <= 3; s++) {
            let seat = match.seats[s];
            if (!seat.playing) {
                continue;
            }
            for (let i = 0; i < seat.cards; i++) {
                let a = (<f32>i - <f32>(seat.cards - 1) / 2) * 0.13;
                this.cards.add(bodies[s - 1] * Mat4.fromTranslation(0, 0.3, 0.42) * Mat4.fromRotationX(-0.25) * Mat4.fromTranslation(Mathf.sin(a) * 0.12, 0, <f32>i * 0.0015)
                    * Mat4.fromRotationZ(-a) * Mat4.fromTranslation(0, 0.1, 0) * Mat4.fromUniformScale(0.55), 1, kBack);
            }
        }
        if (this.moving) {
            this.pins.count = 0;
            for (let i = 0; i < this.sticks.length; i++) {
                let s = this.sticks[i];
                this.pins.add(Mat4.fromTranslation(s.x, s.y, s.z) * Mat4.fromRotationY(s.yaw) * Mat4.fromRotationZ((chance(i + 500) - 0.5) * 0.15), 0, 0);
            }
            this.pins.send();
            this.moving = !this.settled;
        }
        this.cards.send();
        this.boxes.send();
    }

    draw(pass: GPURenderPass): void {
        pass.setVertexBuffer(0, this.vertices);
        pass.setIndexBuffer(this.indices, IndexFormat.uint32);
        this.boxes.draw(pass);
        this.pins.draw(pass);
        this.cards.draw(pass);
    }
}
