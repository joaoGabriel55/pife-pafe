import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import { BackSide, type Matrix4, MeshBasicMaterial, ShaderMaterial, Shape, Vector2 } from 'three'
import type { Place } from '../../shared/protocol'
import { Instances } from './Instances'
import { Bush, Palm } from './Plants'
import { day } from './day'
import { beam, matrix, reducedMotion, seeded } from './util'

/** Nível do mar à beira-mar; a paisagem é desenhada nele e desce no cenário da ladeira. */
const SEA_Y = -3.6
// `value` aponta para os objetos de `day`, que mudam no lugar
const uniforms = {
  uTime: { value: 0 }, uStars: { value: 0 }, uSwell: { value: new Vector2() }, uShore: { value: 0 }, uSun: { value: day.body },
  uLow: { value: day.low }, uMid: { value: day.mid }, uTop: { value: day.top }, uHalo: { value: day.halo }, uCore: { value: day.core },
  uDisc: { value: day.disc }, uCloud: { value: day.cloud }, uCloudSun: { value: day.cloudSun }, uRim: { value: day.rim },
  uDeep: { value: day.deep }, uShallow: { value: day.shallow }, uSpec: { value: day.spec }, uFoam: { value: day.foam }, uHaze: { value: day.haze },
}

const NOISE = /* glsl */ `
uniform float uTime, uStars; uniform vec3 uSun, uLow, uMid, uTop, uHalo, uCore, uDisc, uCloud, uCloudSun, uRim, uDeep, uShallow, uSpec, uFoam, uHaze;
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
vec3 sky(vec3 d){
  float h = clamp(d.y, 0., 1.), s = max(dot(normalize(d), uSun), 0.);
  vec3 c = mix(uLow, uMid, smoothstep(0., .14, h));
  c = mix(c, uTop, smoothstep(.10, .55, h));
  return c + uHalo*pow(s, 14.) + uCore*pow(s, 110.);
}`

const VERT = /* glsl */ `varying vec3 vWorld;
void main(){ vec4 w = modelMatrix*vec4(position,1.); vWorld = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`

const SKY = /* glsl */ `${NOISE} varying vec3 vWorld;
void main(){
  vec3 d = normalize(vWorld - cameraPosition); vec3 c = sky(d);
  float s = max(dot(d, uSun), 0.);
  vec2 q = d.xz/(d.y+.35)*46.; vec2 cell = fract(q)-.5;
  float star = step(.94, hash(floor(q)))*smoothstep(.16,.04,length(cell))*(.65+.35*sin(uTime*2.+hash(floor(q)+7.)*40.));
  c += vec3(.8,.87,1.)*star*uStars*smoothstep(.02,.14,d.y);
  c = mix(c, uDisc, smoothstep(.99915, .9996, s));
  vec2 p = d.xz/(max(d.y,0.)+.16);
  float n = fbm(p*vec2(.75,1.5) + vec2(uTime*.004, 3.));
  float cloud = (smoothstep(.50,.53,n)*.55 + smoothstep(.60,.63,n)*.45)*smoothstep(.02,.10,d.y);
  float rim = smoothstep(.50,.53,n)*(1.-smoothstep(.54,.57,n));
  vec3 body = mix(uCloud, uCloudSun, pow(s,7.));
  c = mix(c, body, cloud*.8) + uRim*rim*(.10+pow(s,12.)*.5)*smoothstep(.02,.12,d.y);
  gl_FragColor = vec4(c,1.);
  #include <colorspace_fragment>
}`

