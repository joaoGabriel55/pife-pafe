/** Empacota as duas varandas e as três paisagens (ladeira, beira-mar e casa de praia) numa malha só. Quem lê é rive/table3d/scenery.as. */
import { BufferGeometry, Color, DoubleSide, type InstancedMesh, Matrix4, type Mesh, type MeshStandardMaterial, type Object3D, Vector3 } from 'three'
// @ts-expect-error o three não publica os tipos deste módulo
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/** Como o shader pinta cada superfície; fsScenery em rive/table3d/scene.wgsl usa os mesmos números. */
const Kind = { lit: 0, toon: 1, bounce: 2, leaf: 3, lamp: 4, flat: 5, tint: 6, hill: 7, floor: 10, paving: 11, stripes: 12, cord: 13 } as const

type V3 = [number, number, number]
/** Onde os olhos podem estar: `aim` em rive/table3d/main.as. */
const EYES: V3[] = [-0.1, 0.1].flatMap((x) => [1.6, 1.95].flatMap((y) => [1.9, 3.6].map((z): V3 => [x, y, z])))
/** Trechos do arquivo: o nome do grupo na cena e o nível do mar em Seascape.tsx, abaixo do qual nada aparece. */
const SECTIONS: [string, number | null][] = [['veranda', null], ['hillside', -14], ['beachfront', -3.6], ['porch', null], ['beachhouse', -3.6]]
/** Desvio ao simplificar, por metro de distância: menos de um pixel. */
const DETAIL = 0.0005
const STRIDE = 20

type Material = MeshStandardMaterial & { isShaderMaterial?: boolean; isMeshToonMaterial?: boolean; isMeshBasicMaterial?: boolean }
const isInk = (o: Object3D) => !!((o as Mesh).isMesh && ((o as Mesh).material as Material).isShaderMaterial)

const average = new Map<HTMLCanvasElement, Color>()
/** shortcut: cal e reboco viram a cor média da textura, sem as manchas; gravar uma textura se fizerem falta de perto. */
function averageOf(canvas: HTMLCanvasElement) {
  if (!average.has(canvas)) {
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
    const sum = [0, 1, 2].map((c) => data.reduce((s, v, i) => (i % 4 === c ? s + v : s), 0) / (data.length / 4) / 255)
    average.set(canvas, new Color().setRGB(sum[0], sum[1], sum[2], 'srgb'))
  }
  return average.get(canvas)!
}

