// Protótipo: a mesa do jogo em 3D no Rive. A malha e a textura saem de tools/rive-3d.
import { Artboard } from "rive/artboard";
import { Canvas } from "rive/canvas";
import { PropertyBoolean, PropertyNumber, PropertyString, PropertyTrigger, ViewModel } from "rive/data";
import { Layout, Context } from "rive/host";
import { Renderer } from "rive/renderer";
import { PointerEvent } from "rive/events";
import { Mat4 } from "rive/mat4";
import { Mat2D } from "rive/mat2d";
import { Image, ImageSampler } from "rive/image";
import { BlendMode } from "rive/paint";
import {
    GPUBindGroup, GPUBindGroupSampler, GPUBindGroupTexture, GPUBindGroupUBO, GPUBlendState, GPUBuffer, GPUCanvas, GPUColorAttachment, GPUColorTargetDesc,
    GPUDepthStencilDesc, GPUPassDesc, GPUPipeline, GPUPipelineDesc, GPUSampler, GPUShaderModule, GPUTexture, GPUTextureDesc, GPUTextureView,
    GPUVertexAttribute, GPUVertexBufferLayout,
} from "rive/gpu";
import { BlendFactor, BufferUsage, CompareFunction, CullMode, Filter, IndexFormat, StoreOp, TextureFormat, VertexFormat, VertexStepMode, WrapMode } from "rive/gpu_enums";
import { Daylight, Level, Tone } from "./daylight";
import { Bar } from "./bar";
import { Fan } from "./fan";
import { Hand } from "./hand";
import { Notes } from "./notes";
import { kStride, People } from "./people";
import { Match, readMatch, seatAngle } from "./match";
import { kPieceStride, kPlaceStride, Pieces } from "./pieces";
import { Plates } from "./plates";
import { Quality } from "./quality";
import { Land, Scenery } from "./scenery";

const kGroups: i32 = 10;
const kFrameBytes: u32 = (4 + 10) * 64 + 28 * 16;
const kSamples: u32 = 4;
// Teto de pixels: um celular denso pediria nove vezes o tamanho do layout.
const kMaxPixels: f64 = 3000000;
const kPhoneMaxPixels: f64 = 1000000;
// Fração da resolução em cada nível de qualidade.
const kLevels: f64[] = [1, 0.8, 0.65, 0.5];
// Folha da casa de praia, em pixels. O balanço é lento e ela custa caro: não precisa de 60 redesenhos por segundo.
const kSheetWidth: f64 = 2080;
const kSheetHeight: f64 = 1540;
const kSheetRate: f64 = 20;
const kSheetSlowRate: f64 = 8;

function attr(format: VertexFormat, slot: u32, offset: u32): GPUVertexAttribute {
    return new GPUVertexAttribute(format, slot, offset);
}

function pipeline(module: GPUShaderModule, slots: i32, cull: CullMode, depth: TextureFormat, color: GPUCanvas?, clear: bool = false): GPUPipeline {
    let layout = new GPUVertexBufferLayout();
    layout.stride = kStride;
    let all = [attr(VertexFormat.sint16x4, 0, 0), attr(VertexFormat.snorm8x4, 1, 8), attr(VertexFormat.unorm8x4, 2, 12), attr(VertexFormat.unorm16x2, 3, 16), attr(VertexFormat.uint8x4, 4, 20)];
    layout.attributes = all.slice(0, slots);
    let ds = new GPUDepthStencilDesc();
    ds.format = depth;
    ds.compare = CompareFunction.lessEqual;
    ds.write = !clear;
    let desc = new GPUPipelineDesc();
    desc.vertexModule = module;
    desc.vertexEntryPoint = "vs";
    desc.fragmentModule = module;
    desc.fragmentEntryPoint = "fs";
    desc.vertexBuffers = [layout];
    desc.indexFormat = IndexFormat.uint32;
    desc.cullMode = cull;
    desc.depthStencil = ds;
    if (color != null) {
        let target = new GPUColorTargetDesc();
        target.format = <TextureFormat>color.format;
        if (clear) {
            let blend = new GPUBlendState();
            blend.dstColor = BlendFactor.oneMinusSrcAlpha;
            blend.dstAlpha = BlendFactor.oneMinusSrcAlpha;
            target.blend = blend;
        }
        desc.colorTargets = [target];
        desc.sampleCount = kSamples;
    }
    return new GPUPipeline(desc);
}

