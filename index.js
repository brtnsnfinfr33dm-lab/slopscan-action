// Slopscan GitHub Action -- zero dependencies, node20 (global fetch).
// Posts a public repo to https://neeyau.app/api/scan and reports the findings.
const fs = require('fs');

const API = (process.env.INPUT_API || 'https://neeyau.app').replace(/\/+$/, '');
const repoInput = (process.env.INPUT_REPO || process.env.GITHUB_REPOSITORY || '').trim();
const maxFindings = parseInt(process.env.INPUT_MAX_FINDINGS || '0', 10) || 0;
const strict = String(process.env.INPUT_STRICT || 'false').toLowerCase() === 'true';

function setOutput(k, v) {
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);
}
function summary(md) {
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
  console.log(md);
}

async function withRetry(fn, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) {
      last = e;
      const c = e && e.cause ? ` (${e.cause.code || ''} ${e.cause.message || ''})`.trim() : '';
      console.log(`::warning::attempt ${i + 1}/${tries} failed: ${e && e.message}${c ? ' ' + c : ''}`);
      if (i < tries - 1) await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
    }
  }
  throw last;
}

(async () => {
  if (!repoInput) throw new Error('no repo given (set the repo input or run inside a repository)');
  const repoUrl = /^https?:\/\//i.test(repoInput)
    ? repoInput
    : 'https://github.com/' + repoInput.replace(/^\/+/, '');

  const res = await withRetry(() => fetch(API + '/api/scan', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ repo: repoUrl }),
  }));
  const text = await res.text();
  let payload;
  try { payload = JSON.parse(text); } catch { payload = null; }
  if (!res.ok || !payload) {
    throw new Error(`scan request failed (HTTP ${res.status}): ${text.slice(0, 300)}`);
  }

  // The API answers synchronously; fall back to polling if only a permalink comes back.
  let result = payload.result && payload.result.counts ? payload.result : (payload.counts ? payload : null);
  let permalink = payload.permalink || payload.url_report || '';
  if (!result) {
    const id = (payload.id || (permalink.match(/\/r\/([0-9a-f]{12})/) || [])[1]);
    if (!id) throw new Error('scan response had no report: ' + text.slice(0, 300));
    permalink = `${API}/r/${id}`;
    for (let i = 0; i < 20 && !result; i++) {
      const r = await fetch(`${API}/r/${id}.json`);
      if (r.ok) {
        const d = await r.json();
        result = d.result || d;
      } else {
        await new Promise((s) => setTimeout(s, 3000));
      }
    }
    if (!result) throw new Error('report not ready: ' + permalink);
  }

  const counts = result.counts || {};
  const total = result.total_findings != null
    ? result.total_findings
    : Object.values(counts).reduce((a, b) => a + (Number(b) || 0), 0);

  const rows = Object.entries(counts);
  let md = '## Slopscan audit\n\n';
  md += `**${result.repo || repoUrl}** — ${result.files ?? '?'} files, ${result.lines ?? '?'} lines\n\n`;
  if (rows.length) {
    md += '| finding | count |\n|---|---|\n';
    for (const [k, v] of rows.sort((a, b) => b[1] - a[1])) md += `| ${k} | ${v} |\n`;
    md += `| **total** | **${total}** |\n`;
  } else {
    md += `No findings (total: ${total}).\n`;
  }
  if (result.note) md += `\n> ${result.note}\n`;
  md += `\nFull report: ${permalink}\n`;
  summary(md);

  setOutput('total_findings', total);
  setOutput('report_url', permalink);

  if (maxFindings > 0 && total > maxFindings) {
    throw new Error(`${total} findings exceed max_findings=${maxFindings}`);
  }
})().catch((e) => {
  const msg = (e && e.message ? e.message : String(e));
  const c = e && e.cause ? ` [${e.cause.code || ''} ${e.cause.message || ''}]` : '';
  if (strict) {
    console.log('::error::' + msg + c);
    process.exit(1);
  }
  // Never break somebody's build because a free external scanner was unreachable.
  console.log('::warning::slopscan could not complete (' + msg + c + '). Skipping this check.');
  setOutput('total_findings', '');
  setOutput('report_url', '');
  process.exit(0);
});
