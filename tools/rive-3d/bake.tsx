/**
 * Monta a mesa do jogo no Three.js e empacota o resultado para o Rive (rive/table3d).
 * Rode `node tools/rive-3d/bake.mjs`: ele abre esta página no Chrome e grava `window.baked`.
 */
import '@fontsource/shrikhand'
import { Canvas, useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { BufferGeometry, Color, InstancedMesh, Matrix4, type Mesh, type MeshStandardMaterial, Object3D, type Texture, Vector3 } from 'three'
// @ts-expect-error o three não publica os tipos deste módulo
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { colorsOf, isWoman, type Look } from '../../shared/look'
import type { PublicPlayer, View } from '../../shared/protocol'
import { seatAngle, seatPoint, type Slot } from '../../src/seats'
import { cardTexture } from '../../src/cardArt'
import { drawFace } from '../../src/scene/face'
import { Table } from '../../src/scene/Table'

const LOOKS: Look[] = [
  { body: 0, skin: 0, hair: 0, hairColor: 0, face: 2, outfit: 0, shirt: 3, glasses: 1, hat: 0, jewel: 0 },
  { body: 1, skin: 4, hair: 3, hairColor: 2, face: 0, outfit: 0, shirt: 5, glasses: 0, hat: 2, jewel: 1 },
  { body: 0, skin: 2, hair: 1, hairColor: 4, face: 1, outfit: 0, shirt: 4, glasses: 0, hat: 1, jewel: 1 },
]
const player = (i: number): PublicPlayer => ({ id: `p${i}`, name: '', look: LOOKS[Math.max(0, i - 1)], bot: null, matches: 0, bet: 0, status: 'ACTIVE' as PublicPlayer['status'], handCount: 9 })
const view = {
  v: 1, code: 'AAAAA', you: 'p0', status: 'IN_PROGRESS', phase: 'PLAYER_TURN', round: 1, maxRounds: 10, elapsedMs: 0, pot: 0, stake: 1, place: 'beachhouse',
  dealerId: 'p0', turnId: 'p0', step: 'DRAW', drawCount: 0, discardTop: null, discardCount: 0, players: [0, 1, 2, 3].map(player), hand: [], drawn: null,
  can: { toCall: 0, maxBet: 0, openBet: false, takeDiscard: false, win: false, rebate: false }, result: null, event: null,
} as unknown as View

const TILE = 512
const GRID = 4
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

function bake(scene: Object3D) {
  scene.updateMatrixWorld(true)
  const atlas = document.createElement('canvas')
  atlas.width = atlas.height = TILE * GRID
  const g = atlas.getContext('2d')!
  let tiles = 0
  const place = (draw: (x: number, y: number) => void) => {
    if (tiles >= GRID * GRID) throw new Error('atlas cheio')
    draw((tiles % GRID) * TILE, Math.floor(tiles / GRID) * TILE)
    return tiles++
  }
  const known = new Map<unknown, number>()
  const tileOf = (map: Texture) => {
    if (!known.has(map.image)) known.set(map.image, place((x, y) => g.drawImage(map.image as HTMLCanvasElement, x, y, TILE, TILE)))
    return known.get(map.image)!
  }
  const faces = LOOKS.map((look) => {
    const pair = [false, true].map((blink) =>
      place((x, y) => {
        const c = document.createElement('canvas')
        c.width = c.height = TILE
        drawFace(c.getContext('2d')!, 'smile', blink, colorsOf('hairColor', look)![0], isWoman(look))
        g.drawImage(c, x, y)
      }),
    )
    return pair[0]
  })

  // grupos: 0 = mesa; depois cadeira, corpo e cabeça de cada um dos três assentos
  const roots: Object3D[] = [scene]
  const seats = ([1, 2, 3] as Slot[]).map((slot) => {
    const [x, z] = seatPoint(slot, 1.38)
    return new Matrix4().makeRotationY(seatAngle(slot) + Math.PI).setPosition(x, 0, z)
  })
  const heads: Mesh[] = []
  scene.traverse((o) => {
    const m = o as Mesh
    if (m.isMesh && (m.material as { isMeshLambertMaterial?: boolean }).isMeshLambertMaterial) heads.push(m)
  })
  const at = new Vector3()
  for (const seat of seats) {
    const face = heads.find((h) => h.parent!.parent!.parent!.getWorldPosition(at).distanceTo(new Vector3().setFromMatrixPosition(seat)) < 0.01)
    if (!face) throw new Error('assento sem personagem')
    roots.push(face.parent!.parent!.parent!, face.parent!.parent!, face.parent!)
  }
  const groupOf = (o: Object3D | null): number => (o ? (roots.indexOf(o) >= 0 ? roots.indexOf(o) : groupOf(o.parent)) : 0)

  const verts: number[][] = []
  const inked: number[] = []
  const plain: number[] = []
  const glass: number[] = []
  const [p, n, c] = [new Vector3(), new Vector3(), new Color()]
  const add = (mesh: Mesh, original: BufferGeometry, local: Matrix4, group: number) => {
    const geometry = group || (mesh as InstancedMesh).isInstancedMesh ? simplified(original) : mergeVertices(original) // a mesa fica inteira: a borda redonda aparece de perto
    const material = mesh.material as MeshStandardMaterial & { isMeshToonMaterial?: boolean; isMeshBasicMaterial?: boolean; onBeforeCompile: { name: string } }
    const pos = geometry.getAttribute('position')
    const nor = geometry.getAttribute('normal')
    const uv = geometry.getAttribute('uv')
    const seat = Math.floor((group - 1) / 3)
    const isHead = heads.some((h) => h !== mesh && h.parent === mesh.parent && h.geometry.getAttribute('position') === mesh.geometry.getAttribute('position'))
    const cloth = material.onBeforeCompile.name === 'wrapCloth'
    const clear = material.transparent && material.opacity < 0.5
    const mode = clear ? 4 : isHead ? 3 : cloth ? 2 : material.map ? 1 : 0
    // no vidro, este campo guarda a opacidade
    const tile = clear ? Math.round(material.opacity * 255) : isHead ? faces[seat] : material.map ? tileOf(material.map) : 0
    material.color.getRGB(c, 'srgb')
    const rgb = cloth ? [255, 255, 255] : [c.r, c.g, c.b].map((v) => Math.round(v * 255))
    const index = geometry.getIndex()!
    const used = new Map<number, number>()
    const vertex = (i: number) => {
      if (!used.has(i)) used.set(i, push(i))
      return used.get(i)!
    }
    const flat = new Matrix4().copy(local).invert().transpose()
    const push = (i: number) => {
      p.fromBufferAttribute(pos, i).applyMatrix4(local)
      n.fromBufferAttribute(nor, i).transformDirection(flat).normalize()
      verts.push([p.x, p.y, p.z, group, n.x, n.y, n.z, ...rgb, material.isMeshToonMaterial ? 255 : 0, uv ? uv.getX(i) : 0, uv ? 1 - uv.getY(i) : 0, mode, tile])
      return verts.length - 1
    }
    const out = clear ? glass : mesh.children.some((k) => (k as Mesh).isMesh && ((k as Mesh).material as { isShaderMaterial?: boolean }).isShaderMaterial) ? inked : plain
    const flip = local.determinant() < 0
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, d] = [0, 1, 2].map((k) => vertex(index.getX(i + k)))
      out.push(a, ...(flip ? [d, b] : [b, d]))
    }
  }

  scene.traverse((o) => {
    const mesh = o as Mesh
    if (!mesh.isMesh) return
    const material = mesh.material as MeshStandardMaterial & { isShaderMaterial?: boolean }
    // cartas mudam de lugar: quem as desenha é rive/table3d/pieces.as
    if (material.isShaderMaterial || material.alphaTest || heads.includes(mesh)) return
    const group = groupOf(mesh)
    const toRoot = roots[group].matrixWorld.clone().invert()
    const geometry = mesh.geometry
    if ((mesh as InstancedMesh).isInstancedMesh) {
      const many = mesh as InstancedMesh
      const each = new Matrix4()
      for (let i = 0; i < many.count; i++) {
        many.getMatrixAt(i, each)
        add(mesh, geometry, toRoot.clone().multiply(mesh.matrixWorld).multiply(each), group)
      }
    } else add(mesh, geometry, toRoot.multiply(mesh.matrixWorld), group)
  })

  const indices = [...inked, ...plain, ...glass]
  const STRIDE = 24
  const HEAD = 20
  const buffer = new ArrayBuffer(HEAD + verts.length * STRIDE + indices.length * 4)
  const d = new DataView(buffer)
  ;[verts.length, indices.length, inked.length, glass.length, UNIT].forEach((v, i) => (i < 4 ? d.setUint32(i * 4, v, true) : d.setFloat32(i * 4, v, true)))
  verts.forEach(([x, y, z, group, nx, ny, nz, cr, cg, cb, toon, u, v, mode, tile], i) => {
    const at = HEAD + i * STRIDE
    ;[x / UNIT, y / UNIT, z / UNIT, group].forEach((k, j) => {
      if (Math.abs(k) > 32767) throw new Error('posição fora do alcance')
      d.setInt16(at + j * 2, Math.round(k), true)
    })
    ;[nx, ny, nz].forEach((k, j) => d.setInt8(at + 8 + j, Math.round(k * 127)))
    ;[cr, cg, cb, toon].forEach((k, j) => d.setUint8(at + 12 + j, k))
    ;[u, v].forEach((k, j) => d.setUint16(at + 16 + j * 2, Math.round(Math.min(1, Math.max(0, k)) * 65535), true))
    ;[mode, tile].forEach((k, j) => d.setUint8(at + 20 + j, k))
  })
  indices.forEach((v, i) => d.setUint32(HEAD + verts.length * STRIDE + i * 4, v, true))
  const bytes = new Uint8Array(buffer)
  let text = ''
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return { mesh: btoa(text), atlas: atlas.toDataURL('image/webp', 0.92).split(',')[1], report: { verts: verts.length, tris: indices.length / 3, inkedTris: inked.length / 3, glassTris: glass.length / 3, tiles, faces } }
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
        Object.assign(window, { baked: { ...bake(scene), cards: cards() } })
      } catch (e) {
        Object.assign(window, { baked: { error: String(e) } })
      }
    }, 5000)
    return () => clearTimeout(id)
  }, [scene])
  return null
}

createRoot(document.getElementById('root')!).render(
  <Canvas shadows>
    <Table view={view} act={() => {}} canDraw={false} />
    <Baker />
  </Canvas>,
)
