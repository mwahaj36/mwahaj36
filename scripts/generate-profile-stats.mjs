import { mkdirSync, writeFileSync } from 'node:fs';

const username = 'mwahaj36';
const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;
if (!token) throw new Error('Set GITHUB_TOKEN (or GH_TOKEN) before running this script.');

const to = new Date();
const from = new Date(to);
from.setUTCFullYear(from.getUTCFullYear() - 1);
const query = `query($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    contributionsCollection(from: $from, to: $to) {
      totalCommitContributions
      totalIssueContributions
      totalPullRequestContributions
      totalRepositoriesWithContributedCommits
    }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
      nodes {
        stargazerCount
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name color } }
        }
      }
    }
  }
}`;

const response = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: {
    authorization: `Bearer ${token}`,
    'content-type': 'application/json',
    'user-agent': 'mwahaj36-profile-stats',
  },
  body: JSON.stringify({
    query,
    variables: { login: username, from: from.toISOString(), to: to.toISOString() },
  }),
});
if (!response.ok) throw new Error(`GitHub API returned ${response.status}: ${await response.text()}`);
const result = await response.json();
if (result.errors?.length) throw new Error(`GitHub GraphQL error: ${result.errors.map((error) => error.message).join('; ')}`);
const user = result.data?.user;
if (!user) throw new Error(`GitHub user not found: ${username}`);

const contributions = user.contributionsCollection;
const repositories = user.repositories.nodes;
const stars = repositories.reduce((sum, repository) => sum + repository.stargazerCount, 0);
const languageTotals = new Map();
for (const repository of repositories) {
  for (const { size, node } of repository.languages.edges) {
    const existing = languageTotals.get(node.name) ?? { size: 0, color: node.color ?? '#8b949e' };
    existing.size += size;
    languageTotals.set(node.name, existing);
  }
}
const languages = [...languageTotals.entries()]
  .map(([name, data]) => ({ name, ...data }))
  .sort((a, b) => b.size - a.size)
  .slice(0, 6);
const languageBytes = [...languageTotals.values()].reduce((sum, language) => sum + language.size, 0);
const escapeXml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
})[character]);
const number = (value) => new Intl.NumberFormat('en-US').format(value);
const period = `${from.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })} – ${to.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })}`;

const statRows = [
  ['Total stars earned', stars],
  ['Commits · last 12 months', contributions.totalCommitContributions],
  ['Pull requests · last 12 months', contributions.totalPullRequestContributions],
  ['Issues · last 12 months', contributions.totalIssueContributions],
  ['Repositories contributed to', contributions.totalRepositoriesWithContributedCommits],
];
const statsRowsSvg = statRows.map(([label, value], index) => {
  const y = 104 + index * 36;
  return `<text x="42" y="${y}" class="label">${escapeXml(label)}</text><text x="382" y="${y}" class="value" text-anchor="end">${number(value)}</text>`;
}).join('');
const statsSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="700" height="290" viewBox="0 0 700 290" role="img" aria-labelledby="title desc">
<title id="title">Muhammad Wahaj's GitHub stats</title><desc id="desc">Stars earned and contribution totals for the last 12 months, ${escapeXml(period)}.</desc>
<style>text{font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,sans-serif}.title{font-size:25px;font-weight:650;fill:#ff4d9d}.label{font-size:16px;font-weight:600;fill:#a8fff3}.value{font-size:17px;font-weight:750;fill:#f4f1ff}.muted{font-size:12px;fill:#9d9aac;letter-spacing:.7px}</style>
<rect x="1" y="1" width="698" height="288" rx="12" fill="#151320" stroke="#d5d2df" stroke-width="1.5"/>
<text x="38" y="47" class="title">Muhammad Wahaj's GitHub Stats</text><text x="40" y="72" class="muted">${escapeXml(period.toUpperCase())}</text>
${statsRowsSvg}
<circle cx="565" cy="169" r="65" fill="none" stroke="#372335" stroke-width="11"/><circle cx="565" cy="169" r="65" fill="none" stroke="#ff4d9d" stroke-width="11" stroke-linecap="round" stroke-dasharray="270 408" transform="rotate(-90 565 169)"/><circle cx="565" cy="169" r="49" fill="#1d1a2b"/>
<text x="565" y="166" text-anchor="middle" style="font:700 22px ui-sans-serif,system-ui;fill:#a8fff3">GH</text><text x="565" y="188" text-anchor="middle" class="muted">PROFILE</text>
</svg>`;

const barX = 34;
const barY = 87;
const barWidth = 382;
const barHeight = 12;
let offset = 0;
const segments = languages.map((language) => {
  const width = languageBytes ? (language.size / languageBytes) * barWidth : 0;
  const segment = `<rect x="${(barX + offset).toFixed(2)}" y="${barY}" width="${width.toFixed(2)}" height="${barHeight}" fill="${escapeXml(language.color)}"/>`;
  offset += width;
  return segment;
}).join('');
const languageLabels = languages.map((language, index) => {
  const column = index < 3 ? 0 : 1;
  const row = index % 3;
  const x = column === 0 ? 34 : 236;
  const y = 143 + row * 39;
  const percentage = languageBytes ? (language.size / languageBytes) * 100 : 0;
  return `<circle cx="${x + 6}" cy="${y - 5}" r="6" fill="${escapeXml(language.color)}"/><text x="${x + 20}" y="${y}" class="language">${escapeXml(language.name)}</text><text x="${column === 0 ? 211 : 419}" y="${y}" class="percent" text-anchor="end">${percentage.toFixed(1)}%</text>`;
}).join('');
const languageSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="450" height="250" viewBox="0 0 450 250" role="img" aria-labelledby="title desc">
<title id="title">Most used languages</title><desc id="desc">The six most used programming languages across public, non-fork repositories.</desc>
<style>text{font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,sans-serif}.title{font-size:24px;font-weight:650;fill:#ff4d9d}.language{font-size:14px;font-weight:600;fill:#a8fff3}.percent{font-size:13px;font-weight:600;fill:#f4f1ff}</style>
<rect x="1" y="1" width="448" height="248" rx="12" fill="#151320" stroke="#d5d2df" stroke-width="1.5"/>
<text x="34" y="48" class="title">Most Used Languages</text>
<defs><clipPath id="bar"><rect x="${barX}" y="${barY}" width="${barWidth}" height="${barHeight}" rx="6"/></clipPath></defs><g clip-path="url(#bar)">${segments}</g>
${languageLabels}
</svg>`;

mkdirSync('generated', { recursive: true });
writeFileSync('generated/stats.svg', statsSvg);
writeFileSync('generated/top-langs.svg', languageSvg);
console.log(`Generated profile cards for ${username}: ${number(stars)} stars, ${languages.length} languages.`);
