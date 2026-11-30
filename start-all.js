// 터미널 하나로 터널(cloudflared) + 서버를 같이 켠다.  실행: npm run booth
//
// - 외부 주소는 ~/.cloudflared/config.yml 의 hostname 에서 읽어 PUBLIC_BASE_URL 로 넣는다.
//   (PUBLIC_BASE_URL 을 직접 지정했으면 그 값을 쓴다)
// - cloudflared 실행 파일은 CLOUDFLARED 환경 변수 → PATH → 다운로드 폴더 순으로 찾는다.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = os.homedir();
const configPath = process.env.CLOUDFLARED_CONFIG || path.join(home, '.cloudflared', 'config.yml');

function findCloudflared() {
  if (process.env.CLOUDFLARED) return process.env.CLOUDFLARED;
  const downloads = path.join(home, 'Downloads');
  for (const name of ['cloudflared-windows-amd64.exe', 'cloudflared-windows-386.exe', 'cloudflared.exe']) {
    const candidate = path.join(downloads, name);
    if (existsSync(candidate)) return candidate;
  }
  return 'cloudflared'; // PATH 에서 찾는다
}

function hostnameFromConfig() {
  if (!existsSync(configPath)) return null;
  const match = readFileSync(configPath, 'utf8').match(/^\s*-?\s*hostname:\s*["']?([^\s"'#]+)/m);
  return match ? match[1] : null;
}

if (!existsSync(configPath)) {
  console.error(`[booth] 터널 설정 파일이 없어요: ${configPath}`);
  console.error('[booth] README 의 "방법 B"대로 config.yml 을 먼저 만들어주세요.');
  process.exit(1);
}

if (!process.env.PUBLIC_BASE_URL) {
  const hostname = hostnameFromConfig();
  if (hostname) process.env.PUBLIC_BASE_URL = `https://${hostname}`;
}
console.log(`[booth] 외부 주소: ${process.env.PUBLIC_BASE_URL || '(없음 — config.yml 에 hostname 이 없어요)'}`);

const bin = findCloudflared();
console.log(`[booth] 터널 실행: ${bin}`);
// 기본 QUIC(UDP) 연결은 일부 네트워크에서 업로드가 중간에 끊긴다. HTTP/2(TCP)로 고정한다.
const tunnel = spawn(bin, ['tunnel', '--config', configPath, 'run'], {
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, TUNNEL_TRANSPORT_PROTOCOL: process.env.TUNNEL_TRANSPORT_PROTOCOL || 'http2' },
});

let stopping = false;
const relay = (stream) => {
  let rest = '';
  stream.on('data', (chunk) => {
    const lines = (rest + chunk).split(/\r?\n/);
    rest = lines.pop();
    for (const line of lines) if (line.trim()) console.log(`[tunnel] ${line}`);
  });
};
relay(tunnel.stdout);
relay(tunnel.stderr);

tunnel.on('error', (err) => {
  console.error(
    err.code === 'ENOENT'
      ? '[booth] cloudflared 를 찾지 못했어요. CLOUDFLARED 환경 변수에 실행 파일 경로를 넣어주세요.'
      : `[booth] 터널을 켜지 못했어요: ${err.message}`,
  );
  process.exit(1);
});
tunnel.on('exit', (code) => {
  if (stopping) return;
  console.error(`[booth] 터널이 꺼졌어요 (코드 ${code}). 위 [tunnel] 로그를 확인해주세요.`);
  process.exit(1);
});

const stop = () => {
  stopping = true;
  tunnel.kill();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
process.on('exit', () => tunnel.kill());

await import('./server.js');
