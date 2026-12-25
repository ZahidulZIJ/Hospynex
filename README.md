# HOSPYNEX — GitHub + Render Hosting Package

This package preserves the existing frontend, Express backend, routes, and SQLite-based modules. It adds deployment configuration for Render.

## Publish using GitHub

1. Extract this ZIP on your computer.
2. Create a new GitHub repository named `HOSPYNEX` (Public or Private).
3. Upload the **contents** of this folder to the repository root (not the enclosing folder).
4. Commit the files.

## Deploy and create your public link

1. Sign in to https://render.com using GitHub.
2. Choose **New + → Blueprint**.
3. Select the `HOSPYNEX` repository.
4. Render reads `render.yaml`; review and create the service.
5. Wait for deployment to finish. Your public URL will look like `https://hospynex.onrender.com` (use the exact URL shown by Render).

The persistent disk stores the SQLite database across normal deploys/restarts. The free Render web service may sleep when idle and can take a little time to wake up.

## Important before sharing

- The current development login is `admin@hospynex.com` / `Hospynex@123`. Change this immediately before sharing the app publicly.
- Render generates `SESSION_SECRET` from `render.yaml`.
- This is a development/demo system, not production-certified hospital software. It contains demo patient records. Do not enter real patient/medical information.
- The default Express in-memory session store is not suitable for a production hospital deployment. Use a persistent session store and complete the security hardening described below before real-world use.
- SQLite on a single persistent disk is suitable for a small demo deployment, not horizontal scaling or a high-availability hospital system.

## Local test

Requires Node.js 18+:
```bash
npm install
npm start
```
Open http://localhost:3000

## GitHub Pages note

Do not deploy this project with GitHub Pages: it only hosts static files and cannot run the Express server or SQLite database. Use GitHub for source control and Render for the live application.
