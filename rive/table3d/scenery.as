// As varandas e o que se vê delas: a ladeira e a beira-mar na caiada, a vila na de tijolo. Quem grava scenery.mesh é tools/rive-3d/scenery.ts.
import {
    GPUBindGroup, GPUBindGroupSampler, GPUBindGroupTexture, GPUBindGroupUBO, GPUBuffer, GPUCanvas, GPUColorTargetDesc, GPUDepthStencilDesc,
    GPUPipeline, GPUPipelineDesc, GPURenderPass, GPUSampler, GPUShaderModule, GPUTextureView, GPUVertexAttribute, GPUVertexBufferLayout,
} from "rive/gpu";
import { BufferUsage, CompareFunction, CullMode, IndexFormat, TextureFormat, VertexFormat } from "rive/gpu_enums";

// trechos do arquivo: varanda, ladeira, beira-mar, varanda de tijolo e vila; em cada um, sólidos, contorno, sombra e mar
const kRanges: u32 = 20;
const kHead: u32 = 4 + kRanges * 4;

export enum Land { veranda, hillside, beachfront, porch, beachhouse }

function shelter(land: Land): Land {
    return land == Land.beachhouse ? Land.porch : Land.veranda;
}
enum Part { solid, ink, shadow, sea }
const kPointStride: u32 = 20;

function surface(module: GPUShaderModule, vertex: string, fragment: string, cull: CullMode, depth: TextureFormat, color: GPUCanvas?, samples: u32, slots: i32): GPUPipeline {
    let ds = new GPUDepthStencilDesc();
    ds.format = depth;
    ds.compare = CompareFunction.lessEqual;
    ds.write = slots > 0;
    let desc = new GPUPipelineDesc();
    desc.vertexModule = module;
    desc.vertexEntryPoint = vertex;
    desc.fragmentModule = module;
    desc.fragmentEntryPoint = fragment;
    if (slots > 0) {
        let layout = new GPUVertexBufferLayout();
        layout.stride = kPointStride;
        let all = [new GPUVertexAttribute(VertexFormat.float3, 0, 0), new GPUVertexAttribute(VertexFormat.snorm8x4, 1, 12), new GPUVertexAttribute(VertexFormat.unorm8x4, 2, 16)];
        layout.attributes = all.slice(0, slots);
        desc.vertexBuffers = [layout];
        desc.indexFormat = IndexFormat.uint32;
    }
    desc.cullMode = cull;
    desc.depthStencil = ds;
    if (color != null) {
        let target = new GPUColorTargetDesc();
        target.format = <TextureFormat>color.format;
        desc.colorTargets = [target];
        desc.sampleCount = samples;
    }
    return new GPUPipeline(desc);
}

export class Scenery {
    private vertices: GPUBuffer;
    private indices: GPUBuffer;
    private data: ArrayBuffer;
    private solidPipe: GPUPipeline;
    private inkPipe: GPUPipeline;
    private shadowPipe: GPUPipeline;
    private seaPipe: GPUPipeline;
    private skyPipe: GPUPipeline;
    private solidFrame: GPUBindGroup;
    private inkFrame: GPUBindGroup;
    private shadowFrame: GPUBindGroup;
    private seaFrame: GPUBindGroup;
    private skyFrame: GPUBindGroup;
    private shade: GPUBindGroup? = null;

    constructor(data: ArrayBuffer, scene: GPUShaderModule, ink: GPUShaderModule, shadow: GPUShaderModule, frame: GPUBuffer, canvas: GPUCanvas, samples: u32) {
        let head = changetype<usize>(data);
        let points = load<u32>(head) * kPointStride;
        this.data = data;
        let corners = <u32>data.byteLength - kHead - points;
        this.vertices = new GPUBuffer(BufferUsage.vertex, points);
        this.vertices.update(0, data, kHead, points);
        this.indices = new GPUBuffer(BufferUsage.index, corners);
        this.indices.update(0, data, kHead + points, corners);

        let depth = TextureFormat.depth24plusStencil8;
        this.solidPipe = surface(scene, "vsScenery", "fsScenery", CullMode.none, depth, canvas, samples, 3);
        this.inkPipe = surface(ink, "vsScenery", "fs", CullMode.front, depth, canvas, samples, 2);
        this.shadowPipe = surface(shadow, "vsScenery", "fs", CullMode.none, TextureFormat.depth32float, null, 1, 1);
        this.seaPipe = surface(scene, "vsSea", "fsSea", CullMode.none, depth, canvas, samples, 1);
        this.skyPipe = surface(scene, "vsBack", "fsSky", CullMode.none, depth, canvas, samples, 0);
        let ubo = [new GPUBindGroupUBO(0, frame)];
        this.solidFrame = new GPUBindGroup(this.solidPipe.getBindGroupLayout(0), ubo);
        this.inkFrame = new GPUBindGroup(this.inkPipe.getBindGroupLayout(0), ubo);
        this.shadowFrame = new GPUBindGroup(this.shadowPipe.getBindGroupLayout(0), ubo);
        this.seaFrame = new GPUBindGroup(this.seaPipe.getBindGroupLayout(0), ubo);
        this.skyFrame = new GPUBindGroup(this.skyPipe.getBindGroupLayout(0), ubo);
    }

    shadeWith(shade: GPUTextureView, compare: GPUSampler): void {
        this.shade = new GPUBindGroup(this.solidPipe.getBindGroupLayout(1), [], [new GPUBindGroupTexture(2, shade)], [new GPUBindGroupSampler(3, compare)]);
    }

    private bind(pass: GPURenderPass): void {
        pass.setVertexBuffer(0, this.vertices);
        pass.setIndexBuffer(this.indices, IndexFormat.uint32);
    }

    private range(pass: GPURenderPass, land: Land, part: Part): void {
        let counts = changetype<usize>(this.data) + 4;
        let index = <i32>land * 4 + <i32>part;
        let first: u32 = 0;
        for (let i = 0; i < index; i++) {
            first += load<u32>(counts + <usize>i * 4);
        }
        pass.drawIndexed(load<u32>(counts + <usize>index * 4), 1, first);
    }

    drawShadow(pass: GPURenderPass, land: Land): void {
        pass.setPipeline(this.shadowPipe);
        pass.setBindGroup(0, this.shadowFrame);
        this.bind(pass);
        this.range(pass, shelter(land), Part.shadow);
    }

    /** Depois da mesa: terra, contorno, mar e, só onde sobrou, o céu. */
    draw(pass: GPURenderPass, land: Land): void {
        this.bind(pass);
        pass.setPipeline(this.solidPipe);
        pass.setBindGroup(0, this.solidFrame);
        pass.setBindGroup(1, this.shade!);
        this.range(pass, shelter(land), Part.solid);
        this.range(pass, land, Part.solid);
        pass.setPipeline(this.inkPipe);
        pass.setBindGroup(0, this.inkFrame);
        this.range(pass, shelter(land), Part.ink);
        if (land != Land.beachfront) {
            this.range(pass, land, Part.ink); // na praia nada tem contorno
        }
        pass.setPipeline(this.seaPipe);
        pass.setBindGroup(0, this.seaFrame);
        this.range(pass, land, Part.sea);
        pass.setPipeline(this.skyPipe);
        pass.setBindGroup(0, this.skyFrame);
        pass.draw(3);
    }
}