/** Peças soltas: a forma vem por vértice, o lugar por instância. Sem `color`, só a sombra. */
function piecePipeline(module: GPUShaderModule, depth: TextureFormat, color: GPUCanvas?): GPUPipeline {
    let shape = new GPUVertexBufferLayout();
    shape.stride = kPieceStride;
    shape.attributes = [attr(VertexFormat.float3, 0, 0)];
    if (color != null) {
        shape.attributes = [attr(VertexFormat.float3, 0, 0), attr(VertexFormat.float3, 1, 12), attr(VertexFormat.float3, 2, 24), attr(VertexFormat.float2, 3, 36)];
    }
    let place = new GPUVertexBufferLayout();
    place.stride = kPlaceStride;
    place.stepMode = VertexStepMode.instance;
    place.attributes = [attr(VertexFormat.float4, 4, 0), attr(VertexFormat.float4, 5, 16), attr(VertexFormat.float4, 6, 32), attr(VertexFormat.float4, 7, 48)];
    let ds = new GPUDepthStencilDesc();
    ds.format = depth;
    ds.compare = CompareFunction.lessEqual;
    ds.write = true;
    let desc = new GPUPipelineDesc();
    desc.vertexModule = module;
    desc.vertexEntryPoint = "vsPiece";
    desc.fragmentModule = module;
    desc.fragmentEntryPoint = color != null ? "fsPiece" : "fs";
    desc.vertexBuffers = [shape, place];
    desc.indexFormat = IndexFormat.uint32;
    desc.cullMode = CullMode.none;
    desc.depthStencil = ds;
    if (color != null) {
        let target = new GPUColorTargetDesc();
        target.format = <TextureFormat>color.format;
        desc.colorTargets = [target];
        desc.sampleCount = kSamples;
    }
    return new GPUPipeline(desc);
}

/** O triângulo do fundo: sem vértices, desenhado só onde a mesa não cobriu. */
function backdrop(module: GPUShaderModule, canvas: GPUCanvas): GPUPipeline {
    let ds = new GPUDepthStencilDesc();
    ds.format = TextureFormat.depth24plusStencil8;
    ds.compare = CompareFunction.lessEqual;
    ds.write = false;
    let color = new GPUColorTargetDesc();
    color.format = <TextureFormat>canvas.format;
    let desc = new GPUPipelineDesc();
    desc.vertexModule = module;
    desc.vertexEntryPoint = "vsBack";
    desc.fragmentModule = module;
    desc.fragmentEntryPoint = "fsBack";
    desc.cullMode = CullMode.none;
    desc.depthStencil = ds;
    desc.colorTargets = [color];
    desc.sampleCount = kSamples;
    return new GPUPipeline(desc);
}

function target(width: u32, height: u32, format: TextureFormat, samples: u32): GPUTexture {
    let desc = new GPUTextureDesc();
    desc.width = width;
    desc.height = height;
    desc.format = format;
    desc.renderTarget = true;
    desc.sampleCount = samples;
    return new GPUTexture(desc);
}

