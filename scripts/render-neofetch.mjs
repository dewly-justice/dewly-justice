import { writeFileSync, mkdirSync } from "node:fs";

const token = process.env.GH_TOKEN;
const login = process.env.GH_LOGIN;
const outDir = process.env.OUT_DIR ?? "assets";
const CODING_SINCE = new Date("2019-12-13");

const gql = async (query, variables = {}) => {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  return json.data;
};

const { user } = await gql(
  `query($login:String!){ user(login:$login){
    createdAt
    repositoriesContributedTo(contributionTypes:[COMMIT,PULL_REQUEST,PULL_REQUEST_REVIEW,ISSUE], includeUserRepositories:true){ totalCount }
    contributionsCollection{ contributionCalendar{ totalContributions weeks{ contributionDays{ contributionCount } } } }
  } }`,
  { login },
);

let allTime = 0;
for (let y = new Date(user.createdAt).getUTCFullYear(); y <= new Date().getUTCFullYear(); y++) {
  const { user: u } = await gql(
    `query($login:String!,$from:DateTime!,$to:DateTime!){ user(login:$login){ contributionsCollection(from:$from,to:$to){ contributionCalendar{ totalContributions } } } }`,
    { login, from: `${y}-01-01T00:00:00Z`, to: `${y}-12-31T23:59:59Z` },
  );
  allTime += u.contributionsCollection.contributionCalendar.totalContributions;
}

const langTotals = {};
let merged = 0, cursor = null;
do {
  const { search } = await gql(
    `query($q:String!,$after:String){ search(query:$q, type:ISSUE, first:100, after:$after){
      issueCount pageInfo{ hasNextPage endCursor }
      nodes{ ... on PullRequest{ repository{ languages(first:6, orderBy:{field:SIZE, direction:DESC}){ totalSize edges{ size node{ name } } } } } }
    } }`,
    { q: `is:pr author:${login} is:merged`, after: cursor },
  );
  merged = search.issueCount;
  for (const { repository: { languages } } of search.nodes) {
    if (!languages.totalSize) continue;
    for (const { size, node } of languages.edges) langTotals[node.name] = (langTotals[node.name] ?? 0) + size / languages.totalSize;
  }
  cursor = search.pageInfo.hasNextPage ? search.pageInfo.endCursor : null;
} while (cursor);
const topLangs = Object.entries(langTotals).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n).join(", ");

const cal = user.contributionsCollection.contributionCalendar;
const days = cal.weeks.flatMap((w) => w.contributionDays);
const activeDays = days.filter((d) => d.contributionCount > 0).length;
let longest = 0, run = 0;
for (const d of days) { run = d.contributionCount > 0 ? run + 1 : 0; longest = Math.max(longest, run); }

const now = new Date();
let months = (now.getFullYear() - CODING_SINCE.getFullYear()) * 12 + now.getMonth() - CODING_SINCE.getMonth();
if (now.getDate() < CODING_SINCE.getDate()) months--;
const uptime = `${Math.floor(months / 12)} years, ${months % 12} month${months % 12 === 1 ? "" : "s"}`;
const fmt = (n) => n.toLocaleString("en-US");

const LOGO = [
  "██╗      ██████╗██╗     ",
  "██║     ██╔════╝██║     ",
  "██║     ██║     ██║     ",
  "██║     ██║     ██║     ",
  "███████╗╚██████╗███████╗",
  "╚══════╝ ╚═════╝╚══════╝",
];

const WIDTH = 60;
const rows = [
  { title: "justice@vn" },
  { k: "OS", v: "macOS, Linux, Kubernetes" },
  { k: "Uptime", v: uptime },
  { k: "Host", v: "Da Nang, Vietnam" },
  { k: "Kernel", v: "Software Engineer" },
  { k: "Shell", v: "zsh, Claude Code" },
  {},
  { k: "Languages.Programming", v: topLangs },
  { k: "Languages.Real", v: "Vietnamese, English" },
  {},
  { title: "Contact" },
  { k: "X", v: "@lecongly02" },
  { k: "LinkedIn", v: "in/lecongly" },
  {},
  { title: "GitHub Stats" },
  { pair: [["Contributions", fmt(cal.totalContributions)], ["All time", fmt(allTime)]] },
  { pair: [["PRs merged", fmt(merged)], ["Repos", fmt(user.repositoriesContributedTo.totalCount)]] },
  { pair: [["Active days", fmt(activeDays)], ["Streak", `${longest}d`]] },
];

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const kv = (k, v, width, c) => {
  const dots = Math.max(2, width - k.length - v.length - 3);
  return `<tspan fill="${c.key}">${esc(k)}</tspan>:<tspan fill="${c.dots}"> ${".".repeat(dots)} </tspan><tspan fill="${c.value}">${esc(v)}</tspan>`;
};

