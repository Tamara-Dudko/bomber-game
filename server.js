import { createServer } from "http";
import { readFile } from "fs/promises";
import { extname, join, dirname, sep } from "path";
import { fileURLToPath } from "url";
import { exec } from "child_process";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = 3000;
const MIME = {
  ".html": "text/html",
  ".js":   "application/javascript",
  ".css":  "text/css",
};

createServer(async (req, res) => {
  const filePath = join(__dirname, req.url === "/" ? "index.html" : req.url);
  // Prevent path-traversal: resolved path must stay inside the project folder
  if (!filePath.startsWith(__dirname + sep)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  try {
    const data = await readFile(filePath);
    res.writeHead(200, { "Content-Type": MIME[extname(filePath)] ?? "text/plain" });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end("Not found");
  }
}).listen(PORT, () => {
  console.log(`\nGame running at http://localhost:${PORT}\n`);
  exec(`start http://localhost:${PORT}`, (err) => {
    if (err) console.log("Open your browser at http://localhost:" + PORT);
  });
});
