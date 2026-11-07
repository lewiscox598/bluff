// Local proxy. Holds the API keys so the extension never sees them.
// Skeleton: accepts websocket connections from the extension and does nothing with them yet.

import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';

const HOST = '127.0.0.1';
const PORT = 8787;

// Any website can open a websocket to localhost, so binding to 127.0.0.1 is not enough to protect
// the keys. Only a chrome-extension:// origin may connect, and a missing Origin is refused.
function isAllowedOrigin(origin) {
  return typeof origin === 'string' && origin.startsWith('chrome-extension://');
}

const server = createServer((request, response) => {
  response.writeHead(426, { 'Content-Type': 'text/plain' });
  response.end('Websocket connections only.\n');
});

const sockets = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  if (!isAllowedOrigin(request.headers.origin)) {
    console.log(`Refused connection from origin: ${request.headers.origin ?? '(none)'}`);
    socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }

  sockets.handleUpgrade(request, socket, head, (client) => {
    sockets.emit('connection', client, request);
  });
});

sockets.on('connection', (client, request) => {
  console.log(`Connected: ${request.headers.origin}`);
  client.on('close', () => console.log('Disconnected'));
});

server.listen(PORT, HOST, () => {
  console.log(`Listening on ${HOST}:${PORT}`);
});