const SEA = /* glsl */ `${NOISE} varying vec3 vWorld; uniform vec2 uSwell; uniform float uShore;
float wave(vec2 p){ float t=uTime;
  return fbm(p*vec2(.16,.34)+vec2(t*.10,-t*.34))*1.5 + fbm(p*vec2(.7,1.3)-vec2(t*.35,t*.6))*.42; }
// ondulação longa que rola do horizonte para a praia; 1 = crista
float swell(vec2 p){ return pow(.5+.5*sin(p.y*.42 - uTime*1.15 + sin(p.x*.05+uTime*.12)*1.6 + noise(p*.07)*4.), 5.); }
void main(){
  vec3 v = cameraPosition - vWorld; float dist = length(v); v /= dist;
  vec2 p = vWorld.xz; float e = .05 + dist*.004;
  float near = 1.-smoothstep(uSwell.x,uSwell.y,dist);
  float roll = swell(p)*near;
  float h = wave(p) + roll*.16;
  float calm = 1./(1.+dist*.010);
  vec3 n = normalize(vec3((h-wave(p+vec2(e,0.)))/e*.55*calm, 1., (h-roll*.16-wave(p+vec2(0.,e)))/e*.55*calm + (roll-swell(p+vec2(0.,.6))*near)*.55));
  vec3 r = reflect(-v, n); r.y = abs(r.y);
  float fres = .04 + .96*pow(1.-max(dot(n,v),0.), 5.);
  vec3 deep = mix(uDeep, uShallow, (smoothstep(.95,.98,h) + smoothstep(1.15,1.18,h))*.5);
  vec3 c = mix(deep, sky(r)*.7, clamp(fres,0.,.68));
  float spec = max(dot(r, uSun), 0.);
  c += uSpec*(smoothstep(.30,.42,pow(spec, 200.))*.85 + smoothstep(.10,.16,pow(spec, 60.))*.22 + pow(spec, 24.)*.14);
  // crista quebrada em traços de espuma
  c += uShallow*.38*roll;
  c = mix(c, uFoam*1.15, smoothstep(.72,.80,roll)*smoothstep(.53,.57,fbm(p*vec2(.35,1.1)-vec2(0.,uTime*.45)))*.6);
  // espuma onde a água encontra a areia
  float shore = vWorld.z + uShore + sin(p.x*.21)*1.2 + sin(uTime*.8+p.x*.08)*2.;
  float foam = smoothstep(-3.2,0.,shore)*smoothstep(.50,.55,fbm(p*1.6+uTime*.12)+.12*sin(shore*2.4-uTime));
  c = mix(c, uFoam, foam*.7);
  c = mix(c, uHaze, smoothstep(120.,420.,dist)*.4);
  gl_FragColor = vec4(c,1.);
  #include <colorspace_fragment>
}`

// Criados fora do JSX: o react-three-fiber copia o objeto `uniforms`, e o tempo ficaria parado na cópia.
const skyMaterial = new ShaderMaterial({ side: BackSide, depthWrite: false, vertexShader: VERT, fragmentShader: SKY, uniforms })
const seaMaterial = new ShaderMaterial({ vertexShader: VERT, fragmentShader: SEA, uniforms })

function SkyAndSea({ y }: { y: number }) {
  useFrame((_, dt) => {
    uniforms.uStars.value = day.stars
    if (!reducedMotion) uniforms.uTime.value += Math.min(dt, 0.1)
  })
  return (
    <>
      <mesh frustumCulled={false} material={skyMaterial}>
        <sphereGeometry args={[900, 32, 24]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, y, -420]} material={seaMaterial}>
        <planeGeometry args={[1700, 810]} />
      </mesh>
    </>
  )
}

// Paisagem distante sem luz de cena: a cor segue a hora do dia.
const flat = (color = '#fff') => new MeshBasicMaterial({ color, toneMapped: false })
const HILLS = [flat(), flat(), flat()]
const TINTED = { shore: '#a06a3a', walls: '#ffffff', roofs: '#7a3420' }
const tinted = { shore: flat(), walls: flat(), roofs: flat() }

