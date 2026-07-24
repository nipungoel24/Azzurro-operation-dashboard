const { Client } = require('ssh2');
const fs = require('fs');
const conn = new Client();

function run(cmd, label) {
  return new Promise((resolve) => {
    console.log(`\n[${label}]`);
    conn.exec(cmd, (err, stream) => {
      if (err) { console.error('ERR:', err.message); resolve(''); return; }
      let out = '';
      stream.on('data', d => { out += d.toString(); process.stdout.write(d.toString()); });
      stream.stderr.on('data', d => { out += d.toString(); process.stdout.write(d.toString()); });
      stream.on('close', () => resolve(out));
    });
  });
}

async function main() {
  await new Promise((resolve, reject) => {
    conn.on('ready', resolve).on('error', reject);
    conn.connect({
      host: '45.76.122.112', port: 22, username: 'nipun',
      privateKey: fs.readFileSync('C:\\Users\\Nipun\\.ssh\\id_ed25519'),
      readyTimeout: 15000,
    });
  });
  console.log('Connected!');

  await run('grep listen_addresses /etc/postgresql/17/main/postgresql.conf', 'listen_addresses');
  await run('ss -tlnp | grep 5432', 'port 5432');
  await run('grep -v "^#" /etc/postgresql/17/main/pg_hba.conf | grep -v "^$" 2>&1 || echo "no pg_hba access"', 'pg_hba (non-comment)');

  conn.end();
  process.exit(0);
}

main().catch(e => { console.error('Fatal:', e.message); process.exit(1); });
