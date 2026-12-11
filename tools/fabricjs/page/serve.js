#!/usr/bin/env node
/* The forty lines of static server the headless run needs.
 *
 *   node tools/fabricjs/page/serve.js --root . --port 8099
 *
 * `fabricjs.html` fetches its bundle and its client by relative URL, so a browser has to reach both
 * over HTTP: opening the file from disk gives `file://` origins where fetch, blob URLs and workers
 * all behave differently from what a person sees on the deployed page. This serves the checkout
 * as it is, so the run is the same path as production — no bundling step, no rewriting.
 *
 * No dependencies, on purpose: the browser run happens inside a workflow that has already spent
 * its time on Chromium, and a server that needs its own install is one more thing to go wrong.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.tsv': 'text/tab-separated-values; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.epk': 'application/octet-stream',
  '.jar': 'application/java-archive',
  '.png': 'image/png',
  '.zip': 'application/zip'
};

function main(argv) {
  const args = argv.slice(2);
  const value = (flag, fallback) => {
    const at = args.indexOf(flag);
    return at >= 0 && args[at + 1] ? args[at + 1] : fallback;
  };
  const root = path.resolve(value('--root', process.cwd()));
  const port = Number(value('--port', '8099'));
  const host = value('--host', '127.0.0.1');
  const quiet = args.includes('--quiet');

  const server = http.createServer((request, response) => {
    const asked = decodeURIComponent(String(request.url || '/').split('?')[0]);
    const file = path.resolve(root, '.' + (asked === '/' ? '/index.html' : asked));

    /* nothing outside the root, whatever the URL says */
    if (file !== root && !file.startsWith(root + path.sep)) {
      response.writeHead(403).end('outside the root');
      return;
    }

    fs.stat(file, (error, stat) => {
      if (error || !stat.isFile()) {
        if (!quiet) console.log('404 ' + asked);
        response.writeHead(404, { 'content-type': 'text/plain' }).end('not found: ' + asked);
        return;
      }
      if (!quiet) console.log('200 ' + asked + ' (' + stat.size + ' bytes)');
      response.writeHead(200, {
        'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'content-length': stat.size,
        /* a client is a build artifact that changes under the same name when the build is rerun */
        'cache-control': 'no-store',
        'access-control-allow-origin': '*'
      });
      fs.createReadStream(file).pipe(response);
    });
  });

  server.listen(port, host, () => {
    console.log('serving ' + root + ' on http://' + host + ':' + port + '/');
    /* the driver waits for this line rather than sleeping and hoping */
    console.log('READY');
  });
}

main(process.argv);
