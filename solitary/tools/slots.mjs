// Shared browser slots: at most 3 software-rendered browsers on this box, and only when memory allows.
import fs from 'node:fs'; import path from 'node:path';
const dir = '/tmp/claude-0/s/263135059510/scratchpad/locks', N = 3, NEED_MB = 2600;
const avail = () => { try { return +/MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8'))[1] / 1024; } catch { return 1e9; } };
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
export async function browserSlot(maxWaitSec = 600) {
  fs.mkdirSync(dir, { recursive: true }); const t0 = Date.now(); let told = false;
  while ((Date.now() - t0) / 1000 < maxWaitSec) {
    if (avail() > NEED_MB) for (let i = 0; i < N; i++) {
      const f = path.join(dir, `browser${i}`);
      try { const fd = fs.openSync(f, 'wx'); fs.writeSync(fd, String(process.pid)); fs.closeSync(fd); const free = () => { try { if (fs.readFileSync(f, 'utf8') === String(process.pid)) fs.unlinkSync(f); } catch { /* gone */ } }; process.on('exit', free); return free; }
      catch { try { const pid = +fs.readFileSync(f, 'utf8'); if (pid && !alive(pid)) fs.unlinkSync(f); } catch { /* raced */ } }
    }
    if (!told) { told = true; console.log(`[slots] waiting for a browser slot or memory (${avail() | 0} MB free)`); }
    await new Promise(r => setTimeout(r, 700 + Math.random() * 600));
  }
  throw new Error('no browser slot in time: the machine is busy, try again later');
}
