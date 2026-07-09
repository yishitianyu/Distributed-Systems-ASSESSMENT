const { spawn } = require('child_process');

const processes = [
  spawn(process.execPath, ['server.js'], { stdio: 'inherit' }),
  spawn(process.execPath, ['client-server.js'], { stdio: 'inherit' }),
];

for (const child of processes) {
  child.on('exit', (code) => {
    for (const other of processes) {
      if (other !== child) {
        other.kill();
      }
    }
    process.exit(code ?? 0);
  });
}
