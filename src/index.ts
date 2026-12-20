import { createApp } from "@/app";
import { loadConfig } from "@/config";

const config = loadConfig();
const app = createApp(config);

app.listen({ port: config.port, hostname: "0.0.0.0", idleTimeout: 255 });

console.log(`backend listening on http://0.0.0.0:${app.server?.port}`);
