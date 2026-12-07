// Copies the web app from the repository root into www/ for the Android build,
// and loads native.js (speech, microphone, reminders) before the app script.
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const www = path.join(__dirname, "www");
fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(path.join(www, "icons"), { recursive: true });

let html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const anchor = '<link rel="manifest" href="manifest.webmanifest">';
if (html.split(anchor).length !== 2) throw new Error("manifest link not found once in index.html");
html = html.replace(anchor, anchor + '\n<script src="native.js"></script>');
fs.writeFileSync(path.join(www, "index.html"), html);

fs.copyFileSync(path.join(__dirname, "native.js"), path.join(www, "native.js"));
fs.copyFileSync(path.join(root, "manifest.webmanifest"), path.join(www, "manifest.webmanifest"));
for (const f of fs.readdirSync(path.join(root, "icons"))) fs.copyFileSync(path.join(root, "icons", f), path.join(www, "icons", f));
console.log("www ready:", fs.readdirSync(www).join(", "));
