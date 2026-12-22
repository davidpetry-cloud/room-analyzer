---
name: add-material
description: Add a wall, floor, ceiling, curtain or absorber material to Room Analyzer with sourced absorption values. Use when someone wants a material that isn't in the list.
---

1. Ask for, or find, a published source with absorption coefficients at 125, 250, 500, 1000, 2000 and 4000 Hz. A manufacturer's test report or a textbook table is fine. Never estimate a missing band. If there is no source, stop and say so.
2. Check that the source allows its data to be reused, and add any required credit to `THIRD_PARTY_NOTICES.md`.
3. Add the entry to `src/data/materials.ts` in the right group, with the source in a comment. Give it a plain label that names thickness and mounting. Never change an existing `id`, because saved projects refer to it.
4. If a value is above 1.0, which lab tests can produce, use 1.0 and say so in the comment.
5. Add a test, then run `/check`.
