#!/bin/bash
# js.sh EXPR (ada): one call of the window's own API; its answer as JSON text.
node --experimental-websocket --no-warnings /opt/lab/cdp.mjs 9222 eval "(async()=>{try{return JSON.stringify(await ($1))}catch(e){return 'ERR '+e}})()"
