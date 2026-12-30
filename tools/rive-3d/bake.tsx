/**
 * Monta a mesa do jogo no Three.js e empacota o resultado para o Rive (rive/table3d).
 * Rode `node tools/rive-3d/bake.mjs`: ele abre esta página no Chrome e grava `window.baked`.
 */
import '@fontsource/shrikhand'
import { Canvas, useThree } from '@react-three/fiber'
import { Suspense, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { BufferGeometry, Color, type Group, type InstancedMesh, Matrix4, type Mesh, type MeshStandardMaterial, type Object3D, Vector3 } from 'three'
// @ts-expect-error o three não publica os tipos deste módulo
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { cleanLook, colorsOf, isWoman, type Look, LOOKS, type LookKey } from '../../shared/look'
import type { PublicPlayer, View } from '../../shared/protocol'
import { seatAngle, seatPoint, type Slot } from '../../src/seats'
import { cardTexture } from '../../src/cardArt'
import { drawFace, type Mood } from '../../src/scene/face'
import { Person } from '../../src/scene/People'
import { Porch, Village } from '../../src/scene/BeachHouse'
import { Hillside } from '../../src/scene/Hillside'
import { Seascape } from '../../src/scene/Seascape'
import { Table } from '../../src/scene/Table'
import { Veranda } from '../../src/scene/Veranda'
import { advance } from '../../src/scene/day'
import { scenery } from './scenery'

/** O que decide se uma peça aparece, na ordem que rive/table3d/people.as lê; o último é a mão: 0 com cartas, 1 sem. */
const AXES: LookKey[] = ['body', 'outfit', 'hair', 'face', 'glasses', 'hat', 'jewel']
const SIZES = [...AXES.map((k) => LOOKS[k].length), 2]
/** Moods na ordem de rive/table3d/match.as. */
const MOODS: Mood[] = ['smile', 'laugh', 'think', 'puzzled', 'bluff']

/**
 * Modelos de prova: todo cabelo com todo chapéu e rosto, para homem e mulher. O resto varia junto, de modo que
 * cada peça apareça ao lado de todos os valores das opções que não mudam nada nela.
 */
const MODELS = Array.from({ length: 108 }, (_, i) => {
  const n = i % 54
  const [hair, hat, face] = [Math.floor(n / 9), Math.floor(n / 3) % 3, n % 3]
  const look = cleanLook({ body: Math.floor(i / 54), hair, hat, face, glasses: (hair + hat + face) % 3, jewel: (hair + face) % 2, outfit: n % 4, skin: n % 6, hairColor: n % 5, shirt: n % 6 })
  return { look, rest: Math.floor(n / 4) % 2 }
})

const player = (i: number): PublicPlayer => ({ id: `p${i}`, name: '', look: cleanLook(null), bot: null, matches: 0, bet: 0, status: i ? 'ELIMINATED' : 'ACTIVE', handCount: 0 })
const view = {
  v: 1, code: 'AAAAA', you: 'p0', status: 'IN_PROGRESS', phase: 'PLAYER_TURN', round: 1, maxRounds: 10, elapsedMs: 0, pot: 0, stake: 1, place: 'beachhouse',
  dealerId: 'p0', turnId: 'p0', step: 'DRAW', drawCount: 0, discardTop: null, discardCount: 0, players: [0, 1, 2, 3].map(player), hand: [], drawn: null,
  can: { toCall: 0, maxBet: 0, openBet: false, takeDiscard: false, win: false, rebate: false }, result: null, event: null,
} as unknown as View

// O atlas tem 2048 de lado; tileRect em rive/table3d/scene.wgsl repete estas medidas.
const FACE = 160
const FACES_PER_ROW = 12
/** Parte do quadrado do rosto que tem desenho. */
const FACE_CROP = 0.72
const BELOW = 1440
const WOOD = 100
const LABEL = 102
const CLOTH = 103
const clothAt = (k: number) => (k < 2 ? [1024 + k * 256, BELOW + 256] : [1536 + (k % 2) * 256, BELOW + (k >> 2) * 256])

/** Metros por unidade do inteiro de 16 bits. */
const UNIT = 1 / 8192

/** Desvio máximo da forma ao simplificar, em metros: menos de um pixel na distância da mesa. */
const DETAIL = 0.0012

const light = new Map<BufferGeometry, BufferGeometry>()
/** A mesma peça com menos triângulos, sem mexer nas normais e no UV dos vértices que ficam. */
function simplified(from: BufferGeometry) {
  if (!light.has(from)) {
    const g = mergeVertices(from)
    const pos = new Float32Array(g.getAttribute('position').array)
    const nor = new Float32Array(g.getAttribute('normal').array)
    const [index] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(g.getIndex()!.array), pos, 3, nor, 3, [0.004, 0.004, 0.004], null, 0, DETAIL, ['ErrorAbsolute'])
    g.setIndex([...index])
    light.set(from, g)
  }
  return light.get(from)!
}

