// A malha da mesa e as pessoas em volta dela. Quem grava table.mesh é tools/rive-3d/bake.tsx.
import { GPUBuffer, GPURenderPass } from "rive/gpu";
import { BufferUsage, IndexFormat } from "rive/gpu_enums";
import { Match } from "./match";

export const kStride: u32 = 24;
const kHead: usize = 40;
const kSkins: i32 = 6;
const kHairs: i32 = 5;
const kShirts: i32 = 6;
const kColors: i32 = kSkins + kHairs + kShirts * 2;
/** Opções de aparência que escolhem peças, na ordem de AXES em bake.tsx; a última é a mão sem cartas. */
const kAxes: i32 = 8;

export class People {
    vertices: GPUBuffer;
    unit: f32;
    private indices: GPUBuffer;
    private data: ArrayBuffer;
    private order: ArrayBuffer;
    private dressed: ArrayBuffer;
    private parts: usize;
    private rules: usize;
    private ruleCount: i32;
    private points: usize;
    private corners: usize;
    private still: u32;
    private most: u32;
    // índices da mesa: com contorno, sem contorno e vidro
    private stillInk: u32;
    private stillPlain: u32;
    private stillGlass: u32;
    private inkCount: u32 = 0;
    private plainCount: u32 = 0;
    private glassCount: u32 = 0;
    // o que cada um dos três veste agora
    private worn: string[] = ["", "", ""];
    private wearing: u32[][] = [[], [], []];

    constructor(data: ArrayBuffer) {
        this.data = data;
        let head = changetype<usize>(data);
        this.still = load<u32>(head);
        this.stillInk = load<u32>(head + 4);
        this.stillPlain = load<u32>(head + 8);
        this.stillGlass = load<u32>(head + 12);
        let points = load<u32>(head + 16);
        let parts = load<u32>(head + 20);
        this.ruleCount = <i32>load<u32>(head + 24);
        this.most = load<u32>(head + 28);
        let most = load<u32>(head + 32);
        this.unit = load<f32>(head + 36);
        this.parts = head + kHead + <usize>kColors * 4;
        this.rules = this.parts + <usize>parts * 20;
        this.points = this.rules + <usize>this.ruleCount * 12;
        this.corners = this.points + <usize>points * <usize>kStride;
        let still = this.stillInk + this.stillPlain + this.stillGlass;
        this.vertices = new GPUBuffer(BufferUsage.vertex, (this.still + this.most * 3) * kStride);
        this.vertices.update(0, data, <u32>(this.points - head), this.still * kStride);
        this.order = new ArrayBuffer(<i32>(still + most * 3) * 4);
        this.indices = new GPUBuffer(BufferUsage.index, (still + most * 3) * 4);
        this.dressed = new ArrayBuffer(<i32>(this.most * kStride));
        this.sew();
    }

    /** Veste quem mudou de aparência. Só acontece quando alguém senta ou solta as cartas. */
    tell(match: Match): void {
        let changed = false;
        for (let s = 1; s <= 3; s++) {
            let seat = match.seats[s];
            let key = seat.look.join() + (seat.cards == 0 ? " 1" : " 0");
            // o lugar vazio fica com a roupa que tinha: ninguém o vê
            if (seat.here && key != this.worn[s - 1]) {
                this.worn[s - 1] = key;
                this.dress(s, seat.look, seat.cards == 0 ? 1 : 0);
                changed = true;
            }
        }
        if (changed) {
            this.sew();
        }
    }

    private color(index: i32): u32 {
        return load<u32>(changetype<usize>(this.data) + kHead + <usize>index * 4);
    }

