// node build.mjs: puts the same head, menu and footer around every page in pages/
import { readFileSync, writeFileSync } from 'node:fs';
const site = 'https://mirharoon55.github.io/';
const pages = {
  'clear-invoice/index.html': ['Clear Invoice: invoices as PDF, made inside Google Sheets™', 'An add-on that turns rows in your spreadsheet into clean PDF invoices. One at a time for free, or a whole list at once.'],
  'clear-invoice/privacy.html': ['Privacy policy: Clear Invoice', 'What Clear Invoice reads, where it is kept, and what leaves your browser.'],
  'clear-invoice/terms.html': ['Terms of service: Clear Invoice', 'The terms for using Clear Invoice.'],
  'clear-invoice/support.html': ['Help: Clear Invoice', 'First steps, common questions and how to reach us.'],
};
for (const [file, [title, about]] of Object.entries(pages)) {
  const body = readFileSync('pages/' + file.split('/')[1], 'utf8').trimEnd();
  writeFileSync(file, `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${about}">
<link rel="canonical" href="${site}${file.replace('index.html', '')}">
<meta property="og:type" content="website">
<meta property="og:url" content="${site}${file.replace('index.html', '')}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${about}">
<meta property="og:image" content="${site}previews/clear-invoice.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="icon.png">
<link rel="stylesheet" href="../site.css">
</head>
<body>
<header><a class="name" href="./"><img src="icon.png" alt="">Clear Invoice</a><a href="support.html">Help</a><a href="privacy.html">Privacy</a><a href="terms.html">Terms</a></header>
<main>
${body}
</main>
<footer><span>Clear Invoice, by Haroon Shahzad</span><a href="mailto:aiconceptshq@gmail.com">aiconceptshq@gmail.com</a><a href="../">More tools</a></footer>
</body>
</html>
`);
}

// The pages people may search for. Each project page lives in its own repository, under the same address.
const found = ['', 'amazon-profit-check/', '1099-check/', 'slow-query-clinic/', 'ai-app-check/', 'clear-invoice/', 'clear-invoice/support.html', 'phone-assistant/', 'ai-illustrations/'];
writeFileSync('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${found.map((page) => `<url><loc>${site}${page}</loc></url>`).join('\n')}
</urlset>
`);
writeFileSync('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${site}sitemap.xml\n`);