export class Main extends Layout {
    @input sheet: Artboard? = null;
    drawn: Canvas? = null;
    match: Match = new Match();
    hand: Hand = new Hand();
    bar: Bar? = null;
    fan: Fan? = null;
    calm: PropertyBoolean? = null;
    plates: Plates? = null;
    notes: Notes? = null;
    model: ViewModel? = null;
    pieces: Pieces? = null;
    cards: Image? = null;
    view: PropertyString? = null;
    action: PropertyString? = null;
    send: PropertyTrigger? = null;
    news: bool = true;
    // depois de uma jogada, espera a resposta antes de aceitar outra
    wait: f64 = 0;
    pressed: bool = false;
    camera: Mat4 = Mat4.identity();
    bodies: Mat4[] = [Mat4.identity(), Mat4.identity(), Mat4.identity()];
    piecePipe: GPUPipeline? = null;
    pieceFrame: GPUBindGroup? = null;
    pieceTextures: GPUBindGroup? = null;
    pieceShadowPipe: GPUPipeline? = null;
    pieceShadowFrame: GPUBindGroup? = null;
    day: Daylight? = null;
    // segundos de partida: o app manda uma vez e o relógio segue sozinho daqui
    elapsed: PropertyNumber? = null;
    told: f64 = NaN;
    clock: f64 = -1;
    sheetAge: f64 = 1;
    glassPipe: GPUPipeline? = null;
    glassFrame: GPUBindGroup? = null;
    glassTextures: GPUBindGroup? = null;
    backPipe: GPUPipeline? = null;
    backFrame: GPUBindGroup? = null;
    backTextures: GPUBindGroup? = null;
    canvas: GPUCanvas? = null;
    color: GPUTexture? = null;
    depth: GPUTexture? = null;
    colorView: GPUTextureView? = null;
    depthView: GPUTextureView? = null;
    resolveView: GPUTextureView? = null;
    shade: GPUTexture? = null;
    shadeView: GPUTextureView? = null;
    frame: GPUBuffer? = null;
    bytes: ArrayBuffer = new ArrayBuffer(<i32>kFrameBytes);
    shadowPipe: GPUPipeline? = null;
    inkPipe: GPUPipeline? = null;
    scenePipe: GPUPipeline? = null;
    shadowFrame: GPUBindGroup? = null;
    inkFrame: GPUBindGroup? = null;
    sceneFrame: GPUBindGroup? = null;
    textures: GPUBindGroup? = null;
    atlas: Image? = null;
    people: People? = null;
    scenery: Scenery? = null;
    // quanto cada vizinho se inclina para a mesa: 1 na vez dele
    lean: f32[] = [0, 0, 0];
    time: f32 = 0;
    width: f32 = 0;
    height: f32 = 0;
    shadeSize: u32 = 2048;
    scale: f64 = 1;
    quality: Quality = new Quality(kLevels.length);
    frames: u32 = 0;
    // desvio da câmera, que segue o ponteiro com atraso
    px: f32 = 0;
    py: f32 = 0;
    tx: f32 = 0;
    ty: f32 = 0;

    override init(context: Context): bool {
        let blob = context.blob("table");
        let shadow = context.shader("shadow");
        let ink = context.shader("ink");
        let scene = context.shader("scene");
        let canvas = context.gpuCanvas();
        let day = context.blob("day");
        let land = context.blob("scenery");
        let match = context.viewModel();
        this.elapsed = match != null ? match.getNumber("elapsed") : null;
        this.atlas = context.image("atlas");
        this.cards = context.image("cards");
        if (match != null) {
            this.view = match.getString("view");
            this.action = match.getString("action");
            this.send = match.getTrigger("send");
            let view = this.view;
            if (view != null) {
                view.addListener((): void => { this.news = true; });
            }
            let words = context.blob("words");
            this.model = match;
            this.calm = match.getBoolean("calm");
            let font = context.font("barlow");
            if (font != null) {
                this.plates = new Plates(match, font);
                this.notes = new Notes(match, font);
            }
            if (words != null) {
                this.bar = new Bar(match, words.toArrayBuffer());
                this.fan = new Fan(match);
            }
        }
        if (blob == null || land == null || day == null || shadow == null || ink == null || scene == null || canvas == null) {
            context.log("falta malha, shader ou GPU");
            return false;
        }
        this.canvas = canvas;
        this.day = new Daylight(day.toArrayBuffer());
        this.people = new People(blob.toArrayBuffer());
        let frame = new GPUBuffer(BufferUsage.uniform, kFrameBytes);
        this.frame = frame;
        this.scenery = new Scenery(land.toArrayBuffer(), scene, ink, shadow, frame, canvas, kSamples);

        let shadowPipe = pipeline(shadow, 1, CullMode.none, TextureFormat.depth32float, null);
        let inkPipe = pipeline(ink, 2, CullMode.front, TextureFormat.depth24plusStencil8, canvas);
        let scenePipe = pipeline(scene, 5, CullMode.back, TextureFormat.depth24plusStencil8, canvas);
        this.shadowPipe = shadowPipe;
        this.inkPipe = inkPipe;
        this.scenePipe = scenePipe;
        let glassPipe = pipeline(scene, 5, CullMode.none, TextureFormat.depth24plusStencil8, canvas, true);
        this.glassPipe = glassPipe;
        let backPipe = backdrop(scene, canvas);
        this.backPipe = backPipe;
        this.drawn = context.canvas();
        this.pieces = new Pieces();
        let piecePipe = piecePipeline(scene, TextureFormat.depth24plusStencil8, canvas);
        let pieceShadowPipe = piecePipeline(shadow, TextureFormat.depth32float, null);
        this.piecePipe = piecePipe;
        this.pieceShadowPipe = pieceShadowPipe;
        let ubo = [new GPUBindGroupUBO(0, frame)];
        this.shadowFrame = new GPUBindGroup(shadowPipe.getBindGroupLayout(0), ubo);
        this.inkFrame = new GPUBindGroup(inkPipe.getBindGroupLayout(0), ubo);
        this.sceneFrame = new GPUBindGroup(scenePipe.getBindGroupLayout(0), ubo);
        this.glassFrame = new GPUBindGroup(glassPipe.getBindGroupLayout(0), ubo);
        this.pieceFrame = new GPUBindGroup(piecePipe.getBindGroupLayout(0), ubo);
        this.pieceShadowFrame = new GPUBindGroup(pieceShadowPipe.getBindGroupLayout(0), ubo);
        this.backFrame = new GPUBindGroup(backPipe.getBindGroupLayout(0), ubo);
        return true;
    }

