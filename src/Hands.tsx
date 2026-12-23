/** Mãos em primeira pessoa: o braço fica atrás do leque e o polegar por cima. */
export function Arms({ skin, layer }: { skin: string; layer: 'back' | 'front' }) {
  return (
    <>
      {['left', 'right'].map((side) => (
        <svg key={side} className={`arm ${side} ${layer}`} viewBox="0 0 200 260" aria-hidden style={{ color: skin }}>
          {layer === 'back' ? (
            <>
              <path className="ink fill" d="M-4 264C6 200 22 156 42 122 58 94 84 80 112 82L176 96 176 172C142 182 122 200 116 264Z" />
              <path className="shade" d="M176 140C138 146 104 172 92 264L116 264C122 200 142 182 176 172Z" />
            </>
          ) : (
            <>
              <path className="fill" d="M58 168C56 140 74 122 98 100 112 87 126 70 142 73 158 77 157 96 146 111 131 131 126 150 106 172 92 187 62 188 58 168Z" />
              <path className="shade" d="M154 88C154 98 150 105 146 111 131 131 126 150 106 172 100 179 90 182 82 182 108 160 126 126 154 88Z" />
              <path className="ink" d="M68 134C76 121 86 111 98 100 112 87 126 70 142 73 158 77 157 96 146 111 131 131 126 150 106 172" />
              <path className="nail" d="M133 82C140 76 149 80 149 88 148 95 141 101 135 100 129 98 128 88 133 82Z" />
            </>
          )}
        </svg>
      ))}
    </>
  )
}
