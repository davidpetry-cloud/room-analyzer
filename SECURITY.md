# Security

## Report a problem

- **While this repository is private:** tell the owner directly.
- **If it becomes public:** use **Report a vulnerability** on the repository's Security tab, once the owner has turned on private vulnerability reporting. Please don't open a public issue.

Include what you did, what happened, and which browser you used. Leave out anything personal, such as an exported project for a real venue.

Only the latest version on `main` gets fixes.

## How the app protects people

- **No accounts, servers, tracking or cookies.** Rooms are kept in the browser's local storage and in files the user exports.
- **The browser enforces it.** The built page has a content security policy that blocks every outgoing connection and all code from other sites. A browser test checks this.
- **Opened files are checked.** A project file is read as data, every value is checked against allowed ranges, and a bad file leaves the current room alone.
- **No microphone access** in this stage.

Local storage isn't encrypted. Anyone who can use the same browser profile can see saved rooms, so clear the site's data on a shared computer.

## How the code is protected

- Package versions are pinned, and packages can't run scripts when they are installed.
- Automated checks have read-only access, use no secrets, and pin each GitHub Action to an exact commit.
- Dependabot suggests updates weekly, after releases have been out for seven days.