    override resize(width: f64, height: f64, scale: f64): void {
        this.width = <f32>width;
        this.height = <f32>height;
        this.scale = scale;
        this.quality.restart();
        this.hand.resize(this.width, this.height);
        let model = this.model;
        if (model != null) {
            model.getNumber("barLeft")!.value = this.hand.barLeft;
            model.getNumber("barBottom")!.value = this.hand.barBottom;
        }
        this.pieces!.settle(this.upright());
        this.fit();
    }

    fit(): void {
        let width = <f64>this.width;
        let height = <f64>this.height;
        let canvas = this.canvas;
        if (canvas == null || width <= 0 || height <= 0) {
            return;
        }
        let phone = Math.min(width, height) < 600;
        let k = Math.min(this.scale, Math.sqrt((phone ? kPhoneMaxPixels : kMaxPixels) / (width * height))) * kLevels[this.quality.level];
        let w = <u32>Math.max(1, Math.round(width * k));
        let h = <u32>Math.max(1, Math.round(height * k));
        canvas.resize(w, h);
        this.release();
        let color = target(w, h, <TextureFormat>canvas.format, kSamples);
        let depth = target(w, h, TextureFormat.depth24plusStencil8, kSamples);
        this.color = color;
        this.depth = depth;
        this.colorView = color.view();
        this.depthView = depth.view();
        this.resolveView = canvas.colorView();
        if (this.shade == null) {
            this.shadeSize = phone ? 1024 : 2048;
            let shade = target(this.shadeSize, this.shadeSize, TextureFormat.depth32float, 1);
            this.shade = shade;
            this.shadeView = shade.view();
            let part = phone ? 0.5 : 1;
            this.drawn!.resize(<u32>(kSheetWidth * part), <u32>(kSheetHeight * part));
        }
    }

    release(): void {
        if (this.colorView != null) { this.colorView!.release(); }
        if (this.depthView != null) { this.depthView!.release(); }
        if (this.resolveView != null) { this.resolveView!.release(); }
        if (this.color != null) { this.color!.release(); }
        if (this.depth != null) { this.depth!.release(); }
    }

    upright(): bool {
        return this.width <= this.height * 0.8;
    }

    /** A varanda em 3D; a casa de praia é um desenho à parte. Sem resposta do servidor, vale o cenário padrão, a ladeira. */
    outdoors(): bool {
        return this.match.place != "beachhouse";
    }

    /** 0 = paisagem, 1 = celular em pé. */
    tall(): f32 {
        return Mathf.max(0, Mathf.min(1, (1.25 - this.width / this.height) / 0.75));
    }

    canDraw(): bool {
        return this.match.canDraw && this.match.hold <= 0 && this.wait <= 0;
    }

    canThrow(): bool {
        return this.match.canThrow && this.wait <= 0;
    }

    play(json: string): void {
        let action = this.action;
        let send = this.send;
        if (action != null && send != null) {
            this.wait = 1;
            action.value = json;
            send.fire();
        }
    }

