# Release Checklist (Technical Person)

Use this checklist every time you publish a new version of BalanceQuest.

1. **Bump the version together in both files:**
   - Update `VERSION` and `BUILD_DATE` in `src/core/version.js`.
   - Update `VERSION.txt` to match `VERSION` exactly (one line, no extra text).
2. **Update `CHANGELOG.md`:**
   - Add a new heading `## <version> (<YYYY-MM-DD>)` at the top with a short, plain list of what changed.
3. **Run automated checks:**
   - `npm run smoke`
   - `npx --yes eslint@8 --no-eslintrc --env browser,es2022 --parser-options=ecmaVersion:2022,sourceType:module --rule "no-undef:error" src`
   - `npm run build`
   - `npm run build:clinic`
4. **Verify on a Windows machine:**
   - Run `3_CHECK_EVERYTHING.bat` and confirm no unexpected `FIX THIS` or `STOP` errors appear.
5. **Commit and push:**
   - Commit the updated files (including `VERSION.txt`, `src/core/version.js`, `CHANGELOG.md`) and push to GitHub.
6. **Create a GitHub Release:**
   - On GitHub, go to **Releases -> Draft a new release**.
   - Create tag `v<version>` (for example `v0.9.1`).
   - Copy the title and release notes from `CHANGELOG.md`.
   - Publish the release.
   - **Never edit a published release.** If you need a fix, publish a new release with a higher version number instead.
7. **What to tell the student / clinic helper:**
   - "Close the two black windows if they are open."
   - "Double-click `UPDATE.bat` and wait until it prints `DONE`."
   - "After that, run `2_START_SESSION.bat` as usual."
8. **How to roll back a bad release:**
   - Option A (quickest): Delete the bad Release on GitHub so `releases/latest` points to the previous working release. (Machines that already updated will need Option B.)
   - Option B (safest for already-updated machines): Publish the previous working code as a new GitHub Release with a higher version number (for example `0.9.2`) so `UPDATE.bat` automatically brings everyone back to the known-good state.
