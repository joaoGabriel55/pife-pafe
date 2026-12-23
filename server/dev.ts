import server from '../api/ws.js'

const port = Number(process.env.PORT ?? 3001)
server.listen(port, () => console.log(`ws em :${port} (${process.env.REDIS_URL ? 'redis' : 'memória'})`))