/** Morro, casario e o prédio alto do outro lado da enseada. */
function FarShore() {
  useFrame(() => {
    HILLS[0].color.copy(day.hillA)
    HILLS[1].color.copy(day.hillB)
    HILLS[2].color.copy(day.hillC)
    for (const k of ['shore', 'walls', 'roofs'] as const) tinted[k].color.set(TINTED[k]).multiply(day.tint)
  })
  const hills = useMemo(() => {
    const layer = (z: number, base: number, amp: number, seed: number) => {
      const s = new Shape()
      s.moveTo(-420, -6)
      for (let x = -420; x <= 420; x += 6) {
        const y = base + amp * (Math.sin(x * 0.013 + seed) * 0.5 + Math.sin(x * 0.031 + seed * 2) * 0.28 + Math.sin(x * 0.4 + seed) * 0.035 + 0.5)
        s.lineTo(x, y)
      }
      s.lineTo(420, -6)
      return { shape: s, z }
    }
    return [
      layer(-330, 7, 15, 1.2),
      layer(-285, 3, 11, 4.1),
      layer(-255, 1, 6, 2.4),
    ]
  }, [])
  const houses = useMemo(() => {
    const rnd = seeded(12)
    const walls: Matrix4[] = []
    const roofs: Matrix4[] = []
    const colors: string[] = []
    const tones = ['#f0c07a', '#e58f62', '#f7dcb0', '#d9694a', '#7fb3a0']
    for (let i = 0; i < 95; i++) {
      const x = -170 + rnd() * 340
      const row = rnd()
      const w = 4 + rnd() * 7
      const h = 2.4 + rnd() * 3
      const pos: [number, number, number] = [x, SEA_Y + 2 + row * 7 + h / 2, -238 - row * 12]
      walls.push(matrix(pos, [0, 0, 0], [w, h, 4]))
      roofs.push(matrix([pos[0], pos[1] + h / 2 + 0.6, pos[2]], [0, Math.PI / 4, 0], [w * 0.78, 1.3, w * 0.78]))
      colors.push(tones[Math.floor(rnd() * tones.length)])
    }
    for (const [x, h] of [[96, 34], [109, 27], [-128, 19]]) {
      walls.push(matrix([x, SEA_Y + h / 2, -246], [0, 0, 0], [9, h, 7]))
      colors.push('#7d5138')
    }
    return { walls, roofs, colors }
  }, [])
  const lights = useMemo(() => {
    const rnd = seeded(5)
    return Array.from({ length: 70 }, () => matrix([-165 + rnd() * 330, SEA_Y + 3 + rnd() * 7, -232], [0, 0, 0], [0.5, 0.5, 0.5]))
  }, [])
  return (
    <>
      {hills.map(({ shape, z }, i) => (
        <mesh key={z} position={[0, SEA_Y, z]} material={HILLS[i]}>
          <shapeGeometry args={[shape]} />
        </mesh>
      ))}
      <mesh position={[0, SEA_Y + 0.4, -234]} material={tinted.shore}>
        <boxGeometry args={[520, 1.6, 6]} />
      </mesh>
      <Instances at={houses.walls} colors={houses.colors}>
        <boxGeometry />
        <primitive object={tinted.walls} attach="material" />
      </Instances>
      <Instances at={houses.roofs}>
        <coneGeometry args={[1, 1, 4]} />
        <primitive object={tinted.roofs} attach="material" />
      </Instances>
      <Instances at={lights}>
        <boxGeometry />
        <meshBasicMaterial color="#ffd685" toneMapped={false} />
      </Instances>
    </>
  )
}

