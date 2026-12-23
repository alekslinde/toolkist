# Security Policy

## How Toolkist handles your data

Toolkist's tools process your input in your browser. There is no backend file processing — images, PDFs, fonts and JWTs you give a tool are not uploaded. These are the exceptions and the server-side components:

- A Cloudflare Worker that serves static assets and keeps usage totals (`/u`, `/pv`) — a number per tool, with nothing about the visitor.
- Error events (`/ev`) from some tools: an error code, tool name, size range, file type, duration and browser family, stored with a shortened hash of the IP address and deleted after 90 days. Never file contents, filenames or messages.
- The Prompt Token Saver's "Report it" form (`/feedback`), which sends the prompt, the compressed result and any note, only when submitted. Reports are deleted after 90 days.
- Links pasted into an upload area, which are fetched directly and then, if that fails, through a third-party proxy (`api.allorigins.win`, then `api.codetabs.com`).
- The Brand Assets Extractor, which fetches a URL you supply, directly where the site allows it and otherwise through a third party (`r.jina.ai`, then `api.allorigins.win` / `api.codetabs.com`), so it can read that site's markup from the browser. The page URL you enter, and those of its stylesheets, are sent; page source you paste or load is read in the browser; file uploads are never involved.
- Cloudflare Web Analytics, added to every page by Cloudflare: page address, referrer, load timings, and browser and operating system versions. It sets no cookies.

Usage totals and error events can be turned off at [toolkist.app/legal#privacy](https://toolkist.app/legal#privacy), and are off when the browser sends Do Not Track or Global Privacy Control. Neither stops Cloudflare Web Analytics.

If you find a tool sending data somewhere it shouldn't, that's a security bug — please report it (see below).

## Reporting a vulnerability

Please **do not open a public issue** for security vulnerabilities. Instead:

1. Open a GitHub issue titled something generic (e.g. "Security contact needed") without details, **or**
2. Use GitHub's [private vulnerability reporting](https://github.com/alekslinde/toolkist/security/advisories/new) for this repository, if enabled.

Include:

- The affected tool/page and URL.
- Steps to reproduce.
- What you'd expect vs. what actually happens (e.g. "input data was sent to X when it should stay local").

We'll acknowledge reports as soon as possible and aim to ship a fix promptly given this is a small, single-maintainer project — response times are best-effort, not SLA-backed.

## Scope

In scope:
- Any client-side tool sending user input/output somewhere other than the user's own browser without clear disclosure.
- XSS, injection, or other vulnerabilities in the site itself.
- Issues with the Cloudflare Worker (`worker/counter.js`).

Out of scope:
- The JWT decoder not verifying signatures — this is intentional (decode-only, documented on the page).
- Behavior of the third-party services Brand Assets Extractor fetches through (report upstream to the operator).
