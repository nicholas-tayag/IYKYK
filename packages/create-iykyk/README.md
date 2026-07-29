# create-iykyk

Add IYKYK's automatic pull-request questionnaire to the current GitHub repository:

```bash
npm create iykyk
```

The command creates `.github/workflows/iykyk.yml`. Commit that file once; IYKYK then runs
automatically whenever a pull request is opened or updated. No server, API key, Docker container,
or recurring local command is required.

The installer is safe to run repeatedly and never overwrites a customized workflow.