/** Píer de madeira em Y, como o da foto de referência. */
function Pier() {
  const { planks, posts, people } = useMemo(() => {
    const rnd = seeded(33)
    const y = SEA_Y + 1.5
    const planks: Matrix4[] = []
    const posts: Matrix4[] = []
    const people: Matrix4[] = []
    const arm = (a: [number, number], b: [number, number], w: number) => {
      const dx = b[0] - a[0]
      const dz = b[1] - a[1]
      const len = Math.hypot(dx, dz)
      const yaw = Math.atan2(dx, dz)
      const [nx, nz] = [dz / len, -dx / len]
      for (let d = 0; d < len; d += 0.5)
        planks.push(matrix([a[0] + (dx * d) / len, y + rnd() * 0.05, a[1] + (dz * d) / len], [0, yaw + (rnd() - 0.5) * 0.04, 0], [w, 0.12, 0.42]))
      for (const side of [-1, 1]) {
        const edge = (d: number): [number, number] => [a[0] + (dx * d) / len + (nx * side * w) / 2, a[1] + (dz * d) / len + (nz * side * w) / 2]
        for (let d = 0; d < len; d += 2) {
          const [x, z] = edge(d)
          posts.push(beam([x, SEA_Y - 1, z], [x + (rnd() - 0.5) * 0.3, y + 1.05 + rnd() * 0.25, z], 0.2))
        }
        for (const h of [0.55, 1]) posts.push(beam([edge(0)[0], y + h, edge(0)[1]], [edge(len)[0], y + h, edge(len)[1]], 0.08))
      }
      for (let d = 3; d < len; d += 1.6 + rnd() * 4) {
        const o = (rnd() - 0.5) * w * 0.7
        const h = 1.5 + rnd() * 0.3
        people.push(matrix([a[0] + (dx * d) / len + nx * o, y + h / 2, a[1] + (dz * d) / len + nz * o], [0, 0, 0], [0.6, h * 0.62, 0.6]))
      }
    }
    arm([-31, -15], [-5, -52], 3)
    arm([-5, -52], [-9, -72], 2.6)
    arm([-5, -52], [15, -57], 2.6)
    return { planks, posts, people }
  }, [])
  return (
    <>
      <Instances at={planks}>
        <boxGeometry />
        <meshStandardMaterial color="#8a5230" roughness={0.7} />
      </Instances>
      <Instances at={posts}>
        <cylinderGeometry args={[0.5, 0.5, 1, 6]} />
        <meshStandardMaterial color="#4a2c1c" roughness={0.9} />
      </Instances>
      <Instances at={people} colors={people.map((_, i) => ['#e76f51', '#00a896', '#ff9e00', '#f3e3c8'][i % 4])}>
        <capsuleGeometry args={[0.35, 0.5, 3, 8]} />
        <meshStandardMaterial roughness={0.9} />
      </Instances>
    </>
  )
}

/** No alto da ladeira o mar fica mais baixo, e a outra margem vai para longe para sobrar mais água. */
const HILL_SEA_Y = -14
const FAR = 2
const RISE = 2.2

export function Seascape({ place }: { place: Place }) {
  const high = place === 'hillside'
  const drawn = place === 'beachhouse' // o Rive desenha a terra; daqui só o céu e o mar
  uniforms.uSwell.value.set(high ? 150 : 60, high ? 330 : 190)
  uniforms.uShore.value = high ? 118 : drawn ? 0 : 17
  if (drawn) return <SkyAndSea y={SEA_Y} />
  return (
    <>
      <SkyAndSea y={high ? HILL_SEA_Y : SEA_Y} />
      <group position-y={high ? HILL_SEA_Y - SEA_Y * RISE : 0} scale={high ? [FAR, RISE, FAR] : [1, 1, 1]}>
        <FarShore />
      </group>
      <group position={high ? [0, HILL_SEA_Y - SEA_Y, -86] : [0, 0, 0]}>
        <Pier />
      </group>
      {high ? (
        <mesh rotation-x={-Math.PI / 2 - 0.06} position={[0, HILL_SEA_Y + 0.35, -112]}>
          <planeGeometry args={[320, 22]} />
          <meshStandardMaterial color="#f0bd7c" roughness={1} />
        </mesh>
      ) : (
        <Beach />
      )}
    </>
  )
}

/** Areia e plantas logo abaixo da varanda, no cenário à beira-mar. */
function Beach() {
  return (
    <>
      <mesh rotation-x={-Math.PI / 2 + 0.05} position={[0, SEA_Y + 0.12, -2.5]} receiveShadow>
        <planeGeometry args={[220, 30]} />
        <meshStandardMaterial color="#f0bd7c" roughness={1} />
      </mesh>
      <Bush at={[-7.5, SEA_Y + 0.3, -8]} size={2.1} seed={31} />
      <Bush at={[8.6, SEA_Y + 0.3, -9]} size={2.3} seed={32} flower="#ff6f91" />
      <Palm at={[-5.6, SEA_Y, -9]} height={6.1} lean={1.1} seed={1} />
      <Palm at={[-10.5, SEA_Y, -14]} height={7.2} lean={-1.2} seed={2} />
      <Palm at={[7.4, SEA_Y, -10]} height={6.4} lean={-1.3} seed={3} />
      <Palm at={[12.5, SEA_Y, -13]} height={7.6} lean={1.4} seed={4} />
      <Palm at={[17, SEA_Y, -14]} height={6.6} lean={-1} seed={5} />
    </>
  )
}
