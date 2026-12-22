---
name: check
description: Run every Room Analyzer check (tests, build, browser, accessibility, known vulnerabilities) and explain the result in plain language. Use before committing or when asked whether the project works.
---

Run these and read the full output:

1. `npm test`
2. `npm run build`
3. `npm run e2e`
4. `npm audit --audit-level=high`

Report each as passed or failed. For a failure, say what a person using the app would notice, then the cause. Don't change code, skip a test or loosen a check unless asked.
