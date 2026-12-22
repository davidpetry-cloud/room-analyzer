# Security

## Report a problem

Open the repository's **Security and quality** tab and choose **Report a vulnerability**. Only the owner sees the report. Please don't describe the problem in a public issue. If that button is missing, open an issue that asks for a private way to get in touch, and leave out the details.

Include what you did, what happened, and which browser you used. Leave out anything personal, such as an exported project for a real venue.

Only the latest version on `main` gets fixes.

## How the app protects people

- **No accounts, servers, tracking or cookies.** Rooms and measurement results are kept in the browser's local storage and in files the user exports.
- **The browser enforces it.** The built page has a content security policy that blocks every outgoing connection and all code from other sites. A browser test checks this.
- **Opened files are checked.** A project file is read as data, every value is checked against allowed ranges, and a bad file leaves the current room alone.
- **The microphone is on only when you turn it on.** The browser asks for permission first, and the app shows "Microphone is on" until it is off. It turns off when you press **Turn off**, leave the Measure page, switch projects or close the tab.
- **Sound is never kept.** A recording stays in memory while it is analyzed, then it is dropped. Only the results are saved: curves, decay times and delays. Speech can't be recovered from them. A browser test checks that exported files hold no audio.
- **Sound starts quietly.** Test sweeps begin at the lowest level, only you can raise it, and Stop or Escape silences them at once.

On GitHub Pages, every site under the same `github.io` address shares one local storage. Publish only sites you trust there, because their code could read saved rooms.

Local storage isn't encrypted. Anyone who can use the same browser profile can see saved rooms, so clear the site's data on a shared computer.

## How the code is protected

- Package versions are pinned, and packages can't run scripts when they are installed.
- Automated checks have read-only access, use no secrets, and pin each GitHub Action to an exact commit.
- Publishing starts when a change is merged into `main`, or by hand. It only publishes `main`, and only after the checks pass. Only the publishing step may write to GitHub Pages.
- Dependabot suggests updates weekly, after releases have been out for seven days.