const THEMES = {
  dark: { bg: "#0d1117", border: "#30363d", text: "#c9d1d9", key: "#ffa657", value: "#a5d6ff", dots: "#3d444d", logo: "#ffa657", shadow: "#6e3b0f", title: "#e6edf3" },
  light: { bg: "#f6f8fa", border: "#d0d7de", text: "#24292f", key: "#953800", value: "#0a3069", dots: "#c2cfde", logo: "#bc4c00", shadow: "#ffd8b5", title: "#1f2328" },
};

const FS = 14, LH = 21, CW = 8.43, PADX = 32, PADY = 38;
const infoX = PADX + LOGO[0].length * 13 + 44;
const W = Math.ceil(infoX + WIDTH * CW + PADX);
const H = PADY * 2 + (rows.length - 1) * LH + 6;
const logoY = PADY + Math.round(((rows.length - LOGO.length) / 2) * LH) - LH;

const render = (c) => {
  const info = rows.map((r, i) => {
    const y = PADY + i * LH;
    if (r.title) {
      const head = r.title === rows[0].title
        ? `<tspan fill="${c.title}" font-weight="700">${esc(r.title)}</tspan>`
        : `<tspan fill="${c.dots}">─ </tspan><tspan fill="${c.title}" font-weight="700">${esc(r.title)}</tspan>`;
      const used = r.title === rows[0].title ? r.title.length : r.title.length + 2;
      return `<text x="${infoX}" y="${y}">${head}<tspan fill="${c.dots}"> ${"─".repeat(WIDTH - used - 1)}</tspan></text>`;
    }
    if (r.k) return `<text x="${infoX}" y="${y}"><tspan fill="${c.dots}">. </tspan>${kv(r.k, r.v, WIDTH - 2, c)}</text>`;
    if (r.pair) {
      const half = Math.floor((WIDTH - 5) / 2);
      return `<text x="${infoX}" y="${y}"><tspan fill="${c.dots}">. </tspan>${kv(r.pair[0][0], r.pair[0][1], half, c)}<tspan fill="${c.dots}"> | </tspan>${kv(r.pair[1][0], r.pair[1][1], half, c)}</text>`;
    }
    return "";
  }).join("\n");
  const cw = 13, ch = 17, t = 2;
  const top = logoY - LH + 4;
  const logo = LOGO.flatMap((l, row) => [...l].map((g, col) => {
    const x = PADX + col * cw, y = top + row * ch, mx = x + cw / 2, my = y + ch / 2;
    if (g === "█") return `<rect x="${x}" y="${y}" width="${cw + 0.4}" height="${ch + 0.4}" fill="${c.logo}"/>`;
    const seg = { "═": [[x, my, x + cw, my]], "║": [[mx, y, mx, y + ch]],
      "╗": [[x, my, mx, my], [mx, my, mx, y + ch]], "╔": [[mx, y + ch, mx, my], [mx, my, x + cw, my]],
      "╝": [[x, my, mx, my], [mx, my, mx, y]], "╚": [[mx, y, mx, my], [mx, my, x + cw, my]] }[g];
    return seg ? seg.map(([a, b, d, e]) => `<line x1="${a}" y1="${b}" x2="${d}" y2="${e}" stroke="${c.shadow}" stroke-width="${t}" stroke-linecap="square"/>`).join("") : "";
  })).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace" font-size="${FS}px" fill="${c.text}">
<style>text{white-space:pre}</style>
<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="12" fill="${c.bg}" stroke="${c.border}"/>
${logo}
${info}
</svg>`;
};

mkdirSync(outDir, { recursive: true });
for (const [name, c] of Object.entries(THEMES)) writeFileSync(`${outDir}/neofetch-${name}.svg`, render(c));
console.log({ uptime, allTime, merged, topLangs, activeDays, longest, repos: user.repositoriesContributedTo.totalCount });