    // `look`: body, outfit, hair, face, glasses, hat, jewel, skin, hairColor, shirt
    private dress(seat: i32, look: i32[], rest: i32): void {
        let paint: u32[] = [0, this.color(look[7]), this.color(kSkins + look[8]), this.color(kSkins + kHairs + look[9] * 2), this.color(kSkins + kHairs + look[9] * 2 + 1)];
        let face = <u8>((look[0] * kHairs + look[8]) * 10);
        let wearing: u32[] = [];
        let to = changetype<usize>(this.dressed);
        let count: u32 = 0;
        for (let i = 0; i < this.ruleCount; i++) {
            let rule = this.rules + <usize>i * 12;
            let fits = true;
            for (let axis = 0; axis < kAxes && fits; axis++) {
                let value = axis == kAxes - 1 ? rest : look[axis];
                fits = (load<u8>(rule + 4 + <usize>axis) & <u8>(1 << value)) != 0;
            }
            if (!fits) {
                continue;
            }
            let part = this.parts + <usize>load<u32>(rule) * 20;
            let size = load<u32>(part + 4);
            memory.copy(to, this.points + <usize>load<u32>(part) * <usize>kStride, <usize>size * <usize>kStride);
            for (let k: u32 = 0; k < size; k++) {
                // grupo 0 da peça é o tronco e 1 a cabeça; na cena, os da pessoa neste lugar
                store<i16>(to + 6, load<i16>(to + 6) + <i16>(seat * 3 - 1));
                let role = load<u8>(to + 22);
                if (role > 0) {
                    store<u32>(to + 12, (load<u32>(to + 12) & 0xFF000000) | paint[role]);
                }
                let mode = load<u8>(to + 20);
                if (mode == 2) {
                    store<u8>(to + 21, load<u8>(to + 21) + <u8>look[9]);
                } else if (mode == 3) {
                    store<u8>(to + 21, face);
                }
                to += <usize>kStride;
            }
            // de cada peça: onde os vértices dela ficaram e onde estão os índices
            wearing.push(this.still + this.most * <u32>(seat - 1) + count);
            wearing.push(<u32>(part - this.parts));
            count += size;
        }
        this.wearing[seat - 1] = wearing;
        this.vertices.update((this.still + this.most * <u32>(seat - 1)) * kStride, this.dressed, 0, count * kStride);
    }

    /** Refaz a lista de triângulos: primeiro os que têm contorno, no fim o vidro. */
    private sew(): void {
        let start = changetype<usize>(this.order);
        let to = this.gather(start, 0, 0, this.stillInk);
        this.inkCount = <u32>((to - start) / 4);
        to = this.gather(to, 1, this.stillInk, this.stillPlain);
        this.plainCount = <u32>((to - start) / 4) - this.inkCount;
        to = this.gather(to, 2, this.stillInk + this.stillPlain, this.stillGlass);
        this.glassCount = <u32>((to - start) / 4) - this.inkCount - this.plainCount;
        this.indices.update(0, this.order, 0, <u32>(to - start));
    }

    private gather(to: usize, kind: u32, first: u32, count: u32): usize {
        memory.copy(to, this.corners + <usize>first * 4, <usize>count * 4);
        to += <usize>count * 4;
        for (let s = 0; s < 3; s++) {
            let wearing = this.wearing[s];
            for (let i = 0; i < wearing.length; i += 2) {
                let part = this.parts + <usize>wearing[i + 1];
                if (load<u32>(part + 16) != kind) {
                    continue;
                }
                let from = this.corners + <usize>load<u32>(part + 8) * 4;
                let size = load<u32>(part + 12);
                for (let k: u32 = 0; k < size; k++) {
                    store<u32>(to, load<u32>(from) + wearing[i]);
                    from += 4;
                    to += 4;
                }
            }
        }
        return to;
    }

    bind(pass: GPURenderPass): void {
        pass.setVertexBuffer(0, this.vertices);
        pass.setIndexBuffer(this.indices, IndexFormat.uint32);
    }

    drawSolid(pass: GPURenderPass): void {
        pass.drawIndexed(this.inkCount + this.plainCount);
    }

    drawInk(pass: GPURenderPass): void {
        pass.drawIndexed(this.inkCount);
    }

    drawGlass(pass: GPURenderPass): void {
        pass.drawIndexed(this.glassCount, 1, this.inkCount + this.plainCount);
    }
}
