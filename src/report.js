function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

export function renderReport(manifest, log, patch) {
  const success = manifest.result.exitCode === 0;
  const status = success ? 'COMMAND PASSED' : 'FAILURE CAPTURED';
  const warningHtml = manifest.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ReproPack · ${escapeHtml(manifest.project.name)}</title>
<style>
:root{color-scheme:dark;--bg:#0b1020;--panel:#121a2e;--line:#26334f;--text:#eef3ff;--muted:#91a0bd;--accent:#78f0c2;--bad:#ff8e9e}*{box-sizing:border-box}body{margin:0;background:radial-gradient(circle at 85% -10%,#253b68 0,transparent 38%),var(--bg);color:var(--text);font:15px/1.65 ui-sans-serif,system-ui,-apple-system,Segoe UI,sans-serif}main{max-width:1040px;margin:auto;padding:56px 28px}header{display:flex;justify-content:space-between;gap:24px;align-items:flex-start;border-bottom:1px solid var(--line);padding-bottom:32px}.brand{font-weight:800;letter-spacing:.12em;color:var(--accent)}h1{font-size:clamp(30px,6vw,54px);line-height:1.06;margin:18px 0 12px;letter-spacing:-.04em}.sub{color:var(--muted);max-width:660px}.badge{white-space:nowrap;padding:8px 13px;border-radius:99px;background:${success ? '#153c35' : '#462638'};color:${success ? 'var(--accent)' : 'var(--bad)'};font-size:12px;font-weight:800;letter-spacing:.06em}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin:26px 0}.card,section{background:color-mix(in srgb,var(--panel) 92%,transparent);border:1px solid var(--line);border-radius:16px}.card{padding:18px}.label{font-size:11px;text-transform:uppercase;letter-spacing:.12em;color:var(--muted)}.value{font-size:18px;font-weight:700;margin-top:5px;overflow-wrap:anywhere}section{padding:22px;margin-top:16px}h2{font-size:16px;margin:0 0 14px}code,pre{font-family:ui-monospace,SFMono-Regular,Consolas,monospace}code{color:var(--accent);overflow-wrap:anywhere}pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:460px;overflow:auto;background:#080d18;border-radius:10px;padding:16px;color:#c8d4e9;font-size:12px}.warnings{color:#ffd494}footer{margin-top:28px;color:var(--muted);font-size:12px}@media(max-width:680px){main{padding:30px 18px}.grid{grid-template-columns:1fr}header{flex-direction:column}.badge{order:-1}}
</style></head><body><main>
<header><div><div class="brand">● REPROPACK</div><h1>A runnable receipt.<br>Not another log dump.</h1><div class="sub">${escapeHtml(manifest.project.name)} · captured ${escapeHtml(manifest.createdAt)}<br>Verify in a clean checkout. Compare the real exit code. Keep the evidence.</div></div><div class="badge">${status}</div></header>
<div class="grid"><div class="card"><div class="label">Exit code</div><div class="value">${manifest.result.exitCode ?? 'signal'} / ${manifest.result.durationMs} ms</div></div><div class="card"><div class="label">Runtime</div><div class="value">${escapeHtml(manifest.environment.node)} · ${escapeHtml(manifest.environment.platform)}</div></div><div class="card"><div class="label">Base commit</div><div class="value"><code>${escapeHtml(manifest.source.commit.slice(0, 12))}</code></div></div></div>
<section><h2>Replay command</h2><code>repropack verify ${escapeHtml(manifest.project.name)}.repropack</code><h2 style="margin-top:22px">Recorded command</h2><pre>$ ${escapeHtml(manifest.run.command)}</pre></section>
<section><h2>Captured output · secrets redacted</h2><pre>${escapeHtml(log)}</pre></section>
<section><h2>Source change</h2><pre>${escapeHtml(patch || 'No tracked source changes.')}</pre></section>
${warningHtml ? `<section><h2>Warnings</h2><ul class="warnings">${warningHtml}</ul></section>` : ''}
<footer>Format repropack/v1 · SHA-256 integrity checked · This report is standalone and makes no network requests.</footer>
</main></body></html>`;
}