type Material = MeshStandardMaterial & { isShaderMaterial?: boolean; isMeshToonMaterial?: boolean; isMeshLambertMaterial?: boolean; onBeforeCompile: { name: string } }
const materialOf = (o: Object3D) => (o as Mesh).material as Material
const isFace = (o: Object3D) => (o as Mesh).isMesh && !!materialOf(o).isMeshLambertMaterial
/** Contorno, cartas e a textura do rosto não são peças: quem as desenha é o Rive. */
const skip = (o: Object3D) => !(o as Mesh).isMesh || materialOf(o).isShaderMaterial || materialOf(o).alphaTest > 0 || isFace(o)

/** Uma peça pronta para gravar: 24 bytes por vértice; `kind`: 0 com contorno, 1 sem, 2 vidro. */
interface Piece {
  verts: number[][]
  index: number[]
  kind: number
}

/** O papel da cor na pessoa: 0 fixa, 1 pele, 2 cabelo, 3 e 4 as cores lisas da roupa. */
function roleOf(color: Color, look: Look | null) {
  if (!look) return 0
  const same = (hex: string) => new Color(hex).getHex() === color.getHex()
  return 1 + [colorsOf('skin', look)![0], colorsOf('hairColor', look)![0], colorsOf('shirt', look)![0], colorsOf('shirt', look)![3]].findIndex(same)
}

function pieceOf(mesh: Mesh, original: BufferGeometry, local: Matrix4, group: number, tile: number, look: Look | null): Piece {
  const geometry = look || group || (mesh as InstancedMesh).isInstancedMesh ? simplified(original) : mergeVertices(original) // a mesa fica inteira: a borda redonda aparece de perto
  const material = materialOf(mesh)
  const [p, n, c] = [new Vector3(), new Vector3(), new Color()]
  const [pos, nor, uv] = ['position', 'normal', 'uv'].map((k) => geometry.getAttribute(k))
  const isHead = mesh.parent!.children.some((k) => isFace(k) && (k as Mesh).geometry.getAttribute('position') === mesh.geometry.getAttribute('position'))
  const cloth = material.onBeforeCompile.name === 'wrapCloth'
  const clear = material.transparent && material.opacity < 0.5
  const mode = clear ? 4 : isHead ? 3 : cloth ? 2 : material.map ? 1 : 0
  material.color.getRGB(c, 'srgb')
  const rgb = cloth ? [255, 255, 255] : [c.r, c.g, c.b].map((v) => Math.round(v * 255))
  const role = cloth ? 0 : roleOf(material.color, look)
  const flat = new Matrix4().copy(local).invert().transpose()
  const out: Piece = { verts: [], index: [], kind: clear ? 2 : mesh.children.some((k) => (k as Mesh).isMesh && materialOf(k).isShaderMaterial) ? 0 : 1 }
  const used = new Map<number, number>()
  const vertex = (i: number) => {
    if (!used.has(i)) {
      p.fromBufferAttribute(pos, i).applyMatrix4(local)
      n.fromBufferAttribute(nor, i).transformDirection(flat).normalize()
      const place = [p.x, p.y, p.z].map((v) => Math.round(v / UNIT))
      if (place.some((v) => Math.abs(v) > 32767)) throw new Error('posição fora do alcance')
      const flatUv = [uv ? uv.getX(i) : 0, uv ? 1 - uv.getY(i) : 0].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 65535))
      // no vidro, o campo da textura guarda a opacidade; a cor que muda com a pessoa vai em branco
      out.verts.push([...place, group, ...[n.x, n.y, n.z].map((v) => Math.round(v * 127)), ...(role ? [255, 255, 255] : rgb), material.isMeshToonMaterial ? 255 : 0, ...flatUv, mode, clear ? Math.round(material.opacity * 255) : tile, role])
      used.set(i, out.verts.length - 1)
    }
    return used.get(i)!
  }
  const index = geometry.getIndex()!
  const flip = local.determinant() < 0
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, d] = [0, 1, 2].map((k) => vertex(index.getX(i + k)))
    out.index.push(a, ...(flip ? [d, b] : [b, d]))
  }
  return out
}

