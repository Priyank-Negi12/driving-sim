# India Drive

Run one Node web service for both the game and WebSocket rooms. The deployment archive includes the built map. A static host alone cannot run the room server.

## Run the deployment archive locally

1. Extract India-Drive-Server.zip. Open PowerShell in the folder containing package.json.
2. With Node 22.12 or newer, run `npm ci --omit=dev`, then `npm start`.
3. Open http://localhost:5184. To limit the server to your own computer set `$env:HOST="127.0.0.1"` before starting.

## Free online deployment with Render

This project is configured for Render's Free web service in `render.yaml`. It runs the game and multiplayer WebSocket server from one Node service. Render's free service sleeps after 15 minutes without incoming HTTP or WebSocket messages. The first visitor after sleep may wait about a minute while it wakes; active multiplayer traffic keeps it awake. Free service hours are limited each month, and restarting clears active rooms. This is a good fit for a hobby project where occasional wake-up time is okay.

Create a GitHub repository, upload the contents of this archive to its root, and keep `render.yaml` beside `package.json`. Then in the [Render dashboard](https://dashboard.render.com/) select **New → Blueprint**, connect that repository, review the detected service, and deploy. Choose the **Free** plan if Render asks. The Blueprint uses Singapore, `npm ci --omit=dev`, `npm start`, and `/health`. Once it is live, open its HTTPS address and create a multiplayer room; send friends the room invite. Multiplayer WebSockets connect to the same origin automatically.

The temporary Cloudflare link is for testing only and depends on the host computer and tunnel remaining online. The online Render service does not need your computer to stay on. The project has no persistent player accounts; room state is held in memory and clears on a service restart.

## Manual Render setup



1. Put the extracted contents into a Git repository. Keep package.json, rooms.mjs, server.mjs, package-lock.json and the dist directory at its root. Check that dist/index.html and dist/data/network are tracked. Do not commit node_modules.
2. In the [Render dashboard](https://dashboard.render.com/) choose New → Web Service and connect that repository.
3. Choose the Free plan, Node runtime, and set the build command to `npm ci --omit=dev`. Set the start command to `npm start`. Use a single instance. The service reads PORT automatically. Set the health check path to /health.
4. Deploy and visit the service's HTTPS address. Select Multiplayer → Create room → Copy invite. Send the link to a second browser. The room indicator should change to 2/8.
5. The invite includes a route and road position. Use Meet to restart close to another driver. Leave returns to solo driving.

The [web service setup](https://render.com/docs/web-services) and [WebSocket guide](https://render.com/docs/websocket) describe the hosting requirements. On another provider, forward HTTP and WebSocket upgrades on /drive to the same Node process.

## Limits

Each room holds up to eight drivers. Names, positions and vehicle choices exist in memory. The six-character codes are for casual grouping. Anyone with a code may join. A server restart clears the rooms and connected clients try to rejoin. Clients simulate their own vehicles and send poses. The server checks swept vehicle footprints and sends impact corrections to both drivers. All clients sample the same traffic schedule using the server clock. Visibility varies with camera and quality settings. Traffic contacts use the rendered vehicles on each client. Collision impulses transfer momentum and yaw to both vehicles. Impact events are relayed to the room. Traffic brakes and queues in the affected lane, then returns to the schedule. A blocked lane can hold traffic for up to 15 seconds. High-speed crashes can launch vehicles. Press R to recover. Network latency can delay impacts or slightly offset traffic. There are no persistent accounts or authoritative racing results. Use this build for casual drives.

## Rebuild from the separate source archive

Inside the extracted source directory run `npm ci`, `npm test`, `npm run build`, then `npm start`. To edit with live reloading use `npm run dev`. The source already includes the connected map. The build packs nearby terrain tiles losslessly for production. The deployment archive is ready to serve and does not contain TypeScript sources.

## Driving

WASD or arrows to drive. Space brakes both wheels on a bike and applies the handbrake in a car. R resets. Keys 1–6 switch vehicles. M opens the full road map and applies the handbrake. Select a player to follow, drag or zoom, and press M or Escape to return. V toggles the cockpit. Drag to look around, scroll to zoom. Try ?quality=low for a lighter scene.