    // O toque caiu sobre a carta deitada em (x, y) da mesa?
    over(event: PointerEvent, x: f32, y: f32): bool {
        let m = this.camera;
        let left: f32 = Infinity;
        let right: f32 = -Infinity;
        let top: f32 = Infinity;
        let bottom: f32 = -Infinity;
        for (let i = 0; i < 4; i++) {
            let px = x + <f32>(i % 2 == 0 ? -0.12 : 0.12);
            let pz = <f32>(-0.02 + (i < 2 ? -0.16 : 0.16));
            let w = m[3] * <f32>px + m[7] * y + m[11] * pz + m[15];
            let sx = ((m[0] * <f32>px + m[4] * y + m[8] * pz + m[12]) / w + 1) / 2 * this.width;
            let sy = (1 - (m[1] * <f32>px + m[5] * y + m[9] * pz + m[13]) / w) / 2 * this.height;
            left = Mathf.min(left, sx);
            right = Mathf.max(right, sx);
            top = Mathf.min(top, sy);
            bottom = Mathf.max(bottom, sy);
        }
        let at = event.position;
        return at.x >= left && at.x <= right && at.y >= top && at.y <= bottom;
    }

    override pointerDown(event: PointerEvent): void {
        this.pressed = !this.hand.down(event.position.x, event.position.y);
        event.hit();
    }

    override pointerUp(event: PointerEvent): void {
        let throwing = this.canThrow();
        let card = this.hand.up(throwing);
        if (this.pressed) {
            this.pressed = false;
            let height = 0.79 + <f32>this.match.pile * 0.0011;
            if (this.canDraw() && this.over(event, -0.14, height)) {
                this.play('{"type":"DRAW","from":"pile"}');
            } else if (this.over(event, 0.14, 0.8) || this.hand.onTop(<f32>event.position.x, <f32>event.position.y)) {
                if (this.canDraw() && this.match.canTake) {
                    this.play('{"type":"DRAW","from":"discard"}');
                } else if (throwing) {
                    card = this.hand.picked;
                }
            }
        }
        if (card >= 0) {
            this.play('{"type":"DISCARD","card":' + card.toString() + '}');
        }
        event.hit();
    }

    override pointerMove(event: PointerEvent): void {
        this.hand.move(event.position.x, event.position.y);
        if (this.width > 0) {
            this.tx = <f32>event.position.x / this.width * 2 - 1;
            this.ty = 1 - <f32>event.position.y / this.height * 2;
        }
    }

    override advance(seconds: f64): bool {
        // menos movimento: o cenário para e o resto vai direto ao lugar; o relógio da vez e a hora do dia continuam
        let calm = this.calm != null && this.calm!.value;
        this.hand.calm = calm;
        // quanto uma animação anda neste quadro
        let step: f32 = calm ? 60 : <f32>seconds;
        if (!calm) {
            this.time += <f32>seconds;
            this.sheetAge += seconds;
        }
        this.wait -= seconds;
        this.match.hold -= seconds;
        this.match.left -= seconds;
        let view = this.view;
        if (this.news && view != null) {
            this.news = false;
            let next = readMatch(view.value);
            if (next != null) {
                this.match = next;
                this.wait = 0;
                this.pieces!.tell(next, this.upright());
                this.people!.tell(next);
                this.hand.tell(next);
            }
        }
        let bar = this.bar;
        if (bar != null) {
            let action = bar.take();
            if (action == "sort") {
                this.hand.sort();
            } else if (action != "" && this.wait <= 0) {
                this.play(action);
            }
            bar.advance(this.match, this.hand.picked, this.canDraw(), this.wait > 0);
        }
        this.pieces!.advance(step);
        for (let s = 0; s < 3; s++) {
            this.lean[s] += ((this.match.turnSlot == s + 1 ? 1 : 0) - this.lean[s]) * (1 - Mathf.exp(-step * 8));
        }
        if (bar != null && bar.words != null) {
            this.fan!.advance(this.hand, bar.words!, this.match.drawn);
        }
        this.hand.advance(<f32>seconds);
        if (this.clock >= 0) {
            this.clock += seconds;
        }
        let elapsed = this.elapsed;
        if (elapsed != null && elapsed.value != this.told) {
            this.told = elapsed.value;
            this.clock = this.told;
        }
        this.day!.advance(this.clock, seconds);
        if (this.quality.tick(seconds, 0)) {
            this.fit();
        }
        let k: f32 = 1 - Mathf.exp(-step * 2.2);
        this.px += ((calm ? 0 : this.tx) - this.px) * k;
        this.py += ((calm ? 0 : this.ty) - this.py) * k;
        this.aim();
        let plates = this.plates;
        if (plates != null && bar != null) {
            plates.tell(this.match, bar.words!, this.width, this.upright());
            plates.place(this.match, this.camera, this.width, this.height, this.tall(), this.upright(), this.hand.plateBottom);
            this.notes!.tell(this.match, bar.words!);
            let notes = this.notes!;
            notes.calm = calm;
            notes.place(this.match, plates, this.camera, this.width, this.height, this.tall(), seconds);
            let live = !this.match.lobby && !this.match.over && !this.match.settled && !this.match.auction;
            this.hand.show(live && this.pieces!.landed() ? this.match.top : -1, notes.discardX, notes.discardY, 52);
        }
        return true;
    }

