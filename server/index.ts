import { startServer } from './app.ts'

const port = await startServer(Number(process.env.OLIVIA_PORT ?? 4747))
console.log(`OLIVIA em http://localhost:${port}`)
