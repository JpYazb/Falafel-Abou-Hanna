import { execFile } from "node:child_process";

export function startPreview(app) {
  const server = app.listen(0, "127.0.0.1", async () => {
    const url = "http://127.0.0.1:" + server.address().port + "/";
    try {
      for (const path of ["", "script.js", "visit.js", "style.css", "images/pita.webp", "images/pita-center.webp", "images/background.jpeg"]) {
        const response = await fetch(url + path, {signal: AbortSignal.timeout(5000)});
        if (!path && response.headers.get("content-security-policy")?.includes("upgrade-insecure-requests")) throw Error("Local HTTP was upgraded");
        if (!response.ok || !(await response.arrayBuffer()).byteLength) throw Error("Failed loading " + path);
      }
      console.log("Restaurant preview ready at " + url);
      if (process.argv.includes("--check-preview")) {
        const reviews = await (await fetch(url+"reviews")).json();
        if (!Array.isArray(reviews)) throw Error("Invalid reviews feed");
        console.log("Available reviews:", reviews.length);
        return server.close();
      }
      execFile("rundll32.exe", ["url.dll,FileProtocolHandler", url], error => {
        if (error) console.log("Open the address above in your browser.");
      });
    } catch (error) {
      console.error(error);
      process.exitCode = 1;
      server.close();
    }
  });
}
