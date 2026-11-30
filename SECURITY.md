# Security

PixelPhantΩ Studio handles people's own footage, so security problems are taken seriously and fixed first.

## Reporting a problem privately

Please don't report a security problem in a public issue. Instead, use GitHub's private reporting:

1. Go to the repository's **Security** tab.
2. Click **Report a vulnerability**.
3. Describe what you found and how to make it happen again.

Only the maintainer sees the report until it's fixed, and the answer comes there too.

Please don't include personal footage. If a particular file is needed, make a short test file that shows the problem.

## What counts

Anything that could expose someone's footage or break PixelPhantΩ Studio's promises, for example:

- the app making a network request of any kind;
- a media file changed when the app only imports, plays or exports it;
- a project, export or caption file written outside the place the person chose;
- a project or caption file that makes the app run code, or read files it wasn't asked to;
- a damaged media, project, LUT or caption file that crashes the app instead of showing a plain message.

## Which versions

Fixes go into the newest version. Releases are listed on the repository's **Releases** page.
