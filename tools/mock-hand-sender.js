// tools/mock-hand-sender.js
// Simple mock WebSocket hand data server for Fruit Slice (Stage 2)
// Streams two hands (L and R) at ~30 Hz with smooth sine / lissajous paths.
// Keyboard controls (stdin) let you toggle each hand and send command messages.

const { WebSocketServer } = require('ws');
const wss = new WebSocketServer({ port: 8765 });

let leftEnabled = true;
let rightEnabled = true;

// Helper to generate a value in [0,1] from a sine wave
function sine(val, period, offset = 0) {
  return (Math.sin((val / period) * 2 * Math.PI) + 1) / 2;
}

let startTime = Date.now();

function broadcastHand(hand, x, y) {
  const msg = {
    type: 'hand',
    source: 'mock',
    hand,
    x,
    y,
    pinch: false,
    t: Date.now(),
  };
  const data = JSON.stringify(msg);
  wss.clients.forEach((client) => {
    if (client.readyState === client.OPEN) client.send(data);
  });
}

function broadcastCmd(cmd) {
  const msg = { type: 'cmd', cmd };
  const data = JSON.stringify(msg);
  wss.clients.forEach((c) => {
    if (c.readyState === c.OPEN) c.send(data);
  });
}

// 30 Hz interval
setInterval(() => {
  const t = (Date.now() - startTime) / 1000; // seconds
  if (leftEnabled) {
    const x = sine(t, 5, 0); // slower horizontal sweep
    const y = sine(t, 3, Math.PI / 2); // vertical sweep
    broadcastHand('L', x, y);
  }
  if (rightEnabled) {
    // Lissajous pattern for right hand – different frequencies & phase
    const x = sine(t, 4, Math.PI / 4);
    const y = sine(t, 6, 0);
    broadcastHand('R', x, y);
  }
}, 1000 / 30);

console.log('Mock hand sender listening on ws://localhost:8765');
console.log('Controls:');
console.log('  1 – toggle left hand on/off');
console.log('  2 – toggle right hand on/off');
console.log('  p – send pause command');
console.log('  r – send resume command');
console.log('  c – send recenter command');
console.log('  s – send stop command');
console.log('  q – quit');

// Simple stdin handling (raw mode) for key presses
process.stdin.setRawMode(true);
process.stdin.resume();
process.stdin.setEncoding('utf8');
process.stdin.on('data', (key) => {
  if (key === '\u0003' || key === 'q') {
    console.log('Exiting mock sender');
    process.exit();
  }
  switch (key) {
    case '1':
      leftEnabled = !leftEnabled;
      console.log(`Left hand ${leftEnabled ? 'ON' : 'OFF'}`);
      break;
    case '2':
      rightEnabled = !rightEnabled;
      console.log(`Right hand ${rightEnabled ? 'ON' : 'OFF'}`);
      break;
    case 'p':
      broadcastCmd('pause');
      console.log('Sent pause');
      break;
    case 'r':
      broadcastCmd('resume');
      console.log('Sent resume');
      break;
    case 'c':
      broadcastCmd('recenter');
      console.log('Sent recenter');
      break;
    case 's':
      broadcastCmd('stop');
      console.log('Sent stop');
      break;
    default:
      // ignore other keys
      break;
  }
});
