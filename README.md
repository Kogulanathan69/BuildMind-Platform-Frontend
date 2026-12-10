# Buildmind

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 22.3.0.

## Run BuildMind locally

The full machine setup (backend, database, corpus, keys) is in `UNIVERSITY-SETUP.md` in the
[backend repository](https://github.com/Kogulanathan69/BuildMind-Platform). With the backend running on
`http://127.0.0.1:5382`:

```powershell
powershell -ExecutionPolicy Bypass -File tools\start-frontend.ps1 -Rebuild
```

Open `http://127.0.0.1:4310`. Stop it with `tools\start-frontend.ps1 -Stop`.

`public/config.json` holds placeholders only. Local settings go in the git-ignored `public/config.local.json`
(map provider and keys: `tools\set-map-provider.ps1`). Run the start script again after changing it.
For another API address pass `-ApiUrl`. With `ng serve`, set `api.mainBaseUrl` in `public/config.local.json`.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