export function scenery(root: Object3D) {
  root.updateMatrixWorld(true)
  const verts: number[][] = []
  const known = new Map<string, number>()
  const vertex = (v: number[]) => {
    const key = v.join()
    if (!known.has(key)) known.set(key, verts.push(v) - 1)
    return known.get(key)!
  }

  const section = (group: Object3D, level: number | null) => {
    const solid: { index: number[]; near: number }[] = []
    const ink: number[] = []
    const shadow: number[] = []
    let hills = 0
    group.traverse((o) => {
      if (!(o as Mesh).isMesh || isInk(o)) return
      const mesh = o as Mesh
      const material = mesh.material as Material
      if (material.isShaderMaterial) return
      const inked = mesh.children.some(isInk)
      const map = material.map
      const image = map?.image as HTMLCanvasElement | undefined
      const emits = '#' + (material.emissive?.getHexString() ?? '')
      const each = (local: Matrix4, tone: Color, first: Vector3) => {
        const far = first.z < -200
        const color = tone.clone()
        let kind: number = Kind.lit
        // o que `extra` diz depende do tipo: força da luz própria, balanço da folha ou escuro da sombra pintada
        let extra = 0
        if (map && map.repeat.x === 5) kind = Kind.floor
        else if (map && map.repeat.x === 4) kind = Kind.paving
        else if (material.transparent) [kind, extra] = [Kind.paving, material.opacity]
        else if (image?.width === 8) kind = Kind.stripes
        else if (material.isMeshToonMaterial) kind = Kind.toon
        else if (material.isMeshBasicMaterial) kind = !far || '#' + material.color.getHexString() === '#ffd685' ? Kind.flat : mesh.geometry.type === 'ShapeGeometry' ? Kind.hill + hills++ : Kind.tint
        else if (['#ffe6cc', '#f4b860'].includes(emits)) [kind, extra] = [Kind.bounce, material.emissiveIntensity]
        else if (emits === '#ffc766') [kind, extra] = [Kind.lamp, 0.75]
        else if (emits !== '#000000') kind = Kind.leaf
        else if (tone.getHexString() === 'fff0d0' && (mesh as InstancedMesh).isInstancedMesh) kind = Kind.cord
        if (kind === Kind.bounce && image) color.copy(averageOf(image))
        else if (image && kind === Kind.lit) color.copy(averageOf(image))

        const distance = Math.max(1, Math.min(...EYES.map((e) => first.distanceTo(new Vector3(...e)))))
        const scale = local.getMaxScaleOnAxis()
        // facetado: cada triângulo com a sua normal; o resto perde os triângulos que ninguém veria
        const flat = material.flatShading
        let g = mergeVertices(mesh.geometry)
        if (!flat) {
          const pos = new Float32Array(g.getAttribute('position').array)
          const nor = new Float32Array(g.getAttribute('normal').array)
          const [index] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(g.getIndex()!.array), pos, 3, nor, 3, [0.004, 0.004, 0.004], null, 0, (DETAIL * distance) / scale, ['ErrorAbsolute'])
          if (index.length) g = g.clone().setIndex([...index])
        }
        const [pos, nor, uv, index] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('uv'), g.getIndex()!]
        const turn = new Matrix4().copy(local).invert().transpose()
        const flip = local.determinant() < 0
        const rgb = color.getRGB({ r: 0, g: 0, b: 0 }, 'srgb')
        const [p, n] = [[0, 1, 2].map(() => new Vector3()), [0, 1, 2].map(() => new Vector3())]
        const [a, b, face] = [new Vector3(), new Vector3(), new Vector3()]
        const list: number[] = []
        let near = Infinity
        for (let i = 0; i < index.count; i += 3) {
          const ids = [0, 1, 2].map((k) => index.getX(i + (flip ? 2 - k : k)))
          ids.forEach((id, k) => {
            p[k].fromBufferAttribute(pos, id).applyMatrix4(local)
            n[k].fromBufferAttribute(nor, id).transformDirection(turn).normalize()
          })
          face.crossVectors(a.subVectors(p[1], p[0]), b.subVectors(p[2], p[0]))
          if (face.lengthSq() === 0) continue
          face.normalize()
          const corner = (k: number) => {
            const m = flat ? face : n[k]
            const at = kind === Kind.leaf && material.side === DoubleSide ? Math.min(1, new Vector3().fromBufferAttribute(pos, ids[k]).length() / 3) : extra
            const paint = kind === Kind.stripes ? [uv.getY(ids[k]), 0, 0] : [rgb.r, rgb.g, rgb.b]
            return vertex([...p[k].toArray().map(Math.fround), ...m.toArray().map((v) => Math.round(v * 127)), kind, ...[...paint, at].map((v) => Math.round(v * 255))])
          }
          const faces = (e: V3) => face.dot(a.set(...e).sub(p[0])) > 0
          const caster = mesh.castShadow && level === null && p.some((v) => v.z > -4.5)
          // fora da tela mais larga, atrás da câmera ou debaixo d'água
          const unseen = p.every((v) => v.z > 3.4) || p.every((v) => v.x > 0.2 + 1.9 * (3.6 - v.z)) || p.every((v) => -v.x > 0.2 + 1.9 * (3.6 - v.z)) || p.every((v) => v.y < (level ?? -Infinity))
          if (caster) shadow.push(corner(0), corner(1), corner(2))
          if (unseen) continue
          if (material.side === DoubleSide || EYES.some(faces)) {
            list.push(corner(0), corner(1), corner(2))
            near = Math.min(near, ...p.map((v) => -v.z))
          }
          // o contorno é o avesso da peça
          if (inked && !EYES.every(faces)) ink.push(corner(0), corner(1), corner(2))
        }
        if (list.length) solid.push({ index: list, near })
      }
      const at = new Vector3()
      if ((mesh as InstancedMesh).isInstancedMesh) {
        const many = mesh as InstancedMesh
        const one = new Matrix4()
        const tone = new Color()
        for (let i = 0; i < many.count; i++) {
          many.getMatrixAt(i, one)
          one.premultiply(many.matrixWorld)
          if (many.instanceColor) many.getColorAt(i, tone).multiply(material.color)
          else tone.copy(material.color)
          each(one.clone(), tone, at.setFromMatrixPosition(one))
        }
      } else each(mesh.matrixWorld.clone(), material.color, at.setFromMatrixPosition(mesh.matrixWorld))
    })
    if (hills !== (level === null ? 0 : 3)) throw new Error(`${hills} morros em ${group.name}`)

    // o mar vai por último, com as medidas de Seascape.tsx; o shader dele só olha a posição
    const sea = level === null ? [] : [[-850, -15], [850, -15], [850, -825], [-850, -825]].map(([x, z]) => vertex([x, level, z, 0, 127, 0, 0, 0, 0, 0, 0]))
    // da frente para o fundo: o que já foi coberto não é pintado de novo
    return [solid.sort((a, b) => a.near - b.near).flatMap((s) => s.index), ink, shadow, level === null ? [] : [sea[0], sea[1], sea[2], sea[0], sea[2], sea[3]]]
  }

  const ranges = SECTIONS.flatMap(([name, level]) => section(root.getObjectByName(name)!, level))
  const head = 4 + ranges.length * 4
  const total = ranges.reduce((s, r) => s + r.length, 0)
  const buffer = new ArrayBuffer(head + verts.length * STRIDE + total * 4)
  const d = new DataView(buffer)
  ;[verts.length, ...ranges.map((r) => r.length)].forEach((v, i) => d.setUint32(i * 4, v, true))
  verts.forEach((v, i) => {
    const to = head + i * STRIDE
    for (let k = 0; k < 3; k++) d.setFloat32(to + k * 4, v[k], true)
    for (let k = 0; k < 4; k++) d.setInt8(to + 12 + k, v[3 + k])
    for (let k = 0; k < 4; k++) d.setUint8(to + 16 + k, v[7 + k])
  })
  new Uint32Array(buffer, head + verts.length * STRIDE).set(ranges.flat())
  return { buffer, report: { vertices: verts.length, triangles: ranges.map((r) => r.length / 3), bytes: buffer.byteLength } }
}
