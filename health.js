const http = require('node:http');

function startHealthServer(isReady, port = Number(process.env.PORT || 3000)) {
  const server = http.createServer((req, res) => {
    const path = (req.url || '').split('?')[0];
    if (!['GET', 'HEAD'].includes(req.method) || !['/', '/healthz'].includes(path)) {
      res.writeHead(404).end();
      return;
    }
    const ready = Boolean(isReady());
    res.writeHead(ready ? 200 : 503, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(req.method === 'HEAD' ? undefined : ready ? 'OK\n' : 'Not ready\n');
  });
  server.listen(port, '0.0.0.0', () => console.log(`Health server listening on ${server.address().port}`));
  return server;
}

module.exports = { startHealthServer };
