import { type ReactNode, useLayoutEffect, useRef } from 'react'
import { Color, type InstancedMesh, type Matrix4 } from 'three'

/** Muitas cópias da mesma geometria numa chamada de desenho. Geometria e material vêm como filhos. */
export function Instances({ at, colors, shadow, children }: { at: Matrix4[]; colors?: string[]; shadow?: boolean; children: ReactNode }) {
  const ref = useRef<InstancedMesh>(null!)
  useLayoutEffect(() => {
    at.forEach((m, i) => {
      ref.current.setMatrixAt(i, m)
      if (colors) ref.current.setColorAt(i, new Color(colors[i]))
    })
    ref.current.instanceMatrix.needsUpdate = true
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true
    ref.current.computeBoundingSphere()
  }, [at, colors])
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, at.length]} castShadow={shadow} receiveShadow={shadow}>
      {children}
    </instancedMesh>
  )
}