    vec(at: u32, x: f32, y: f32, z: f32, w: f32): void {
        let p = changetype<usize>(this.bytes) + <usize>at;
        store<f32>(p, x);
        store<f32>(p + 4, y);
        store<f32>(p + 8, z);
        store<f32>(p + 12, w);
    }

    // Cor do dia, já em espaço linear, vezes uma intensidade.
    tone(at: u32, tone: Tone, power: f32, w: f32): void {
        let day = this.day!;
        this.vec(at, day.tone(tone, 0) * power, day.tone(tone, 1) * power, day.tone(tone, 2) * power, w);
    }

    // Cor do dia a caminho de outra cor: `above` de dia, `night` com a lâmpada acesa.
    shift(at: u32, r: f32, g: f32, b: f32): void {
        let day = this.day!;
        let k = day.level(Level.lamp);
        let x = day.tone(Tone.above, 0);
        let y = day.tone(Tone.above, 1);
        let z = day.tone(Tone.above, 2);
        this.vec(at, x + (r - x) * k, y + (g - y) * k, z + (b - z) * k, 0);
    }

    /** Câmera do quadro, conforme o formato da tela e o ponteiro. */
    aim(): void {
        let aspect = this.width / this.height;
        let tall = this.tall();
        let fov = (55 + 11 * tall) * Mathf.PI / 180;
        let proj = Mat4.perspective(fov, aspect, 0.1, this.outdoors() ? 1000 : 60);
        let view = Mat4.lookAt(this.px * 0.1, 1.66 + tall * 0.24 + this.py * 0.04, 1.95 + tall * 1.6, 0, 0.88 - tall * 0.5, -1, 0, 1, 0);
        this.camera = proj * view;
        this.camera.writeToBuffer(this.bytes, 0);
        view.writeToBuffer(this.bytes, 64);
        proj.writeToBuffer(this.bytes, 128);
    }

