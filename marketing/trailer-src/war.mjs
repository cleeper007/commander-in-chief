export default async function (a) {
  const openIds = () => a.js(`[...document.querySelectorAll('.overlay:not(.hidden)')].map(o=>o.id)`);
  await a.js(`(()=>{const h=document.querySelector('input[name="difficulty"][value="hard"]'); h.checked=true; document.getElementById('btn-start').click()})()`);
  await a.delay(1500);
  const fragSome = async (n) => a.js(`(()=>{let done=0; for(const t of TARGETS.filter(t=>t.hp>0&&!Game.barred(t)).sort(()=>Math.random()-.5)){ if(done>=${n}) break; UI.openStrikeModal(Game.G,t); const o=document.querySelector('#strike-packages .pkg-option'); if(!o){document.querySelector('#strike-modal [data-close]').click(); continue;} o.click(); const b=document.getElementById('btn-confirm-strike'); if(b.disabled){document.querySelector('#strike-modal [data-close]').click(); continue;} b.click(); done++; } return done})()`);
  const playTurn = async (tag, dwell = 2500, maxs = 120) => {
    a.mark('endturn:' + tag);
    await a.click('#btn-end-turn');
    const start = await a.js('Game.G.turn');
    for (let i = 0; i < maxs; i++) {
      await a.delay(1000);
      const o = await openIds();
      if (o.length) {
        a.mark('overlay:' + o[0]);
        await a.shot(`${tag}-ov${i}-${o[0]}`);
        await a.delay(dwell);
        const b = await a.js(`(()=>{const o=document.querySelector('.overlay:not(.hidden)'); if(!o) return; const b=o.querySelector('#btn-nuclear-stand-down, .modal-footer .btn-primary:not(.hidden), .btn-primary:not(.hidden), .btn-danger:not(.hidden), .modal-close'); if(b){b.click(); return b.id||b.textContent}})()`);
        console.log(tag, i, o, '->', b);
      } else if (i % 6 === 0) await a.shot(`${tag}-r${i}`);
      if ((await a.js('Game.G.turn')) > start && !(await openIds()).length && i > 3) break;
      if (await a.js('Game.G.over')) { a.mark('over'); break; }
    }
  };
  // fast-forward turns 1-3 unrecorded
  for (let t = 1; t <= 4; t++) { console.log('frag', await fragSome(5)); await playTurn('ff' + t, 200); }
  await a.rec(true);
  a.mark('rec-start');
  console.log('frag', await fragSome(5)); await a.delay(1500);
  await playTurn('t5', 3000);
  console.log('frag', await fragSome(5));
  await a.js(`Game.G.breakout.progress = Game.G.breakout.need - 0.01`);
  await playTurn('t6', 6000, 200);
  await a.delay(2000);
}
