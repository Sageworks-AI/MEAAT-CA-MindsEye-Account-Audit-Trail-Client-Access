// Files a MindsEye scene through the filing layer (MEAAT-FL) before it is
// drawn: the engine computes, the filing layer arranges (order, labels,
// scale, and the laws it followed), the client draws. Pure: no DOM. Never
// changes an amount (rule F-PASS): every number comes from the engine pane,
// copied by the filing layer untouched. A pane the filing layer cannot arrange
// keeps the engine's order and says so; a paper is never hidden.

const RECEIPT_SCALE = 'month';

/** Arranges one pane; returns { pane, plan } where pane is ready to draw. */
async function filePane(filing, pane, scale) {
  const plan = await filing.arrange(pane, scale);
  if (plan && plan.ok) {
    const filed = {
      type: pane.type,
      title: plan.title,
      period: plan.period,
      columns: plan.columns,
      sections: plan.sections,
      ok: pane.ok,
      lit: pane.lit,
      scale: plan.scale,
      missing: plan.missing,
      extra: plan.extra,
      cites: plan.cites,
      layoutId: plan.layoutId,
      digest: plan.digest,
    };
    return { pane: filed, plan: { paper: pane.type, layoutId: plan.layoutId, digest: plan.digest, cites: plan.cites } };
  }
  const note = `no filing layout for ${pane.type} at ${scale}; shown in engine order`;
  const kept = { ...pane, cites: ['C-UNKNOWN'], note, layoutId: null, digest: null };
  return { pane: kept, plan: { paper: pane.type, layoutId: null, digest: null, cites: ['C-UNKNOWN'], note } };
}

/** Files a scene: returns { scene, filed } with every pane arranged by the filing layer. */
export async function fileScene(scene, filing, scale) {
  const manifest = filing && filing.manifest ? filing.manifest : {};
  const plans = [];
  const one = async (pane, s) => {
    const r = await filePane(filing, pane, s);
    plans.push(r.plan);
    return r.pane;
  };
  const main = scene.main ? await one(scene.main, scale) : scene.main;
  const sub = [];
  for (const p of scene.sub || []) sub.push(await one(p, scale));
  const receipt = scene.ledger && scene.ledger.receipt ? await one(scene.ledger.receipt, RECEIPT_SCALE) : null;
  const filedScene = {
    ...scene,
    main,
    sub,
    ledger: { ...(scene.ledger || {}), receipt },
    overlay: scene.overlay,
  };
  const filed = {
    ok: plans.every((p) => p.layoutId !== null),
    scale,
    manifestDigest: manifest.digest ?? null,
    brainDigest: manifest.brains && manifest.brains.a ? manifest.brains.a : null,
    plans,
  };
  return { scene: filedScene, filed };
}
