# Product Mutex Demo
## Run

```powershell
npm start
```

This starts:

- API server on `http://127.0.0.1:3000`
- Client UI on `http://127.0.0.1:3001/`
- Server UI on `http://127.0.0.1:3001/server.html`

Open `http://127.0.0.1:3001/`

If you want to start them separately:

```powershell
npm run start:server
npm run start:client
```

Client requests are published from the client page, and server-side processing state is shown on the server page.

## Page Sections

- Product shelf
- Product mutex status
- Waiting queue
- Worker status

## Notes

- Only one request can hold the lock for the same product at a time.
- Different products can be processed in parallel.
- Waiting requests are ordered by arrival time and promoted in FIFO order when the lock becomes free.
