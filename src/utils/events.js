/**
 * Simple Server-Sent Events (SSE) hub to broadcast real-time content updates
 * whenever the admin or student mutates data.
 */
const clients = new Set();

function addClient(res) {
  clients.add(res);
  res.on('close', () => {
    clients.delete(res);
  });
}

function broadcast(event, payload = {}) {
  const data = JSON.stringify({ event, ...payload, timestamp: Date.now() });
  for (const client of clients) {
    try {
      client.write(`event: ${event}\ndata: ${data}\n\n`);
    } catch {
      clients.delete(client);
    }
  }
}

module.exports = {
  addClient,
  broadcast,
};