    writeFrame(): void {
        let sun = Mat4.ortho(-5, 5, -5, 5, 1, 25) * Mat4.lookAt(1.6, 5.2, -11, 0, 0, 0, 0, 1, 0);
        sun.writeToBuffer(this.bytes, 192);
        Mat4.identity().writeToBuffer(this.bytes, 256);
        let blink = new StaticArray<f32>(3);
        for (let s = 1; s <= 3; s++) {
            let angle = seatAngle(s, this.upright());
            let t = this.time + <f32>s * 1.7;
            let seat = Mat4.fromTranslation(Mathf.sin(angle) * 1.38, 0, Mathf.cos(angle) * 1.38) * Mat4.fromRotationY(angle + Mathf.PI);
            // movimentos de Person em src/scene/People.tsx
            let who = this.match.seats[s];
            let lean = this.lean[s - 1];
            let hop: f32 = who.mood == 1 ? Mathf.abs(Mathf.sin(t * 7)) * 0.03 : 0;
            let nod: f32 = 0.03 + Mathf.sin(t * 0.8) * 0.03;
            let body = seat * Mat4.fromTranslation(0, 0.5 + hop, 0) * Mat4.fromRotationX(Mathf.sin(t * 1.2) * 0.012 + 0.01 + lean * 0.04);
            let head = body * Mat4.fromTranslation(0, 0.675, 0)
                * Mat4.fromRotationX(nod + (0.13 - nod) * lean) * Mat4.fromRotationY(Mathf.sin(t * 0.45) * (0.22 - lean * 0.16)) * Mat4.fromRotationZ(Mathf.sin(t * 0.6) * 0.04 + <f32>(who.mood == 3 ? 0.1 : 0));
            let at = 256 + <u32>(s * 3 - 2) * 64;
            this.bodies[s - 1] = body;
            // lugar vazio: a cadeira e a pessoa vão para além do alcance da câmera
            let away = Mat4.fromTranslation(0, -1000, 0);
            (who.here ? seat : away).writeToBuffer(this.bytes, at);
            (who.playing ? body : away).writeToBuffer(this.bytes, at + 64);
            (who.playing ? head : away).writeToBuffer(this.bytes, at + 128);
            // no atlas, cada expressão tem a de olho aberto e a de olho fechado
            blink[s - 1] = <f32>who.mood * 2 + <f32>(t % 3.7 < 0.13 ? 1 : 0);
        }
        let at: u32 = 256 + kGroups * 64;
        this.vec(at, this.people!.unit, 0.75 / <f32>this.shadeSize, this.time, 0);
        this.vec(at + 16, blink[0], blink[1], blink[2], 0);
        let day = this.day!;
        let above = day.level(Level.abovePower);
        let lamp = day.level(Level.lamp);
        // 3,1: quanto o ambiente de estúdio do jogo ilumina, medido ao meio-dia
        this.tone(at + 32, Tone.sun, day.level(Level.sunPower), day.level(Level.env) * 3.1);
        this.tone(at + 48, Tone.above, above, 0);
        this.tone(at + 64, Tone.below, above, 0);
        this.tone(at + 80, Tone.fill, day.level(Level.fillPower), 0);
        for (let i = 0; i <= <i32>Tone.haze; i++) {
            this.tone(at + 96 + <u32>i * 16, <Tone>i, 1, i == 0 ? day.level(Level.stars) : lamp);
        }
        let x = day.tone(Tone.body, 0);
        let y = day.tone(Tone.body, 1);
        let z = day.tone(Tone.body, 2);
        this.tone(at + 320, Tone.body, 1 / Mathf.sqrt(x * x + y * y + z * z), 0);
        this.shift(at + 336, day.tone(Tone.tint, 0), day.tone(Tone.tint, 1), day.tone(Tone.tint, 2));
        this.shift(at + 352, 0.694, 0.352, 0.162); // #d9a070, a varanda à luz da lâmpada
        this.vec(at + 368, 5 * lamp, 2.369 * lamp, 0.651 * lamp, 0); // #ffb765
        this.tone(at + 384, Tone.tint, 1, day.level(Level.bounce));
        for (let i = 0; i < 3; i++) {
            this.tone(at + 400 + <u32>i * 16, <Tone>(<i32>Tone.hillA + i), 1, 0);
        }
        this.frame!.update(0, this.bytes);
        let drawing = this.canDraw();
        let throwing = this.canThrow() && (this.hand.pulled || this.hand.picked >= 0);
        this.pieces!.place(this.match, this.bodies, drawing, (drawing && this.match.canTake) || throwing, this.time);
    }

    painted(pipe: GPUPipeline, atlas: GPUTextureView, shade: GPUTextureView, compare: GPUSampler, slot: u32 = 0): GPUBindGroup {
        let detail = new GPUSampler(Filter.linear, Filter.linear, Filter.linear, WrapMode.clampToEdge, WrapMode.clampToEdge, <CompareFunction>0xFFFFFFFF, 1, 0, 3);
        return new GPUBindGroup(
            pipe.getBindGroupLayout(1), [],
            [new GPUBindGroupTexture(slot, atlas), new GPUBindGroupTexture(2, shade)],
            [new GPUBindGroupSampler(1, detail), new GPUBindGroupSampler(3, compare)],
        );
    }

    ready(): bool {
        if (this.textures != null) {
            return true;
        }
        // na web a imagem é decodificada depois do init
        let atlas = this.atlas;
        let shade = this.shadeView;
        let cards = this.cards;
        if (atlas == null || atlas.width == 0 || cards == null || cards.width == 0 || shade == null) {
            return false;
        }
        let view = atlas.view();
        // a folha precisa de um primeiro desenho antes de virar textura
        this.drawSheet();
        let sheet = this.drawn!.image.view();
        let faces = cards.view();
        if (view == null || sheet == null || faces == null) {
            return false;
        }
        let smooth = new GPUSampler(Filter.linear, Filter.linear, Filter.linear, WrapMode.clampToEdge, WrapMode.clampToEdge);
        let compare = new GPUSampler(Filter.linear, Filter.linear, Filter.nearest, WrapMode.clampToEdge, WrapMode.clampToEdge, CompareFunction.lessEqual);
        this.backTextures = new GPUBindGroup(
            this.backPipe!.getBindGroupLayout(1), [],
            [new GPUBindGroupTexture(2, shade), new GPUBindGroupTexture(4, sheet)],
            [new GPUBindGroupSampler(1, smooth), new GPUBindGroupSampler(3, compare)],
        );
        this.scenery!.shadeWith(shade, compare);
        this.textures = this.painted(this.scenePipe!, view, shade, compare);
        this.pieceTextures = this.painted(this.piecePipe!, faces, shade, compare, 5);
        this.glassTextures = this.painted(this.glassPipe!, view, shade, compare);
        return true;
    }

