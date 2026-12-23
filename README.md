# Pife-Pafe Sunset

Pife de 2 a 4 jogadores em 3D, numa varanda de frente para o mar. React Three Fiber + WebSocket.

## Rodar

    npm install
    npm run dev      # http://localhost:5173
    npm test

Para testar sozinho, abra `?p=1`, `?p=2`… em abas diferentes: cada `p` é um jogador.

## Publicar na Vercel

    npm i -g vercel
    vercel link
    vercel integration add upstash   # ou outro Redis que forneça REDIS_URL (rediss://…)
    vercel deploy --prod

`REDIS_URL` (ou `KV_URL`) é obrigatória em produção: as instâncias da função não compartilham memória.
Sem ela, só o ambiente local funciona (estado em memória).

## Onde fica cada coisa

- `shared/cards.ts`: cartas, jogos e validação da batida
- `server/engine.ts`: regras e fases da partida, sem rede
- `server/store.ts`: Redis (gravação por versão + pub/sub) ou memória
- `api/ws.ts`: função WebSocket da Vercel
- `src/scene/`: varanda, mar, píer e mesa
