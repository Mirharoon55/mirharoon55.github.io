// node build.mjs: puts the same head, menu and footer around every page in pages/
import { readFileSync, writeFileSync } from 'node:fs';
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
