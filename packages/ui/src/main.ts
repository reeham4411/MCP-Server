import { createUiServer } from './server.ts';

const port = Number(process.env.PORT ?? 4000);

createUiServer()
  .on('error', (error) => {
    console.error(`Could not start on port ${port}: ${error.message}`);
    process.exit(1);
  })
  // Local only: other computers on the network cannot open it.
  .listen(port, '127.0.0.1', () => {
    console.log(`\n  Open this in your browser:  http://localhost:${port}\n  Press Ctrl+C here to stop.\n`);
  });
