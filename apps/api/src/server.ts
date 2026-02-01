// apps/api/src/server.ts
import app from "./index.js";

const PORT = process.env.PORT ? Number(process.env.PORT) : 4000;

app.listen(PORT, () => {
  console.log(`API server listening on port ${PORT}`);
});