function bake(scene: Object3D) {
  scene.updateMatrixWorld(true)
  const atlas = document.createElement('canvas')
  atlas.width = atlas.height = 2048
  const g = atlas.getContext('2d')!
  g.imageSmoothingQuality = 'high'

  // rostos: cor do cabelo (sobrancelha) × expressão × piscada, primeiro homem e depois mulher
  const side = 2 * FACE
  const draft = document.createElement('canvas')
  draft.width = draft.height = Math.round(side / FACE_CROP)
  let faces = 0
  for (const woman of [false, true])
    for (const { colors } of LOOKS.hairColor)
      for (const mood of MOODS)
        for (const blink of [false, true]) {
          drawFace(draft.getContext('2d')!, mood, blink, colors[0], woman)
          const edge = (draft.width - side) / 2
          g.drawImage(draft, edge, edge, side, side, (faces % FACES_PER_ROW) * FACE, Math.floor(faces / FACES_PER_ROW) * FACE, FACE, FACE)
          faces++
        }
  if (faces !== WOOD) throw new Error('número de rostos')

  const wardrobe = scene.getObjectByName('wardrobe')!
  const outdoors = scene.getObjectByName('outdoors')!
  const apart = (o: Object3D | null): boolean => !!o && (o === wardrobe || o === outdoors || apart(o.parent))

  // grupos: 0 = mesa; 1, 4 e 7 = cadeiras. Tronco e cabeça de cada um vêm do guarda-roupa.
  const roots: (Object3D | null)[] = [scene]
  const at = new Vector3()
  for (const slot of [1, 2, 3] as Slot[]) {
    const [x, z] = seatPoint(slot, 1.38)
    const seat = new Matrix4().makeRotationY(seatAngle(slot) + Math.PI).setPosition(x, 0, z)
    let chair: Object3D | null = null
    scene.traverse((o) => {
      if (!chair && (o as Group).isGroup && !apart(o) && o.getWorldPosition(at).distanceTo(new Vector3().setFromMatrixPosition(seat)) < 0.01) chair = o
    })
    if (!chair) throw new Error('assento sem cadeira')
    roots.push(chair, null, null)
  }
  const groupOf = (o: Object3D | null): number => (o ? (roots.indexOf(o) >= 0 ? roots.indexOf(o) : groupOf(o.parent)) : 0)

  const maps: unknown[] = []
  const still: Piece[] = []
  scene.traverse((o) => {
    if (skip(o) || apart(o)) return
    const mesh = o as Mesh
    const group = groupOf(mesh)
    const map = materialOf(mesh).map
    let tile = 0
    if (map) {
      const image = map.image as HTMLCanvasElement
      const wide = image.width !== image.height
      if (!wide && !maps.includes(image)) maps.push(image)
      tile = wide ? LABEL : WOOD + maps.indexOf(image)
      if (tile > LABEL) throw new Error('textura a mais na mesa')
      g.drawImage(image, (tile - WOOD) * 512, BELOW, 512, wide ? 256 : 512)
    }
    const local = roots[group]!.matrixWorld.clone().invert().multiply(mesh.matrixWorld)
    if ((mesh as InstancedMesh).isInstancedMesh) {
      const each = new Matrix4()
      for (let i = 0; i < (mesh as InstancedMesh).count; i++) {
        ;(mesh as InstancedMesh).getMatrixAt(i, each)
        still.push(pieceOf(mesh, mesh.geometry, local.clone().multiply(each), group, tile, null))
      }
    } else still.push(pieceOf(mesh, mesh.geometry, local, group, tile, null))
  })

  // guarda-roupa: a mesma peça em dois modelos é gravada uma vez só
  const parts: Piece[] = []
  const known = new Map<string, number>()
  const values = MODELS.map(({ look, rest }) => [...AXES.map((k) => look[k]), rest])
  const seen: Set<number>[] = MODELS.map(() => new Set())
  const shirts = new Set<number>()
  wardrobe.children.forEach((stand, i) => {
    const body = stand.children[0]
    let head: Object3D | null = null
    body.traverse((o) => void (isFace(o) && (head = o.parent)))
    if (!head) throw new Error('modelo sem cabeça')
    const inHead = (o: Object3D | null): boolean => !!o && (o === head || inHead(o.parent))
    const { look } = MODELS[i]
    body.traverse((o) => {
      if (skip(o)) return
      const mesh = o as Mesh
      const group = +inHead(mesh)
      if (materialOf(mesh).onBeforeCompile.name === 'wrapCloth' && !shirts.has(look.shirt)) {
        shirts.add(look.shirt)
        const [x, y] = clothAt(look.shirt)
        const image = materialOf(mesh).map!.image as HTMLCanvasElement
        g.save()
        g.beginPath()
        g.rect(x, y, 256, 256)
        g.clip()
        // a estampa se repete: a margem de 8 pixels já é o começo da próxima
        for (const dx of [-240, 0, 240]) for (const dy of [-240, 0, 240]) g.drawImage(image, x + 8 + dx, y + 8 + dy, 240, 240)
        g.restore()
      }
      const root = group ? head! : body
      const piece = pieceOf(mesh, mesh.geometry, root.matrixWorld.clone().invert().multiply(mesh.matrixWorld), group, materialOf(mesh).map ? CLOTH : 0, look)
      const key = JSON.stringify(piece)
      if (!known.has(key)) known.set(key, parts.push(piece) - 1)
      seen[i].add(known.get(key)!)
    })
  })
  if (shirts.size !== LOOKS.shirt.length) throw new Error('falta estampa')

  // regra: a peça aparece quando cada opção tem um dos valores com que foi vista
  const rules: { part: number; masks: number[] }[] = []
  for (const body of [0, 1])
    parts.forEach((_, part) => {
      const here = values.filter((v, i) => v[0] === body && seen[i].has(part))
      if (here.length) rules.push({ part, masks: SIZES.map((_, axis) => here.reduce((m, v) => m | (1 << v[axis]), 0)) })
    })
  const wears = (v: number[]) => rules.filter((r) => r.masks.every((m, axis) => m & (1 << v[axis])))
  values.forEach((v, i) => {
    const got = wears(v).map((r) => r.part)
    if (got.length !== seen[i].size || got.some((k) => !seen[i].has(k))) throw new Error(`regra errada no modelo ${i}`)
  })
  // o maior de todos os modelos possíveis diz quanto reservar por pessoa
  const most = [0, 0]
  let kinds = 0
  const all = (v: number[]) => {
    if (v.length < SIZES.length) return void Array.from({ length: SIZES[v.length] }, (_, k) => all([...v, k]))
    kinds++
    const worn = wears(v).map((r) => parts[r.part])
    most[0] = Math.max(most[0], worn.reduce((sum, k) => sum + k.verts.length, 0))
    most[1] = Math.max(most[1], worn.reduce((sum, k) => sum + k.index.length, 0))
  }
  all([])

  // arquivo: cabeçalho, cores, peças, regras, vértices e índices — quem lê é rive/table3d/people.as
  still.sort((a, b) => a.kind - b.kind)
  const total = (list: Piece[], of: 'verts' | 'index') => list.reduce((sum, k) => sum + k[of].length, 0)
  const ofKind = (kind: number) => total(still.filter((k) => k.kind === kind), 'index')
  const colors = [...LOOKS.skin.map((o) => o.colors[0]), ...LOOKS.hairColor.map((o) => o.colors[0]), ...LOOKS.shirt.flatMap((o) => [o.colors[0], o.colors[3]])]
  const everything = [...still, ...parts]
  const [vertexCount, indexCount] = [total(everything, 'verts'), total(everything, 'index')]
  const HEAD = 40
  const STRIDE = 24
  const buffer = new ArrayBuffer(HEAD + colors.length * 4 + parts.length * 20 + rules.length * 12 + vertexCount * STRIDE + indexCount * 4)
  const d = new DataView(buffer)
  let to = 0
  const u32 = (v: number) => (d.setUint32(to, v, true), (to += 4))
  ;[total(still, 'verts'), ofKind(0), ofKind(1), ofKind(2), vertexCount, parts.length, rules.length, ...most].forEach(u32)
  d.setFloat32(to, UNIT, true)
  to += 4
  for (const hex of colors) u32(Number.parseInt(hex.slice(5, 7) + hex.slice(3, 5) + hex.slice(1, 3), 16))
  let [v0, i0] = [total(still, 'verts'), total(still, 'index')]
  for (const { verts, index, kind } of parts) {
    ;[v0, verts.length, i0, index.length, kind].forEach(u32)
    v0 += verts.length
    i0 += index.length
  }
  for (const { part, masks } of rules) {
    u32(part)
    for (const m of masks) d.setUint8(to++, m)
  }
  for (const { verts } of everything)
    for (const [x, y, z, group, nx, ny, nz, cr, cg, cb, toon, u, v, mode, tile, role] of verts) {
      ;[x, y, z, group].forEach((k, j) => d.setInt16(to + j * 2, k, true))
      ;[nx, ny, nz].forEach((k, j) => d.setInt8(to + 8 + j, k))
      ;[cr, cg, cb, toon].forEach((k, j) => d.setUint8(to + 12 + j, k))
      ;[u, v].forEach((k, j) => d.setUint16(to + 16 + j * 2, k, true))
      ;[mode, tile, role].forEach((k, j) => d.setUint8(to + 20 + j, k))
      to += STRIDE
    }
  // na mesa os índices já saem somados; nas peças contam a partir do primeiro vértice delas
  let base = 0
  for (const { verts, index } of still) {
    for (const k of index) u32(k + base)
    base += verts.length
  }
  for (const { index } of parts) index.forEach(u32)
  if (to !== buffer.byteLength) throw new Error('tamanho do arquivo')

  const land = scenery(outdoors)
  return { mesh: base64(buffer), scenery: base64(land.buffer), atlas: atlas.toDataURL('image/webp', 0.92).split(',')[1], report: { scenery: land.report, bytes: buffer.byteLength, table: total(still, 'verts'), vertexCount, tris: indexCount / 3, parts: parts.length, rules: rules.length, kinds, most } }
}

