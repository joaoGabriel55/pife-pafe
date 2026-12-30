// A hora do dia: a tabela de src/scene/day.ts, levada para day.bin por tools/rive-3d/bake.mjs.
const kSize: i32 = 77; // horário, 22 cores, posição do astro e 7 números
const kSunset: i32 = 2; // sem partida, o céu fica no pôr do sol, como no jogo

export enum Tone { low, mid, top, halo, core, disc, cloud, cloudSun, rim, deep, shallow, spec, foam, haze, sun, above, below, fill, tint, hillA, hillB, hillC, body }
export enum Level { stars, sunPower, abovePower, fillPower, env, lamp, bounce }

export class Daylight {
    private table: ArrayBuffer;
    private now: StaticArray<f32> = new StaticArray<f32>(kSize);
    private fresh: bool = true;

    constructor(table: ArrayBuffer) {
        this.table = table;
    }

    private key(i: i32, field: i32): f32 {
        return load<f32>(changetype<usize>(this.table) + <usize>((2 + i * kSize + field) * 4));
    }

    // `elapsed` em segundos de partida; negativo quando não há partida.
    advance(elapsed: f64, seconds: f64): void {
        let a = kSunset;
        let b = kSunset;
        let k: f32 = 0;
        if (elapsed >= 0) {
            let at = <f32>((elapsed / <f64>load<f32>(changetype<usize>(this.table) + 4)) % 1);
            b = 1;
            while (b < <i32>load<f32>(changetype<usize>(this.table)) - 1 && this.key(b, 0) <= at) {
                b++;
            }
            a = b - 1;
            k = (at - this.key(a, 0)) / (this.key(b, 0) - this.key(a, 0));
        }
        let ease: f32 = this.fresh ? 1 : 1 - Mathf.exp(<f32>-seconds * 1.6);
        this.fresh = false;
        for (let i = 1; i < kSize; i++) {
            let goal = this.key(a, i) + (this.key(b, i) - this.key(a, i)) * k;
            this.now[i] += (goal - this.now[i]) * ease;
        }
    }

    tone(tone: Tone, channel: i32): f32 {
        return this.now[1 + <i32>tone * 3 + channel];
    }

    level(level: Level): f32 {
        return this.now[70 + <i32>level];
    }
}