    override draw(renderer: Renderer): void {
        let canvas = this.canvas;
        if (canvas == null || this.color == null || !this.ready()) {
            return;
        }
        this.writeFrame();
        if (!this.outdoors()) {
            this.drawSheet();
        }

        // ninguém se mexe depressa: abaixo da qualidade cheia, a sombra é refeita a cada três quadros
        if (this.quality.level == 0 || this.frames % 3 == 0) {
            this.drawShadow(canvas);
        }
        this.frames++;
        this.drawScene(canvas, renderer);
    }

    drawSheet(): void {
        let sheet = this.sheet;
        let drawn = this.drawn;
        if (sheet == null || drawn == null || this.sheetAge < 1 / (this.quality.level == 0 ? kSheetRate : kSheetSlowRate)) {
            return;
        }
        sheet.advance(this.sheetAge);
        this.sheetAge = 0;
        let to = drawn.beginFrame();
        if (to != null) {
            to.transform(Mat2D.withScale(<f32>(<f64>drawn.width / kSheetWidth), <f32>(<f64>drawn.height / kSheetHeight)));
            sheet.draw(to);
            drawn.endFrame();
        }
    }

    drawShadow(canvas: GPUCanvas): void {
        let shadowPass = new GPUPassDesc();
        shadowPass.label = "sombra";
        shadowPass.depthView = this.shadeView;
        shadowPass.depthStoreOp = StoreOp.store;
        let pass = canvas.beginRenderPass(shadowPass);
        pass.setPipeline(this.shadowPipe!);
        pass.setBindGroup(0, this.shadowFrame!);
        this.people!.bind(pass);
        this.people!.drawSolid(pass);
        pass.setPipeline(this.pieceShadowPipe!);
        pass.setBindGroup(0, this.pieceShadowFrame!);
        this.pieces!.draw(pass);
        if (this.outdoors()) {
            this.scenery!.drawShadow(pass);
        }
        pass.finish();
    }

    drawScene(canvas: GPUCanvas, renderer: Renderer): void {
        let color = new GPUColorAttachment();
        color.view = this.colorView;
        color.resolveTarget = this.resolveView;
        color.storeOp = StoreOp.discard;
        color.clearA = 0;
        let scenePass = new GPUPassDesc();
        scenePass.label = "cena";
        scenePass.color = [color];
        scenePass.depthView = this.depthView;
        let pass = canvas.beginRenderPass(scenePass);
        this.people!.bind(pass);
        pass.setPipeline(this.scenePipe!);
        pass.setBindGroup(0, this.sceneFrame!);
        pass.setBindGroup(1, this.textures!);
        this.people!.drawSolid(pass);
        pass.setPipeline(this.inkPipe!);
        pass.setBindGroup(0, this.inkFrame!);
        this.people!.drawInk(pass);
        pass.setPipeline(this.piecePipe!);
        pass.setBindGroup(0, this.pieceFrame!);
        pass.setBindGroup(1, this.pieceTextures!);
        this.pieces!.draw(pass);
        if (this.outdoors()) {
            this.scenery!.draw(pass, this.match.place == "beachfront" ? Land.beachfront : Land.hillside);
        } else {
            pass.setPipeline(this.backPipe!);
            pass.setBindGroup(0, this.backFrame!);
            pass.setBindGroup(1, this.backTextures!);
            pass.draw(3);
        }
        // o vidro por último, para o fundo aparecer através dele
        this.people!.bind(pass);
        pass.setPipeline(this.glassPipe!);
        pass.setBindGroup(0, this.glassFrame!);
        pass.setBindGroup(1, this.glassTextures!);
        this.people!.drawGlass(pass);
        pass.finish();

        renderer.save();
        renderer.transform(Mat2D.withScale(this.width / <f32>canvas.width, this.height / <f32>canvas.height));
        renderer.drawImage(canvas.image, ImageSampler(), BlendMode.srcOver, 1);
        renderer.restore();
        this.hand.drawTop(renderer, this.cards!, this.canDraw() && this.match.canTake);
        this.hand.draw(renderer, this.cards!, this.match);
    }
}