function base64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer)
  let text = ''
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(text)
}

/** As 52 faces e o verso, em 8 colunas. */
function cards() {
  const [w, h] = [240, 336]
  const sheet = document.createElement('canvas')
  sheet.width = w * 8
  sheet.height = h * 7
  const g = sheet.getContext('2d')!
  g.imageSmoothingQuality = 'high'
  for (let i = 0; i <= 52; i++) g.drawImage(cardTexture(i < 52 ? i : null).image as HTMLCanvasElement, (i % 8) * w, Math.floor(i / 8) * h, w, h)
  return sheet.toDataURL('image/webp', 0.9).split(',')[1]
}

function Baker() {
  const scene = useThree((s) => s.scene)
  useEffect(() => {
    // espera o modelo, as fontes e a posição final dos palitos
    const id = setTimeout(async () => {
      try {
        await MeshoptSimplifier.ready
        advance(null, 1) // a luz rebatida só ganha força quando a hora do dia anda
        Object.assign(window, { baked: { ...bake(scene), cards: cards() } })
      } catch (e) {
        Object.assign(window, { baked: { error: String(e) } })
      }
    }, 5000)
    return () => clearTimeout(id)
  }, [scene])
  return null
}

// o rótulo da lata é desenhado uma vez só: a letra precisa chegar antes
await document.fonts.load('44px Shrikhand')
createRoot(document.getElementById('root')!).render(
  <Canvas shadows>
    <Table view={view} act={() => {}} canDraw={false} />
    <group name="wardrobe" position-z={-50}>
      {MODELS.map(({ look, rest }, i) => (
        <group key={i} position-x={i * 2}>
          <Suspense fallback={null}>
            <Person look={look} mood="smile" active={false} seed={0} cards={rest ? 0 : 9} />
          </Suspense>
        </group>
      ))}
    </group>
    <group name="outdoors">
      <group name="hillside">
        <Seascape place="hillside" />
        <Hillside />
      </group>
      <group name="beachfront">
        <Seascape place="beachfront" />
      </group>
      <group name="beachhouse">
        <Seascape place="beachhouse" />
        <Village />
      </group>
      <group name="veranda">
        <Veranda />
      </group>
      <group name="porch">
        <Porch />
      </group>
    </group>
    <Baker />
  </Canvas>,
)
