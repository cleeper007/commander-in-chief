export default async function (a) {
  const openIds = () => a.js(`[...document.querySelectorAll('.overlay:not(.hidden)')].map(o=>o.id)`);
  await a.rec(true); a.mark('title');
  await a.delay(3000);
  await a.js(`(()=>{const h=document.querySelector('input[name="difficulty"][value="hard"]'); h.checked=true; document.getElementById('btn-start').click()})()`);
  a.mark('board'); await a.delay(3000);
  const frag = async (id, pick) => {
    a.mark('strike:' + id);
    await a.js(`UI.openStrikeModal(Game.G, TARGETS.find(t=>t.id==='${id}'))`);
    await a.delay(1400);
    await a.js(`document.querySelectorAll('#strike-packages .pkg-option')[${pick}].click()`);
    await a.delay(1600);
    await a.shot('strike-' + id);
    await a.click('#btn-confirm-strike');
    await a.delay(1800);
    const o = await openIds(); if (o.length) console.log('after strike open', o);
  };
  await frag('ad-tehran', 0);
  await frag('natanz', 0);
  await frag('irgc-hq', 0);
  await frag('naval-bandar', 0);
  await a.shot('board-fragged');
  a.mark('endturn');
  await a.click('#btn-end-turn');
  // watch resolution, acknowledging dialogs with dwell
  for (let i = 0; i < 90; i++) {
    await a.delay(1000);
    const o = await openIds();
    if (o.length) {
      a.mark('overlay:' + o.join(','));
      await a.shot('ov-' + i + '-' + o[0]);
      await a.delay(3500);
      const b = await a.js(`(()=>{const o=document.querySelector('.overlay:not(.hidden)'); const b=o.querySelector('.modal-footer .btn-primary:not(.hidden), .btn-primary:not(.hidden), .btn-danger:not(.hidden), .modal-close'); if(b){b.click(); return b.id||b.textContent}})()`);
      console.log(i, o, '->', b);
    } else if (i % 5 === 0) await a.shot('res-' + i);
    const t = await a.js('Game.G.turn'); if (t >= 2 && !(await openIds()).length && i > 10) { a.mark('turn2'); break; }
  }
  await a.delay(2000);
}
