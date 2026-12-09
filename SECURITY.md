# Security policy

konteyCodey handles people's GitHub tokens, optional Anthropic API keys and their practice history. Security reports are welcome and taken seriously.

## Reporting a vulnerability

**Do not open a public issue.** Report privately through GitHub: the repository's **Security** tab → **Report a vulnerability**. If that button is missing, open an issue that says only "I have a security report, please enable private reporting", with no details.

Please include:

- what an attacker could do, and under which conditions;
- steps to reproduce, or a proof of concept;
- the konteyCodey version (`chrome://extensions` shows it).

You can expect a first reply within 7 days. Fixed issues are credited in the release notes unless you prefer otherwise.

## Scope

In scope: the extension in this repository, its build and release workflows, and the documentation's security advice.

Especially:

- token or key exposure (storage, logs, messages, network);
- a web page reading or changing konteyCodey's data, or driving the extension;
- konteyCodey acting on a platform page by itself;
- injection through question text, notes or AI output;
- page samples keeping personal data that the cleaner should have removed.

Out of scope: bugs in Chrome, GitHub, Anthropic or the coding platforms themselves; attacks that need malware already on the user's computer.

## Supported versions

Only the latest release gets security fixes.

How konteyCodey is built to be safe: [docs/05-security.md](docs/05-security.md).
