# Troubleshooting

This guide covers common problems when running the notafluke CLI, MCP server, tests, or local data workflows.

## Before you start

1. Confirm that Node.js and npm are available with `node --version` and `npm --version`.
2. Install dependencies from the repository root with `npm install`.
3. Run commands from the repository root so data and configuration paths resolve as expected.
4. Save the full command and error output. The first error is usually more useful than the final summary.

## Install fails

- Check that the Node.js version matches the version range in `package.json`.
- Delete a partially created `node_modules` directory and run `npm install` again.
- If the lock file conflicts with your npm version, use the npm version named in the project documentation.
- Confirm that your network can reach the npm registry, or use your organisation registry mirror if one is required.

## The CLI returns no results

- Check spelling for app names, categories, countries, and format labels.
- Widen the date range or remove optional filters, then add filters back one at a time.
- Confirm that the local data index is present and up to date.
- Try a known example from the README. If that also returns nothing, the problem is likely setup or data rather than your query.

## The MCP server does not start

- Start the server from a terminal first and read the startup error directly.
- Check that the command and working directory in your MCP client configuration point to this repository.
- Make sure no other process is using the same port if your setup uses one.
- Restart the MCP client after changing its configuration.

## Tests fail

- Run `npm test` from a clean checkout to see whether the failure exists without your changes.
- Run the single failing test file to get a shorter error.
- Check whether fixtures or generated data changed. Do not update snapshots or fixtures unless the change is intentional.
- Note your operating system and Node.js version, as path and line ending differences can affect tests.

## Data looks stale or incomplete

- Check the date of the weekly index or local data files you are using.
- Confirm that the country and app are covered by the current dataset.
- Rebuild or refresh the local index using the documented command, then repeat the query.
- If a format appears once, remember that notafluke looks for repeat evidence across independent accounts and apps.

## Reporting a problem

Open an issue with your operating system, Node.js and npm versions, the exact command, the full error output, and a small example that reproduces the problem. Remove tokens, private account data, and other secrets before posting logs.
