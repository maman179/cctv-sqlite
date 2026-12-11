import { WebSocketServer } from "ws";

import { getCameraWss } from "./ffmpegService.js";

// WebSocket untuk event aplikasi
const wssEvents = new WebSocketServer({
  noServer: true,
});

// Event ketika client terhubung
wssEvents.on("connection", (ws) => {
  console.log("🔌 Client Events terhubung");

  ws.on("close", () => {
    console.log("🔌 Client Events terputus");
  });
});

// ATTACH WEBSOCKET KE HTTP SERVER
export function attachWebSocket(server) {
  server.on("upgrade", (req, socket, head) => {
    const pathname = new URL(req.url, `http://${req.headers.host}`).pathname;

    // WEBSOCKET EVENTS
    if (pathname === "/events") {
      wssEvents.handleUpgrade(req, socket, head, (ws) => {
        wssEvents.emit("connection", ws, req);
      });

      return;
    }

    // WEBSOCKET STREAM KAMERA
    if (pathname.startsWith("/stream/")) {
      const camId = pathname.split("/")[2];

      const cameraWss = getCameraWss(camId);

      if (cameraWss) {
        cameraWss.handleUpgrade(req, socket, head, (ws) => {
          cameraWss.emit("connection", ws, req);
        });

        return;
      }

      console.log(`⚠️ WebSocket kamera ${camId} tidak ditemukan`);
      socket.destroy();

      return;
    }

    // URL tidak dikenal
    socket.destroy();
  });

  console.log("✅ WebSocket service aktif");
}

// KIRIM EVENT KE SEMUA CLIENT
export function broadcastEvent(data) {
  const message = JSON.stringify(data);

  wssEvents.clients.forEach((client) => {
    if (client.readyState === 1) {
      client.send(message);
    }
  });
}

export { wssEvents };
